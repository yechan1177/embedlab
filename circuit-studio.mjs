import {
  GROUND, SUPPLY, SUPPLY_5V, PWM, REF_VOLTAGE, PARTS, createProject, pinId, simulateCircuit, resistance, voltage, electricalNode, pinMode, setPinMode,
} from './circuit-engine.mjs?v=32';
import {breadboardNode, footprint, holeId, holeLabel, railColumns, railRows, readHole, terminalColumns, terminalRows} from './breadboard.mjs';
import {H743_PROFILE} from './board-profiles.mjs';
import {addBoard, defaultBoardChoice, describeProfilePad, fillBoardChoices, listBoards, mountBoardVisual,rememberBoardChoice} from './workbench-boards.mjs';
import {PRESETS as sensorScenarios} from './hardware-lab-model.mjs';
import {benchModules,benchSensors,buzzerActive,createSensorProject,formatPadCode,modulePort,newStimulus,projectAlarmPins} from './circuit-modules.mjs?v=32';
import {extraSensors,sensorAddress,sensorInput,sensorInterface,sensorValueLabel} from './sensor-catalog.mjs';
import {applySensorPlan,sensorPlan} from './circuit-sensor-routes.mjs';
import {mountCircuitDock,stateNames} from './circuit-dock.mjs?v=32';
import {mountFieldPanel,mountWorkbenchResize,mountSensorPhotos} from './workbench-view.mjs?v=32';
const profiles=listBoards();
const profileKey='embedlab-circuit-board-v2';
let selectedBoard=defaultBoardChoice();
try {const id=localStorage.getItem(profileKey);if(Object.hasOwn(profiles,id)) selectedBoard=id;} catch {}
let profile=profiles[selectedBoard];
const circuits=new Map();
const rolesByNode={[GROUND]:'ground',[SUPPLY]:'power',[PWM]:'pwm','board.adc':'adc'};
const physicalId = id => profile.bindings[rolesByNode[id]] ?? id;
const circuitNode = id => electricalNode(id,profile);
const voltageAt = (frame,plus,minus) => voltage(frame,plus,minus,profile);
const modeLabel={input:'GPIO 입력',low:'LOW 출력',high:'HIGH 출력',pwm:'PWM 출력'};
const pinRole={
  [GROUND]:'공통 접지', [SUPPLY]:'3.3 V 전원', [SUPPLY_5V]:'5 V 전원',
};
const faultLabel={
  'supply-short':'전원 단락','output-to-supply':'출력과 전원 직접 연결','output-short':'출력 단락',
  'gpio-conflict':'서로 다른 출력의 충돌',
};
let inspectedPad='', gpioPad='', pinPickerMode='wire';
function prepareProject(preset) {
  if(preset==='sensor') {
    const circuit=createSensorProject(profile).project;
    if(profile.bindings.pwm)setPinMode(circuit,profile.bindings.pwm,'input');
    return circuit;
  }
  const circuit = createProject(preset==='gpio'?'pwm':preset);
  circuit.profile=profile;
  circuit.wires = circuit.wires.map(({a,b})=>({
    a:preset==='gpio'&&a===PWM&&!profile.bindings.pwm?profile.bindings.adc:physicalId(a),
    b:physicalId(b)
  }));
  if(['blank','gpio'].includes(preset)&&profile.bindings.pwm)setPinMode(circuit,profile.bindings.pwm,'input');
  circuit.modules=[];
  circuit.moduleLayout=Object.create(null);
  return circuit;
}

const byId = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el=>[el.id,el]));
const desk=ui['workbench-desk'];
desk.append(ui.help,ui.pinmap,ui.options,ui['part-edit'],ui['sensor-photo']);
const colors = ['#5a78e9','#648cf3','#4fbf99','#c78a4a','#a373d6','#29a5ac'];
const probeColors = {red:'#d84962',black:'#35435a',ch1:'#38bd9a',ch2:'#eca953','scope-gnd':'#637386'};
const probeLabels = {red:'빨강 +',black:'검정 COM',ch1:'CH1',ch2:'CH2','scope-gnd':'기준 GND'};
let preset = 'led';
let project = prepareProject(preset);
let probes = defaults();
let firstPin = '';
let activeProbe = '';
let tool = 'dmm';
let editing = null;
let drag = null;
let pinDrag = null;
let moduleDrag = null;
let benchTool = 'wire';
let tracedWire=null, tracePin='';
let traceDescription='';
let holdingSpace = false;
let panGesture = null;
let viewOffset = {x:0,y:0};
let pickedPart = null;
let pickedModule = '';
let dropHint = '';
let benchLayout;
let suppressClick = false;
let analysis, dmmValue, plotted = [];
let updatePending = false;
let stimulus=newStimulus();
const dock=mountCircuitDock({
  ui,context:()=>({project,stimulus}),update:requestUpdate,openPins:()=>openPinPicker('inspect'),
  describe:name,focusPort,openExample:openGeneratedExample,
});

const generatedChoice=new Option('AI 코딩 · 자동 배치','generated');
generatedChoice.disabled=true;
ui.preset.add(generatedChoice);
const photos=mountSensorPhotos(ui,benchModules,renderSensorGuide);
ui['sensor-guide-choice'].replaceChildren(...photos.ids.map(id=>new Option(benchModules[id].name,id)));
ui['sensor-guide-choice'].onchange=()=>photos.show(ui['sensor-guide-choice'].value);
ui['sensor-connect-open'].onclick=()=>photos.show(photos.ids.includes(ui['part-type'].value)?ui['part-type'].value:ui['sensor-guide-choice'].value);
const field=mountFieldPanel(ui,photos,stateNames,requestUpdate);
mountWorkbenchResize(desk,ui['reset-workspace-size']);

function syncPresetChoice() {
  generatedChoice.hidden=preset!=='generated';
  ui.preset.value=preset;
}
function openGeneratedExample(example,code) {
  ui['show-wiring'].click();
  chooseBenchTool('wire');
  preset='generated';
  project=example;
  project.moduleLayout=Object.create(null);
  probes=defaults();
  syncPresetChoice();
  selectTool('dmm');
  renderComponents();
  renderModules();
  resetView(false);
  dock.open(preset,selectedBoard);
  ui['sketch-source'].value=code;
  ui['sketch-source'].dispatchEvent(new Event('input'));
  dock.show('code',false);
  ui['sketch-status'].textContent='센서와 배선을 배치했습니다. 실행을 누르면 LED와 부저를 확인할 수 있습니다.';
  ui['run-sketch'].focus({preventScroll:true});
}

function defaults() {
  return {red:'',black:physicalId(GROUND),ch1:'',ch2:'','scope-gnd':physicalId(GROUND)};
}

function name(id) {
  if (readHole(id)) return '빵판 '+holeLabel(id);
  if (id.startsWith('module.')) {
    const [,unit,port]=id.split('.');
    return (benchModules[unit]?.name??unit)+' '+port;
  }
  if (Object.hasOwn(profile.pins,id)) return describeProfilePad(profile.pins[id]);
  const [partId,end] = id.split('.');
  const part = project.parts.find(item=>item.id===partId);
  return part ? partId + ' ' + PARTS[part.kind].pins[end==='a'?0:1] : id;
}

const button = (text,className='') => {
  const element = document.createElement('button');
  element.type='button';
  element.className=className;
  element.textContent=text;
  return element;
};
function makePin(id, label, description) {
  const element=button(label,'pin');
  element.dataset.pin=id;
  element.setAttribute('aria-label',description);
  element.title=description;
  return element;
}

let boardRatio=700/1334;

function renderBoard() {
  const options=[
    ['power','3V3','supply-pad'],['ground','GND','ground-pad'],
    ['pwm','PWM','signal-pad'],['adc','ADC','input-pad'],
  ];
  const shortcuts=new Map(options.flatMap(([role,label,className])=>{
    const pad=profile.pins[profile.bindings[role]];
    return pad ? [[pad.id,{label:role==='adc'||role==='pwm' ? pad.name+' · '+label : label,className}]] : [];
  }));
  boardRatio=mountBoardVisual(ui['board-pins'].parentElement,ui['board-pins'],profile,pad=>{
    const terminal=makePin(pad.id,'',describeProfilePad(pad));
    terminal.classList.add('pcb-pad');
    const quick=shortcuts.get(pad.id);
    terminal.tabIndex=quick ? 0 : -1;
    const node=circuitNode(pad.id);
    terminal.dataset.inert=String(!node);
    terminal.dataset.pinNumber=pad.number;
    terminal.dataset.padCaption=pad.id+' · '+pad.net;
    if(node)terminal.dataset.pinKind=pinRole[node]?'rail':'gpio';
    if(quick) terminal.classList.add(quick.className);
    if(pad.number===1) terminal.dataset.first='';
    return terminal;
  });
  ui['quick-pins'].replaceChildren(...Array.from(shortcuts,([id,{label}])=>{
    const shortcut=button(label);
    shortcut.dataset.quickPin=id;
    shortcut.title=name(id);
    shortcut.addEventListener('click',()=>{chooseBenchTool('wire');choosePin(id);});
    return shortcut;
  }));
  ui['header-choice'].replaceChildren(...Object.keys(profile.headers).map(header=>new Option(header,header)));
  ui['pinmap-title'].textContent=profile.name+' 핀 배치';
  ui['pinmap-source'].href=profile.source;
  ui['schematic-link'].hidden=profile!==H743_PROFILE;
  ui['pinmap-query'].value='';
  inspectedPad='';
  ui['pin-code-actions'].hidden=true;
  const pins=Object.values(profile.pins);
  const usable=pins.filter(pad=>circuitNode(pad.id)).length;
  ui['pad-detail'].textContent='배선·측정 가능 '+usable+'개 · 전체 '+pins.length+'개 핀';
  ui['gpio-open'].disabled=!pins.some(pad=>pinMode(project,pad.id));
  for(const value of ['pwm','rc']) ui.preset.querySelector('option[value='+value+']').disabled=!profile.bindings.pwm;
  ui.preset.querySelector('option[value=sensor]').disabled=!supportsSensorProject();
  setGeometry(false);
}

function supportsSensorProject() {
  try {projectAlarmPins(profile);return true;}catch{return false;}
}

function boardMessage(message) {
  ui['board-message'].textContent=message;
  ui['board-message'].hidden=!message;
}

