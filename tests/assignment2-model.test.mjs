import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrace, CASES, ROUTES, makeAdcSamples, decodeMic, makeTofFrame } from '../assignment2-model.mjs';

const expected = {
  normal: 'NORMAL', approach: 'WARNING', danger: 'DANGER', impact: 'WARNING',
  heat: 'WARNING', camera_stale: 'DEGRADED', stale_danger: 'DANGER',
  tof_fault: 'FAULT', env_fault: 'DEGRADED',
};

test('all assignment 2 situations keep input and output aligned', () => {
  assert.deepEqual(Object.keys(CASES), Object.keys(expected));
  for (const [key, state] of Object.entries(expected)) {
    const trace = buildTrace(key);
    assert.equal(trace.decision.state, state, key);
    assert.equal(trace.outputs.red, ['DANGER', 'FAULT'].includes(state), key);
    assert.equal(trace.outputs.green, state === 'NORMAL', key);
    assert.equal(trace.outputs.yellow, ['WARNING', 'DEGRADED'].includes(state), key);
  }
});

test('ToF frame uses 64 zones and status controls validity', () => {
  assert.equal(makeTofFrame(185).length, 64);
  assert.equal(Math.min(...makeTofFrame(185).filter(z => z.status === 5).map(z => z.mm)), 1850);
  assert.equal(buildTrace('tof_fault').input.tofOk, false);
  assert.ok(Number.isNaN(buildTrace('tof_fault').input.distanceCm));
});

test('analog ADC waveform is converted back to a non-dBA feature', () => {
  const low = decodeMic(makeAdcSamples(0.22));
  const high = decodeMic(makeAdcSamples(0.91));
  assert.ok(low.soundIndex < 0.78);
  assert.ok(high.soundIndex >= 0.78);
  assert.ok(makeAdcSamples(0.91).every(code => code >= 0 && code <= 4095));
});

test('stale camera cannot suppress local distance danger', () => {
  const trace = buildTrace('stale_danger');
  assert.equal(trace.decision.visionFresh, false);
  assert.equal(trace.decision.state, 'DANGER');
});

test('route specification covers each displayed sensor', () => {
  assert.deepEqual(Object.keys(ROUTES), ['tof', 'mic', 'env', 'camera']);
  assert.ok(ROUTES.tof.path.some(x => x.includes('PB8')));
  assert.ok(ROUTES.mic.path.some(x => x.includes('PA3')));
  assert.ok(ROUTES.camera.path.some(x => x.includes('PD6')));
});
