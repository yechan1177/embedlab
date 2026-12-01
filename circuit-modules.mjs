import {MODULES, EXPECTED_WIRES, DEFAULT_STIMULUS, simulateHardware} from './hardware-lab-model.mjs';
import {DEFAULT_BOARD_ID, getBoard} from './hardware-registry.mjs';
import {SIGNAL_ROLES} from './board-profiles.mjs';
import {createProject, pinMode, electricalNode, sameIdealNet, REF_VOLTAGE, GROUND, setPinMode, simulateCircuit, voltage} from './circuit-engine.mjs?v=32';

import {extraSensors} from './sensor-catalog.mjs';
import {applySensorPlan,modulePort,sampleExtraSensors,sensorPlan} from './circuit-sensor-routes.mjs';
export {modulePort};

const displayNames={tof:'VL53L5CX · 거리 센서',mic:'MAX9814 · 마이크',env:'BME688 · 환경 센서'};
const safetyModules={
  ...Object.fromEntries(['tof','mic','env'].map(id=>[id,{name:displayNames[id],ports:MODULES[id].ports}])),
  camera:{name:'Camera Module 3',ports:['CSI']},
  pi:{name:'Raspberry Pi 5',ports:['CSI','TX','GND']},
  buzzer:{name:'부저 구동 모듈',ports:['SIG','GND']},
};
export const benchModules=Object.freeze({...safetyModules,...Object.fromEntries(
  Object.entries(extraSensors).map(([id,sensor])=>[id,{...sensor,ports:Object.keys(sensor.roles)}])
)});
const destination=(port)=>'module.'+port.replace(/^camera\./,'pi.');
export const newStimulus=()=>({...DEFAULT_STIMULUS,extra:{}});

function visionFrame(person) {
  // Snapshot of the 115200 8N1 framing used by the Pi sender. Sequence 0.
  const payload=[0,0,0,0,Number(Boolean(person))];
  let crc=0;
  for(const value of payload) {
    crc^=value;
    for(let i=0;i<8;i++)crc=((crc<<1)^(crc&128?7:0))&255;
  }
  const bytes=[0xa5,...payload,crc];
  return [...Array(6).fill(1),...bytes.flatMap(byte=>[0,...Array.from({length:8},(_,bit)=>(byte>>bit)&1),1])]
    .map(bit=>bit*REF_VOLTAGE);
}

export function benchSensors(project,stimulus=DEFAULT_STIMULUS) {
  const powered=project.power;
  const present=new Set(project.modules??[]);
  const profile=project.profile;
  const same=sameIdealNet(project);
  const csi=present.has('camera')&&present.has('pi')&&same(modulePort('camera','CSI'),modulePort('pi','CSI'));
  const board=getBoard(DEFAULT_BOARD_ID);
  const pads=Object.values(profile.pins);
  const connections=Object.entries(EXPECTED_WIRES).map(([port,signal])=>{
    const unit=port.split('.')[0], id=destination(port);
    const presentUnit=unit==='camera'?present.has('pi'):present.has(unit);
    const target=profile.bindings[SIGNAL_ROLES[signal]];
    const expected=profile.pins[target]?.net;
    const actual=pads.filter(pad=>electricalNode(pad.id,profile)&&same(id,pad.id));
    const matches=presentUnit&&Boolean(expected)&&actual.length>0&&actual.every(pad=>pad.net===expected);
    const ready=powered&&matches&&(unit!=='camera'||csi);
    return {unit,id,expected:target,signal:expected,actual:actual[0]?.id??null,present:presentUnit,matches,ready,port};
  });
  const wires=Object.fromEntries(connections.filter(link=>link.ready).map(link=>[link.port,board.wires[link.port]]));
  const data=simulateHardware({boardId:board.id,wires,stimulus});
  const micPower=powered&&present.has('mic')&&connections.filter(link=>link.unit==='mic'&&!link.port.endsWith('.OUT')).every(link=>link.matches);
  const rawMic=micPower ? (data.ready.mic?data:simulateHardware({stimulus})).adcSamples : [];
  const analogSignals=rawMic.length?{[modulePort('mic','OUT')]:rawMic.map(count=>count*REF_VOLTAGE/4095)}:{};
  const extras=sampleExtraSensors(project,stimulus,same);
  const txActive=powered&&csi&&connections.find(link=>link.port==='camera.GND')?.matches;
  const timedSignals=txActive?{[modulePort('pi','TX')]:{samples:visionFrame(stimulus.person),rate:115200,idle:REF_VOLTAGE}}:{};
  return {data,connections:[...connections,...extras.connections],csi,
    analogSignals:{...analogSignals,...extras.analogSignals},timedSignals,readings:extras.readings};
}

export function buzzerActive(project,frame) {
  if(!project.power||!project.modules?.includes('buzzer'))return false;
  const same=sameIdealNet(project);
  if(!same(modulePort('buzzer','GND'),GROUND))return false;
  return voltage(frame,modulePort('buzzer','SIG'),GROUND,project.profile)>.1;
}