function selectBoard(id,reset=false) {
  if(!Object.hasOwn(profiles,id) || (id===selectedBoard && !reset)) return;
  if(!reset || id!==selectedBoard) circuits.set(selectedBoard,{project,preset,probes,tool,stimulus,code:ui['sketch-source'].value});
  selectedBoard=id;
  profile=profiles[id];
  pickedPart=null;
  pickedModule='';
  dropHint='';
  chooseBenchTool('wire');
  const compatible=(profile.bindings.pwm||!['pwm','rc'].includes(preset))&&(preset!=='sensor'||supportsSensorProject())&&preset!=='generated' ? preset : 'led';
  const saved=reset ? null : circuits.get(id);
  preset=saved?.preset ?? compatible;
  project=saved?.project ?? prepareProject(preset);
  probes=saved?.probes ?? defaults();
  stimulus=saved?.stimulus??newStimulus();
  if(!saved && ['pwm','rc'].includes(preset)) probes.ch1=physicalId(PWM);
  syncPresetChoice();
  ui.frequency.value=project.frequency;ui.duty.value=project.duty;
  ui['add-part'].disabled=project.parts.length>=8;
  selectTool(saved?.tool ?? (['pwm','rc'].includes(preset)?'scope':'dmm'));
  renderBoard();
  renderComponents();
  renderModules();
  syncStimulus();
  dock.open(preset,selectedBoard);
  if(saved?.code!==undefined)ui['sketch-source'].value=saved.code;
  resetView(false);
  boardMessage(profile.name+' · '+(saved?'이전에 작업한 배선을 불러왔습니다.':'선택한 보드에서 회로를 열었습니다.'));
  rememberBoardChoice(id);
  try {localStorage.setItem(profileKey,id);} catch {}
}

function renderBreadboard() {
  const contents=[];
  function mark(text,x,y,className='') {
    const label=document.createElement('span');
    label.className='bread-mark '+className;
    label.textContent=text;
    label.style.setProperty('--column',x);
    label.style.setProperty('--row',y);
    label.setAttribute('aria-hidden','true');
    contents.push(label);
  }
  function addHole(row,column,x,y) {
    const id=holeId(row,column);
    const hole=makePin(id,'','빵판 '+holeLabel(id));
    hole.classList.add('bread-hole');
    hole.dataset.net=breadboardNode(id);
    hole.tabIndex=id==='bb.a1'?0:-1;
    hole.style.setProperty('--column',x);
    hole.style.setProperty('--row',y);
    contents.push(hole);
  }
  for (const [index,row] of [...terminalRows].entries()) {
    const y=4.6+index+(index>=5?1:0);
    mark(row.toUpperCase(),.78,y);
    for (let column=1;column<=terminalColumns;column++) addHole(row,column,column+.8,y);
  }
  for (const column of [1,5,10,15,20,25,30]) {
    mark(column,column+.8,3.3);
    mark(column,column+.8,15.8);
  }
  for (const [index,row] of railRows.entries()) {
    const y=[1,2.08,17,18.08][index];
    mark(row[1]==='p'?'+':'−',1,y,row[1]==='p'?'rail-plus':'rail-minus');
    for (let column=1;column<=railColumns;column++) addHole(row,column,2.6+(column-1)*1.12,y);
  }
  ui.breadboard.replaceChildren(...contents);
}

function renderComponents() {
  ui.components.replaceChildren(...project.parts.map(part=>{
    const info=PARTS[part.kind];
    const card=document.createElement('div');
    card.className='component';
    card.dataset.part=part.id;
    card.dataset.kind=part.kind;
    if(part.color)card.dataset.color=part.color;
    card.style.setProperty('--component-scale',(part.scale ?? 100)/100);
    const top=document.createElement('div');
    top.className='part-top';
    const grip=button(part.id + ' ' + info.label,'part-grip');
    grip.dataset.grip=part.id;
    grip.title='드래그하거나 눌러 부품 이동';
    const edit=button('···','part-edit');
    edit.dataset.edit=part.id;
    edit.setAttribute('aria-label',part.id+' 부품 설정');
    top.append(grip,edit);
    const body=document.createElement('div');
    body.className='part-body';
    const shape=document.createElement('i');
    shape.className='symbol';
    shape.setAttribute('aria-hidden','true');
    const left=makePin(pinId(part,'a'),info.pins[0],part.id+' '+info.pins[0]+' 단자');
    const right=makePin(pinId(part,'b'),info.pins[1],part.id+' '+info.pins[1]+' 단자');
    body.append(left,shape,right);
    const value=document.createElement('small');
    value.className='part-value';
    value.textContent=part.value+' '+info.unit;
    positionPart(part,card);
    card.append(top,body,value);
    return card;
  }));
  requestUpdate();
}

function renderModules() {
  const available=project.modules??[];
  ui['bench-modules'].replaceChildren(...available.map(id=>{
    const info=benchModules[id];
    const card=document.createElement('div');
    card.className='module-card';
    card.dataset.module=id;
    const heading=document.createElement('div');
    heading.className='module-heading';
    const label=button(info.name,'module-grip');
    label.dataset.moduleGrip=id;
    label.title='드래그하여 이동';
    const remove=button('×','module-remove');
    remove.setAttribute('aria-label',info.name+' 제거');
    remove.onclick=()=>{
      project.modules=project.modules.filter(item=>item!==id);
      const prefix='module.'+id+'.';
      project.wires=project.wires.filter(wire=>!wire.a.startsWith(prefix)&&!wire.b.startsWith(prefix));
      for(const key of Object.keys(probes))if(probes[key].startsWith(prefix))probes[key]='';
      pickedModule='';
      clearChoice();
      renderModules();
    };
    heading.append(label);
    const photo=photos.button(id,true);
    if(photo)heading.append(photo);
    heading.append(remove);
    const ports=document.createElement('div');
    ports.className='module-ports';
    for(const port of info.ports) {
      const terminal=makePin(modulePort(id,port),port,info.name+' '+port);
      terminal.dataset.modulePort=port;
      ports.append(terminal);
    }
    const status=document.createElement('small');
    status.className='module-status';
    status.textContent='연결 확인 중';
    card.append(heading,ports,status);
    return card;
  }));
  ui['show-modules'].hidden=!available.length;
  ui['bench-sensor-controls'].hidden=!available.some(id=>['tof','mic','env','camera','pi'].includes(id));
  syncExtraSensors(available);
  ui['sensor-sketch'].hidden=!available.length||!supportsSensorProject();
  syncPartsButton();
  setGeometry(false);
  requestUpdate();
}

function renderSensorGuide(id) {
  const plan=sensorPlan(project,id);
  const sensor=extraSensors[id];
  ui['sensor-guide-choice'].value=id;
  ui['sensor-route-board'].textContent=profile.name+(sensor?' · '+sensorInterface(sensor)+
    (sensor.address!==undefined?' '+sensorAddress(sensor):''):'');
  ui['sensor-route-source'].href=profile.source;
  ui['sensor-route-list'].replaceChildren(...plan.routes.map(route=>{
    const row=document.createElement('li');
    const description=document.createElement('span');
    description.textContent=name(route.from)+' → '+(route.to?name(route.to):'추천 핀 없음');
    const state=document.createElement('small');
    state.dataset.routeState=route.status;
    state.textContent={ready:'추천',connected:'연결됨',conflict:'기존 배선 확인',unavailable:'연결 가능한 입력 없음'}[route.status];
    row.append(description,state);
    return row;
  }));
  const ready=plan.routes.some(route=>route.status==='ready');
  const status=ui['sensor-route-status'];
  status.textContent=plan.status||(!ready?'추천한 단자에 연결되어 있습니다.':
    plan.modules.length>1?'카메라와 Pi를 함께 배치합니다. 현재 보드의 핀맵을 사용합니다.':
    '보드 핀맵과 현재 배선을 확인해 추천했습니다.');
  const apply=ui['sensor-route-apply'];
  apply.disabled=Boolean(plan.status)||!ready;
  apply.onclick=()=>{
    try {
      const {modules,wires}=applySensorPlan(project,sensorPlan(project,id));
      Object.assign(project,{modules,wires});
      finishSensorPlacement(id);
    } catch(error) {status.textContent=error.message;}
  };
  const manual=ui['sensor-add-unwired'];
  manual.disabled=Boolean(project.modules?.includes(id));
  manual.onclick=()=>{
    project.modules??=[];
    if(!project.modules.includes(id))project.modules.push(id);
    finishSensorPlacement(id);
  };
}
function finishSensorPlacement(id) {
  ui['sensor-photo'].close();
  if(ui['wiring-view'].hidden)ui['show-wiring'].click();
  renderModules();
  focusPort(modulePort(id,benchModules[id].ports[0]));
}

function positionModule(card,index) {
  const {moduleTop,moduleWidth,moduleColumns}=benchLayout;
  const id=card.dataset.module;
  const placed=project.moduleLayout?.[id];
  card.style.width=moduleWidth+'px';
  card.style.left=(placed?.x??12+(index%moduleColumns)*(moduleWidth+8))+'px';
  card.style.top=(placed?.y??moduleTop+Math.floor(index/moduleColumns)*104)+'px';
  card.style.rotate=(placed?.angle??0)+'deg';
  card.classList.toggle('part-picked',pickedModule===id);
}

function focusPort(id) {
  const pin=ui.stage.querySelector('[data-pin="'+id+'"]');
  if(!pin)return;
  pin.scrollIntoView({block:'center',inline:'nearest'});
  pin.focus({preventScroll:true});
}
ui['show-modules'].onclick=()=>{
  const card=ui['bench-modules'].firstElementChild;
  if(card)card.scrollIntoView({block:'center',inline:'nearest'});
};

const stimulusFields={'bench-distance':'distanceCm','bench-sound':'soundLevel','bench-temperature':'temperatureC','bench-vision-age':'cameraAgeMs'};
const extraPicker=ui['extra-sensor-choice'],extraCase=ui['extra-sensor-case'],extraValue=ui['extra-sensor-value'];
function syncExtraSensors(available=project.modules??[]) {
  const ids=available.filter(id=>Object.hasOwn(extraSensors,id));
  ui['extra-sensor-controls'].hidden=!ids.length;
  const previous=extraPicker.value;
  extraPicker.replaceChildren(...ids.map(id=>new Option(extraSensors[id].name,id)));
  if(ids.includes(previous))extraPicker.value=previous;
  if(ids.length)selectExtraSensor();
}
function selectExtraSensor() {
  const id=extraPicker.value;
  const spec=extraSensors[id];
  if(!spec)return;
  const value=sensorInput(stimulus,id);
  ui['extra-value-label'].textContent=spec.label+(spec.unit?' ('+spec.unit+')':' (0 또는 1)');
  Object.assign(extraValue,{min:String(spec.min),max:String(spec.max),step:String(spec.step),value:String(value)});
  extraCase.replaceChildren(new Option('직접 설정','custom'),...spec.cases.map(([label,value])=>new Option(label,value)));
  extraCase.value=spec.cases.some(([,item])=>item===value)?String(value):'custom';
}
extraPicker.onchange=()=>{selectExtraSensor();requestUpdate();};
extraCase.onchange=()=>{
  if(extraCase.value==='custom')return;
  extraValue.value=extraCase.value;
  extraValue.dispatchEvent(new Event('input'));
};
extraValue.oninput=()=>{
  if(!extraValue.value||!extraValue.checkValidity())return;
  const id=extraPicker.value,value=extraValue.valueAsNumber;
  stimulus.extra??={};
  stimulus.extra[id]=value;
  extraCase.value=extraSensors[id].cases.some(([,item])=>item===value)?String(value):'custom';
  requestUpdate();
};
function syncStimulus() {
  for(const [id,key] of Object.entries(stimulusFields))ui[id].value=stimulus[key];
  ui['bench-person'].checked=stimulus.person;
  ui['bench-scenario'].value=Object.entries(sensorScenarios).find(([id,values])=>
    ui['bench-scenario'].querySelector('option[value="'+id+'"]')&&Object.entries(values).every(([key,value])=>key==='label'||stimulus[key]===value))?.[0]??'custom';
}
for(const [id,key] of Object.entries(stimulusFields))ui[id].oninput=()=>{
  if(ui[id].value!==''&&ui[id].checkValidity()) {
    stimulus[key]=ui[id].valueAsNumber;
    ui['bench-scenario'].value='custom';
    requestUpdate();
  }
};
ui['bench-person'].oninput=()=>{stimulus.person=ui['bench-person'].checked;ui['bench-scenario'].value='custom';requestUpdate();};
ui['bench-scenario'].onchange=()=>{
  const selected=sensorScenarios[ui['bench-scenario'].value];
  if(!selected)return;
  const {label,...values}=selected;
  stimulus={...values,extra:stimulus.extra??{}};
  syncStimulus();
  requestUpdate();
};

