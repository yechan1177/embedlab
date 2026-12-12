#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_BME680.h>
#include <SparkFun_VL53L5CX_Library.h>
#include <math.h>
#include <initializer_list>
#include "decision.h"

constexpr uint32_t kTofStaleMs = 350;
constexpr uint32_t kMicStaleMs = 250;
constexpr uint32_t kEnvStaleMs = 2500;
constexpr uint32_t kPollTofMs = 20;
constexpr uint32_t kEnvPeriodMs = 1000;
constexpr uint32_t kDecisionMs = 50;
constexpr unsigned kMicWindow = 32;
constexpr uint8_t kBuzzer = PE11;

struct Sample {
  float value = 0;
  uint32_t stamp = 0;
  bool valid = false;
  bool fresh(uint32_t now, uint32_t limit) const {
    return valid && (now - stamp) <= limit;
  }
  void set(float candidate, uint32_t now) {
    value = candidate;
    stamp = now;
    valid = isfinite(candidate);
  }
};

SparkFun_VL53L5CX tof;
VL53L5CX_ResultsData frame;
Adafruit_BME680 bme(&Wire);
HardwareSerial visionPort(PD6, PD5);  // RX, TX. External source drives RX only.
Sample distance, sound, temperature, person;
bool tofEnabled = false, envEnabled = false, envPending = false;
uint32_t envReadyAt = 0, lastTof = 0, lastMic = 0, lastEnv = 0, lastDecision = 0, lastLog = 0;
uint32_t micSum = 0, micSumSq = 0;
unsigned micCount = 0;
uint32_t visionRejected = 0;
uint8_t packet[7];
unsigned packetSize = 0;
uint32_t lastVisionSeq = 0;
bool sawVisionSeq = false;
RiskState risk = RiskState::Fault;

bool due(uint32_t now, uint32_t &last, uint32_t period) {
  if (now - last < period) return false;
  last = now;
  return true;
}

void pollTof(uint32_t now) {
  if (!tofEnabled || !due(now, lastTof, kPollTofMs) || !tof.isDataReady()) return;
  if (!tof.getRangingData(&frame)) {
    distance.valid = false;
    return;
  }
  uint16_t nearest = UINT16_MAX;
  for (unsigned zone = 0; zone < 64; ++zone) {
    if (frame.target_status[zone] == 5 && frame.distance_mm[zone] > 0
        && frame.distance_mm[zone] < nearest)
      nearest = frame.distance_mm[zone];
  }
  if (nearest == UINT16_MAX) distance.valid = false;
  else distance.set(nearest * 0.1f, millis());
}

void pollMic(uint32_t now) {
  const uint32_t gap = now - lastMic;
  if (!due(now, lastMic, 1)) return;
  // Discard an incomplete window after a long cooperative scheduling delay.
  if (gap > 4) micCount = micSum = micSumSq = 0;
  const uint32_t adc = analogRead(PA3);
  micSum += adc;
  micSumSq += adc * adc;
  if (++micCount < kMicWindow) return;
  const float mean = float(micSum) / kMicWindow;
  const float variance = float(micSumSq) / kMicWindow - mean * mean;
  const float rmsV = sqrtf(fmaxf(0.0f, variance)) * (3.3f / 4095.0f);
  sound.set(fminf(1.0f, rmsV / 0.5f), now);
  micCount = micSum = micSumSq = 0;
}

void pollEnvironment(uint32_t now) {
  if (!envEnabled) return;
  if (envPending && int32_t(now - envReadyAt) >= 0) {
    if (bme.endReading()) temperature.set(bme.temperature, millis());
    else temperature.valid = false;
    envPending = false;
  }
  if (!envPending && due(now, lastEnv, kEnvPeriodMs)) {
    envReadyAt = bme.beginReading();
    envPending = envReadyAt != 0;
    if (!envPending) temperature.valid = false;
  }
}

