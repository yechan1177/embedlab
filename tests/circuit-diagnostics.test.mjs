import {test} from 'node:test';
import assert from 'node:assert/strict';
import {H743_PROFILE} from '../board-profiles.mjs';
import {benchSensors,createSensorProject,newStimulus,sensorExample} from '../circuit-modules.mjs';
import {compileCircuit} from '../circuit-sketch.mjs';
import {measureDiagnostics,waveformBrief} from '../circuit-diagnostics.mjs';

function measure(project) {
  const stimuli=newStimulus();
  const observed=compileCircuit(sensorExample(project.profile),project,stimuli);
  return measureDiagnostics(project,benchSensors(project,stimuli),observed,pin=>pin);
}

test('UART scope follows one lead from the wrong physical pin back to RX at the same sensor input',()=>{
  const {project}=createSensorProject(H743_PROFILE);
  const lead=project.wires.find(({a,b})=>[a,b].includes('module.pi.TX'));
  const boardEnd=lead.a==='module.pi.TX'?'b':'a';
  lead[boardEnd]='CN9.6';
  const fault=measure(project);
  assert.equal(fault.logs.at(-1),'DEGRADED');
  assert.equal(fault.power.toFixed(3),'3.300');
  assert.equal(fault.continuity,Infinity);
  assert.equal(fault.otherContinuity,0);
  assert.ok(fault.uart.channels[0].edges>0);
  assert.equal(fault.uart.channels[1].max,null);
  assert.match(waveformBrief(fault),/수신 핀에는 파형이 없습니다/);
  assert.ok(fault.adc.channels[0].max>fault.adc.channels[0].min);
  lead[boardEnd]=H743_PROFILE.bindings.uartRx;
  const fixed=measure(project);
  assert.equal(fixed.logs.at(-1),'NORMAL');
  assert.equal(fixed.continuity,0);
  assert.deepEqual(fixed.uart.channels[0].data,fixed.uart.channels[1].data);
  assert.match(waveformBrief(fixed),/같은 파형/);
});

test('a disconnected CSI link lacks transmit activity even when the UART wire passes continuity',()=>{
  const {project}=createSensorProject(H743_PROFILE);
  project.wires=project.wires.filter(({a,b})=>![a,b].includes('module.camera.CSI'));
  const measured=measure(project);
  assert.equal(measured.continuity,0);
  assert.equal(measured.uart.channels[0].edges,0);
  assert.equal(measured.logs.at(-1),'DEGRADED');
});