function localPoint(x,y) {
  const layer=ui['zoom-layer'].getBoundingClientRect();
  const scale=+ui['bench-zoom'].value;
  return [(x-layer.left)/scale,(y-layer.top)/scale];
}
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function positionPart(part,card) {
  if (!benchLayout || !part) return;
  const {tray,partSpan}=benchLayout;
  const [a,b]=(part.holes??[]).map(coord);
  const mounted=Boolean(a&&b);
  const span=mounted ? Math.hypot(b[0]-a[0],b[1]-a[1]) : partSpan;
  const angle=mounted ? Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI : part.angle??0;
  const x=mounted ? (a[0]+b[0])/2 : part.onCanvas ? part.x*ui.plane.clientWidth/100 : tray.x+(part.x-18)*tray.width/64;
  const y=mounted ? (a[1]+b[1])/2 : part.onCanvas ? part.y*ui.plane.clientHeight/100 : tray.y+(part.y-11)*tray.height/77;
  card.style.setProperty('--lead-span',span+'px');
  card.style.setProperty('--part-angle',angle+'deg');
  card.style.left=x+'px';
  card.style.top=y+'px';
  card.dataset.mounted=String(mounted);
  card.classList.toggle('part-picked',part===pickedPart);
}
function coord(pin) {
  const rect=ui.stage.querySelector('[data-pin="'+pin+'"]')?.getBoundingClientRect();
  return rect ? localPoint(rect.x+rect.width/2,rect.y+rect.height/2) : null;
}
function exitDirection(pin) {
  if (readHole(pin)) return 1;
  return pin.endsWith('.a') || (profile===H743_PROFILE && ['CN7','CN10','CN12'].includes(profile.pins[pin]?.header)) ? -1 : 1;
}
function plotWire(start,end,color,index,preview=false) {
  const [x1,y1]=start,[x2,y2]=end;
  const link=document.createElementNS('http://www.w3.org/2000/svg','path');
  const wire=preview ? null : project.wires[index];
  const a=exitDirection(wire?.a??pinDrag.id);
  const b=wire ? exitDirection(wire.b) : -a;
  const distance=Math.abs(x2-x1);
  const bend=Math.min(67,Math.max(14,distance*.48));
  const first=x1+a*bend, last=x2+b*bend;
  let route;
  if (preview || ((x2-x1)*a>12 && (x1-x2)*b>12)) {
    route=`M ${x1},${y1} C ${first},${y1} ${last},${y2} ${x2},${y2}`;
  } else {
    const branchX=(x,dir)=>Math.max(6,Math.min(ui.plane.clientWidth-6,x+dir*15));
    const ax=branchX(x1,a), bx=branchX(x2,b);
    const below=Math.max(y1,y2)+45;
    const bridge=below<ui.plane.clientHeight-5 ? below : Math.max(5,Math.min(y1,y2)-45);
    const side=bridge>y1 ? 1 : -1;
    route=`M ${x1},${y1} Q ${ax},${y1} ${ax},${y1+side*8} L ${ax},${bridge-side*8} Q ${ax},${bridge} ${ax+(bx>ax?7:-7)},${bridge} L ${bx+(ax>bx?7:-7)},${bridge} Q ${bx},${bridge} ${bx},${bridge-side*8} L ${bx},${y2+side*8} Q ${bx},${y2} ${x2},${y2}`;
  }
  link.setAttribute('d',route);
  link.setAttribute('stroke',color);
  if (preview) link.classList.add('wire-preview');
  else {
    link.dataset.wire=String(index);
    if(['delete','trace'].includes(benchTool)) {
      link.setAttribute('tabindex','0');
      link.setAttribute('role','button');
    }
    const title=document.createElementNS('http://www.w3.org/2000/svg','title');
    const {a,b}=project.wires[index];
    const wiring=project.wires[index];
    title.textContent=name(a)+' ↔ '+name(b)+(benchTool==='delete'?' · 전선 빼기':'');
    if(['delete','trace'].includes(benchTool))link.setAttribute('aria-label',title.textContent);
    if(benchTool==='trace' && tracedWire)link.classList.add(wiring===tracedWire?'wire-highlight':'wire-muted');
    link.append(title);
  }
  return link;
}
function renderWires() {
  const paths=project.wires.flatMap(({a,b},index)=>{
    const start=coord(a), end=coord(b);
    return start && end ? [plotWire(start,end,colors[index%colors.length],index)] : [];
  });
  if(benchTool==='trace'&&tracedWire) {
    const highlighted=paths.findIndex(path=>path.classList.contains('wire-highlight'));
    if(highlighted>=0)paths.push(paths.splice(highlighted,1)[0]);
    for(const [index,id] of [tracedWire.a,tracedWire.b].entries()) {
      const point=coord(id);
      if(!point)continue;
      const [x,y]=point;
      const mark=document.createElementNS(ui.wires.namespaceURI,'g');
      mark.classList.add('wire-endpoint');
      mark.setAttribute('transform',`translate(${x},${y})`);
      mark.innerHTML=`<circle r="11"/><text dy=".35em">${index?'B':'A'}</text>`;
      paths.push(mark);
    }
  }
  if (pinDrag?.point) {
    const start=coord(pinDrag.id);
    if (start) paths.push(plotWire(start,pinDrag.point,'#325dce',0,true));
  }
  const meterPins=tool==='dmm' ? ['red','black'] : ['ch1','ch2','scope-gnd'];
  meterPins.forEach((key,index)=>{
    if (!probes[key] || (key==='scope-gnd' && !(probes.ch1||probes.ch2)) || (key==='black' && !probes.red)) return;
    const end=coord(probes[key]);
    if (!end) return;
    const [x,y]=end;
    const start=ui.plane.clientWidth-4;
    const height=ui.plane.clientHeight-18-index*10;
    const lead=document.createElementNS('http://www.w3.org/2000/svg','path');
    lead.classList.add('probe-lead');
    lead.dataset.lead=key;
    lead.setAttribute('stroke',probeColors[key]);
    lead.setAttribute('d',`M ${start},${height} C ${start-90},${height} ${x+65},${y+35} ${x},${y}`);
    paths.push(lead);
  });
  ui.wires.replaceChildren(...paths);
}

function renderTrace() {
  const enabled=benchTool==='trace';
  ui['wire-trace'].hidden=!enabled;
  if(!enabled)return;
  if(!project.wires.includes(tracedWire))tracedWire=null;
  const entries=project.wires.map(({a,b},index)=>[index,name(a)+' ↔ '+name(b),!tracePin||a===tracePin||b===tracePin]);
  const stamp=JSON.stringify([tracePin,entries]);
  const select=ui['trace-select'];
  if(traceDescription!==stamp) {
    traceDescription=stamp;
    select.replaceChildren(new Option(tracePin?'이 단자에 연결된 전선':'작업대의 전선', ''),
      ...entries.filter(([, ,shown])=>shown).map(([index,label])=>new Option(label,index)));
    select.disabled=select.length<=1;
  }
  const value=tracedWire?String(project.wires.indexOf(tracedWire)):'';
  if(select.value!==value)select.value=value;
  const hint=tracePin&&select.length<=1?name(tracePin)+'에 연결된 전선이 없습니다.' :
    tracedWire?'A 또는 B를 누르면 해당 단자로 이동합니다.':
    project.wires.length?'작업대에서 전선이나 단자를 누르세요. 겹친 전선은 목록에서 고를 수 있습니다.':'연결된 전선이 없습니다.';
  if(ui['trace-hint'].textContent!==hint)ui['trace-hint'].textContent=hint;
  ui['trace-ends'].hidden=!tracedWire;
  if(!tracedWire)return;
  for(const [key,id,prefix] of [['trace-from',tracedWire.a,'A'],['trace-to',tracedWire.b,'B']]) {
    const label=prefix+' · '+name(id);
    if(ui[key].textContent!==label)ui[key].textContent=label;
    ui[key].dataset.endpoint=id;
  }
}
function selectTrace(wire,pin='') {
  tracedWire=wire??null;
  tracePin=pin;
  renderTrace();
  renderWires();
}
ui['trace-select'].onchange=()=>selectTrace(project.wires[ui['trace-select'].value],tracePin);
for(const key of ['trace-from','trace-to'])ui[key].onclick=()=>{
  const pin=ui.stage.querySelector('[data-pin="'+CSS.escape(ui[key].dataset.endpoint)+'"]');
  if(!pin)return;
  inspectPad(pin.dataset.pin);
  pin.scrollIntoView({block:'nearest',inline:'nearest'});
  pin.focus({preventScroll:true});
};

