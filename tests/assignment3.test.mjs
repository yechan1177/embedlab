import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, isVisionFresh} from '../model.mjs';
import {replay, replayCases} from '../assignment3-model.mjs';
import {simulateHardware, DEFAULT_STIMULUS} from '../hardware-lab-model.mjs';

test('the preserved baseline fails with negative age and the same input recovers', () => {
  const result = replay(replayCases[0]);
  assert.equal(result.original.state, 'WARNING');
  assert.equal(result.original.visionFresh, true);
  assert.equal(result.corrected.state, 'DEGRADED');
  assert.equal(result.corrected.visionFresh, false);
  assert.equal(result.corrected.distanceValid, true);
});

test('vision usability requires a finite age within both inclusive bounds', () => {
  for (const [age, usable] of [[-1,false],[0,true],[1500,true],[1501,false],[NaN,false],[Infinity,false],[-Infinity,false]]) {
    assert.equal(isVisionFresh(true, age), usable, `age=${age}`);
  }
  assert.equal(isVisionFresh(false, 0), false);
});

test('post-fix fixtures preserve valid warnings, local danger and ToF fault', () => {
  for (const spec of replayCases) assert.equal(replay(spec).pass, true, spec.key);
  assert.equal(evaluate({...replay(replayCases[0]).input, visionAgeMs:0}).state, 'WARNING');
});

test('hardware lab signal explanation agrees with fixed alarm decision', () => {
  const result = simulateHardware({stimulus:{...DEFAULT_STIMULUS, person:true, cameraAgeMs:-30}});
  assert.equal(result.decision.visionFresh, false);
  assert.equal(result.events.find(e=>e.key==='camera').code, '영상 결과 제외');
});
