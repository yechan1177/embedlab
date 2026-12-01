import {executeProject,tokenizer} from './circuit-interpreter.mjs';
import {electricalNode,GROUND,pinMode,REF_VOLTAGE,setPinMode,simulateCircuit,voltage} from './circuit-engine.mjs?v=32';
import {benchSensors} from './circuit-modules.mjs?v=32';
import {extraSensors,missingSensorValue,sensorAddress} from './sensor-catalog.mjs';
import {inputCandidates} from './circuit-sensor-routes.mjs';

const types=new Set(['int','float','double','bool','long','byte','String','uint8_t','uint16_t','uint32_t','int32_t']);

export function translateSketch(source) {
  let code=source.replace(/^\s*#include[ \t]*<Arduino\.h>[ \t]*(?=\r?$)/gm,line=>line.replace(/[^\r\n]/g,' '));
  code=code.replace(/^([ \t]*)#define[ \t]+([A-Za-z_]\w*)[ \t]+([A-Za-z_]\w*|\d+)[ \t]*(?=\r?$)/gm,'$1const $2 = $3;');
  const tokens=[...tokenizer(code,{ecmaVersion:2020,locations:true})];
  const replacements=[];
  for(const [index,token] of tokens.entries()) {
    const next=tokens[index+1];
    if(token.value==='void'&&['setup','loop'].includes(next?.value)&&tokens[index+2]?.type.label==='(')
      replacements.push([token.start,token.end,'function']);
    if(types.has(token.value)&&next?.type.label==='name'&&['=',';',','].includes(tokens[index+2]?.type.label))
      replacements.push([token.start,token.end,tokens[index-1]?.type.label==='const'?'':'let']);
  }
  for(const [start,end,text] of replacements.reverse())code=code.slice(0,start)+text+code.slice(end);
  return code;
}

function pinsFor(project) {
  const aliases=new Map();
  const remember=(label,id)=>{
    if(!label)return;
    if(!aliases.has(label))aliases.set(label,new Set());
    aliases.get(label).add(id);
  };
  for(const pin of Object.values(project.profile.pins)) {
    if(!pinMode(project,pin.id))continue;
    remember(pin.id,pin.id);
    remember(pin.net,pin.id);
    remember(pin.name,pin.id);
    remember(pin.net.replace(/^(P[A-Z])(\d+)$/,'$1_$2'),pin.id);
    if(/^D\d+$/.test(pin.name))remember(pin.name.slice(1),pin.id);
  }
  return aliases;
}

export function compileCircuit(source,project,stimulus,resume) {
  const working={...project,gpio:{...project.gpio},analogSignals:{}};
  let code;
  try {
    if(source.length>50000)throw Error('코드는 50,000자 이하로 작성하세요.');
    code=translateSketch(source);
  } catch(error) {
    return {completed:false,trace:[],diagnostics:[{line:error.loc?.line??1,title:'코드를 읽을 수 없습니다',message:error.message,severity:'error'}]};
  }
  const aliases=pinsFor(working);
  const identifiers=Object.fromEntries([...aliases.keys()].filter(alias=>/^[A-Za-z_]\w*$/.test(alias)).map(alias=>[alias,alias]));
  Object.assign(identifiers,{INPUT:'input',OUTPUT:'output',LOW:0,HIGH:1});
  const resolve=pin=>{
    if(!['string','number'].includes(typeof pin))throw Error('핀 이름 또는 번호를 입력하세요.');
    const ids=[...aliases.get(String(pin).toUpperCase())??aliases.get(String(pin))??[]];
    const nets=new Set(ids.map(id=>electricalNode(id,project.profile)));
    if(nets.size!==1)throw Error(nets.size?'핀 이름이 겹칩니다. "CN7.2"처럼 헤더 번호를 사용하세요.':
      String(pin)+'은(는) 선택한 보드에서 코드로 제어할 수 있는 GPIO가 아닙니다.');
    return ids[0];
  };
  const {data,analogSignals,timedSignals,readings}=project.modules?.length ? benchSensors(working,stimulus) :
    {data:{input:{},ready:{}},analogSignals:{},timedSignals:{},readings:{}};
  working.analogSignals=analogSignals;
  working.timedSignals=timedSignals;
  const profile=project.profile;
  const directions=new Set(resume?.directions??[]);
  const outputs=new Set();
  const sensorPins={};
  const set=(id,next)=>{
    if(!setPinMode(working,id,next))throw Error('이 핀의 동작 설정을 지원하지 않습니다.');
  };
  const read=pin=>{
    const frame=simulateCircuit(working).frames[0];
    const measured=voltage(frame,pin,GROUND,profile);
    if(measured==null)throw Error('입력 전압이 정해지지 않았습니다. 전원·접지와 연결을 확인하세요.');
    return measured;
  };
  const assertRole=(pin,role)=>{
    const id=resolve(pin);
    if(electricalNode(id,profile)!==electricalNode(profile.bindings[role],profile))
      throw Error('이 센서의 설계 핀은 '+profile.pins[profile.bindings[role]]?.net+'입니다.');
    return id;
  };
  const assertOutput=pin=>{
    const id=resolve(pin);
    if(!directions.has(electricalNode(id,profile)))throw Error('먼저 pinMode('+String(pin)+', OUTPUT)을 호출하세요.');
    return id;
  };
  const elapsed=resume?.elapsed??0;
  const api={
    pinMode([pin,mode]){
      const id=resolve(pin);
      const net=electricalNode(id,profile);
      if(mode==='output') {directions.add(net);outputs.add(id);set(id,'low');}
      else if(mode==='input') {directions.delete(net);set(id,'input');}
      else throw Error('핀 모드에 INPUT 또는 OUTPUT을 사용하세요.');
    },
    digitalWrite([pin,level]){
      if(![0,1,false,true].includes(level))throw Error('출력 값에 HIGH 또는 LOW를 사용하세요.');
      set(assertOutput(pin),level?'high':'low');
    },
    digitalRead([pin]){return Number(read(resolve(pin))>=REF_VOLTAGE*.7);},
    analogRead([pin]){
      const id=resolve(pin);
      const node=electricalNode(id,profile);
      if(!inputCandidates(profile,'adcInput').some(candidate=>electricalNode(candidate,profile)===node))
        throw Error('보드 프로필에 등록된 ADC 핀을 사용하세요.');
      if(data.ready.mic&&node===electricalNode(profile.bindings.adc,profile))return data.adcSamples[Math.floor(elapsed/16)%data.adcSamples.length];
      return Math.round(Math.max(0,Math.min(1,read(id)/REF_VOLTAGE))*4095);
    },
    analogWrite([pin,value]){
      const id=assertOutput(pin);
      if(!Number.isInteger(value)||value<0||value>255)throw Error('PWM 값은 0~255의 정수여야 합니다.');
      if(electricalNode(id,profile)!==electricalNode(profile.bindings.pwm,profile))
        throw Error('작업대에서 PWM 파형을 제공하는 지정 핀을 사용하세요.');
      working.duty=value*100/255;
      set(id,'pwm');
    },
    delay([ms],clock){clock.delay(ms);},
    millis(_,clock){return elapsed+clock.time;},
    'hw.distance'([address]){
      if(address!==0x29)throw Error('VL53L5CX의 I²C 주소 0x29를 사용하세요.');
      return data.input.tofOk?data.input.distanceCm:-1;
    },
    'hw.sound'([pin]){assertRole(pin,'adc');return data.input.micOk?data.input.soundIndex:-1;},
    'hw.temperature'([address]){
      if(address!==0x76)throw Error('BME688의 I²C 주소 0x76을 사용하세요.');
      return data.input.envOk?data.input.temperatureC:-1000;
    },
    'hw.visionFresh'([pin]){assertRole(pin,'uartRx');return data.decision?.visionFresh??false;},
    'hw.person'([pin]){assertRole(pin,'uartRx');return Boolean(data.decision?.visionFresh&&data.input.cameraPerson);},
  };
  for(const [id,sensor] of Object.entries(extraSensors)) {
    api['hw.'+sensor.method]=([argument])=>{
      const reading=readings[id];
      if(sensor.address!==undefined) {
        if(argument!==sensor.address)throw Error(sensor.name+' 주소 '+sensorAddress(sensor)+'를 사용하세요.');
      } else {
        const pin=resolve(argument);
        const role=sensor.signal.type==='digital'?'gpioInput':'adcInput';
        const node=electricalNode(pin,profile);
        if(!inputCandidates(profile,role).some(candidate=>electricalNode(candidate,profile)===node))
          throw Error(sensor.name+'에 추천된 입력 핀을 사용하세요.');
        (sensorPins[id]??=new Set()).add(pin);
        if(!reading?.valid||electricalNode(reading.pin,profile)!==node||pinMode(working,pin)!=='input')
          return missingSensorValue(sensor);
        if(sensor.signal.type==='analog')return Number(((read(pin)-sensor.signal.offset)/sensor.signal.scale).toFixed(1));
        return Number(read(pin)>=REF_VOLTAGE*.7);
      }
      return reading?.valid?reading.value:missingSensorValue(sensor);
    };
  }
  const result=executeProject({code},{
    sketch:true,api,identifiers,externalHardware:data,budget:1800,
    loopOnly:!!resume,variables:resume?.variables,constants:resume?.constants,
    snapshot:()=>({gpio:{...working.gpio},duty:working.duty}),
  });
  return {...result,directions:[...directions],outputs:[...outputs],sensorPins,elapsed:elapsed+Math.max(40,result.time)};
}
