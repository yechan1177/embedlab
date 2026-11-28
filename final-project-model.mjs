import {makeTofFrame, makeAdcSamples, decodeMic} from './assignment2-model.mjs';

const states=['NORMAL','WARNING','DANGER','DEGRADED','FAULT'];
const PERIOD={range:100,sound:32,environment:1000,vision:200,decision:50};
const MAX_AGE={range:350,sound:250,environment:2500,vision:1500};
export const projectScenarios={
  normal:{label:'모든 센서 정상',event:null,expected:'NORMAL',expectedAt:null},
  near:{label:'사람이 가까이 접근',event:620,near:620,expected:'DANGER',expectedAt:700},
  vision:{label:'영상 입력 끊김',event:600,loseVision:600,person:true,expected:'DEGRADED',expectedAt:1950},
  range:{label:'거리 센서 입력 끊김',event:620,loseRange:620,expected:'FAULT',expectedAt:1000},
  combined:{label:'영상 연결이 끊긴 뒤 사람 접근',event:2020,near:2020,loseVision:600,expected:'DANGER',expectedAt:2100},
};
const soundValue=decodeMic(makeAdcSamples(.22)).soundIndex;
const environmentValue=26;

export function runFinalScenario(key,compiledDecision){
  const spec=projectScenarios[key];
  if(!spec) throw new TypeError('Unknown scenario: '+key);
  const samples={};
  const frames=[];
  const ready=(key,now)=>samples[key] && now-samples[key].at<=MAX_AGE[key];
  const update=(key,at,value)=>{samples[key]={at,value};};
  for(let time=0;time<=3000;time++){
    if(time%PERIOD.range===0 && (spec.loseRange==null || time<spec.loseRange)){
      const range=spec.near!=null && time>=spec.near ? 72 : 330;
      const frame=makeTofFrame(range);
      update('range',time,Math.min(...frame.filter(zone=>zone.status===5).map(zone=>zone.mm))/10);
    }
    if(time%PERIOD.sound===0) update('sound',time,soundValue);
    if(time%PERIOD.environment===0) update('environment',time,environmentValue);
    if(time%PERIOD.vision===0 && (spec.loseVision==null || time<spec.loseVision))
      update('vision',time,Boolean(spec.person));
    if(time%PERIOD.decision!==0) continue;
    const valid=Object.fromEntries(Object.keys(MAX_AGE).map(key=>[key,Boolean(ready(key,time))]));
    const age=Object.fromEntries(Object.keys(MAX_AGE).map(key=>[key,samples[key]?time-samples[key].at:null]));
    const decision=states[compiledDecision(samples.range?.value??NaN,samples.sound?.value??NaN,
      samples.environment?.value??NaN,+valid.range,+valid.sound,+valid.environment,+valid.vision,+Boolean(samples.vision?.value))];
    if(!decision) throw new Error('Invalid firmware decision');
    frames.push({time,decision,valid,age,distanceCm:samples.range?.value??null,
      led:decision==='NORMAL'?'green':decision==='WARNING'||decision==='DEGRADED'?'yellow':'red',
      buzzer:decision==='DANGER'?'continuous':decision==='WARNING'?'pulse':'off'});
  }
  const first=spec.event==null?null:frames.find(frame=>frame.time>=spec.event&&frame.decision===spec.expected)?.time??null;
  const last=frames.at(-1);
  return {scenario:key,source:'synthetic virtual clock, shared C++ policy',eventAt:spec.event,target:spec.expected,
    firstTargetAt:first,modeledResponseMs:first==null?null:first-spec.event,
    pass:last.decision===spec.expected&&first===spec.expectedAt,
    transitions:frames.filter((frame,i)=>i===0||frame.decision!==frames[i-1].decision),
    frames};
}
