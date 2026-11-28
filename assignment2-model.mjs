import { evaluate } from './model.mjs';

export const ROUTES = Object.freeze({
  tof: {
    name: 'VL53L5CX ToF', kind: '디지털', unit: 'mm + target_status',
    path: ['작업자/물체 반사광', 'VL53L5CX 8×8 구역', 'I²C 0x29 (7비트)', 'CN7 D15/PB8 SCL · D14/PB9 SDA', 'STM32 I²C1', 'ST ULD: status=5 구역의 최소 거리'],
    source: 'https://www.st.com/resource/en/user_manual/dm00797144-a-guide-to-using-the-vl53l5cx-multizone-timeofflight-ranging-sensor-with-wide-field-of-view-ultra-lite-driver-uld-stmicroelectronics.pdf',
  },
  mic: {
    name: '마이크 + MAX9814', kind: '아날로그', unit: 'V → 12비트 ADC 코드',
    path: ['음압 변화', 'MAX9814 AGC 아날로그 출력', 'CN9 A0 / PA3', 'STM32 ADC1/2 채널 15', 'DC 제거 → RMS → 0–1 특징량', 'dBA로 해석하지 않음'],
    source: 'https://www.analog.com/media/en/technical-documentation/data-sheets/MAX9814.pdf',
  },
  env: {
    name: 'BME688', kind: '디지털', unit: '보정된 °C',
    path: ['주변 온도', 'BME688 강제 측정', 'I²C 0x76 (SDO=GND 설계안)', 'CN7 D15/PB8 · D14/PB9', 'STM32 I²C1', 'Bosch API 보정 → temperatureC'],
    source: 'https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme688-ds000.pdf',
  },
  camera: {
    name: 'Camera Module 3', kind: '디지털 영상', unit: 'frame → person bit',
    path: ['영상 프레임', 'CSI-2 · Pi 5 카메라 포트', 'Picamera2 → 사람 추정(미구현)', 'Pi USB-UART 3.3V TTL(설계안)', 'CN9 D52/PD6 · USART2_RX', '수신 시각으로 1500 ms 유효성 평가'],
    source: 'https://www.raspberrypi.com/documentation/computers/camera_software.html',
  },
});

export const STAGES = Object.freeze([
  { label: '상황', detail: '현장 상황이 거리·소리·온도·영상에 영향을 준다.' },
  { label: '센서 출력', detail: '각 센서가 아날로그 전압 또는 디지털 측정 결과를 만든다.' },
  { label: '배선·통신', detail: 'I²C1, ADC, CSI-2, USART2 경로로 보드에 들어온다.' },
  { label: '코드 처리', detail: '드라이버 결과의 유효성을 확인하고 특징량·수신 시각을 계산한다.' },
  { label: '위험 판정', detail: 'FAULT → DANGER → WARNING → DEGRADED → NORMAL 순서로 평가한다.' },
  { label: '현장 출력', detail: 'STM32 GPIO LED와 별도 부저 드라이버에 상태를 반영한다.' },
]);

