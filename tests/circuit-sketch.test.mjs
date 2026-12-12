import test from 'node:test';
import assert from 'node:assert/strict';
import {F446_PROFILE,H743_PROFILE} from '../board-profiles.mjs';
import {createProject,GROUND,simulateCircuit,voltage} from '../circuit-engine.mjs?v=25';
import {benchSensors,buzzerActive,createSensorProject,newStimulus,sensorExample} from '../circuit-modules.mjs';
import {compileCircuit} from '../circuit-sketch.mjs';
import {footprint} from '../breadboard.mjs';

test('connector number, Arduino number and MCU names address the same GPIO',()=>{
  const project={...createProject('blank'),profile:F446_PROFILE};
  const code=`#include <Arduino.h>
    const int LED = 13;
    void setup() { pinMode(LED, OUTPUT); }
    void loop() { digitalWrite(PA_5, HIGH); delay(100); digitalWrite("CN5.6", LOW); }`;
  const result=compileCircuit(code,project,newStimulus());
  assert.equal(result.completed,true);
  assert.ok(result.trace.some(step=>step.gpio['gpio.PA5']==='high'));
  assert.equal(result.trace.at(-1).gpio['gpio.PA5'],'low');
  assert.equal(result.time,100);
  assert.equal(compileCircuit('digitalWrite(99, HIGH);',project,newStimulus()).diagnostics[0].line,1);
});

for(const profile of [H743_PROFILE,F446_PROFILE]) {
  test(profile.name+' runs GPIO outputs from sensor routes and retains the local alert',()=>{
    const {project}=createSensorProject(profile);
    const stimulus=newStimulus();
    const source=sensorExample(profile);
    function run(input,state,lit) {
      const execution=compileCircuit(source,project,input);
      assert.equal(execution.completed,true);
      assert.equal(execution.logs.at(-1),state);
      const working={...project,gpio:execution.trace.at(-1).gpio};
      const measured=simulateCircuit(working);
      assert.ok(measured.led[lit]>.001);
      assert.equal(buzzerActive(working,measured.frames[0]),state==='DANGER');
    }
    run(stimulus,'NORMAL','D1');
    const camera=project.wires.findIndex(({b})=>b==='module.pi.TX');
    project.wires.splice(camera,1);
    run(stimulus,'DEGRADED','D2');
    run({...stimulus,distanceCm:72},'DANGER','D3');
    const tof=project.wires.findIndex(({b})=>b==='module.tof.SCL');
    project.wires.splice(tof,1);
    run(stimulus,'FAULT','D3');
    project.wires.push({a:profile.bindings.scl,b:'bb.a22'},{a:'bb.e22',b:'module.tof.SCL'});
    assert.equal(benchSensors(project,stimulus).data.ready.tof,true);
  });
}

test('powered microphone provides measurable waveform and rotating a part changes the hole',()=>{
  const {project}=createSensorProject(H743_PROFILE);
  const hardware=benchSensors(project,{...newStimulus(),soundLevel:.75});
  project.analogSignals=hardware.analogSignals;
  const wave=simulateCircuit(project,{seconds:.001,points:61}).frames
    .map(frame=>voltage(frame,H743_PROFILE.bindings.adc,GROUND,H743_PROFILE));
  assert.ok(Math.max(...wave)-Math.min(...wave)>.8);
  assert.deepEqual(footprint('resistor','bb.a4',90),['bb.a4','bb.d4']);
  assert.equal(footprint('led','bb.e6',90),null);
});
