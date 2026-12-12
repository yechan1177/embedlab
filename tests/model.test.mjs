import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, scenarios, LIMITS } from '../model.mjs';

const base = scenarios.normal.input;
test('normal readings remain normal', () => assert.equal(evaluate(base).state, 'NORMAL'));
test('critical distance triggers even when vision is unavailable', () => {
  const result = evaluate({ ...base, distanceCm: LIMITS.criticalCm, cameraOk: false, visionAgeMs: 5000 });
  assert.equal(result.state, 'DANGER');
  assert.equal(result.visionFresh, false);
});
test('invalid ToF takes fault precedence', () => assert.equal(evaluate({ ...base, tofOk: false, distanceCm: 50 }).state, 'FAULT'));
test('approach boundary triggers warning', () => assert.equal(evaluate({ ...base, distanceCm: LIMITS.watchCm }).state, 'WARNING'));
test('stale camera detection cannot create presence warning', () => assert.equal(evaluate({ ...base, distanceCm: 350, cameraPerson: true, visionAgeMs: 5000 }).state, 'DEGRADED'));
test('sound and temperature anomalies are independent warning inputs', () => {
  assert.equal(evaluate({ ...base, soundIndex: LIMITS.soundIndex }).state, 'WARNING');
  assert.equal(evaluate({ ...base, temperatureC: LIMITS.temperatureC }).state, 'WARNING');
});
