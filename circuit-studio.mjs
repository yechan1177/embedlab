import {
  GROUND, SUPPLY, SUPPLY_5V, PWM, REF_VOLTAGE, PARTS, createProject, pinId, simulateCircuit, resistance, voltage, electricalNode, pinMode, setPinMode,
} from './circuit-engine.mjs?v=23';
import {H743_PROFILE} from './board-profiles.mjs';
import {addBoard, defaultBoardChoice, describeProfilePad, fillBoardChoices, listBoards, mountBoardVisual,rememberBoardChoice} from './workbench-boards.mjs';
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
  const circuit = createProject(preset);
  circuit.profile=profile;
  circuit.wires = circuit.wires.map(({a,b})=>({a:physicalId(a), b:physicalId(b)}));
  return circuit;
}

const byId = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el=>[el.id,el]));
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
let suppressClick = false;
let analysis, dmmValue, plotted = [];
let updatePending = false;

function defaults() {
  return {red:'',black:physicalId(GROUND),ch1:'',ch2:'','scope-gnd':physicalId(GROUND)};
}

function name(id) {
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
    if(node)terminal.dataset.pinKind=pinRole[node]?'rail':'gpio';
    if(quick) terminal.classList.add(quick.className);
    if(pad.number===1) terminal.dataset.first='';
    return terminal;
  });
  ui['quick-pins'].replaceChildren(...Array.from(shortcuts,([id,{label}])=>{
    const shortcut=button(label);
    shortcut.dataset.quickPin=id;
    shortcut.title=name(id);
    shortcut.addEventListener('click',()=>choosePin(id));
    return shortcut;
  }));
  ui['header-choice'].replaceChildren(...Object.keys(profile.headers).map(header=>new Option(header,header)));
  ui['pinmap-title'].textContent=profile.name+' 핀 배치';
  ui['pinmap-source'].href=profile.source;
  ui['schematic-link'].hidden=profile!==H743_PROFILE;
  ui['pinmap-query'].value='';
  inspectedPad='';
  const pins=Object.values(profile.pins);
  const usable=pins.filter(pad=>circuitNode(pad.id)).length;
  ui['pad-detail'].textContent='배선·측정 가능 '+usable+'개 · 전체 '+pins.length+'개 핀';
  ui['gpio-open'].disabled=!pins.some(pad=>pinMode(project,pad.id));
  for(const value of ['pwm','rc']) ui.preset.querySelector('option[value='+value+']').disabled=!profile.bindings.pwm;
  setGeometry(false);
}

function boardMessage(message) {
  ui['board-message'].textContent=message;
  ui['board-message'].hidden=!message;
}

function selectBoard(id,reset=false) {
  if(!Object.hasOwn(profiles,id) || (id===selectedBoard && !reset)) return;
  if(!reset || id!==selectedBoard) circuits.set(selectedBoard,{project,preset,probes,tool});
  selectedBoard=id;
  profile=profiles[id];
  const compatible=profile.bindings.pwm || !['pwm','rc'].includes(preset) ? preset : 'led';
  const saved=reset ? null : circuits.get(id);
  preset=saved?.preset ?? compatible;
  project=saved?.project ?? prepareProject(preset);
  probes=saved?.probes ?? defaults();
  if(!saved && ['pwm','rc'].includes(preset)) probes.ch1=physicalId(PWM);
  ui.preset.value=preset;
  ui.frequency.value=project.frequency;ui.duty.value=project.duty;
  ui['add-part'].disabled=project.parts.length>=8;
  selectTool(saved?.tool ?? (['pwm','rc'].includes(preset)?'scope':'dmm'));
  renderBoard();
  renderComponents();
  ui.stage.scrollTo(0,0);
  boardMessage(profile.name+' · '+(saved?'이전에 작업한 배선을 불러왔습니다.':'선택한 보드에서 회로를 열었습니다.'));
  rememberBoardChoice(id);
  try {localStorage.setItem(profileKey,id);} catch {}
}

function renderComponents() {
  ui.components.replaceChildren(...project.parts.map(part=>{
    const info=PARTS[part.kind];
    const card=document.createElement('div');
    card.className='component';
    card.dataset.part=part.id;
    card.dataset.kind=part.kind;
    card.style.left=part.x+'%';
    card.style.top=part.y+'%';
    card.style.setProperty('--component-scale',(part.scale ?? 100)/100);
    const top=document.createElement('div');
    top.className='part-top';
    const grip=button(part.id + ' ' + info.label,'part-grip');
    grip.dataset.grip=part.id;
    grip.title='드래그하여 이동';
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
    card.append(top,body,value);
    return card;
  }));
  requestUpdate();
}

