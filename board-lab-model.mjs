import {PINS} from './board-pinmap.mjs';
import {EXPECTED_WIRES, simulateHardware} from './hardware-lab-model.mjs';
import {isVisionFresh} from './model.mjs';

const PRIMARY = {
  '3V3': 'CN8.7', GND: 'CN8.11', PB8: 'CN7.2',
  PB9: 'CN7.4', PA3: 'CN9.1', PD6: 'CN9.4',
};
export const DEFAULT_CONNECTIONS = Object.freeze(Object.fromEntries(
  Object.entries(EXPECTED_WIRES).map(([port, net]) => [port, PRIMARY[net]]),
));
const STATES = ['NORMAL', 'WARNING', 'DANGER', 'DEGRADED', 'FAULT'];

export const EXPERIMENTS = Object.freeze({
  normal: {label: '정상', expected: 'NORMAL', stimulus: [330, false, 100]},
  present: {label: '사람 감지', expected: 'WARNING', stimulus: [330, true, 100]},
  future: {label: '미래 타임스탬프', expected: 'DEGRADED', stimulus: [330, true, -30]},
  boundary: {label: '1500 ms 경계', expected: 'WARNING', stimulus: [330, true, 1500]},
  expired: {label: '1501 ms 지연', expected: 'DEGRADED', stimulus: [330, true, 1501]},
  uart: {label: 'UART 단선', expected: 'DEGRADED', stimulus: [330, true, 100], edit: ['camera.TX', '']},
  close: {label: 'UART 단선 + 근접', expected: 'DANGER', stimulus: [72, true, 100], edit: ['camera.TX', '']},
  swap: {label: 'ToF SCL 오배선', expected: 'FAULT', stimulus: [72, false, 100], edit: ['tof.SCL', 'CN7.4']},
  ground: {label: '마이크 접지 단선', expected: 'DEGRADED', stimulus: [330, false, 100], edit: ['mic.GND', '']},
  alternate: {label: 'Morpho I²C 핀', expected: 'NORMAL', stimulus: [330, false, 100], edit: ['tof.SCL', 'CN12.3']},
});

export function experimentInput(id) {
  const {stimulus: [distanceCm, person, cameraAgeMs], edit} = EXPERIMENTS[id];
  const connections = {...DEFAULT_CONNECTIONS};
  if (edit) connections[edit[0]] = edit[1];
  return {connections, stimulus: {distanceCm, person, cameraAgeMs, soundLevel: .22, temperatureC: 26}};
}

export function runBoard({connections, stimulus}, compiledDecision) {
  const resolved = Object.fromEntries(Object.entries(EXPECTED_WIRES).map(([port]) => [
    port, PINS[connections[port]]?.net ?? null,
  ]));
  const {connection, input, decision, events} = simulateHardware({wires: resolved, stimulus});
  const fresh = isVisionFresh(input.cameraOk, input.visionAgeMs);
  const actual = STATES[compiledDecision(
    input.distanceCm, input.soundIndex, input.temperatureC,
    +input.tofOk, +input.micOk, +input.envOk, +fresh, +input.cameraPerson,
  )];
  if (!actual) throw new Error('펌웨어 판단 코드에서 정의되지 않은 상태를 반환했습니다.');
  return {
    board: 'NUCLEO-H743ZI2', engine: 'decision.h → WebAssembly', connections,
    stimulus, wiring: connection.ports, input, fresh, actual, browserReference: decision.state,
    outputs: {LD1: actual === 'NORMAL', LD2: ['WARNING','DEGRADED'].includes(actual),
      LD3: ['DANGER','FAULT'].includes(actual), PE11: actual === 'DANGER' ? '연속' : actual === 'WARNING' ? '간헐' : '꺼짐'},
    events,
  };
}
