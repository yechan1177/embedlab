import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject, GROUND, resistance, simulateCircuit, SUPPLY, voltage} from '../circuit-engine.mjs';
import {footprint} from '../breadboard.mjs';

test('terminal strips are isolated across the gap and between columns',()=>{
  const project=createProject('blank');
  project.power=false;
  assert.equal(resistance(project,'bb.a10','bb.e10'),0);
  assert.equal(resistance(project,'bb.f10','bb.j10'),0);
  assert.equal(resistance(project,'bb.e10','bb.f10'),Infinity);
  assert.equal(resistance(project,'bb.a10','bb.a11'),Infinity);
});

test('rails need a jumper and remain separate from other rails and strips',()=>{
  const project=createProject('blank');
  project.wires.push({a:SUPPLY,b:'bb.tp1'});
  const [frame]=simulateCircuit(project).frames;
  assert.ok(Math.abs(voltage(frame,'bb.tp25',GROUND)-3.3)<1e-8);
  assert.equal(voltage(frame,'bb.tn1',GROUND),null);
  assert.equal(voltage(frame,'bb.bp1',GROUND),null);
  assert.equal(voltage(frame,'bb.a1',GROUND),null);
  project.wires.push({a:'bb.tp25',b:GROUND});
  assert.equal(simulateCircuit(project).fault,'supply-short');
});

test('mounted component leads close the circuit, and removing a lead opens it',()=>{
  const project=createProject('breadboard');
  const closed=simulateCircuit(project);
  assert.ok(closed.led.D1>.003);
  assert.ok(Math.abs(voltage(closed.frames[0],'bb.b12','bb.e13')-1.949)<.001);
  delete project.parts.find(part=>part.id==='D1').holes;
  assert.equal(simulateCircuit(project).led.D1,0);
  assert.deepEqual(footprint('resistor','bb.e9'),['bb.e9','bb.e12']);
  assert.equal(footprint('resistor','bb.a28'),null);
  assert.equal(footprint('led','bb.tp1'),null);
});
