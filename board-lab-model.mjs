import {H743_PROFILE, SIGNAL_ROLES, equivalentPin} from './board-profiles.mjs';
import {EXPECTED_WIRES, simulateHardware} from './hardware-lab-model.mjs';
import {isVisionFresh} from './model.mjs';

export function defaultConnections(profile=H743_PROFILE) {
  return Object.fromEntries(Object.entries(EXPECTED_WIRES).map(([port,net])=>[port,profile.bindings[SIGNAL_ROLES[net]]]));
}
export const DEFAULT_CONNECTIONS = Object.freeze(defaultConnections());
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

export function experimentInput(id, profile=H743_PROFILE) {
  const {stimulus: [distanceCm, person, cameraAgeMs], edit} = EXPERIMENTS[id];
  const connections = defaultConnections(profile);
  if (edit) {
    const [port,pin]=edit;
    if (id==='swap') connections[port]=profile.bindings.sda;
    else if (id==='alternate') connections[port]=equivalentPin(profile,'scl')?.id??profile.bindings.scl;
    else connections[port]=pin;
  }
  return {connections, stimulus: {distanceCm, person, cameraAgeMs, soundLevel: .22, temperatureC: 26}};
}

export function runBoard({connections, stimulus}, compiledDecision, profile=H743_PROFILE) {
  const resolved = Object.fromEntries(Object.entries(EXPECTED_WIRES).map(([port,required])=>{
    const pad=profile.pins[connections[port]];
    const target=profile.pins[profile.bindings[SIGNAL_ROLES[required]]];
    return [port,pad ? pad.net===target.net ? required : pad.id : null];
  }));
  const {connection, input, decision, events} = simulateHardware({wires: resolved, stimulus});
  // The detector uses signal roles. Record the actual board's nets for people reading the trace.
  const pinsForRole=Object.fromEntries(Object.entries(profile.bindings).map(([role,id])=>[role,profile.pins[id].net]));
  const wiring=Object.fromEntries(Object.entries(connection.ports).map(([port,wire])=>[
    port,{...wire,expected:pinsForRole[SIGNAL_ROLES[EXPECTED_WIRES[port]]],actual:profile.pins[connections[port]]?.net??null},
  ]));
  const trace=profile===H743_PROFILE ? events : events.map(event=>({
    ...event,
    link:event.link.replace(/PA3|PD6|USART2|I²C1/g,token=>({PA3:pinsForRole.adc,PD6:pinsForRole.uartRx,USART2:'UART','I²C1':'I²C'})[token]),
  }));
  const fresh = isVisionFresh(input.cameraOk, input.visionAgeMs);
  const actual = STATES[compiledDecision(
    input.distanceCm, input.soundIndex, input.temperatureC,
    +input.tofOk, +input.micOk, +input.envOk, +fresh, +input.cameraPerson,
  )];
  if (!actual) throw new Error('펌웨어 판단 코드에서 정의되지 않은 상태를 반환했습니다.');
  return {
    board: profile.name, engine: 'decision.h → WebAssembly', connections,
    stimulus, wiring, input, fresh, actual, browserReference: decision.state,
    outputs: {LD1: actual === 'NORMAL', LD2: ['WARNING','DEGRADED'].includes(actual),
      LD3: ['DANGER','FAULT'].includes(actual), PE11: actual === 'DANGER' ? '연속' : actual === 'WARNING' ? '간헐' : '꺼짐'},
    events: trace,
  };
}
