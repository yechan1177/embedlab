import test from 'node:test';
import assert from 'node:assert/strict';
import {createProject,simulateCircuit,voltage,resistance,SUPPLY,GROUND,PWM,setPinMode,pinMode} from '../circuit-engine.mjs';

import {F446_PROFILE,parseBoardProfile} from '../board-profiles.mjs';

const close=(actual,expected,tolerance=1e-4)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} ≈ ${expected}`);
const connect=(project,a,b)=>project.wires.push({a,b});

test('closing the original LED loop gives the expected KCL solution',()=>{
  const project=createProject();
  const open=simulateCircuit(project);
  assert.ok(open.led.D1<1e-7);
  assert.equal(voltage(open.frames[0],'D1.b',GROUND),null);
  connect(project,'D1.b',GROUND);
  const result=simulateCircuit(project);
  close(result.led.D1,(3.3-1.9)/(330+12+1));
  close(voltage(result.frames[0],'D1.a','D1.b'),1.9+12*result.led.D1);
  close(voltage(result.frames[0],'D1.b','D1.a'),-(1.9+12*result.led.D1));
});

test('reversed LED blocks current',()=>{
  const project=createProject();
  project.wires[1].b='D1.b';
  connect(project,'D1.a',GROUND);
  assert.equal(simulateCircuit(project).led.D1,0);
});

test('connected terminals share potential, disconnected inputs float',()=>{
  const project=createProject('blank');
  connect(project,'board.adc',SUPPLY);
  const {frames:[frame]}=simulateCircuit(project);
  close(voltage(frame,'board.adc',GROUND),3.3);
  assert.equal(voltage(frame,'board.adc',SUPPLY),0);
  assert.equal(voltage(simulateCircuit(createProject('blank')).frames[0],'board.adc',GROUND),null);
});

test('short protection detects transitive power connections',()=>{
  const project=createProject('blank');
  connect(project,SUPPLY,'board.adc');connect(project,'board.adc',GROUND);
  assert.equal(simulateCircuit(project).fault,'supply-short');
  project.power=false;
  assert.equal(simulateCircuit(project).fault,null);
  assert.equal(resistance(project,SUPPLY,GROUND),0);
});

test('a driven output tied directly to ground trips the modeled protection',()=>{
  const project=createProject('blank');
  connect(project,PWM,GROUND);
  assert.equal(simulateCircuit(project).fault,'output-short');
});

test('two resistors in parallel measure their equivalent resistance with power off',()=>{
  const project=createProject('blank');
  project.parts=[{id:'R1',kind:'resistor',value:220},{id:'R2',kind:'resistor',value:330}];
  connect(project,'R1.a','R2.a');connect(project,'R1.b','R2.b');
  assert.equal(resistance(project,'R1.a','R1.b'),'live');
  project.power=false;
  close(resistance(project,'R1.a','R1.b'),132);
  assert.equal(resistance(project,'R1.a',GROUND),Infinity);
});

test('series ammeter bridges a break and measures the resulting LED current',()=>{
  const project=createProject();
  const result=simulateCircuit(project,{ammeter:['D1.b',GROUND]});
  const expected=(3.3-1.9)/(330+12+1+.25);
  close(result.currents[0],expected);
  close(result.led.D1,expected);
  close(simulateCircuit(project,{ammeter:[GROUND,'D1.b']}).currents[0],-expected);
});

test('scope follows source duty and two separate node voltages',()=>{
  const project=createProject('pwm');
  project.duty=25;
  const trace=simulateCircuit(project,{seconds:.002}).frames;
  const readings=trace.slice(0,-1).map(frame=>voltage(frame,PWM,GROUND));
  const high=readings.filter(level=>level>2);
  assert.equal(high.length,80);
  assert.ok(trace[10][PWM]>trace[10]['D1.a']);
  close(voltage(trace[55],PWM,GROUND),0);
});

test('physical pads on the same net share readings while unconnected GPIO floats',()=>{
  const project=createProject('blank');
  connect(project,'CN8.7','CN7.2');
  const {frames:[frame]}=simulateCircuit(project);
  close(voltage(frame,'CN12.3','CN11.8'),3.3);
  close(voltage(frame,'CN8.7','CN11.16'),0);
  assert.equal(voltage(frame,'CN7.4','CN8.11'),null);
  assert.equal(voltage(frame,'CN8.1','CN8.11'),null);
  assert.equal(voltage(frame,'CN11.69','CN8.11'),null);
  project.power=false;
  assert.equal(resistance(project,'CN9.1','CN12.37'),0);
  assert.equal(resistance(project,'CN7.10','CN8.11'),Infinity);
});

test('grounding a PWM alias trips the same protection as its Zio pad',()=>{
  const project=createProject('blank');
  connect(project,'CN12.56','CN11.8');
  assert.equal(simulateCircuit(project).fault,'output-short');
});

test('F446 uses its own power, ground, ADC and PWM pins and Morpho aliases',()=>{
  const project=createProject('blank');
  project.profile=F446_PROFILE;
  connect(project,'CN6.4','CN8.1');
  connect(project,'CN10.25','CN5.1');
  const result=simulateCircuit(project,{seconds:.002});
  close(voltage(result.frames[0],'CN7.28','CN7.8',project.profile),3.3);
  close(voltage(result.frames[0],'CN9.7','CN6.6',project.profile),3.3);
  close(voltage(result.frames[80],'CN5.1','CN7.8',project.profile),0);
  assert.equal(voltage(result.frames[0],'CN10.18','CN6.6',project.profile),null);
});
test('imported board roles bind the model even with vendor-specific net names',()=>{
  const profile=parseBoardProfile({version:1,name:'Example',source:'https://example.org/board',
    pins:['V3','G0','CLOCK','DATA','AIN','RX','OUT'].map((net,index)=>({header:'J1',number:index+1,name:net,net})),
    bindings:{power:'J1.1',ground:'J1.2',scl:'J1.3',sda:'J1.4',adc:'J1.5',uartRx:'J1.6',pwm:'J1.7'}});
  const project=createProject('blank');project.profile=profile;
  connect(project,'J1.3','J1.4');
  assert.equal(voltage(simulateCircuit(project).frames[0],'J1.3','J1.2',profile),null);
  connect(project,'J1.1','J1.4');
  close(voltage(simulateCircuit(project).frames[0],'J1.3','J1.2',profile),3.3);
  project.power=false;
  assert.equal(resistance(project,'J1.3','J1.4'),0);
});
test('ordinary GPIO drives aliases, LED loads and floating input modes',()=>{
  const project=createProject('led');
  project.wires[0].a='CN7.1';
  connect(project,'D1.b','CN8.11');
  assert.equal(pinMode(project,'CN7.1'),'input');
  assert.equal(voltage(simulateCircuit(project).frames[0],'CN12.4',GROUND),null);
  assert.ok(setPinMode(project,'CN12.4','high'));
  assert.equal(pinMode(project,'CN7.1'),'high');
  const result=simulateCircuit(project);
  close(result.led.D1,(3.3-1.9)/(330+12+40));
  assert.ok(setPinMode(project,'CN7.1','low'));
  close(voltage(simulateCircuit(project).frames[0],'CN12.4',GROUND),0);
  assert.equal(setPinMode(project,'CN8.1','high'),false);
  assert.equal(setPinMode(project,'CN7.1','pwm'),false);
});

test('unloaded GPIO and direct GPIO jumper voltages are measurable without a load',()=>{
  const project=createProject('blank');
  project.profile=F446_PROFILE;
  const read=(pin)=>voltage(simulateCircuit(project).frames[0],pin,'CN6.6',F446_PROFILE);
  assert.ok(setPinMode(project,'CN5.10','high'));
  close(read('CN10.3'),3.3);
  connect(project,'CN10.3','CN5.9');
  close(read('CN10.5'),3.3);
  assert.ok(setPinMode(project,'CN10.5','low'));
  assert.equal(simulateCircuit(project).fault,'gpio-conflict');
  project.wires.length=0;
  connect(project,'CN5.10','CN6.6');
  assert.equal(simulateCircuit(project).fault,'output-short');
});

test('both onboard 5 V rail headers are active and remain distinct from 3.3 V',()=>{
  for(const [profile,a,b,ground,supply] of [
    [undefined,'CN8.9','CN11.18','CN8.11','CN8.7'],
    [F446_PROFILE,'CN6.5','CN7.18','CN6.6','CN6.4'],
  ]){
    const project=createProject('blank');
    project.profile=profile;
    close(voltage(simulateCircuit(project).frames[0],a,ground,profile),5);
    close(voltage(simulateCircuit(project).frames[0],a,b,profile),0);
    assert.equal(setPinMode(project,a,'high'),false);
    connect(project,b,supply);
    assert.equal(simulateCircuit(project).fault,'supply-short');
  }
});

test('RC scope captures charging, discharging, and slower response at higher capacitance',()=>{
  const project=createProject('rc');
  const {frames}=simulateCircuit(project,{seconds:.002});
  const first=frames[0]['C1.a'];
  const charge=frames[79]['C1.a'];
  const discharge=frames[159]['C1.a'];
  assert.ok(first<.02 && charge>1.15 && charge<1.35 && discharge<charge);
  assert.ok(discharge>.45);
  project.parts[1].value=4;
  const slower=simulateCircuit(project,{seconds:.002}).frames[79]['C1.a'];
  assert.ok(slower<charge/2);
});