function renderProbesAndHint() {
  const pins=ui.stage.querySelectorAll('.pin');
  const mounted=new Set(project.parts.flatMap(part=>part.holes??[]));
  const selectedNet=breadboardNode(firstPin);
  for (const pin of pins) {
    const id=pin.dataset.pin;
    if (pin.dataset.pinKind==='gpio') pin.dataset.gpioMode=pinMode(project,id);
    pin.setAttribute('aria-pressed',id===firstPin);
    pin.classList.toggle('wired',project.wires.some(({a,b})=>a===id||b===id));
    pin.classList.toggle('occupied',mounted.has(id));
    pin.classList.toggle('linked-hole',Boolean(selectedNet&&pin.dataset.net===selectedNet));
    const guidePin=firstPin==='D1.b'?physicalId(GROUND):circuitNode(firstPin)===GROUND?'D1.b':!firstPin?'D1.b':'';
    pin.classList.toggle('guide-pin',preset==='led' && !activeProbe && id===guidePin && !(analysis?.led.D1>.0001));
    const activeChannels=tool==='dmm'?['red','black']:['ch1','ch2','scope-gnd'];
    const attached=activeChannels.filter(key=>probes[key]===id);
    if (attached.length) {
      pin.style.setProperty('--attached',probeColors[attached[0]]);
      pin.dataset.channel=attached.map(key=>probeLabels[key]).join(' / ');
    } else delete pin.dataset.channel;
  }
  for (const probe of document.querySelectorAll('[data-probe]')) {
    const id=probe.dataset.probe;
    probe.setAttribute('aria-pressed',id===activeProbe);
    probe.style.setProperty('--probe-color',probeColors[id]);
    probe.querySelector('small').textContent=probes[id] ? name(probes[id]) : '핀 선택';
  }
  for (const shortcut of ui['quick-pins'].children) {
    const id=shortcut.dataset.quickPin;
    shortcut.setAttribute('aria-pressed',id===firstPin);
    const guide=firstPin==='D1.b' && id===physicalId(GROUND);
    shortcut.classList.toggle('guide-shortcut',preset==='led' && guide && !activeProbe);
  }
  ui.action.textContent=!ui['field-view'].hidden ? '테스트 상황을 바꿔 작업자 위치와 장치의 출력을 확인하세요.' :
    benchTool==='delete' ? '지울 전선을 누르세요. 전선 목록에서도 삭제할 수 있습니다.' :
    benchTool==='trace' ? '연결 위치를 확인할 전선이나 단자를 선택하세요.' :
    benchTool==='pan' ? '작업 영역을 드래그해 화면을 이동하세요.' :
    benchTool==='move' ? dropHint || (pickedPart ? pickedPart.id+'의 첫 다리를 꽂을 구멍을 선택하세요.' :
      pickedModule ? '선택한 센서를 드래그하거나 회전하세요.' :
      '부품을 드래그하거나 이름을 누른 뒤 꽂을 구멍을 선택하세요.') :
    activeProbe ?
    probeLabels[activeProbe]+' 프로브를 꽂을 핀을 선택하세요.' :
    firstPin ? name(firstPin)+'에 연결할 두 번째 핀을 선택하세요.' :
    '핀 두 개를 차례로 누르거나 드래그해 연결하세요.';
}

function updateGuide() {
  const ready=analysis && (analysis.led.D1 ?? 0)>.0001;
  const messages={
    led:{title:'첫 실습: LED 켜기',body:ready?'LED가 켜졌습니다. 이제 LED의 두 단자 사이 전압을 측정할 수 있습니다.':'LED의 <b>− 단자</b>와 보드의 <b>접지(GND)</b>를 차례대로 누릅니다.'},
    breadboard:{title:'빵판에서 LED 켜기',body:ready?'LED가 켜졌습니다. 전원이 연결된 + 레일의 다른 구멍에서도 전압을 측정해 보세요.':'보드 전원과 접지가 각 레일에 연결되어 있는지 확인하세요.'},
    generated:{title:'자동 배치한 회로',body:'<b>코드 → 실행</b>을 누른 뒤 표시등과 연결을 확인하세요.'},
    gpio:{title:'코드로 LED 제어',body:'<b>코드 → 실행</b>을 누르면 GPIO가 바뀌면서 LED가 깜박입니다. 프로브로 해당 핀을 측정해 보세요.'},
    sensor:{title:'작업자 안전 모니터링',body:'<b>코드 → 실행</b>을 누르고 센서 입력을 바꿔 보세요. <b>센서 위치</b>에서 배선을 바꾼 뒤 디버깅에서 원인을 찾을 수 있습니다.'},
    pwm:{title:'PWM 파형 보기',body:'<b>켜짐 비율</b>을 바꾸면 1번 파형의 전압이 높은 구간이 달라집니다.'},
    rc:{title:'커패시터의 충전과 방전',body:'<b>CH2</b>를 C1의 <b>1</b>번에 꽂아 PWM과 충·방전 파형을 비교하세요.'},
    blank:{title:'회로 만들기',body:'부품을 골라 추가하고, 핀 두 개를 연결해 전류가 흐를 경로를 만들어 보세요.'},
  };
  const {title,body}=messages[preset];
  ui['guide-title'].textContent=title;
  ui['guide-text'].innerHTML=body;
  ui['guide-measure'].hidden=preset!=='led'||!ready;
}

function updateDmm() {
  const mode=ui['dmm-mode'].value;
  const {red,black}=probes;
  const isV=mode==='voltage';
  const isCurrent=mode==='current';
  ui['reading-kind'].textContent={voltage:'직류 전압',current:'직류 전류',resistance:'저항',continuity:'연결 확인'}[mode];
  ui['reading-unit'].textContent=isV?'V':isCurrent?'mA':mode==='resistance'?'Ω':'';
  let reading='—';
  let note='두 측정선을 핀에 연결하면 결과가 표시됩니다.';
  if (isV) {
    if (!analysis.fault && red && black) {
      if (dmmValue == null) {
        reading='측정할 수 없음';
        note='선택한 핀의 전압이 정해지지 않았습니다. 외부 배선을 연결하거나 GPIO 출력으로 설정하세요.';
      } else {
        reading=dmmValue.toFixed(3);
        note= red===black ? '프로브 두 개가 같은 핀을 측정하고 있습니다.' : name(red)+' − '+name(black)+'의 직류 전압입니다.';
      }
    }
  } else if (isCurrent) {
    note='전선 하나를 빼고, 끊어진 두 단자를 프로브로 이어 주세요.';
    if (red && black && !analysis.fault && dmmValue!=null) {
      reading=Math.abs(dmmValue)>.4?'OL':(dmmValue*1000).toFixed(2);
      if (reading==='OL') note='측정 범위를 초과했습니다. 프로브가 회로에 직렬로 연결됐는지 확인하세요.';
    }
  } else {
    const result=resistance(project,red,black);
    if (project.power) {
      note='저항과 도통은 작업대 전원을 끈 뒤 측정하세요.';
      reading='전원 끄기';
    } else if (result!=null) {
      if (mode==='continuity') {
        const connected=result<50;
        reading=connected?'연결됨':'연결 없음';
        note=connected?'50 Ω 미만입니다.':'50 Ω 이상이거나 회로가 열려 있습니다.';
      } else {
        reading=Number.isFinite(result)?result.toFixed(1):'OL';
        note=Number.isFinite(result)?'두 프로브 사이의 등가 저항입니다.':'두 프로브 사이의 저항 경로가 열려 있습니다.';
      }
    }
  }
  if (analysis.fault && (isV || isCurrent)) note=faultLabel[analysis.fault]+'을 해결한 뒤 다시 측정하세요.';
  ui.reading.value=reading;
  ui.reading.classList.toggle('reading-text',reading.length>5 || /^[가-힣]/.test(reading));
  ui['dmm-note'].textContent=note;
}

function drawScope() {
  if (tool!=='scope') return;
  const canvas=ui['scope-chart'];
  canvas.dataset.hasSamples=String(plotted.some(channel=>channel.data.some(value=>value!=null)));
  const {width,height}=canvas.getBoundingClientRect();
  if (!width || !height) return;
  const display=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.round(width*display);
  canvas.height=Math.round(height*display);
  const ctx=canvas.getContext('2d');
  ctx.scale(display,display);
  const left=23,right=width-7,top=7,bottom=height-18;
  const w=right-left,h=bottom-top;
  const scale=Number(ui.vscale.value);
  const tMax=Number(ui.timebase.value);
  const y=value=>top+(4-value/scale)*h/5;
  const x=index=>left+w*index/320;
  ctx.lineWidth=1;
  ctx.font='10px system-ui';
  ctx.fillStyle='#a6bbce';
  for (let i=-1;i<=4;i++) {
    ctx.strokeStyle=i===0?'#617487':'#2b4055';
    ctx.beginPath();ctx.moveTo(left,y(i*scale));ctx.lineTo(right,y(i*scale));ctx.stroke();
    ctx.fillText(Number((i*scale).toFixed(1)),1,y(i*scale)+3);
  }
  for (let i=0;i<=5;i++) {
    const px=left+i*w/5;
    ctx.strokeStyle='#2b4055';
    ctx.beginPath();ctx.moveTo(px,top);ctx.lineTo(px,bottom);ctx.stroke();
    const label=String(Number((i*tMax/5).toFixed(1)));
    ctx.fillText(label,px-(i===5?ctx.measureText(label).width:0),height-3);
  }
  ctx.save();
  ctx.beginPath();ctx.rect(left,top,w,h);ctx.clip();
  plotted.forEach(({data,color})=>{
    ctx.strokeStyle=color;
    ctx.lineWidth=1.7;
    ctx.beginPath();
    let lastMissing=true;
    data.forEach((reading,index)=>{
      if (reading==null) {lastMissing=true;return;}
      if (lastMissing) ctx.moveTo(x(index),y(reading));
      else ctx.lineTo(x(index),y(reading));
      lastMissing=false;
    });
    ctx.stroke();
  });
  const cursor=Number(ui.cursor.value);
  ctx.setLineDash([3,3]);
  ctx.lineWidth=1;
  ctx.strokeStyle='#aec5e1';
  ctx.beginPath();ctx.moveTo(x(cursor),top);ctx.lineTo(x(cursor),bottom);ctx.stroke();
  ctx.restore();
  const readings=plotted.flatMap(({label,data})=>data[cursor]==null?[]:[label+' '+data[cursor].toFixed(2)+' V']);
  ui['cursor-readout'].textContent=readings.length?(cursor*tMax/320).toFixed(2)+' ms · '+readings.join(' / '):'커서 —';
}

let outputLayout='';
function renderOutputs(activeBuzzer) {
  const strip=ui['bench-outputs'];
  const lamps=project.parts.filter(part=>part.kind==='led');
  const hasBuzzer=project.modules?.includes('buzzer');
  const layout=JSON.stringify([lamps.map(({id,color})=>[id,color]),hasBuzzer]);
  strip.hidden=!lamps.length&&!hasBuzzer;
  if(outputLayout!==layout) {
    outputLayout=layout;
    const colorName={green:'초록',yellow:'노랑',red:'빨강'};
    const entries=lamps.map(({id,color='red'})=>{
      const lamp=button('','output-state');
      lamp.dataset.led=id;
      lamp.dataset.color=color;
      lamp.onclick=()=>{
        ui['show-wiring'].click();
        const part=ui.components.querySelector('[data-part="'+CSS.escape(id)+'"]');
        part?.scrollIntoView({block:'nearest',inline:'nearest'});
        part?.querySelector('[data-grip]')?.focus({preventScroll:true});
      };
      const name=document.createElement('span');
      name.className='output-label';
      name.textContent=(lamps.length===1?'LED':colorName[color]+' LED')+' '+id;
      lamp.append(document.createElement('i'),name,document.createElement('strong'));
      return lamp;
    });
    if(hasBuzzer) {
      const alarm=document.createElement('span');
      alarm.className='output-state';
      alarm.dataset.buzzer='';
      const name=document.createElement('span');
      name.textContent='부저';
      alarm.append(name,document.createElement('strong'));
      entries.push(alarm);
    }
    strip.replaceChildren(...entries);
  }
  for(const item of strip.children) {
    const led=item.dataset.led;
    const on=led?(analysis.led[led]??0)>.0001:activeBuzzer;
    const state=on?(led?'켜짐':'울림'):'꺼짐';
    if(item.dataset.active!==String(on)) {
      item.dataset.active=String(on);
      item.querySelector('strong').textContent=state;
    }
  }
}

