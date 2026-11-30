import {EXPECTED_WIRES} from './hardware-lab-model.mjs';
import {SIGNAL_ROLES} from './board-profiles.mjs';
import {electricalNode,pinMode,sameIdealNet,simulateCircuit} from './circuit-engine.mjs?v=25';
import {extraSensors,sensorAddress,sensorInput} from './sensor-catalog.mjs';

export const modulePort=(module,port)=>'module.'+module+'.'+port;

const existingRoutes={
  pi:{TX:'uartRx',GND:'ground'},
  buzzer:{SIG:'pwm',GND:'ground'},
};
for(const [key,signal] of Object.entries(EXPECTED_WIRES)) {
  const [unit,port]=key.split('.');
  if(unit!=='camera')(existingRoutes[unit]??={})[port]=SIGNAL_ROLES[signal];
}
const addressById={tof:0x29,env:0x76,...Object.fromEntries(
  Object.entries(extraSensors).filter(([,sensor])=>sensor.address!==undefined).map(([id,sensor])=>[id,sensor.address])
)};

export function inputCandidates(profile,role) {
  if(role==='adcInput')return [...(profile.adcInputs??[]),profile.bindings.adc].filter(Boolean);
  return profile.gpioInputs??[];
}

function routePlan(project,same,from,role,inputPin) {
  const {profile}=project;
  const variable=['adcInput','gpioInput'].includes(role);
  const paired=role==='pwm'&&!profile.bindings.pwm;
  const options=variable||paired?inputCandidates(profile,paired?'gpioInput':role):[profile.bindings[role]].filter(Boolean);
  const requested=variable&&inputPin?electricalNode(inputPin,profile):null;
  const candidates=options.filter(id=>electricalNode(id,profile)&&(!variable||pinMode(project,id)==='input')&&
    (!requested||electricalNode(id,profile)===requested));
  const connected=candidates.find(pin=>same(from,pin));
  const wired=project.wires.some(({a,b})=>a===from||b===from);
  const free=candidates.find(pin=>!variable&&!paired||!project.wires.some(({a,b})=>same(pin,a)||same(pin,b)));
  if(connected) {
    const node=electricalNode(connected,profile);
    const conflict=Object.values(profile.pins).some(pin=>electricalNode(pin.id,profile)&&
      electricalNode(pin.id,profile)!==node&&same(from,pin.id));
    const inputConflict=variable&&project.wires.some(({a,b})=>[a,b].some(end=>
      end!==from&&/^module\..+\.(?:OUT|VOUT)$/.test(end)&&same(from,end)));
    return {from,to:connected,status:conflict||inputConflict?'conflict':'connected'};
  }
  return {from,to:free,status:wired?'conflict':free?'ready':'unavailable'};
}

export function sensorPlan(project,id,inputPin) {
  const modules=id==='camera'||id==='pi'?['camera','pi']:[id];
  const same=sameIdealNet(project);
  const routes=modules.flatMap(unit=>Object.entries(extraSensors[unit]?.roles??existingRoutes[unit]??{})
    .map(([port,role])=>routePlan(project,same,modulePort(unit,port),role,inputPin)));
  if(modules.includes('pi')) {
    const from=modulePort('camera','CSI'),to=modulePort('pi','CSI');
    const wired=project.wires.some(({a,b})=>[a,b].includes(from)||[a,b].includes(to));
    routes.push({from,to,status:same(from,to)?'connected':wired?'conflict':'ready'});
  }
  const address=addressById[id];
  const collision=address!==undefined&&(project.modules??[]).some(other=>other!==id&&addressById[other]===address);
  const status=collision?'이 주소를 쓰는 센서가 이미 있습니다 · '+sensorAddress({address}):
    routes.some(route=>route.status==='conflict')?'기존 연결이 추천 단자와 다릅니다. 배선 추적에서 연결을 확인하세요.':
    routes.some(route=>route.status==='unavailable')?'지금 보드 프로필에 비어 있는 입력 핀이 없습니다.':
    '';
  return {modules,routes,status};
}

export function applySensorPlan(project,plan) {
  if(plan.status)throw Error(plan.status);
  const modules=[...new Set([...(project.modules??[]),...plan.modules])];
  const wires=[...project.wires,...plan.routes.filter(({status})=>status==='ready').map(({from:a,to:b})=>({a,b}))];
  if(simulateCircuit({...project,power:true,wires}).fault)throw Error('전원 또는 출력이 서로 연결됩니다. 기존 배선을 확인하세요.');
  return {modules,wires};
}

export function sampleExtraSensors(project,stimulus,same) {
  const connections=[],readings={},analogSignals={};
  const ids=(project.modules??[]).filter(id=>Object.hasOwn(extraSensors,id));
  for(const id of ids) {
    const sensor=extraSensors[id];
    const links=Object.entries(sensor.roles).map(([port,role])=>{
      const route=routePlan(project,same,modulePort(id,port),role);
      const expected=route.to??inputCandidates(project.profile,role)[0];
      const actual=route.status==='connected'?route.to:Object.values(project.profile.pins).find(pin=>
        electricalNode(pin.id,project.profile)&&same(route.from,pin.id))?.id;
      return {id:route.from,unit:id,expected,actual,present:true,matches:route.status==='connected',role};
    });
    connections.push(...links);
    const value=sensorInput(stimulus,id);
    const power=project.power&&links.filter(link=>['power','ground'].includes(link.role)).every(link=>link.matches);
    const output=links.find(link=>['adcInput','gpioInput'].includes(link.role));
    const duplicate=sensor.address!==undefined&&(project.modules??[]).some(other=>other!==id&&addressById[other]===sensor.address);
    if(power&&output&&sensor.signal)analogSignals[output.id]=[sensor.signal.offset+sensor.signal.scale*value];
    const valid=power&&!duplicate&&links.every(link=>link.matches);
    readings[id]={value,valid,pin:output?.actual};
  }
  return {connections,readings,analogSignals};
}
