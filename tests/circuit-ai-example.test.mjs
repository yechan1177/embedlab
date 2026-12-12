import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {H743_PROFILE,F446_PROFILE} from '../board-profiles.mjs';
import {inspectExample,readyExample} from '../circuit-ai-example.mjs';
import {benchSensors} from '../circuit-modules.mjs';
import {compileCircuit} from '../circuit-sketch.mjs';
import {PRESETS} from '../hardware-lab-model.mjs';

for(const profile of [H743_PROFILE,F446_PROFILE]) {
  test(profile.name+' compiles and wires the distance example without unused modules',()=>{
    const code=readyExample('tof',profile);
    const {project}=inspectExample(code,profile,PRESETS.normal);
    assert.deepEqual(project.modules,['tof']);
    assert.equal(project.parts.filter(part=>part.kind==='led').length,1);
    assert.equal(project.wires.length,7);
    assert.equal(benchSensors(project,PRESETS.danger).data.ready.tof,true);
    assert.equal(compileCircuit(code,project,PRESETS.danger).completed,true);
  });
}
test('automatic layout rejects an output assigned to a sensor bus',()=>{
  const code='void setup(){pinMode(PB8, OUTPUT);} void loop(){float d=hw.distance(0x29); digitalWrite(PB8, d < 100); delay(100);}';
  assert.throws(()=>inspectExample(code,H743_PROFILE,PRESETS.normal),/센서 신호에 쓰는 핀/);
});
test('automatic layout keeps camera and its CSI bridge together and places the tagged buzzer',()=>{
  const code=readyExample('sensor',H743_PROFILE);
  const {project}=inspectExample(code,H743_PROFILE,PRESETS.normal);
  assert.deepEqual(project.modules,['tof','mic','env','camera','pi','buzzer']);
  assert.equal(project.wires.length,23);
  assert.deepEqual(project.parts.filter(part=>part.kind==='led').map(part=>part.color),['green','yellow','red']);
});
