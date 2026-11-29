import {stateText} from './state-display.mjs';
import { evaluate, scenarios, pipeline } from './model.mjs';

const $ = (id) => document.getElementById(id);
const state = { scenario: 'normal', input: { ...scenarios.normal.input }, step: 0, playing: null, method: 'statechart', spec: 'systemc' };
const methodInfo = {
  statechart: { title: 'StateChart', description: '정상, 주의, 긴급, 성능 저하, 거리 센서 고장을 상태로 모델링합니다. 거리 고장과 긴급 거리는 다른 입력보다 먼저 평가됩니다.', observation: '현재 판정 상태가 강조되고 전이 조건은 화살표에 표시됩니다.' },
  sdl: { title: 'SDL', description: '센서·영상 프로세스가 타임스탬프를 가진 신호를 STM32 판정 프로세스로 보내고, 그 결과가 경보 프로세스로 전달됩니다.', observation: '선택한 처리 단계의 신호 경로가 강조됩니다.' },
  petri: { title: 'Petri net', description: '거리 입력과 영상 결과는 독립적으로 도착합니다. 거리 토큰만으로도 긴급 전이가 발화하며, 영상 누락은 보조 정보 저하로 남습니다.', observation: '토큰이 현재 처리 위치와 최종 경보 위치를 보여줍니다.' },
  uml: { title: 'UML Sequence', description: '카메라, Pi, STM32, 경보 장치 사이의 메시지 순서를 표현합니다. STM32가 시간 초과를 검사해 오래된 영상 메시지는 무시합니다.', observation: '재생 단계에 따라 해당 메시지와 참여자가 강조됩니다.' },
};
const specInfo = {
  systemc: { file: 'specs/risk_controller.cpp', title: 'SystemC · 시스템 수준', description: '센서 입력 변화에 따라 우선순위 규칙으로 상태를 산출하는 추상 모델입니다.' },
  verilog: { file: 'specs/alarm_logic.v', title: 'Verilog · 조합 논리', description: '거리 유효성·긴급·주의·성능 저하 비트를 받아 경보 출력으로 변환하는 RTL 예제입니다.' },
  specc: { file: 'specs/risk_pipeline.sc', title: 'SpecC · 동작 분할', description: '수집, 판정, 통지 행동을 시스템 명세 언어의 프로세스로 분리한 개념 예제입니다.' },
  vhdl: { file: 'specs/alarm_logic.vhd', title: 'VHDL · 조합 논리', description: 'Verilog 예제와 같은 진리표를 VHDL 프로세스로 기술한 RTL 예제입니다.' },
};

function setInputs(input) {
  $('distance').value = input.distanceCm;
  $('sound').value = input.soundIndex;
  $('temperature').value = input.temperatureC;
  $('person').checked = input.cameraPerson;
  $('camera-ok').checked = input.cameraOk;
  $('tof-ok').checked = input.tofOk;
  updateInputLabels();
}
function updateInputLabels() {
  $('distance-value').value = `${$('distance').value} cm`;
  $('sound-value').value = Number($('sound').value).toFixed(2);
  $('temperature-value').value = `${$('temperature').value} °C`;
}
function readInputs() {
  return { ...state.input, distanceCm: Number($('distance').value), soundIndex: Number($('sound').value), temperatureC: Number($('temperature').value), cameraPerson: $('person').checked, cameraOk: $('camera-ok').checked, tofOk: $('tof-ok').checked, visionAgeMs: $('camera-ok').checked ? 220 : 3000 };
}
function selectScenario(key) {
  stop(); state.scenario = key; state.input = { ...scenarios[key].input }; state.step = 0; setInputs(state.input); render();
}
function stop() { if (state.playing) clearInterval(state.playing); state.playing = null; $('play').textContent = '▶ 재생'; }
function play() {
  if (state.playing) { stop(); return; }
  if (state.step === pipeline.length - 1) state.step = 0;
  $('play').textContent = 'Ⅱ 일시정지';
  state.playing = setInterval(() => { if (state.step >= pipeline.length - 1) { stop(); return; } state.step++; render(); if (state.step === pipeline.length - 1) stop(); }, 850);
  render();
}
function step(delta) { stop(); state.step = Math.max(0, Math.min(pipeline.length - 1, state.step + delta)); render(); }

