import {getBoard,DEFAULT_BOARD_ID} from './hardware-registry.mjs?v=10';
import { evaluate } from './model.mjs';
import {readSensor} from './sensor-adapters.mjs?v=10';

// These are signal-route design choices for a 3.3 V-compatible breakout, not
// a verified wiring diagram for any particular purchased module.
export const MODULES = Object.freeze({
  tof: { name: 'VL53L5CX', role: '8×8 ToF 거리', channel: 'I²C1 · 0x29', ports: ['VCC', 'GND', 'SCL', 'SDA'] },
  mic: { name: 'MAX9814', role: 'AGC 마이크', channel: 'ADC1/2 · INP15', ports: ['VCC', 'GND', 'OUT'] },
  env: { name: 'BME688', role: '온도·환경', channel: 'I²C1 · 0x76', ports: ['VCC', 'GND', 'SCL', 'SDA'] },
  camera: { name: 'Camera 3 + Pi 5', role: '영상 보조', channel: 'USART2_RX', ports: ['TX', 'GND'] },
});

export const BOARD_PINS = Object.freeze({
  '3V3': { label: '3V3', sub: 'CN8 · 전원', kind: 'power' },
  GND: { label: 'GND', sub: 'CN8 · 공통접지', kind: 'ground' },
  PB8: { label: 'PB8', sub: 'CN7 D15 · I²C1 SCL', kind: 'i2c' },
  PB9: { label: 'PB9', sub: 'CN7 D14 · I²C1 SDA', kind: 'i2c' },
  PA3: { label: 'PA3', sub: 'CN9 A0 · ADC1/2 INP15', kind: 'adc' },
  PD6: { label: 'PD6', sub: 'CN9 D52 · USART2 RX', kind: 'uart' },
});

export const EXPECTED_WIRES = Object.freeze({
  'tof.VCC': '3V3', 'tof.GND': 'GND', 'tof.SCL': 'PB8', 'tof.SDA': 'PB9',
  'mic.VCC': '3V3', 'mic.GND': 'GND', 'mic.OUT': 'PA3',
  'env.VCC': '3V3', 'env.GND': 'GND', 'env.SCL': 'PB8', 'env.SDA': 'PB9',
  'camera.TX': 'PD6', 'camera.GND': 'GND',
});

export const DEFAULT_STIMULUS = Object.freeze({ distanceCm: 350, soundLevel: 0.22, temperatureC: 26, person: false, cameraAgeMs: 200 });
export const PRESETS = Object.freeze({
  normal: { label: '정상', distanceCm: 350, soundLevel: 0.22, temperatureC: 26, person: false, cameraAgeMs: 200 },
  approach: { label: '작업자 접근', distanceCm: 185, soundLevel: 0.30, temperatureC: 27, person: true, cameraAgeMs: 210 },
  danger: { label: '위험 거리', distanceCm: 72, soundLevel: 0.34, temperatureC: 28, person: true, cameraAgeMs: 190 },
  impact: { label: '큰 충격음', distanceCm: 340, soundLevel: 0.91, temperatureC: 26, person: false, cameraAgeMs: 220 },
  heat: { label: '온도 상승', distanceCm: 345, soundLevel: 0.20, temperatureC: 41, person: false, cameraAgeMs: 230 },
  stale: { label: '영상 지연', distanceCm: 330, soundLevel: 0.24, temperatureC: 26, person: true, cameraAgeMs: 2300 },
  staleDanger: { label: '지연 + 근접', distanceCm: 72, soundLevel: 0.26, temperatureC: 27, person: true, cameraAgeMs: 2300 },
});

export function connectionState(wires = {}, boardId = DEFAULT_BOARD_ID) {
  const ports = Object.fromEntries(Object.entries(getBoard(boardId).wires).map(([port, pin]) => [port, {
    expected: pin, actual: wires[port] ?? null,
    status: wires[port] == null ? 'missing' : wires[port] === pin ? 'correct' : 'wrong',
  }]));
  const modules = Object.fromEntries(Object.entries(MODULES).map(([key, module]) => [key,
    module.ports.every(port => ports[`${key}.${port}`].status === 'correct')
  ]));
  return { ports, modules, correctCount: Object.values(ports).filter(x => x.status === 'correct').length, totalCount: Object.keys(ports).length };
}

export function simulateHardware({ boardId = DEFAULT_BOARD_ID, wires = getBoard(boardId).wires, stimulus = DEFAULT_STIMULUS, failures = {} } = {}) {
  const board=getBoard(boardId);
  const connection = connectionState(wires,boardId);
  const ready = Object.fromEntries(Object.keys(MODULES).map(key => [key, connection.modules[key] && !failures[key] && (key!=='camera'||(!failures.piCsi&&!failures.piService))]));
  const samples=Object.fromEntries(['tof','mic','env','camera'].map(id=>[id,readSensor(id,{stimulus,ready})]));
  const tofFrame=samples.tof.frame,distanceCm=samples.tof.value,adcSamples=samples.mic.samples,mic=samples.mic.feature;
  const input = {
    distanceCm, soundIndex: samples.mic.value,
    temperatureC: samples.env.value,
    cameraPerson: samples.camera.value, visionAgeMs: samples.camera.ageMs,
    tofOk: samples.tof.valid, micOk: ready.mic,
    envOk: ready.env, cameraOk: ready.camera,
  };
  const decision = evaluate(input);
  const outputs = {
    green: decision.state === 'NORMAL', yellow: ['WARNING','DEGRADED'].includes(decision.state),
    red: ['DANGER','FAULT'].includes(decision.state),
    buzzer: decision.state === 'DANGER' ? '연속' : decision.state === 'WARNING' ? '간헐' : '꺼짐',
  };
  const events = [
    { key: 'tof', label: 'VL53L5CX', raw: `${Math.round(stimulus.distanceCm * 10)} mm / status=5`,
      link: ready.tof ? 'I²C1 0x29 ACK → 8×8 프레임' : 'I²C1 데이터 수신 불가',
      code: ready.tof ? `status=5 최소값 → ${distanceCm} cm` : 'tof_valid=0' },
    { key: 'mic', label: 'MAX9814', raw: `AGC 아날로그 파형 · RMS ${mic.rmsV.toFixed(3)} V`,
      link: ready.mic ? `${board.adcPin} ADC 12비트 표본 ${adcSamples.length}개` : `${board.adcPin} ADC에 유효 표본 없음`,
      code: ready.mic ? `DC 제거 → 특징량 ${mic.soundIndex.toFixed(2)} (dBA 아님)` : 'mic_valid=0' },
    { key: 'env', label: 'BME688', raw: `${stimulus.temperatureC} °C (예제 보정값)`,
      link: ready.env ? 'I²C1 0x76 응답' : 'I²C1 환경 값 수신 불가',
      code: ready.env ? `temperatureC=${stimulus.temperatureC}` : 'env_valid=0' },
    { key: 'camera', label: 'Camera 3 + Pi 5', raw: `person=${stimulus.person ? 1 : 0} / age=${stimulus.cameraAgeMs} ms`,
      link: ready.camera ? `Camera CSI-2 → Pi 5 → USB-UART → ${board.uartPin} ${board.uartBus} RX` : `${board.uartBus} 정상 패킷 없음`,
      code: decision.visionFresh ? '영상 결과 유효' : '영상 결과 제외' },
  ];
  return { connection, ready, samples, tofFrame, adcSamples, mic, input, decision, outputs, events };
}