function requestUpdate() {
  if (updatePending) return;
  updatePending=true;
  requestAnimationFrame(()=>{
    updatePending=false;
    const {red,black}=probes;
    const mode=ui['dmm-mode'].value;
    const ammeter=tool==='dmm' && mode==='current' && red && black ? [red,black] : undefined;
    const hardware=project.modules?.length?benchSensors(project,stimulus):null;
    project.analogSignals=hardware?.analogSignals??{};
    project.timedSignals=hardware?.timedSignals??{};
    const usesPWM=[...project.wires.flatMap(({a,b})=>[a,b]),red,black].some(id=>pinMode(project,id)==='pwm');
    analysis=simulateCircuit(project,{seconds:usesPWM?8/project.frequency:0,points:161,ammeter});
    if(hardware)renderSensorState(hardware);
    const activeBuzzer=buzzerActive(project,analysis.frames[0]);
    renderOutputs(activeBuzzer);
    dock.invalidateDiagnosis();
    ui['sensor-meter-actions'].hidden=!hardware;
    ui['meter-mic-power'].hidden=!project.modules.includes('mic');
    ui['meter-adc-scope'].hidden=!project.modules.includes('mic');
    ui['meter-uart-continuity'].hidden=!project.modules.includes('pi')||!profile.bindings.uartRx;
    ui['meter-uart-scope'].hidden=ui['meter-uart-continuity'].hidden;
    if(!ui['field-view'].hidden)field.update({
      ready:supportsSensorProject()&&(preset==='sensor'||project.modules.includes('tof')),powered:project.power&&!analysis.fault,running:dock.isRunning(),
      state:dock.lastState(),distance:stimulus.distanceCm,route:fieldRoute(hardware),
      lamps:project.parts.filter(part=>part.kind==='led'&&part.color&&analysis.led[part.id]>.0001).map(part=>part.color),
      buzzer:activeBuzzer,
      modules:project.modules,
    });
    if (tool==='scope') {
      const periodMs=1000/project.frequency;
      ui['duty-value'].value=project.duty+'%';
      ui['frequency-value'].value=project.frequency+' Hz';
      ui['pwm-values'].textContent='한 주기 '+periodMs.toFixed(2)+' ms · 켜짐 '+(periodMs*project.duty/100).toFixed(2)+' ms · 무부하 평균 '+(REF_VOLTAGE*project.duty/100).toFixed(3)+' V';
      const timeAnalysis=simulateCircuit(project,{seconds:Number(ui.timebase.value)/1000});
      plotted=['ch1','ch2'].map(key=>({
        data:timeAnalysis.frames.map(frame=>voltageAt(frame,probes[key],probes['scope-gnd'])),
        color: key==='ch1'?'#52ecd4':'#ffc378',label:probeLabels[key],
      }));
      ui['scope-span'].textContent=ui.timebase.value+' ms';
      const missingChannels=plotted.filter((channel,index)=>probes[index?'ch2':'ch1']&&!channel.data.some(Number.isFinite)).map(channel=>channel.label);
      ui['scope-note'].textContent=analysis.fault?faultLabel[analysis.fault]+'으로 출력을 차단했습니다.' :
        !(probes.ch1||probes.ch2)?'CH1을 고른 뒤 파형을 볼 핀을 선택하세요.' :
        missingChannels.length?missingChannels.join('·')+'에서 파형을 측정하지 못했습니다. 연결과 기준 접지를 확인하세요.':
        plotted.some(channel=>channel.data.some(Number.isFinite))?'시간 커서를 움직여 각 채널의 전압을 읽으세요.' :
        '선택한 핀이 기준 전위에 연결돼 있는지 확인하세요.';
      drawScope();
    } else {
      dmmValue=ammeter ? analysis.currents[0] : voltageAt(analysis.frames[0],red,black);
      if (usesPWM && red && black && (mode==='voltage' || mode==='current')) {
        const measured=(ammeter ? analysis.currents : analysis.frames.map(frame=>voltageAt(frame,red,black))).slice(80,-1);
        dmmValue=measured.every(value=>value!=null)?measured.reduce((sum,value)=>sum+value,0)/measured.length:null;
      }
      updateDmm();
    }
    ui.power.setAttribute('aria-pressed',project.power&&!analysis.fault);
    ui.power.lastElementChild.textContent=analysis.fault?faultLabel[analysis.fault]:project.power?'전원 켜짐':'전원 꺼짐';
    ui.power.classList.toggle('fault',!!analysis.fault);
    ui.undo.disabled=!project.wires.length;
    ui['connection-count'].textContent='전선 '+project.wires.length+'개';
    ui.stage.querySelectorAll('[data-kind=led]').forEach(card=>{
      const intensity=(analysis.led[card.dataset.part]??0)>.0001;
      card.dataset.lit=intensity;
    });
    updateGuide();
    renderProbesAndHint();
    renderTrace();
    renderWires();
  });
}

function renderSensorState(hardware) {
  const {data,csi,readings}=hardware;
  const alarm=buzzerActive(project,analysis.frames[0]);
  for(const card of ui['bench-modules'].children) {
    const id=card.dataset.module;
    let ready,text;
    if(id==='buzzer') {
      ready=alarm;text=alarm?'구동 신호 감지':'대기';
    } else if(readings[id]) {
      const reading=readings[id];
      ready=reading.valid;
      text=ready?sensorValueLabel(id,reading.value):'연결 확인';
    } else if(id==='camera') {
      ready=csi;text=csi?'CSI 연결':'CSI 미연결';
    } else {
      ready=Boolean(data.ready[id==='pi'?'camera':id]);
      text=ready?'입력 정상':'연결 확인';
    }
    card.dataset.ready=String(ready);
    card.querySelector('.module-status').textContent=text;
  }
  const current=readings[extraPicker.value];
  if(current) {
    const result=current.valid?'읽은 값 · '+sensorValueLabel(extraPicker.value,current.value):'값을 읽을 수 없습니다. 전원과 단자를 확인하세요.';
    if(ui['extra-sensor-status'].textContent!==result)ui['extra-sensor-status'].textContent=result;
  }
  const state=ui['bench-sensor-state'];
  state.textContent=(preset==='generated'?'기본 안전 판정 참고 · ':'현재 입력 기준 · ')+stateNames[data.decision.state];
  state.dataset.state=data.decision.state;
}

function clearChoice() {firstPin='';activeProbe='';}
function updatePointerTool() {
  ui.stage.dataset.tool=holdingSpace ? 'pan' : benchTool;
}
function chooseBenchTool(next) {
  if (next!==benchTool) {
    clearChoice();
    pickedPart=null;
    pickedModule='';
    dropHint='';
  }
  benchTool=next;
  selectTrace(null);
  updatePointerTool();
  for (const control of document.querySelectorAll('[data-bench-tool]')) {
    control.setAttribute('aria-pressed',String(control.dataset.benchTool===next));
  }
  for (const part of project.parts) {
    ui.components.querySelector('[data-part="'+part.id+'"]')?.classList.toggle('part-picked',pickedPart===part);
  }
  for(const card of ui['bench-modules'].children)card.classList.toggle('part-picked',card.dataset.module===pickedModule);
  ui['rotate-picked'].disabled=!pickedPart&&!pickedModule;
  requestUpdate();
}

function markFootprint(holes=[]) {
  for (const hole of ui.breadboard.querySelectorAll('.drop-hole')) hole.classList.remove('drop-hole');
  for (const id of holes) ui.breadboard.querySelector('[data-pin="'+id+'"]')?.classList.add('drop-hole');
}

function mountingHoles(part,anchor,angle=part.angle??0) {
  const holes=footprint(part.kind,anchor,angle);
  if (!holes) return null;
  const occupied=new Set(project.parts.filter(item=>item!==part).flatMap(item=>item.holes??[]));
  for (const {a,b} of project.wires) {occupied.add(a);occupied.add(b);}
  return holes.some(hole=>occupied.has(hole)) ? null : holes;
}

function mountPart(part,anchor) {
  const holes=mountingHoles(part,anchor);
  if (holes) {
    part.holes=holes;
    pickedPart=null;
    dropHint=part.id+' 장착 위치 · '+holes.map(holeLabel).join(', ')+(breadboardNode(holes[0])===breadboardNode(holes[1])?' · 두 다리가 같은 단자 그룹에 연결됐습니다.':'');
    positionPart(part,ui.components.querySelector('[data-part="'+part.id+'"]'));
    ui['rotate-picked'].disabled=true;
  } else {
    dropHint='빵판에서 두 다리가 들어갈 빈 구멍을 선택하세요.';
  }
  requestUpdate();
  return Boolean(holes);
}

function rotatePart(part) {
  const angle=((part.angle??0)+90)%360;
  if(part.holes) {
    const holes=mountingHoles(part,part.holes[0],angle);
    if(!holes) {dropHint='회전할 위치에 빈 구멍이 필요합니다.';requestUpdate();return;}
    part.holes=holes;
  }
  part.angle=angle;
  dropHint=part.holes&&breadboardNode(part.holes[0])===breadboardNode(part.holes[1]) ?
    part.id+'의 두 다리가 같은 단자 그룹에 연결됐습니다.' : part.id+' · '+angle+'°';
  positionPart(part,ui.components.querySelector('[data-part="'+part.id+'"]'));
  requestUpdate();
}

function rotatePicked() {
  if(pickedPart){rotatePart(pickedPart);return;}
  if(!pickedModule)return;
  const card=ui['bench-modules'].querySelector('[data-module="'+pickedModule+'"]');
  if(!card)return;
  project.moduleLayout??=Object.create(null);
  const previous=project.moduleLayout[pickedModule];
  project.moduleLayout[pickedModule]={x:parseFloat(card.style.left),y:parseFloat(card.style.top),angle:((previous?.angle??0)+90)%360};
  positionModule(card,[...ui['bench-modules'].children].indexOf(card));
  renderWires();
}
ui['rotate-picked'].onclick=rotatePicked;

function holeAt(event) {
  return document.elementsFromPoint(event.clientX,event.clientY).find(element=>element.classList.contains('bread-hole'))?.dataset.pin;
}

function pinAt(event) {
  return event.target.closest('[data-pin]') ?? (event.target.closest('[data-wire]') ?
    document.elementsFromPoint(event.clientX,event.clientY).find(element=>element.matches('[data-pin]')) : null);
}

function setPan(x,y) {
  const limitX=Math.max(0,ui.stage.clientWidth-56);
  const limitY=Math.max(0,ui.stage.clientHeight-56);
  viewOffset={x:clamp(x,-limitX,limitX),y:clamp(y,-limitY,limitY)};
  ui['zoom-layer'].style.translate=viewOffset.x+'px '+viewOffset.y+'px';
}

