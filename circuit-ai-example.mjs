import {tokenizer} from './circuit-interpreter.mjs';
import {compileCircuit,translateSketch} from './circuit-sketch.mjs?v=29';
import {electricalNode} from './circuit-engine.mjs?v=25';
import {benchModules,createBenchExample,formatPadCode,gpioExample,projectAlarmPins,sensorExample} from './circuit-modules.mjs?v=29';
import {PRESETS} from './hardware-lab-model.mjs';

export function readyExample(kind,profile) {
  if(kind==='gpio')return gpioExample(profile);
  if(kind==='sensor') {
    const pins=projectAlarmPins(profile);
    return '// BUZZER: '+pins[3].id+'\n'+sensorExample(profile,pins);
  }
  const output=formatPadCode(profile.pins[profile.bindings.pwm??profile.bindings.uartRx??profile.bindings.adc]);
  return `// 거리 센서로 LED 켜기
void setup() {
  pinMode(${output}, OUTPUT);
}
void loop() {
  float distance = hw.distance(0x29);
  digitalWrite(${output}, distance > 0 && distance <= 100);
  Serial.println(distance);
  delay(100);
}`;
}

export function inspectExample(code,profile,stimulus) {
  const tokens=[...tokenizer(translateSketch(code),{ecmaVersion:2020})];
  const names=tokens.map(token=>token.type.label==='name'?token.value:token.type.label);
  const methods=new Set(names.flatMap((token,index)=>token==='hw'&&names[index+1]==='.'&&names[index+3]==='('?names[index+2]:[]));
  const modules=[];
  if(methods.has('distance'))modules.push('tof');
  if(methods.has('sound')||names.includes('analogRead'))modules.push('mic');
  if(methods.has('temperature'))modules.push('env');
  if(methods.has('visionFresh')||methods.has('person'))modules.push('camera','pi');
  const base=createBenchExample(profile,{modules});
  const outputPads=new Map();
  const cases=[stimulus,PRESETS.normal,PRESETS.danger,PRESETS.stale,PRESETS.impact,PRESETS.heat];
  function verify(result) {
    if(result.completed&&result.trace.length)return;
    const error=result.diagnostics?.[0];
    throw Error(error?error.line+'행 · '+error.message:'실행할 수 있는 코드가 없습니다.');
  }
  for(const input of cases) {
    const result=compileCircuit(code,base,input);
    verify(result);
    for(const id of result.outputs)outputPads.set(electricalNode(id,profile),profile.pins[id]);
  }
  const tagged=code.match(/^\s*\/\/\s*BUZZER\s*:\s*"?([\w.]+)"?\s*$/im)?.[1].toUpperCase();
  const buzzer=tagged?[...outputPads.values()].find(pad=>[pad.net,pad.id,pad.name].includes(tagged)):null;
  if(tagged&&!buzzer)throw Error('부저로 지정한 '+tagged+' 핀을 코드에서 OUTPUT으로 설정하세요.');
  if(buzzer)modules.push('buzzer');
  const pads=[...outputPads.values()].filter(pad=>pad!==buzzer);
  if(pads.length>3)throw Error('자동 배치는 LED 출력 3개와 부저 1개까지 지원합니다.');
  const assignedColors=pads.length===1?['red']:pads.length===2?['green','red']:['green','yellow','red'];
  const leds=pads.map((pad,index)=>({pad,color:assignedColors[index]}));
  const reserved=new Set(base.wires.map(({a})=>electricalNode(a,profile)).filter(Boolean));
  if([...outputPads.keys()].some(net=>reserved.has(net)))throw Error('센서 신호에 쓰는 핀을 LED·부저 출력으로도 지정했습니다. 코드에서 다른 출력 핀을 사용하세요.');
  if(!modules.length&&!leds.length)throw Error('코드에서 배치할 센서나 출력 핀을 찾지 못했습니다. 코드만 넣을 수 있습니다.');
  const project=createBenchExample(profile,{modules,leds,buzzer});
  for(const input of cases)verify(compileCircuit(code,project,input));
  const colorName={green:'초록',yellow:'노랑',red:'빨강'};
  const connections=leds.map(({pad,color})=>colorName[color]+' LED → '+pad.net);
  if(buzzer)connections.push('부저 → '+buzzer.net);
  return {project,summary:[...modules.filter(id=>id!=='buzzer').map(id=>benchModules[id].name),...connections]};
}
