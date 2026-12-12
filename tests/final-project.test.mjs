import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectScenarios,runFinalScenario} from '../final-project-model.mjs';
const {instance}=await WebAssembly.instantiate(await readFile(new URL('../board-decision.wasm',import.meta.url)));
const run=id=>runFinalScenario(id,instance.exports.board_decision);
for(const [id,spec] of Object.entries(projectScenarios)){
  test('final project '+id,()=>{
    const result=run(id);
    assert.equal(result.frames.length,61);
    assert.equal(result.frames.at(-1).decision,spec.expected);
    assert.equal(result.firstTargetAt,spec.expectedAt);
    assert.equal(result.pass,true);
    if(id==='normal') assert.equal(result.transitions.length,1);
  });
}
test('distance alarm overrides expired vision and retains its outputs',()=>{
  const result=run('combined');
  const alert=result.frames.find(frame=>frame.time===2100);
  assert.deepEqual([alert.valid.vision,alert.decision,alert.led,alert.buzzer],[false,'DANGER','red','continuous']);
  assert.ok(result.frames.filter(frame=>frame.time>=2100).every(frame=>frame.decision==='DANGER'));
});
test('range remains usable at exactly 350 ms and fails at the next tick',()=>{
  const result=run('range');
  assert.equal(result.frames.find(frame=>frame.time===950).valid.range,true);
  assert.equal(result.frames.find(frame=>frame.time===1000).decision,'FAULT');
});