// Binary packet: A5 | sequence LE32 | person 0/1 | CRC8 over bytes 1..5.
// New packets are timestamped on the STM32 clock at receipt.
void pollVision() {
  for (unsigned handled = 0; handled < 64 && visionPort.available(); ++handled) {
    const uint8_t byte = uint8_t(visionPort.read());
    if (packetSize == 0 && byte != 0xA5) continue;
    packet[packetSize++] = byte;
    if (packetSize != 7) continue;
    packetSize = 0;
    if (packet[5] > 1 || crc8(packet + 1, 5) != packet[6]) {
      ++visionRejected;
      continue;
    }
    const uint32_t seq = uint32_t(packet[1]) | uint32_t(packet[2]) << 8 |
                         uint32_t(packet[3]) << 16 | uint32_t(packet[4]) << 24;
    const uint32_t now = millis();
    const uint32_t advance = seq - lastVisionSeq;
    // Accept restart after timeout. A quiet interval cannot refresh the prior sample.
    if (sawVisionSeq && (seq == lastVisionSeq ||
        (person.fresh(now, kVisionStaleMs) && advance >= 0x80000000u))) {
      ++visionRejected;
      continue;
    }
    sawVisionSeq = true;
    lastVisionSeq = seq;
    person.set(float(packet[5]), now);
  }
}

void setOutputs(uint32_t now) {
  digitalWrite(PB0, risk == RiskState::Normal);
  digitalWrite(PE1, risk == RiskState::Warning || risk == RiskState::Degraded);
  digitalWrite(PB14, risk == RiskState::Danger || risk == RiskState::Fault);
  const bool pulse = (now % 500) < 150;
  digitalWrite(kBuzzer, risk == RiskState::Danger || (risk == RiskState::Warning && pulse));
}

void setup() {
  for (uint32_t pin : {uint32_t(PB0), uint32_t(PE1), uint32_t(PB14), uint32_t(kBuzzer)}) pinMode(pin, OUTPUT);
  setOutputs(millis());
  Serial.begin(115200);
  visionPort.begin(115200);
  Wire.setSDA(PB9);
  Wire.setSCL(PB8);
  Wire.begin();
  Wire.setClock(100000);
  analogReadResolution(12);
  tofEnabled = tof.begin(0x29, Wire) && tof.setResolution(64) &&
               tof.setRangingFrequency(10) && tof.startRanging();
  envEnabled = bme.begin(0x76);
  if (envEnabled) bme.setGasHeater(0, 0);
  Serial.print("# tof_init="); Serial.print(tofEnabled);
  Serial.print(",env_init="); Serial.println(envEnabled);
  Serial.println("ms,state,distance_cm,tof_valid,sound_index,mic_valid,temperature_c,env_valid,person,vision_age_ms,vision_valid,uart_rejects");
}

void loop() {
  pollVision();
  pollMic(millis());
  pollTof(millis());
  pollEnvironment(millis());
  const uint32_t now = millis();
  const bool tofOk = distance.fresh(now, kTofStaleMs);
  const bool micOk = sound.fresh(now, kMicStaleMs);
  const bool envOk = temperature.fresh(now, kEnvStaleMs);
  const bool videoOk = person.fresh(now, kVisionStaleMs);
  const RiskState prior = risk;
  if (due(now, lastDecision, kDecisionMs)) {
    risk = evaluateRisk({distance.value, sound.value, temperature.value, tofOk, micOk,
                         envOk, videoOk, person.value > 0.5f});
  }
  setOutputs(now);
  if (risk != prior || due(now, lastLog, 500)) {
    lastLog = now;
    Serial.print(now); Serial.print(',');
    Serial.print(riskName(risk)); Serial.print(',');
    Serial.print(distance.value); Serial.print(','); Serial.print(tofOk); Serial.print(',');
    Serial.print(sound.value, 3); Serial.print(','); Serial.print(micOk); Serial.print(',');
    Serial.print(temperature.value); Serial.print(','); Serial.print(envOk); Serial.print(',');
    Serial.print(person.value > 0.5f); Serial.print(',');
    if (person.valid) Serial.print(now - person.stamp); else Serial.print("unavailable");
    Serial.print(','); Serial.print(videoOk); Serial.print(','); Serial.println(visionRejected);
  }
}