function localPoint(x,y) {
  const layer=ui['zoom-layer'].getBoundingClientRect();
  const scale=+ui['bench-zoom'].value;
  const px=(x-layer.left)/scale, py=(y-layer.top)/scale;
  if (ui.stage.dataset.view!=='angled') return [px,py];
  const cx=ui.plane.clientWidth/2, cy=ui.plane.clientHeight/2;
  // CSS rotates the plane without perspective, so the screen projection is affine.
  const transform=new DOMMatrix(getComputedStyle(ui.plane).transform);
  const projected=new DOMMatrix([transform.m11,transform.m12,transform.m21,transform.m22,transform.m41,transform.m42]);
  const local=projected.inverse().transformPoint(new DOMPoint(px-cx,py-cy));
  return [local.x+cx,local.y+cy];
}
function coord(pin) {
  const rect=ui.stage.querySelector('[data-pin="'+pin+'"]')?.getBoundingClientRect();
  return rect ? localPoint(rect.x+rect.width/2,rect.y+rect.height/2) : null;
}
function exitDirection(pin) {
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
    const title=document.createElementNS('http://www.w3.org/2000/svg','title');
    const {a,b}=project.wires[index];
    title.textContent=name(a)+' ↔ '+name(b)+' · 선택하면 제거';
    link.append(title);
  }
  return link;
}
function renderWires() {
  const paths=project.wires.flatMap(({a,b},index)=>{
    const start=coord(a), end=coord(b);
    return start && end ? [plotWire(start,end,colors[index%colors.length],index)] : [];
  });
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

function renderProbesAndHint() {
  const pins=ui.stage.querySelectorAll('.pin');
  for (const pin of pins) {
    const id=pin.dataset.pin;
    if (pin.dataset.pinKind==='gpio') pin.dataset.gpioMode=pinMode(project,id);
    pin.setAttribute('aria-pressed',id===firstPin);
    pin.classList.toggle('wired',project.wires.some(({a,b})=>a===id||b===id));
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
  ui.action.textContent=activeProbe ?
    probeLabels[activeProbe]+' 프로브를 꽂을 핀을 선택하세요.' :
    firstPin ? name(firstPin)+'에 연결할 두 번째 핀을 선택하세요.' :
    '핀 두 개를 차례로 누르거나 드래그해 연결하세요.';
}

function updateGuide() {
  const ready=analysis && (analysis.led.D1 ?? 0)>.0001;
  const messages={
    led:{title:'첫 실습: LED 켜기',body:ready?'LED가 켜졌습니다. 이제 LED의 두 단자 사이 전압을 측정할 수 있습니다.':'LED의 <b>− 단자</b>와 보드의 <b>접지(GND)</b>를 차례대로 누릅니다.'},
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

function requestUpdate() {
  if (updatePending) return;
  updatePending=true;
  requestAnimationFrame(()=>{
    updatePending=false;
    const {red,black}=probes;
    const mode=ui['dmm-mode'].value;
    const ammeter=tool==='dmm' && mode==='current' && red && black ? [red,black] : undefined;
    const usesPWM=[...project.wires.flatMap(({a,b})=>[a,b]),red,black].some(id=>pinMode(project,id)==='pwm');
    analysis=simulateCircuit(project,{seconds:usesPWM?8/project.frequency:0,points:161,ammeter});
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
      ui['scope-note'].textContent=analysis.fault?faultLabel[analysis.fault]+'으로 출력을 차단했습니다.' :
        !(probes.ch1||probes.ch2)?'CH1을 고른 뒤 파형을 볼 핀을 선택하세요.' :
        plotted.some(channel=>channel.data.some(value=>value!=null))?'시간 커서를 움직여 각 채널의 전압을 읽으세요.' :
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
    renderWires();
  });
}

function clearChoice() {firstPin='';activeProbe='';}
function connect(a,b) {
  if (a!==b && !project.wires.some(wire=>wire.a===a&&wire.b===b||wire.a===b&&wire.b===a)) project.wires.push({a,b});
  clearChoice();
  requestUpdate();
}
function inspectPad(id) {
  const pad=profile.pins[id];
  if (!pad) return true;
  inspectedPad=id;
  const node=circuitNode(id);
  const label=modeLabel[pinMode(project,id)] ?? pinRole[node] ?? '핀 배치 확인용';
  ui['pad-detail'].textContent=describeProfilePad(pad)+' · '+label+(pad.note?' · '+pad.note:'');
  return Boolean(node);
}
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
  clearChoice();
}
function editPart(id) {
  editing=project.parts.find(part=>part.id===id);
  const info=PARTS[editing.kind];
  ui['part-title'].textContent=editing.id+' · '+info.label;
  ui['value-label'].textContent='값 ('+info.unit+')';
  Object.assign(ui['part-value'],{min:info.min,max:info.max,step:'any',value:editing.value});
  ui['part-scale'].value=editing.scale ?? 100;
  ui['part-edit'].showModal();
}
function removeWire(index) {
  project.wires.splice(index,1);
  renderConnectionList();
  requestUpdate();
}

ui.stage.addEventListener('click',event=>{
  if (suppressClick) {suppressClick=false;return;}
  const pin=event.target.closest('[data-pin]');
  const edit=event.target.closest('[data-edit]');
  const wire=event.target.closest('[data-wire]');
  if (pin) choosePin(pin.dataset.pin);
  else if (edit) editPart(edit.dataset.edit);
  else if (wire) removeWire(Number(wire.dataset.wire));
  else {clearChoice();requestUpdate();}
});
ui.stage.addEventListener('pointerdown',event=>{
  if (event.button!==0) return;
  suppressClick=false;
  const grip=event.target.closest('[data-grip]');
  const pin=event.target.closest('[data-pin]');
  if (grip) {
    const part=project.parts.find(item=>item.id===grip.dataset.grip);
    drag={part,original:{x:part.x,y:part.y},start:localPoint(event.clientX,event.clientY),card:grip.closest('[data-part]')};
    grip.setPointerCapture(event.pointerId);
  } else if (pin && !activeProbe && circuitNode(pin.dataset.pin)) {
    pinDrag={id:pin.dataset.pin,start:[event.clientX,event.clientY],point:null};
    pin.setPointerCapture(event.pointerId);
  }
});
ui.stage.addEventListener('pointermove',event=>{
  if (drag) {
    const {start,part,original,card}=drag;
    const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
    const [x,y]=localPoint(event.clientX,event.clientY);
    part.x=clamp(original.x+(x-start[0])*100/ui.plane.clientWidth,18,82);
    part.y=clamp(original.y+(y-start[1])*100/ui.plane.clientHeight,11,88);
    card.style.left=part.x+'%';
    card.style.top=part.y+'%';
    card.style.setProperty('--component-scale',(part.scale ?? 100)/100);
    renderWires();
  } else if (pinDrag && Math.hypot(event.clientX-pinDrag.start[0],event.clientY-pinDrag.start[1])>7) {
    pinDrag.point=localPoint(event.clientX,event.clientY);
    renderWires();
  }
});
ui.stage.addEventListener('pointerup',event=>{
  if (pinDrag?.point) {
    const pin=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-pin]');
    if (pin && inspectPad(pin.dataset.pin)) connect(pinDrag.id,pin.dataset.pin);
    suppressClick=true;
  }
  drag=null;pinDrag=null;renderWires();
});
ui.stage.addEventListener('pointercancel',()=>{drag=null;pinDrag=null;renderWires();});

ui.preset.addEventListener('change',()=>{
  preset=ui.preset.value;
  project=prepareProject(preset);
  probes=defaults();
  if (preset==='pwm' || preset==='rc') probes.ch1=physicalId(PWM);
  ui.frequency.value=project.frequency;ui.duty.value=project.duty;
  clearChoice();
  selectTool(['pwm','rc'].includes(preset)?'scope':'dmm');
  renderComponents();
});
ui.power.addEventListener('click',()=>{project.power=!project.power;requestUpdate();});
ui.undo.addEventListener('click',()=>{if (project.wires.length) removeWire(project.wires.length-1);});
ui['add-part'].addEventListener('click',()=>{
  if (project.parts.length>=8) return;
  const kind=ui['part-type'].value;
  const {symbol,initial}=PARTS[kind];
  let index=1;
  while (project.parts.some(part=>part.id===symbol+index)) index++;
  let x=56,y=25;
  for (const position of [[56,25],[81,42],[55,59],[81,76],[55,84],[81,19],[81,58],[55,43]]) {
    [x,y]=position;
    if (!project.parts.some(part=>Math.abs(x-part.x)<17&&Math.abs(y-part.y)<13)) break;
  }
  project.parts.push({id:symbol+index,kind,value:initial,x,y});
  ui['add-part'].disabled=project.parts.length>=8;
  renderComponents();
});
ui['cancel-part'].addEventListener('click',()=>ui['part-edit'].close());
ui['part-form'].addEventListener('submit',event=>{
  event.preventDefault();
  editing.value=ui['part-value'].valueAsNumber;
  editing.scale=ui['part-scale'].valueAsNumber;
  ui['part-edit'].close();
  renderComponents();
});
ui['remove-part'].addEventListener('click',()=>{
  clearComponent(editing);
  ui['add-part'].disabled=false;
  ui['part-edit'].close();
  renderComponents();
});

for (const control of document.querySelectorAll('[data-meter]')) control.addEventListener('click',()=>selectTool(control.dataset.meter));
for (const control of document.querySelectorAll('[data-probe]')) control.addEventListener('click',()=>{
  firstPin='';
  activeProbe=activeProbe===control.dataset.probe?'':control.dataset.probe;
  requestUpdate();
});
ui['guide-measure'].addEventListener('click',()=>{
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
    const remove=button('빼기');
    remove.setAttribute('aria-label',description.textContent+' 전선 빼기');
    remove.addEventListener('click',()=>removeWire(index));
    row.append(description,remove);
    return row;
  }));
  if (!project.wires.length) list.textContent='연결된 전선이 없습니다.';
}
function renderPinmap() {
  const query=ui['pinmap-query'].value.trim().toUpperCase();
  const candidates=query ? Object.values(profile.pins).filter(pin=>[pin.id,pin.name,pin.net].some(entry=>entry.toUpperCase().includes(query))) :
    profile.headers[ui['header-choice'].value];
  const configuring=pinPickerMode==='gpio';
  const pins=configuring ? candidates.filter(pin=>pinMode(project,pin.id)) : candidates;
  ui['pinmap-mode'].textContent=configuring ? '입력이나 출력으로 설정할 GPIO를 고르세요.' :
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
  if (event.key==='Escape') {clearChoice();requestUpdate();}
});
ui.preset.addEventListener('change',()=>{ui['add-part'].disabled=false;});
function setGeometry(keepCenter=true) {
  const stage=ui.stage;
  const width=stage.clientWidth, viewportHeight=stage.clientHeight;
  if(!width || !viewportHeight) return;
  const zoom=+ui['bench-zoom'].value;
  const previous=Number(stage.dataset.zoom ?? 1);
  const centerX=(stage.scrollLeft+width/2)/previous;
  const centerY=(stage.scrollTop+viewportHeight/2)/previous;
  const boardScale=+ui['board-size'].value/100;
  const boardWidth=Math.min(width*.38,231, (viewportHeight-38)*boardRatio)*boardScale;
  const height=Math.max(viewportHeight,Math.ceil(boardWidth/boardRatio+36));
  Object.assign(ui['zoom-extent'].style,{width:Math.ceil(width*zoom)+'px',height:Math.ceil(height*zoom)+'px'});
  Object.assign(ui['zoom-layer'].style,{width:width+'px',height:height+'px',transform:'scale('+zoom+')'});
  ui.plane.style.setProperty('--board-width',boardWidth+'px');
  ui.plane.style.setProperty('--parts-scale',+ui['parts-size'].value/100);
  stage.dataset.zoom=zoom;
  if(keepCenter && zoom!==previous) stage.scrollTo(centerX*zoom-width/2,centerY*zoom-viewportHeight/2);
  ui['board-size-value'].value=ui['board-size'].value+'%';
  ui['parts-size-value'].value=ui['parts-size'].value+'%';
  const select=ui['bench-zoom'];
  ui['zoom-in'].disabled=select.selectedIndex===select.length-1;
  ui['zoom-out'].disabled=select.selectedIndex===0;
  renderWires();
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
ui['reset-size'].addEventListener('click',()=>{
  ui['bench-zoom'].value='1';
  ui['board-size'].value='100';ui['parts-size'].value='100';
  setGeometry(false);
  ui.stage.scrollTo(0,0);
});
new ResizeObserver(()=>{setGeometry(false);drawScope();}).observe(ui.stage);
new ResizeObserver(drawScope).observe(ui['scope-chart']);
if(!profile.bindings.pwm) ui.preset.value='led';
renderBoard();
renderComponents();

ui.angled.addEventListener('click',()=>{
  const tilted=ui.stage.dataset.view!=='angled';
  ui.stage.dataset.view=tilted?'angled':'flat';
  ui.angled.setAttribute('aria-pressed',tilted);
  ui.angled.textContent=tilted?'위에서 보기':'입체 보기';
  renderWires();
});