function viewOrigin() {
  return {x:viewOffset.x-ui.stage.scrollLeft,y:viewOffset.y-ui.stage.scrollTop};
}

function moveView(x,y) {
  ui.stage.scrollTo(Math.max(0,-x),Math.max(0,-y));
  setPan(x+ui.stage.scrollLeft,y+ui.stage.scrollTop);
}

for (const control of document.querySelectorAll('[data-bench-tool]')) {
  control.addEventListener('click',()=>chooseBenchTool(control.dataset.benchTool));
}
function connect(a,b) {
  if (a!==b && !project.wires.some(wire=>wire.a===a&&wire.b===b||wire.a===b&&wire.b===a)) project.wires.push({a,b});
  clearChoice();
  requestUpdate();
}
function fieldRoute(hardware) {
  const link=hardware?.connections.find(item=>item.port==='camera.TX'&&item.present);
  if(!link?.expected)return null;
  return {mode:link.matches?'correct':link.actual?'wrong':'missing',actual:link.actual?name(link.actual):null,
    expected:name(link.expected), canChange:project.wires.filter(({a,b})=>a===link.id||b===link.id).length<=1};
}

ui['field-uart-route'].onchange=()=>{
  const port=modulePort('pi','TX');
  const current=project.wires.filter(({a,b})=>a===port||b===port);
  if(current.length>1)return;
  const desired=ui['field-uart-route'].value;
  const available=project.wires.filter(wire=>!current.includes(wire));
  const reserved=new Set([...available.flatMap(({a,b})=>[a,b]),...Object.values(profile.bindings)].map(circuitNode));
  const inputs=Object.keys(profile.pins).filter(id=>pinMode(project,id)==='input'&&!reserved.has(circuitNode(id)));
  const wrong=inputs.includes('CN9.6')?'CN9.6':inputs[0];
  const target=desired==='correct'?profile.bindings.uartRx:desired==='wrong'?wrong:null;
  if(desired!=='missing'&&!target) {requestUpdate();return;}
  project.wires=available;
  if(target)connect(port,target);
  renderConnectionList();
  requestUpdate();
};

function useMeter(mode, red, black) {
  Object.assign(probes,{red,black});
  ui['dmm-mode'].value=mode;
  selectTool('dmm');
}
function useScope(ch1,ch2,time) {
  Object.assign(probes,{ch1,ch2,'scope-gnd':physicalId(GROUND)});
  ui.timebase.value=time;
  ui.vscale.value='1';
  selectTool('scope');
}
ui['meter-board-power'].onclick=()=>useMeter('voltage',physicalId(SUPPLY),physicalId(GROUND));
ui['meter-mic-power'].onclick=()=>useMeter('voltage',modulePort('mic','VCC'),physicalId(GROUND));
ui['meter-uart-continuity'].onclick=()=>useMeter('continuity',modulePort('pi','TX'),profile.bindings.uartRx);
ui['meter-uart-scope'].onclick=()=>useScope(modulePort('pi','TX'),profile.bindings.uartRx,'1');
ui['meter-adc-scope'].onclick=()=>useScope(profile.bindings.adc,'','5');
function inspectPad(id) {
  const pad=profile.pins[id];
  if (!pad) return true;
  inspectedPad=id;
  const node=circuitNode(id);
  const label=modeLabel[pinMode(project,id)] ?? pinRole[node] ?? '핀 배치 확인용';
  ui['pad-detail'].textContent=describeProfilePad(pad)+' · '+label+(pad.note?' · '+pad.note:'');
  ui['pin-code-actions'].hidden=!pinMode(project,id);
  ui['pin-code'].textContent=formatPadCode(pad);
  ui['board-pins'].querySelector('.inspected-pad')?.classList.remove('inspected-pad');
  ui['board-pins'].querySelector('[data-pin="'+id+'"]')?.classList.add('inspected-pad');
  return Boolean(node);
}
ui['pin-insert'].onclick=()=>dock.insertPin(ui['pin-code'].textContent);
ui['show-pad-labels'].onclick=()=>{
  const shown=ui.stage.toggleAttribute('data-show-pin-numbers');
  ui['show-pad-labels'].setAttribute('aria-pressed',String(shown));
  ui['show-pad-labels'].textContent=shown?'핀 번호 숨기기':'핀 번호 표시';
};
function choosePin(id) {
  if (!inspectPad(id)) return;
  if (activeProbe) {probes[activeProbe]=id;clearChoice();}
  else if (firstPin) return connect(firstPin,id);
  else firstPin=id;
  requestUpdate();
}
function selectTool(next) {
  tool=next;
  clearChoice();
  for (const control of document.querySelectorAll('[data-meter]')) control.setAttribute('aria-pressed',control.dataset.meter===tool);
  ui.dmm.hidden=tool!=='dmm';
  ui.scope.hidden=tool!=='scope';
  requestUpdate();
}
function clearComponent(part) {
  const remove=[pinId(part,'a'),pinId(part,'b')];
  project.wires=project.wires.filter(({a,b})=>!remove.includes(a)&&!remove.includes(b));
  project.parts=project.parts.filter(item=>item!==part);
  for (const key of Object.keys(probes)) if (remove.includes(probes[key])) probes[key]='';
  if (pickedPart===part) pickedPart=null;
  clearChoice();
}
function editPart(id) {
  editing=project.parts.find(part=>part.id===id);
  const info=PARTS[editing.kind];
  ui['part-title'].textContent=editing.id+' · '+info.label;
  ui['value-label'].textContent='값 ('+info.unit+')';
  Object.assign(ui['part-value'],{min:info.min,max:info.max,step:'any',value:editing.value});
  ui['part-scale'].value=editing.scale ?? 100;
  ui['part-color-control'].hidden=editing.kind!=='led';
  ui['part-color'].value=editing.color??'red';
  ui['unmount-part'].hidden=!editing.holes;
  ui['part-edit'].showModal();
}
function removeWire(index) {
  project.wires.splice(index,1);
  renderConnectionList();
  requestUpdate();
}

ui.stage.addEventListener('click',event=>{
  if (suppressClick && event.detail) {suppressClick=false;return;}
  const pin=pinAt(event);
  const edit=event.target.closest('[data-edit]');
  const grip=event.target.closest('[data-grip]');
  const card=event.target.closest('[data-part]');
  const module=event.target.closest('[data-module]');
  const wire=event.target.closest('[data-wire]');
  if (benchTool==='pan' || holdingSpace) return;
  if(event.target.closest('.module-remove,.module-photo'))return;
  if(benchTool==='trace') {
    if(pin) {
      const id=pin.dataset.pin;
      inspectPad(id);
      selectTrace(project.wires.find(({a,b})=>a===id||b===id),id);
    } else if(wire)selectTrace(project.wires[Number(wire.dataset.wire)]);
    return;
  }
  if(benchTool==='delete') {if(wire)removeWire(Number(wire.dataset.wire));return;}
  if (edit) editPart(edit.dataset.edit);
  else if(module&&(event.target.closest('[data-module-grip]')||benchTool==='move')) {
    chooseBenchTool('move');
    pickedModule=module.dataset.module;
    pickedPart=null;
    dropHint='';
    chooseBenchTool('move');
  }
  else if (grip || (benchTool==='move'&&card)) {
    chooseBenchTool('move');
    pickedPart=project.parts.find(part=>part.id===card.dataset.part);
    pickedModule='';
    dropHint='';
    chooseBenchTool('move');
  } else if (benchTool==='move') {
    if (pickedPart && pin?.classList.contains('bread-hole')) mountPart(pickedPart,pin.dataset.pin);
  } else if (pin) choosePin(pin.dataset.pin);
  else if (card) editPart(card.dataset.part);
  else if (!wire) {clearChoice();requestUpdate();}
});
ui.stage.addEventListener('pointerdown',event=>{
  if (panGesture || drag || pinDrag || moduleDrag || (event.button!==0&&event.button!==1)) return;
  suppressClick=false;
  if (benchTool==='pan' || holdingSpace || event.button===1) {
    panGesture={pointer:event.pointerId,x:event.clientX,y:event.clientY,origin:viewOrigin()};
    ui.stage.setPointerCapture(event.pointerId);
    ui.stage.dataset.panning='true';
    event.preventDefault();
    return;
  }
  if(benchTool==='delete')return;
  const pin=pinAt(event);
  const module=event.target.closest('[data-module]');
  if(module&&!event.target.closest('.module-remove,.module-photo')&&(event.target.closest('[data-module-grip]')||benchTool==='move')) {
    const [x,y]=localPoint(event.clientX,event.clientY);
    const id=module.dataset.module;
    moduleDrag={pointer:event.pointerId,card:module,id,x,y,left:parseFloat(module.style.left),top:parseFloat(module.style.top),moved:false};
    event.target.setPointerCapture(event.pointerId);
    return;
  }
  const card=event.target.closest('[data-part]');
  const grip=event.target.closest('[data-grip]');
  if (card && (grip || benchTool==='move'&&!event.target.closest('[data-edit]'))) {
    const part=project.parts.find(item=>item.id===card.dataset.part);
    const [x,y]=localPoint(event.clientX,event.clientY);
    drag={pointer:event.pointerId,part,card,x,y,left:parseFloat(card.style.left),top:parseFloat(card.style.top),moved:false};
    (grip??card).setPointerCapture(event.pointerId);
  } else if (benchTool==='wire' && pin && !activeProbe && circuitNode(pin.dataset.pin)) {
    pinDrag={pointer:event.pointerId,id:pin.dataset.pin,start:[event.clientX,event.clientY],point:null};
    pin.setPointerCapture(event.pointerId);
  }
});
ui.stage.addEventListener('pointermove',event=>{
  if (panGesture?.pointer===event.pointerId) {
    moveView(panGesture.origin.x+event.clientX-panGesture.x,panGesture.origin.y+event.clientY-panGesture.y);
  } else if (moduleDrag?.pointer===event.pointerId) {
    const [x,y]=localPoint(event.clientX,event.clientY);
    const {card,left,top}=moduleDrag;
    if(!moduleDrag.moved&&Math.hypot(x-moduleDrag.x,y-moduleDrag.y)<4)return;
    moduleDrag.moved=true;
    card.style.left=clamp(left+x-moduleDrag.x,8,ui.plane.clientWidth-card.offsetWidth-8)+'px';
    card.style.top=clamp(top+y-moduleDrag.y,8,ui.plane.clientHeight-card.offsetHeight-8)+'px';
    renderWires();
  } else if (drag?.pointer===event.pointerId) {
    const [x,y]=localPoint(event.clientX,event.clientY);
    if (!drag.moved && Math.hypot(x-drag.x,y-drag.y)<4) return;
    drag.moved=true;
    drag.card.style.left=clamp(drag.left+x-drag.x,32,ui.plane.clientWidth-32)+'px';
    drag.card.style.top=clamp(drag.top+y-drag.y,26,ui.plane.clientHeight-32)+'px';
    markFootprint(mountingHoles(drag.part,holeAt(event))??[]);
    renderWires();
  } else if (pinDrag?.pointer===event.pointerId && Math.hypot(event.clientX-pinDrag.start[0],event.clientY-pinDrag.start[1])>7) {
    pinDrag.point=localPoint(event.clientX,event.clientY);
    renderWires();
  }
});
function endPointer(event,canceled=false) {
  if (panGesture?.pointer===event.pointerId) {
    panGesture=null;
    delete ui.stage.dataset.panning;
    suppressClick=!canceled;
    return;
  }
  if(!drag&&!moduleDrag&&!pinDrag)return;
  if(moduleDrag?.pointer===event.pointerId) {
    const {card,id,moved}=moduleDrag;
    moduleDrag=null;
    if(canceled) positionModule(card,[...ui['bench-modules'].children].indexOf(card));
    else if(moved) {
      project.moduleLayout??=Object.create(null);
      project.moduleLayout[id]={x:parseFloat(card.style.left),y:parseFloat(card.style.top),angle:project.moduleLayout[id]?.angle??0};
      suppressClick=true;
    }
  }
  if (drag?.pointer===event.pointerId) {
    const {part,card,moved}=drag;
    drag=null;
    markFootprint();
    if (canceled) positionPart(part,card);
    else if (moved) {
      chooseBenchTool('move');
      pickedPart=null;
      const target=holeAt(event);
      if (target) {
        if (!mountPart(part,target)) positionPart(part,card);
      } else {
        delete part.holes;
        part.onCanvas=true;
        part.x=parseFloat(card.style.left)*100/ui.plane.clientWidth;
        part.y=parseFloat(card.style.top)*100/ui.plane.clientHeight;
        dropHint='';
        positionPart(part,card);
      }
      suppressClick=true;
      requestUpdate();
    }
  }
  if (pinDrag?.pointer===event.pointerId && pinDrag.point && !canceled) {
    const pin=document.elementsFromPoint(event.clientX,event.clientY).find(element=>element.matches('[data-pin]'));
    if (pin && inspectPad(pin.dataset.pin)) connect(pinDrag.id,pin.dataset.pin);
    suppressClick=true;
  }
  if (pinDrag?.pointer===event.pointerId) pinDrag=null;
  renderWires();
}
ui.stage.addEventListener('pointerup',event=>endPointer(event));
ui.stage.addEventListener('pointercancel',event=>endPointer(event,true));