function render() {
  const result = evaluate(state.input);
  $('scenario-list').innerHTML = Object.entries(scenarios).map(([key, item], i) => `<button type="button" class="scenario ${key === state.scenario ? 'active' : ''}" data-scenario="${key}" aria-pressed="${key === state.scenario}"><span class="scenario-index">0${i + 1}</span><span><strong>${item.label}</strong><small>${item.description}</small></span></button>`).join('');
  $('step-counter').textContent = `0${state.step + 1} / 05`;
  $('status-chip').textContent = stateText(result.state);
  $('status-chip').className = `status-chip ${result.state.toLowerCase()}`;
  $('status-desc').textContent = result.reasons.join(' · ');
  $('output-text').textContent = result.output;
  $('stage-detail').textContent = pipeline[state.step].text;
  $('pipeline').innerHTML = pipeline.map((item, i) => `<div class="pipe-step ${i === state.step ? 'active' : i < state.step ? 'passed' : ''}"><strong>${item.label}</strong><small>${item.text}</small></div>`).join('');
  $('method-trace').textContent = pipeline[state.step].label;
  for (const id of ['tof', 'mic', 'env', 'camera', 'pi', 'stm', 'alarm', 'log']) $(`node-${id}`).classList.remove('active');
  const activeNodes = [ ['tof', 'mic', 'env'], ['camera', 'pi'], ['stm'], ['alarm'], ['log'] ][state.step];
  activeNodes.forEach(id => $(`node-${id}`).classList.add('active'));
  renderMethod();
}