export const CASES = Object.freeze({
  normal: { label: '정상', scene: '감지 구역에 작업자가 없고 센서 응답이 정상', distanceCm: 350, soundLevel: 0.22, temperatureC: 26, person: false, cameraAgeMs: 200 },
  approach: { label: '작업자 접근', scene: '작업자가 185 cm까지 접근', distanceCm: 185, soundLevel: 0.30, temperatureC: 27, person: true, cameraAgeMs: 210 },
  danger: { label: '위험 거리', scene: '작업자가 72 cm까지 접근', distanceCm: 72, soundLevel: 0.34, temperatureC: 28, person: true, cameraAgeMs: 190 },
  impact: { label: '큰 충격음', scene: '멀리서 큰 음향 변화가 발생', distanceCm: 340, soundLevel: 0.91, temperatureC: 26, person: false, cameraAgeMs: 220 },
  heat: { label: '온도 상승', scene: '주변 온도가 설계 임계값을 넘음', distanceCm: 345, soundLevel: 0.20, temperatureC: 41, person: false, cameraAgeMs: 230 },
  camera_stale: { label: '영상 지연', scene: 'Pi 메시지 수신이 2.3초 동안 없음', distanceCm: 330, soundLevel: 0.24, temperatureC: 26, person: true, cameraAgeMs: 2300, cameraOk: false },
  stale_danger: { label: '영상 지연 + 근접', scene: '영상은 오래됐지만 ToF가 72 cm를 측정', distanceCm: 72, soundLevel: 0.26, temperatureC: 27, person: true, cameraAgeMs: 2300, cameraOk: false },
  tof_fault: { label: 'ToF 통신 장애', scene: 'ToF 프레임이 갱신되지 않아 거리 판단 불가', distanceCm: null, soundLevel: 0.24, temperatureC: 26, person: true, cameraAgeMs: 210, tofOk: false },
  env_fault: { label: '환경 센서 장애', scene: 'BME688 응답이 없고 거리 감시는 유지', distanceCm: 330, soundLevel: 0.22, temperatureC: null, person: false, cameraAgeMs: 200, envOk: false },
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function makeTofFrame(distanceCm, ok = true) {
  return Array.from({ length: 64 }, (_, i) => {
    if (!ok) return { mm: null, status: 255 };
    const row = Math.floor(i / 8), col = i % 8;
    const near = row >= 2 && row <= 5 && col >= 2 && col <= 5;
    const offset = (row === 3 && col === 3) ? 0 : (Math.abs(row - 3) + Math.abs(col - 3)) * 27;
    return { mm: near ? distanceCm * 10 + offset : 3800, status: 5 };
  });
}

export function makeAdcSamples(soundLevel, count = 32) {
  // 1.23 V 중심과 3.3 V 기준은 계산을 보여 주는 예제 파형이다.
  const amplitude = soundLevel * Math.SQRT1_2;
  return Array.from({ length: count }, (_, i) => {
    const volt = clamp(1.23 + amplitude * Math.sin(2 * Math.PI * i / 16), 0, 3.3);
    return Math.round(volt / 3.3 * 4095);
  });
}

export function decodeMic(samples) {
  const mean = samples.reduce((sum, x) => sum + x, 0) / samples.length;
  const rmsCounts = Math.sqrt(samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / samples.length);
  const rmsV = rmsCounts / 4095 * 3.3;
  return { meanCounts: Math.round(mean), rmsV: Math.round(rmsV * 1000) / 1000, soundIndex: Math.round(clamp(rmsV / 0.5, 0, 1) * 100) / 100 };
}

export function buildTrace(key) {
  const scenario = CASES[key];
  if (!scenario) throw new Error(`unknown case: ${key}`);
  const tofOk = scenario.tofOk !== false;
  const envOk = scenario.envOk !== false;
  const cameraOk = scenario.cameraOk !== false;
  const tofFrame = makeTofFrame(scenario.distanceCm, tofOk);
  const validMm = tofFrame.filter(zone => zone.status === 5).map(zone => zone.mm);
  const distanceCm = validMm.length ? Math.min(...validMm) / 10 : NaN;
  const adcSamples = makeAdcSamples(scenario.soundLevel);
  const mic = decodeMic(adcSamples);
  const input = {
    distanceCm, soundIndex: mic.soundIndex, temperatureC: envOk ? scenario.temperatureC : NaN,
    cameraPerson: scenario.person, visionAgeMs: scenario.cameraAgeMs,
    tofOk: tofOk && validMm.length > 0, micOk: true, envOk, cameraOk,
  };
  const decision = evaluate(input);
  const outputs = {
    green: decision.state === 'NORMAL',
    yellow: ['WARNING', 'DEGRADED'].includes(decision.state),
    red: ['DANGER', 'FAULT'].includes(decision.state),
    buzzer: decision.state === 'DANGER' ? '연속' : decision.state === 'WARNING' ? '간헐' : '꺼짐',
    fault: decision.state === 'FAULT',
  };
  return { key, scenario, tofFrame, adcSamples, mic, input, decision, outputs };
}