ui.preset.addEventListener('change',()=>{
  pickedPart=null;
  pickedModule='';
  dropHint='';
  chooseBenchTool('wire');
  preset=ui.preset.value;
  syncPresetChoice();
  project=prepareProject(preset);
  probes=defaults();
  stimulus=newStimulus();
  if (preset==='pwm' || preset==='rc') probes.ch1=physicalId(PWM);
  if (preset==='sensor')probes.ch1=profile.bindings.adc;
  ui.frequency.value=project.frequency;ui.duty.value=project.duty;
  clearChoice();
  selectTool(['pwm','rc'].includes(preset)?'scope':'dmm');
  renderComponents();
  renderModules();
  syncStimulus();
  dock.open(preset,selectedBoard);
  if(['sensor','gpio'].includes(preset))dock.show('code',false);
});
ui.power.addEventListener('click',()=>{project.power=!project.power;if(!project.power)dock.cancel('작업대 전원이 꺼져 실행을 멈췄습니다.');requestUpdate();});
ui.undo.addEventListener('click',()=>{if (project.wires.length) removeWire(project.wires.length-1);});
ui['add-part'].addEventListener('click',()=>{
  const kind=ui['part-type'].value;
  if(Object.hasOwn(benchModules,kind)) {
    if(photos.ids.includes(kind)){photos.show(kind);return;}
    project.modules??=[];
    if(!project.modules.includes(kind))project.modules.push(kind);
    renderModules();
    focusPort(modulePort(kind,benchModules[kind].ports[0]));
    return;
  }
  if (project.parts.length>=8) return;
  const {symbol,initial}=PARTS[kind];
  let index=1;
  while (project.parts.some(part=>part.id===symbol+index)) index++;
  let x=56,y=25;
  for (const position of [[56,25],[81,42],[55,59],[81,76],[55,84],[81,19],[81,58],[55,43]]) {
    [x,y]=position;
    if (!project.parts.some(part=>Math.abs(x-part.x)<17&&Math.abs(y-part.y)<13)) break;
  }
  project.parts.push({id:symbol+index,kind,value:initial,x,y});
  syncPartsButton();
  renderComponents();
});
ui['part-type'].onchange=()=>syncPartsButton();
function syncPartsButton() {
  const kind=ui['part-type'].value;
  ui['add-part'].disabled=Object.hasOwn(benchModules,kind) ? project.modules?.includes(kind) : project.parts.length>=8;
  if(photos.ids.includes(kind))ui['sensor-guide-choice'].value=kind;
}
ui['cancel-part'].addEventListener('click',()=>ui['part-edit'].close());
ui['rotate-part'].onclick=()=>{
  rotatePart(editing);
  ui['part-edit'].close();
};
ui['unmount-part'].addEventListener('click',()=>{
  delete editing.holes;
  delete editing.onCanvas;
  ui['part-edit'].close();
  renderComponents();
});
ui['part-form'].addEventListener('submit',event=>{
  event.preventDefault();
  editing.value=ui['part-value'].valueAsNumber;
  editing.scale=ui['part-scale'].valueAsNumber;
  if(editing.kind==='led')editing.color=ui['part-color'].value;
  ui['part-edit'].close();
  renderComponents();
});
ui['remove-part'].addEventListener('click',()=>{
  clearComponent(editing);
  syncPartsButton();
  ui['part-edit'].close();
  renderComponents();
});

for (const control of document.querySelectorAll('[data-meter]')) control.addEventListener('click',()=>selectTool(control.dataset.meter));
for (const control of document.querySelectorAll('[data-probe]')) control.addEventListener('click',()=>{
  chooseBenchTool('wire');
  firstPin='';
  activeProbe=activeProbe===control.dataset.probe?'':control.dataset.probe;
  requestUpdate();
});
ui['guide-measure'].addEventListener('click',()=>{
  chooseBenchTool('wire');
  selectTool('dmm');
  ui['dmm-mode'].value='voltage';
  activeProbe='red';
  ui.action.scrollIntoView({block:'nearest',behavior:'smooth'});
  requestUpdate();
});
for (const control of [ui['dmm-mode'],ui.timebase]) control.addEventListener('change',requestUpdate);
for (const control of [ui.vscale,ui.cursor]) control.addEventListener('input',drawScope);
for (const key of ['frequency','duty']) ui[key].addEventListener('input',()=>{
  if (ui[key].value!==''&&ui[key].checkValidity()) project[key]=ui[key].valueAsNumber;
  else ui[key].value=project[key];
  requestUpdate();
});

function renderConnectionList() {
  const list=ui['connection-list'];
  list.replaceChildren(...project.wires.map(({a,b},index)=>{
    const row=document.createElement('div');
    const description=document.createElement('span');
    description.textContent=name(a)+' ↔ '+name(b);
    const trace=button('위치 보기');
    trace.setAttribute('aria-label',description.textContent+' 위치 보기');
    trace.addEventListener('click',()=>{
      ui.options.close();
      chooseBenchTool('trace');
      selectTrace(project.wires[index]);
      ui['trace-from'].focus();
    });
    const remove=button('빼기');
    remove.setAttribute('aria-label',description.textContent+' 전선 빼기');
    remove.addEventListener('click',()=>removeWire(index));
    row.append(description,trace,remove);
    return row;
  }));
  if (!project.wires.length) list.textContent='연결된 전선이 없습니다.';
}
function renderPinmap() {
  const query=ui['pinmap-query'].value.trim().toUpperCase();
  const candidates=query ? Object.values(profile.pins).filter(pin=>[pin.id,pin.name,pin.net].some(entry=>entry.toUpperCase().includes(query))) :
    profile.headers[ui['header-choice'].value];
  const configuring=pinPickerMode==='gpio';
  const examining=pinPickerMode==='inspect';
  const pins=configuring ? candidates.filter(pin=>pinMode(project,pin.id)) : candidates;
  ui['pinmap-mode'].textContent=configuring ? '입력이나 출력으로 설정할 GPIO를 고르세요.' :
    examining?'핀을 선택하면 화면에 헤더 번호와 코딩용 이름이 표시됩니다.':
    activeProbe ? probeLabels[activeProbe]+'를 꽂을 핀을 선택하세요.' :
    firstPin ? name(firstPin)+'에 연결할 핀을 선택하세요.' : '핀을 누르면 배선을 시작합니다. 배선 가능 표시가 있는 핀에 프로브를 꽂을 수도 있습니다.';
  ui['pinmap-list'].replaceChildren(...pins.map(pin=>{
    const choice=button('', 'pinmap-choice');
    const label=document.createElement('b');
    label.textContent=pin.id;
    const text=document.createElement('span');
    text.textContent=pin.name+(pin.name===pin.net?'':' / '+pin.net)+(pin.note?' · '+pin.note:'');
    const node=circuitNode(pin.id);
    const kind=document.createElement('small');
    kind.className='pin-kind';
    kind.dataset.usable=String(Boolean(node));
    kind.textContent=configuring ? modeLabel[pinMode(project,pin.id)] : node ? '배선 가능' : '배치 확인용';
    choice.append(label, text, kind);
    choice.onclick=()=>{
      if(configuring){selectGpio(pin.id);return;}
      if(examining){inspectPad(pin.id);ui.pinmap.close();focusPort(pin.id);return;}
      choosePin(pin.id);
      if (node) ui.pinmap.close();
      else ui['pinmap-mode'].textContent=ui['pad-detail'].textContent;
    };
    return choice;
  }));
  if (!pins.length) ui['pinmap-list'].textContent='일치하는 핀이 없습니다.';
}
ui['pinmap-query'].addEventListener('input',renderPinmap);
ui['header-choice'].addEventListener('change',()=>{
  ui['pinmap-query'].value='';
  renderPinmap();
});
function selectGpio(id) {
  gpioPad=id;
  const input=ui['gpio-mode'];
  const hasPWM=circuitNode(id)===PWM;
  input.querySelector('option[value=pwm]').hidden=!hasPWM;
  input.querySelector('option[value=pwm]').disabled=!hasPWM;
  input.value=pinMode(project,id);
  ui['gpio-pad-name'].textContent=name(id);
  ui['gpio-status'].textContent='';
  ui['gpio-setting'].hidden=false;
  input.focus();
}

function openPinPicker(mode) {
  pinPickerMode=mode;
  const configuring=mode==='gpio';
  ui['pinmap-title'].textContent=profile.name+(configuring?' GPIO 설정':' 핀 배치');
  ui['gpio-setting'].hidden=true;
  gpioPad='';
  renderPinmap();
  ui.pinmap.showModal();
  if(configuring && inspectedPad && pinMode(project,inspectedPad)) selectGpio(inspectedPad);
}

