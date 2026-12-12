#pragma once
#include <stdint.h>
#include <stddef.h>

constexpr uint32_t kVisionStaleMs = 1500;
enum class RiskState { Normal, Warning, Danger, Degraded, Fault };

struct RiskInput {
  float distanceCm, soundIndex, temperatureC;
  bool tofOk, micOk, envOk, cameraFresh, cameraPerson;
};

inline RiskState evaluateRisk(RiskInput in) {
  if (!in.tofOk || !(in.distanceCm >= 0)) return RiskState::Fault;
  if (in.distanceCm <= 100) return RiskState::Danger;
  if (in.distanceCm <= 250 || (in.cameraFresh && in.cameraPerson && in.distanceCm <= 400) ||
      (in.micOk && in.soundIndex >= 0.78f) || (in.envOk && in.temperatureC >= 38))
    return RiskState::Warning;
  if (!in.cameraFresh || !in.micOk || !in.envOk) return RiskState::Degraded;
  return RiskState::Normal;
}

inline const char *riskName(RiskState state) {
  switch (state) {
    case RiskState::Normal: return "NORMAL";
    case RiskState::Warning: return "WARNING";
    case RiskState::Danger: return "DANGER";
    case RiskState::Degraded: return "DEGRADED";
    case RiskState::Fault: return "FAULT";
  }
  return "FAULT";
}

inline uint8_t crc8(const uint8_t *bytes, size_t length) {
  uint8_t crc = 0;
  for (size_t i = 0; i < length; ++i) {
    crc ^= bytes[i];
    for (unsigned bit = 0; bit < 8; ++bit)
      crc = uint8_t((crc & 0x80) ? (crc << 1) ^ 0x07 : crc << 1);
  }
  return crc;
}