export function projectAlarmPins(profile) {
  const wanted=profile.name==='NUCLEO-F446RE'?['PB0','PB1','PB2']:['PB0','PE1','PB14'];
  const held=new Set(Object.values(profile.bindings).map(id=>profile.pins[id].net));
  const design=createProject('blank');
  design.profile=profile;
  const candidates=Object.values(profile.pins).filter(pad=>pinMode(design,pad.id)&&!held.has(pad.net));
  const pick=net=>{
    const available=candidates.filter(pad=>!held.has(pad.net));
    const pad=available.find(pad=>pad.net===net)??available[0];
    if(!pad)throw Error('경보 출력을 연결할 GPIO가 4개 필요합니다.');
    held.add(pad.net);
    return pad;
  };
  return [...wanted.map(pick),profile.pins[profile.bindings.pwm]??pick('')];
}

export function createBenchExample(profile,{modules=[],leds=[],buzzer,inputPins={}}={}) {
  const project=createProject('blank');
  project.profile=profile;
  project.modules=[...modules];
  if(profile.bindings.pwm)setPinMode(project,profile.bindings.pwm,'input');
  const add=(a,b)=>project.wires.push({a,b});
  for(const [port,signal] of Object.entries(EXPECTED_WIRES)) {
    const unit=port.split('.')[0];
    if(!modules.includes(unit==='camera'?'pi':unit))continue;
    const target=profile.bindings[SIGNAL_ROLES[signal]];
    if(!target)throw Error('선택한 보드에 '+signal+' 신호를 연결할 단자가 없습니다.');
    add(target,destination(port));
  }
  if(modules.includes('camera')&&modules.includes('pi'))add(modulePort('camera','CSI'),modulePort('pi','CSI'));
  if(buzzer) {
    add(buzzer.id,modulePort('buzzer','SIG'));
    add(profile.bindings.ground,modulePort('buzzer','GND'));
  }
  if(leds.length)add(profile.bindings.ground,'bb.bn1');
  for(const [index,{pad,color}] of leds.entries()) {
    const start=4+index*8;
    const forward=port=>'bb.'+port+(start+3);
    const returnHole='bb.a'+(start+4);
    project.parts.push(
      {id:'R'+(index+1),kind:'resistor',value:330,x:50,y:30,holes:['bb.e'+start,forward('e')]},
      {id:'D'+(index+1),kind:'led',value:1.9,x:76,y:45,holes:[forward('c'),'bb.c'+(start+4)],color},
    );
    add(pad.id,'bb.a'+start);
    add(returnHole,'bb.bn'+(index+5));
  }
  for(const id of modules.filter(id=>Object.hasOwn(extraSensors,id))) {
    const layout=applySensorPlan(project,sensorPlan(project,id,inputPins[id]));
    project.wires=layout.wires;
  }
  return project;
}

export function createSensorProject(profile) {
  const pins=projectAlarmPins(profile);
  const leds=['green','yellow','red'].map((color,index)=>({pad:pins[index],color}));
  const project=createBenchExample(profile,{modules:Object.keys(safetyModules),leds,buzzer:pins[3]});
  return {project,pins,scopePin:profile.bindings.adc};
}

export function formatPadCode(pad) {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(pad.net)?pad.net:JSON.stringify(pad.id);
}

export function gpioExample(profile) {
  const pad=profile.pins[profile.bindings.pwm??profile.bindings.adc];
  const pin=formatPadCode(pad);
  return `// ${pad.id} · ${pad.name} · ${pad.net}
void setup() {
  pinMode(${pin}, OUTPUT);
}
void loop() {
  digitalWrite(${pin}, HIGH);
  delay(500);
  digitalWrite(${pin}, LOW);
  delay(500);
}`;
}

export function sensorExample(profile,pins=projectAlarmPins(profile)) {
  const [green,yellow,red,buzzer]=pins.map(formatPadCode);
  const adc=formatPadCode(profile.pins[profile.bindings.adc]);
  const uart=formatPadCode(profile.pins[profile.bindings.uartRx]);
  const driveBuzzer=profile.bindings.pwm
    ? 'if (state == "WARNING" && millis() % 1000 < 500) analogWrite('+buzzer+', 128);\n  else digitalWrite('+buzzer+', state == "DANGER");'
    : 'digitalWrite('+buzzer+', state == "DANGER" || (state == "WARNING" && millis() % 1000 < 500));';
  return `// 작업자 안전 모니터링 · 회로 실습실 모의 API
void setup() {
  pinMode(${green}, OUTPUT);
  pinMode(${yellow}, OUTPUT);
  pinMode(${red}, OUTPUT);
  pinMode(${buzzer}, OUTPUT);
  Serial.begin(115200);
}
void loop() {
  float distance = hw.distance(0x29);
  float sound = hw.sound(${adc});
  float temperature = hw.temperature(0x76);
  bool fresh = hw.visionFresh(${uart});
  bool person = hw.person(${uart});
  String state = "NORMAL";
  if (distance < 0) state = "FAULT";
  else if (distance <= 100) state = "DANGER";
  else if (distance <= 250 || (fresh && person && distance <= 400) || sound >= 0.78 || temperature >= 38) state = "WARNING";
  else if (!fresh || sound < 0 || temperature == -1000) state = "DEGRADED";
  digitalWrite(${green}, state == "NORMAL");
  digitalWrite(${yellow}, state == "WARNING" || state == "DEGRADED");
  digitalWrite(${red}, state == "DANGER" || state == "FAULT");
  ${driveBuzzer}
  Serial.println(state);
  delay(100);
}`;
}