ui['pinmap-open'].addEventListener('click',()=>openPinPicker('wire'));
ui['pin-list-open'].addEventListener('click',()=>openPinPicker('wire'));
ui['gpio-open'].addEventListener('click',()=>openPinPicker('gpio'));
ui['gpio-apply'].addEventListener('click',()=>{
  if(!setPinMode(project,gpioPad,ui['gpio-mode'].value)) return;
  inspectPad(gpioPad);
  ui['gpio-status'].textContent=name(gpioPad)+' · '+modeLabel[pinMode(project,gpioPad)]+' 적용';
  renderPinmap();
  requestUpdate();
});
for (const [key,setup] of [['help',null],['options',renderConnectionList]]) {
  byId(key+'-open').addEventListener('click',()=>{setup?.();byId(key).showModal();});
}
document.addEventListener('keydown',event=>{
  const wire=event.target.closest?.('[data-wire]');
  if(benchTool==='trace'&&wire&&['Enter',' '].includes(event.key)) {
    event.preventDefault();
    selectTrace(project.wires[Number(wire.dataset.wire)]);
    ui['trace-from'].focus();
    return;
  }
  if(benchTool==='delete'&&wire&&['Enter',' '].includes(event.key)) {
    event.preventDefault();
    removeWire(Number(wire.dataset.wire));
    ui.stage.focus();
    return;
  }
  if (event.key==='Escape') {
    if (document.querySelector('dialog[open]')) return;
    if (desk.classList.contains('is-expanded') && !document.fullscreenElement) setExpanded(false);
    clearChoice();
    pickedPart=null;
    pickedModule='';
    dropHint='';
    chooseBenchTool(benchTool);
  }
  if (event.code==='Space' && event.target===ui.stage) {
    event.preventDefault();
    holdingSpace=true;
    updatePointerTool();
  }
  if (event.target===ui.stage && (benchTool==='pan'||holdingSpace)) {
    const offsets={ArrowUp:[0,40],ArrowDown:[0,-40],ArrowLeft:[40,0],ArrowRight:[-40,0]};
    const step=offsets[event.key];
    if (step) {
      event.preventDefault();
      const {x,y}=viewOrigin();
      moveView(x+step[0],y+step[1]);
    }
  }
});
function releaseSpace() {holdingSpace=false;updatePointerTool();}
document.addEventListener('keyup',event=>{if (event.code==='Space') releaseSpace();});
window.addEventListener('blur',releaseSpace);

ui.breadboard.addEventListener('keydown',event=>{
  const pin=event.target.closest('.bread-hole');
  if (!pin) return;
  const {row,column}=readHole(pin.dataset.pin);
  const rows=railRows.slice(0,2).concat([...terminalRows],railRows.slice(2));
  const rowShift={ArrowUp:-1,ArrowDown:1};
  const columnShift={ArrowLeft:-1,ArrowRight:1};
  if (!(event.key in rowShift || event.key in columnShift)) return;
  event.preventDefault();
  const nextRow=rows[clamp(rows.indexOf(row)+(rowShift[event.key]??0),0,rows.length-1)];
  const nextColumn=clamp(column+(columnShift[event.key]??0),1,nextRow.length===2?railColumns:terminalColumns);
  const next=ui.breadboard.querySelector('[data-pin="'+holeId(nextRow,nextColumn)+'"]');
  ui.breadboard.querySelector('.bread-hole[tabindex="0"]').tabIndex=-1;
  next.tabIndex=0;
  next.focus();
});

function setExpanded(expanded) {
  desk.classList.toggle('is-expanded',expanded);
  document.body.classList.toggle('bench-expanded',expanded);
  ui.fullscreen.textContent=expanded?'전체 화면 닫기':'전체 화면';
  ui.fullscreen.setAttribute('aria-pressed',String(expanded));
}
document.addEventListener('fullscreenchange',()=>{
  setExpanded(document.fullscreenElement===desk);
  if (document.fullscreenElement!==desk) desk.scrollTop=0;
});
ui.fullscreen.addEventListener('click',async()=>{
  if (desk.classList.contains('is-expanded')) {
    if (document.fullscreenElement===desk) await document.exitFullscreen();
    else setExpanded(false);
    return;
  }
  if (document.fullscreenEnabled && desk.requestFullscreen) {
    try {await desk.requestFullscreen();return;}
    catch { /* Embedded or restricted browsers can use the in-page view. */ }
  }
  setExpanded(true);
});

function setGeometry(keepCenter=true) {
  const stage=ui.stage;
  const width=stage.clientWidth, viewportHeight=stage.clientHeight;
  if(!width || !viewportHeight) return;
  const zoom=+ui['bench-zoom'].value;
  const previous=Number(stage.dataset.zoom ?? 1);
  const centerX=(stage.scrollLeft+width/2)/previous;
  const centerY=(stage.scrollTop+viewportHeight/2)/previous;
  const boardScale=+ui['board-size'].value/100;
  const narrow=width<570;
  const boardWidth=Math.min(narrow?width*.83*boardRatio:width*.29,233,355*boardRatio)*boardScale;
  const boardHeight=boardWidth/boardRatio;
  const moduleCount=project.modules?.length??0;
  const topArea=moduleCount&&!narrow?Math.min(viewportHeight,Math.max(416,boardHeight+30)):viewportHeight;
  const boardLeft=narrow?Math.max(7,(width-boardHeight)/2):Math.max(14,width*.045);
  const gap=Math.max(16,width*.043);
  const pitch=clamp((width-(narrow?0:boardLeft+boardWidth+gap)-18)/32,6,narrow?10:11.5);
  const breadWidth=pitch*32;
  const breadHeight=pitch*19.1;
  const breadLeft=narrow?(width-breadWidth)/2:boardLeft+boardWidth+gap+Math.max(0,(width-boardLeft-boardWidth-gap-breadWidth-18)/2);
  const breadTop=narrow?boardWidth+34:Math.max(24,(topArea-breadHeight-134)/2);
  const baseHeight=Math.max(topArea,Math.ceil(narrow?boardWidth+30:boardHeight+30),Math.ceil(breadTop+breadHeight+122));
  const moduleColumns=Math.max(1,Math.floor(width/158));
  const moduleWidth=Math.min(188,(width-24-8*(moduleColumns-1))/moduleColumns);
  const moduleTop=baseHeight+12;
  const height=Math.max(viewportHeight,moduleCount?moduleTop+Math.ceil(moduleCount/moduleColumns)*104+9:baseHeight);
  const sceneWidth=Math.max(width,Math.ceil(narrow?boardLeft+boardHeight+12:breadLeft+breadWidth+12));
  benchLayout={tray:{x:breadLeft+32,y:breadTop+breadHeight+31,width:breadWidth-64,height:69},partSpan:clamp(pitch*3.3,31,43),moduleTop,moduleWidth,moduleColumns};
  Object.assign(ui['zoom-extent'].style,{width:Math.ceil(sceneWidth*zoom)+'px',height:Math.ceil(height*zoom)+'px'});
  Object.assign(ui['zoom-layer'].style,{width:sceneWidth+'px',height:height+'px',transform:'scale('+zoom+')'});
  ui.plane.style.setProperty('--board-width',boardWidth+'px');
  ui.plane.style.setProperty('--board-left',boardLeft+'px');
  ui.plane.style.setProperty('--board-top',(narrow?boardWidth+14:Math.max(14,(baseHeight-boardHeight)/2))+'px');
  ui.plane.style.setProperty('--board-angle',narrow?'-90deg':'0deg');
  ui.plane.style.setProperty('--parts-scale',+ui['parts-size'].value/100);
  Object.assign(ui.breadboard.style,{left:breadLeft+'px',top:breadTop+'px'});
  ui.breadboard.style.setProperty('--pitch',pitch+'px');
  for (const card of ui.components.children) positionPart(project.parts.find(part=>part.id===card.dataset.part),card);
  for(const [index,card] of [...ui['bench-modules'].children].entries())positionModule(card,index);
  setPan(viewOffset.x,viewOffset.y);
  stage.dataset.zoom=zoom;
  if(keepCenter && zoom!==previous) stage.scrollTo(centerX*zoom-width/2,centerY*zoom-viewportHeight/2);
  ui['board-size-value'].value=ui['board-size'].value+'%';
  ui['parts-size-value'].value=ui['parts-size'].value+'%';
  const select=ui['bench-zoom'];
  ui['zoom-in'].disabled=select.selectedIndex===select.length-1;
  ui['zoom-out'].disabled=select.selectedIndex===0;
  renderWires();
}

function resetView(resetZoom=true) {
  if (resetZoom) ui['bench-zoom'].value='1';
  setPan(0,0);
  ui.stage.scrollTo(0,0);
  if (resetZoom) setGeometry(false);
}

fillBoardChoices(ui['bench-board'],profiles,selectedBoard);
ui['bench-board'].addEventListener('change',()=>selectBoard(ui['bench-board'].value));
ui['add-board'].addEventListener('click',()=>ui['bench-board-file'].click());
ui['bench-board-file'].addEventListener('change',async()=>{
  const input=ui['bench-board-file'];
  if(!input.files[0])return;
  try {
    const {id,profile:next,saved}=await addBoard(input.files[0]);
    const replacement=Object.hasOwn(profiles,id);
    profiles[id]=next;
    circuits.delete(id);
    fillBoardChoices(ui['bench-board'],profiles,id);
    selectBoard(id,replacement);
    if(!saved)boardMessage(next.name+' · 현재 탭에서 쓸 수 있습니다. 브라우저 저장 공간을 확인하세요.');
  } catch(error) {boardMessage('핀맵을 열 수 없습니다. '+error.message);}
  finally {input.value='';}
});
for(const [id,delta] of [['zoom-out',-1],['zoom-in',1]]) ui[id].addEventListener('click',()=>{
  ui['bench-zoom'].selectedIndex+=delta;
  setGeometry();
});
for(const id of ['bench-zoom','board-size','parts-size']) ui[id].addEventListener('input',()=>setGeometry());
ui['fit-view'].addEventListener('click',()=>resetView());
ui['reset-size'].addEventListener('click',()=>{
  ui['board-size'].value='100';ui['parts-size'].value='100';
  resetView();
});
new ResizeObserver(()=>{setGeometry(false);drawScope();}).observe(ui.stage);
new ResizeObserver(drawScope).observe(ui['scope-chart']);
if(!profile.bindings.pwm) ui.preset.value='led';
ui['bench-module-options'].replaceChildren(...Object.entries(benchModules).map(([id,info])=>new Option(info.name,id)));
renderBreadboard();
renderBoard();
renderComponents();
renderModules();
syncStimulus();
dock.open(preset,selectedBoard);
if(new URLSearchParams(location.search).get('lab')==='safety'&&supportsSensorProject()) {
  ui.preset.value='sensor';
  ui.preset.dispatchEvent(new Event('change'));
  ui['show-field'].click();
}
