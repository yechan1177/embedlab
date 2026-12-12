import assert from 'node:assert/strict';
import {test} from 'node:test';
import {H743_PROFILE,F446_PROFILE,parseBoardProfile} from '../board-profiles.mjs';
import {compileCircuit} from '../circuit-sketch.mjs';
import {benchSensors,createBenchExample,createSensorProject,newStimulus} from '../circuit-modules.mjs';
import {electricalNode,simulateCircuit,voltage,GROUND} from '../circuit-engine.mjs';
import {inspectExample,readyExample} from '../circuit-ai-example.mjs';
import {applySensorPlan,sensorPlan} from '../circuit-sensor-routes.mjs';
import {extraSensors,sensorCombinations} from '../sensor-catalog.mjs';

for(const profile of [H743_PROFILE,F446_PROFILE]) {
  test(profile.name+' runs the expanded sensor examples and an open lead invalidates the reading',()=>{
    for(const [id,sensor] of Object.entries(extraSensors)) {
      const stimulus=newStimulus();
      stimulus.extra[id]=sensor.cases.at(-1)[1];
      const sketch=readyExample(id,profile);
      const {project}=inspectExample(sketch,profile,stimulus);
      assert.equal(benchSensors(project,stimulus).readings[id].valid,true,id);
      assert.deepEqual(compileCircuit(sketch,project,stimulus).logs,[String(stimulus.extra[id])],id);
      project.wires=project.wires.filter(({a})=>a!=='module.'+id+'.GND');
      assert.deepEqual(compileCircuit(sketch,project,stimulus).logs,[id==='touch'?'-1':'-1000'],id);
    }
    for(const [id,recipe] of Object.entries(sensorCombinations)) {
      const sketch=readyExample(id,profile);
      const {project}=inspectExample(sketch,profile,newStimulus());
      assert.deepEqual(new Set(project.modules),new Set(recipe.sensors),id);
      assert.equal(compileCircuit(sketch,project,newStimulus()).logs.length,2,id);
    }
  });
}

test('the analog temperature sensor coexists with the microphone and produces a measurable voltage',()=>{
  const profile=H743_PROFILE;
  const project=createSensorProject(profile).project;
  const before=project.wires.length;
  const plan=sensorPlan(project,'analogtemp');
  assert.equal(plan.routes.find(x=>x.from.endsWith('.VOUT')).to,'CN9.3');
  Object.assign(project,applySensorPlan(project,plan));
  assert.equal(project.wires.length,before+3);
  const stimulus=newStimulus();
  stimulus.extra.analogtemp=52;
  const sense=benchSensors(project,stimulus);
  project.analogSignals=sense.analogSignals;
  const frame=simulateCircuit(project).frames[0];
  assert(Math.abs(voltage(frame,'CN9.3',GROUND,profile)-1.02)<.000001);
  assert(sense.data.ready.mic);
});

test('a pasted sketch uses its named eligible input instead of replacing it with the default pin',()=>{
  const profile=F446_PROFILE;
  const sketch=readyExample('analogtemp',profile).replace('hw.analogTemperature(PA1)','hw.analogTemperature(PA4)');
  const {project}=inspectExample(sketch,profile,newStimulus());
  assert(project.wires.some(({a,b})=>a==='module.analogtemp.VOUT'&&electricalNode(b,profile)===electricalNode('CN8.3',profile)));
  assert.deepEqual(compileCircuit(sketch,project,newStimulus()).logs,['25']);
});

test('wrong routes are preserved for inspection instead of being overwritten',()=>{
  const project=createBenchExample(H743_PROFILE,{modules:[]});
  project.modules.push('lux');
  project.wires.push({a:'module.lux.SCL',b:H743_PROFILE.bindings.sda});
  const plan=sensorPlan(project,'lux');
  assert.equal(plan.routes.find(item=>item.from==='module.lux.SCL').status,'conflict');
  assert.throws(()=>applySensorPlan(project,plan),/기존 연결/);
  assert.equal(project.wires.length,1);
});

test('a custom board opts into ADC and GPIO input pins with its own names',()=>{
  const names=['3V3','GND','SCL1','SDA1','AD0','RX1','AD1','IO7','IO8','IO9','IO10','IO11'];
  const definitions={
    version:1,name:'Fixture',source:'https://example.org/pinmap',
    pins:names.map((net,i)=>({header:'J1',number:i+1,name:net,net})),
    bindings:{power:'J1.1',ground:'J1.2',scl:'J1.3',sda:'J1.4',adc:'J1.5',uartRx:'J1.6'},
    adcInputs:['J1.7'],gpioInputs:['J1.8'],
  };
  const profile=parseBoardProfile(definitions);
  const project=createBenchExample(profile,{modules:['analogtemp','touch']});
  const readings=benchSensors(project,newStimulus()).readings;
  assert.equal(readings.analogtemp.pin,'J1.7');
  assert.equal(readings.touch.pin,'J1.8');
  assert(readings.analogtemp.valid&&readings.touch.valid);
  assert.throws(()=>parseBoardProfile({...definitions,adcInputs:['J1.3']}),/adcInputs/);
});
