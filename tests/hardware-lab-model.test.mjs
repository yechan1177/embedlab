import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPECTED_WIRES, PRESETS, connectionState, simulateHardware } from '../hardware-lab-model.mjs';

const connected = () => ({ ...EXPECTED_WIRES });

test('correct virtual wiring conveys all four normal sensor inputs', () => {
  const result = simulateHardware({ wires: connected(), stimulus: PRESETS.normal });
  assert.equal(result.connection.correctCount, 13);
  assert.equal(result.decision.state, 'NORMAL');
  assert.deepEqual(result.ready, { tof: true, mic: true, env: true, camera: true });
  assert.equal(result.outputs.green, true);
  assert.equal(result.outputs.buzzer, '꺼짐');
});

test('missing ToF power or wrong I2C pins invalidate safety distance', () => {
  for (const port of ['tof.VCC', 'tof.SCL', 'tof.SDA']) {
    const wires = connected();
    if (port === 'tof.VCC') delete wires[port];
    else wires[port] = port.endsWith('SCL') ? 'PB9' : 'PB8';
    const result = simulateHardware({ wires, stimulus: PRESETS.danger });
    assert.equal(result.ready.tof, false, port);
    assert.equal(result.decision.state, 'FAULT', port);
    assert.equal(result.outputs.red, true, port);
  }
});

test('microphone disconnection removes sound warning while keeping distance monitoring', () => {
  const wires = connected();
  delete wires['mic.OUT'];
  const result = simulateHardware({ wires, stimulus: PRESETS.impact });
  assert.equal(result.ready.mic, false);
  assert.equal(result.decision.state, 'DEGRADED');
  assert.equal(result.outputs.yellow, true);
  assert.equal(result.outputs.buzzer, '꺼짐');
});

test('fresh warnings and stale-camera emergency preserve decision priority', () => {
  assert.equal(simulateHardware({ stimulus: PRESETS.approach }).decision.state, 'WARNING');
  assert.equal(simulateHardware({ stimulus: PRESETS.impact }).decision.state, 'WARNING');
  assert.equal(simulateHardware({ stimulus: PRESETS.heat }).decision.state, 'WARNING');
  assert.equal(simulateHardware({ stimulus: PRESETS.stale }).decision.state, 'DEGRADED');
  const danger = simulateHardware({ stimulus: PRESETS.staleDanger });
  assert.equal(danger.decision.state, 'DANGER');
  assert.equal(danger.outputs.buzzer, '연속');
});

test('miswired camera TX is marked wrong and does not provide a valid packet', () => {
  const wires = connected();
  wires['camera.TX'] = 'PA3';
  assert.equal(connectionState(wires).ports['camera.TX'].status, 'wrong');
  const result = simulateHardware({ wires, stimulus: PRESETS.normal });
  assert.equal(result.ready.camera, false);
  assert.equal(result.decision.state, 'DEGRADED');
});