function line(x1,y1,x2,y2,active=false,label='') { return `<line class="svg-line ${active ? 'active' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#arrow)"/>${label ? `<text class="svg-small" x="${(x1+x2)/2}" y="${(y1+y2)/2-8}">${label}</text>` : ''}`; }
function box(x,y,w,h,label,sub='',active=false) { return `<rect class="svg-box ${active ? 'active' : ''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/><text class="svg-label" x="${x+w/2}" y="${y+h/2-(sub?3:-5)}">${label}</text>${sub ? `<text class="svg-sub" x="${x+w/2}" y="${y+h/2+16}">${sub}</text>` : ''}`; }
function circle(x,y,r,label,active=false) { return `<circle class="svg-box ${active ? 'active' : ''}" cx="${x}" cy="${y}" r="${r}"/><text class="svg-label" x="${x}" y="${y+5}">${label}</text>`; }
function svg(content) { return `<svg viewBox="0 0 900 310" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10" fill="#86a59f"/></marker></defs>${content}</svg>`; }
function statechart(result) {
  const a = s => result.state === s;
  return svg([
    line(205,152,308,152,a('WARNING'),'접근 / 이상'),line(488,152,585,152,a('DANGER'),'≤ 100 cm'),line(205,180,320,249,a('DEGRADED'),'영상 누락'),line(505,249,610,180,a('FAULT'),'ToF 무효'),
    box(35,115,170,75,'NORMAL','기준 내',a('NORMAL')),box(310,115,178,75,'WARNING','주의 조건',a('WARNING')),box(585,115,180,75,'DANGER','즉시 경보',a('DANGER')),box(330,225,175,65,'DEGRADED','보조 입력 누락',a('DEGRADED')),box(615,225,155,65,'FAULT','거리 무효',a('FAULT')),
    `<text class="svg-small" x="450" y="42">상태 우선순위: FAULT → DANGER → WARNING → DEGRADED → NORMAL</text>`
  ].join(''));
}
function sdl() {
  const i=state.step;
  return svg([
    box(35,96,155,80,'거리·환경','센서 프로세스',i===0),box(35,207,155,75,'Pi 영상','인지 프로세스',i===1),box(330,138,200,100,'STM32','판정 프로세스',i===2),box(685,150,165,75,'표시등·부저','경보 프로세스',i===3),
    line(190,140,330,170,i===0,'Sample(ts)'),line(190,242,330,204,i===1,'Person(ts)'),line(530,187,685,187,i>=3,'Risk(state)'),
    `<text class="svg-small" x="450" y="53">신호에는 수집 시각을 포함 / 오래된 영상은 판정에서 제외</text>`,
    i===4 ? box(685,25,165,57,'이벤트 기록','state + reason',true) : box(685,25,165,57,'이벤트 기록','state + reason',false),line(765,150,765,82,i===4,'Log')
  ].join(''));
}
function petri(result) {
  const i=state.step;
  const output=result.state==='DANGER'?'긴급':result.state==='FAULT'?'고장':result.state==='WARNING'?'주의':result.state==='DEGRADED'?'저하':'정상';
  const localPath=result.state==='DANGER'||result.state==='FAULT';
  const contextPath=!localPath && result.state==='WARNING' && result.visionFresh && state.input.cameraPerson && state.input.distanceCm<=400;
  const branchY=localPath?62:contextPath?151:239;
  return svg([
    line(145,139,310,62,i===2 && localPath),line(145,155,310,151,i===2 && contextPath),line(145,170,310,239,i===2 && !localPath && !contextPath),line(145,253,310,168,i===2 && contextPath),
    line(410,62,590,140,i>=2 && localPath),line(410,151,590,155,i>=2 && contextPath),line(410,239,590,170,i>=2 && !localPath && !contextPath),line(680,155,785,155,i>=3),
    circle(90,155,55,'거리 입력',i===0),circle(90,253,55,'영상 결과',i===1 && result.visionFresh),box(310,35,100,54,'로컬 전이','긴급·고장',i===2 && localPath),box(310,124,100,54,'맥락 전이','거리 + 영상',i===2 && contextPath),box(310,212,100,54,'독립 전이','기타 조건',i===2 && !localPath && !contextPath),circle(635,155,45,output,i>=3),box(785,120,85,70,'기록','전이',i===4),
    i===0?'<circle class="svg-token" cx="90" cy="128" r="7"/>':'',i===1 && result.visionFresh?'<circle class="svg-token" cx="90" cy="226" r="7"/>':'',i===2?`<circle class="svg-token" cx="360" cy="${branchY-17}" r="7"/>`:'',i>=3?'<circle class="svg-token" cx="635" cy="131" r="7"/>':'',
    `<text class="svg-small" x="474" y="24">로컬·독립 전이는 영상 토큰 없이도 발화</text>`
  ].join(''));
}
function uml() {
  const heads=[['Camera',100],['Pi 5',310],['STM32',545],['Alarm',790]];
  let c=heads.map(([name,x])=>box(x-65,25,130,48,name,'',false)+`<line class="svg-line" x1="${x}" y1="73" x2="${x}" y2="292" stroke-dasharray="5 6"/>`).join('');
  const messages=[ [100,310,100,'frame',1],[310,545,142,'person + ts',1],[545,545,182,'ToF · ADC · I²C',0],[545,790,222,'alarm(state)',3],[545,790,260,'log(event)',4] ];
  c+=messages.map(([x1,x2,y,label,step])=>line(x1,y,x2===x1?x2+70:x2,y,state.step===step,label)).join('');
  c+=`<text class="svg-small" x="451" y="306">영상 메시지 신선도 검사 후 상태 판정</text>`;
  return svg(c);
}
function renderMethod() {
  const info=methodInfo[state.method];
  $('method-tabs').innerHTML=Object.entries(methodInfo).map(([key,v],i)=>`<button class="tab ${key===state.method?'active':''}" type="button" role="tab" aria-selected="${key===state.method}" data-method="${key}">0${i+1} ${v.title}</button>`).join('');
  $('method-index').textContent=`0${Object.keys(methodInfo).indexOf(state.method)+1} / 04`;
  $('method-title').textContent=info.title;
  $('method-description').textContent=info.description;
  $('method-observation').textContent=info.observation;
  const result=evaluate(state.input);
  $('method-canvas').innerHTML=state.method==='statechart'?statechart(result):state.method==='sdl'?sdl():state.method==='petri'?petri(result):uml();
  $('method-canvas').setAttribute('aria-label',`${info.title} 도식: 현재 ${result.state}, ${pipeline[state.step].label}`);
}
async function renderSpec() {
  $('spec-tabs').innerHTML=Object.entries(specInfo).map(([key,v],i)=>`<button class="tab ${key===state.spec?'active':''}" type="button" role="tab" aria-selected="${key===state.spec}" data-spec="${key}">0${i+1} ${key==='specc'?'SpecC':key==='systemc'?'SystemC':key==='verilog'?'Verilog':'VHDL'}</button>`).join('');
  const info=specInfo[state.spec]; $('spec-file').textContent=info.file; $('spec-title').textContent=info.title; $('spec-desc').textContent=info.description;
  $('spec-code').textContent='불러오는 중…';
  try { const response=await fetch(`./${info.file}`); if (!response.ok) throw new Error(`HTTP ${response.status}`); const code=await response.text(); if ($('spec-file').textContent===info.file) $('spec-code').textContent=code; }
  catch(e) { $('spec-code').textContent=`명세를 불러오지 못했습니다: ${e.message}`; }
}

$('scenario-list').addEventListener('click',e=>{const key=e.target.closest('[data-scenario]')?.dataset.scenario;if(key)selectScenario(key)});
$('method-tabs').addEventListener('click',e=>{const key=e.target.closest('[data-method]')?.dataset.method;if(key){state.method=key;renderMethod()}});
$('spec-tabs').addEventListener('click',e=>{const key=e.target.closest('[data-spec]')?.dataset.spec;if(key){state.spec=key;renderSpec()}});
['distance','sound','temperature'].forEach(id=>$(id).addEventListener('input',updateInputLabels));
$('apply').addEventListener('click',()=>{stop();state.input=readInputs();state.step=2;render()});
$('prev-step').addEventListener('click',()=>step(-1));$('next-step').addEventListener('click',()=>step(1));$('play').addEventListener('click',play);
$('copy-spec').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('spec-code').textContent);$('copy-spec').textContent='복사됨';setTimeout(()=>$('copy-spec').textContent='코드 복사',1500)}catch{$('copy-spec').textContent='복사 실패'}});
selectScenario('normal');renderSpec();
