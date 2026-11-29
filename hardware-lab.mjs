import {stateText} from './state-display.mjs';
import {createSerialMonitor} from './serial-monitor.mjs?v=11';
import {SerialInbox,parseHardwareCommand} from './serial-core.mjs?v=11';
import {getBoard,selectedBoardId} from './hardware-registry.mjs?v=10';
import {mountBoardSelector,piMarkup,setupPi,mountCatalog} from './hardware-components.mjs?v=10';
import { DEFAULT_STIMULUS, MODULES, PRESETS, connectionState, simulateHardware } from './hardware-lab-model.mjs?v=10';

const $ = id => document.getElementById(id);
let telemetry=null,telemetryTimer=null,commandBuffer='';
let board=getBoard(selectedBoardId());
let BOARD_PINS=board.pins,EXPECTED_WIRES=board.wires;
const ports = Object.keys(EXPECTED_WIRES);
const wireColors = { power: '#edba78', ground: '#8ca0a8', i2c: '#8ed7e4', adc: '#bf9cf1', uart: '#a9e68b' };
const state = { wires: { ...EXPECTED_WIRES }, selectedPort: null, stimulus: { ...DEFAULT_STIMULUS }, activePreset: 'normal', message: '', failures:{} };

const art = {
  tof: `<svg viewBox="0 0 220 112" role="img" aria-label="VL53L5CX 거리 센서 모듈 개략도"><rect x="31" y="7" width="158" height="97" rx="7" fill="#157277" stroke="#8bddd9" stroke-width="3"/><circle cx="46" cy="22" r="5" fill="#d1c48b"/><circle cx="174" cy="22" r="5" fill="#d1c48b"/><circle cx="46" cy="90" r="5" fill="#d1c48b"/><circle cx="174" cy="90" r="5" fill="#d1c48b"/><rect x="79" y="23" width="64" height="61" rx="7" fill="#17242a" stroke="#44575e" stroke-width="4"/><circle cx="97" cy="48" r="9" fill="#09161e" stroke="#77b8ba" stroke-width="3"/><circle cx="126" cy="48" r="9" fill="#09161e" stroke="#77b8ba" stroke-width="3"/><text x="111" y="74" text-anchor="middle" fill="#d5e8e7" font-size="9">VL53L5CX</text><rect x="15" y="30" width="15" height="50" fill="#242e34"/><rect x="190" y="30" width="15" height="50" fill="#242e34"/><path d="M55 53H77M144 53H167M54 73H79" stroke="#83c0ae" stroke-width="2"/></svg>`,
  mic: `<svg viewBox="0 0 220 112" role="img" aria-label="마이크와 MAX9814 증폭 모듈 개략도"><rect x="29" y="8" width="162" height="96" rx="7" fill="#247359" stroke="#9ccba6" stroke-width="3"/><circle cx="86" cy="54" r="32" fill="#9ca9a5" stroke="#dce3dc" stroke-width="4"/><circle cx="86" cy="54" r="23" fill="#c7d0ca"/><g fill="#7a8988"><circle cx="76" cy="47" r="2"/><circle cx="89" cy="47" r="2"/><circle cx="80" cy="60" r="2"/><circle cx="94" cy="58" r="2"/></g><rect x="134" y="34" width="34" height="33" rx="3" fill="#1e2b30"/><text x="151" y="54" text-anchor="middle" fill="#d5e4de" font-size="7">MAX9814</text><path d="M117 52H132M170 52H187" stroke="#c0d7a2" stroke-width="2"/><rect x="12" y="30" width="17" height="50" fill="#242e34"/><rect x="191" y="30" width="17" height="50" fill="#242e34"/></svg>`,
  env: `<svg viewBox="0 0 220 112" role="img" aria-label="BME688 환경 센서 모듈 개략도"><rect x="40" y="10" width="140" height="92" rx="6" fill="#514e8b" stroke="#aaa7e1" stroke-width="3"/><circle cx="55" cy="25" r="5" fill="#d1c48b"/><circle cx="165" cy="25" r="5" fill="#d1c48b"/><circle cx="55" cy="87" r="5" fill="#d1c48b"/><circle cx="165" cy="87" r="5" fill="#d1c48b"/><rect x="81" y="30" width="58" height="50" rx="5" fill="#b9c6c5" stroke="#e0e6e3" stroke-width="3"/><circle cx="120" cy="45" r="5" fill="#5b6e6d"/><text x="110" y="68" text-anchor="middle" fill="#394b4c" font-size="10" font-weight="700">BME688</text><path d="M59 56H78M142 56H162" stroke="#b6b2df" stroke-width="2"/><rect x="23" y="33" width="16" height="45" fill="#242e34"/><rect x="181" y="33" width="16" height="45" fill="#242e34"/></svg>`,
  camera: `<svg viewBox="0 0 220 112" role="img" aria-label="Camera Module 3과 Raspberry Pi 5, 리본 케이블 개략도"><rect x="11" y="22" width="69" height="67" rx="5" fill="#2a7b57" stroke="#a5d6a9" stroke-width="3"/><rect x="31" y="36" width="31" height="31" rx="4" fill="#202e32"/><circle cx="46" cy="51" r="11" fill="#09161e" stroke="#6498a2" stroke-width="3"/><circle cx="46" cy="51" r="4" fill="#25404a"/><path d="M80 48C111 37 113 77 137 63" fill="none" stroke="#e8d1a5" stroke-width="15"/><path d="M80 48C111 37 113 77 137 63" fill="none" stroke="#bbaa83" stroke-width="2" stroke-dasharray="3 3"/><rect x="136" y="15" width="73" height="82" rx="6" fill="#2a804e" stroke="#a0d0a1" stroke-width="3"/><rect x="147" y="27" width="27" height="24" rx="2" fill="#303a3c"/><rect x="181" y="28" width="19" height="18" rx="2" fill="#303a3c"/><rect x="148" y="63" width="52" height="18" rx="2" fill="#b9c8ba"/><circle cx="148" cy="20" r="3" fill="#d4ca8d"/><circle cx="200" cy="91" r="3" fill="#d4ca8d"/><text x="173" y="59" text-anchor="middle" fill="#d7f0df" font-size="10">Pi 5</text></svg>`,
};

function portKind(port) {
  if (port.endsWith('.VCC')) return 'power';
  if (port.endsWith('.GND')) return 'ground';
  if (port.endsWith('.OUT')) return 'adc';
  if (port.endsWith('.TX')) return 'uart';
  return 'i2c';
}
function portLabel(port) { const [key, name] = port.split('.'); return `${MODULES[key].name} ${name}`; }
function moduleMarkup(key, connection, ready, result) {
  const m = MODULES[key];
  const status = ready[key] ? 'ready' : 'fault';
  const reading = {
    tof: `${Math.round(result.input.distanceCm || state.stimulus.distanceCm)} cm · 8×8 구역`,
    mic: `RMS ${result.mic.rmsV.toFixed(3)} V · 특징량 ${result.mic.soundIndex.toFixed(2)}`,
    env: `${state.stimulus.temperatureC} °C · I²C 데이터`,
    camera: `사람 ${state.stimulus.person ? '감지' : '없음'} · ${state.stimulus.cameraAgeMs} ms`,
  }[key];
  const portHtml = m.ports.map(name => {
    const id = `${key}.${name}`, info = connection.ports[id];
    const target = info.actual ? `→ ${info.actual}` : '미연결';
    return `<span class="port-pair"><button type="button" class="sensor-port ${info.status} ${state.selectedPort === id ? 'selected' : ''}" data-port="${id}" style="--port-color:${wireColors[portKind(id)]}" title="${portLabel(id)}: ${target}. 목표 ${info.expected}" aria-label="${portLabel(id)}, ${target}, 목표 ${info.expected}">${name}</button>${info.actual ? `<button type="button" class="disconnect" data-disconnect="${id}" aria-label="${portLabel(id)} 연결 해제">×</button>` : ''}</span>`;
  }).join('');
  return `<article class="module ${status}" data-module="${key}"><div class="module-head"><div><span class="module-name">${m.name}</span><span class="module-role">${m.role}</span></div><span class="module-state">${ready[key] ? '입력 가능' : '입력 불가'}</span></div><div class="module-art">${art[key]}</div><div class="module-reading">${reading}</div><div class="module-channel">${key==='mic'?board.adcChannel:key==='camera'?board.uartBus+' → '+board.uartPin+' RX':m.channel}</div><div class="port-grid">${portHtml}</div></article>`;
}
function pinMarkup(pin) { const b = BOARD_PINS[pin]; return `<button type="button" class="board-pin" data-pin="${pin}" aria-label="보드 핀 ${b.label}, ${b.sub}"><span><strong>${b.label}</strong><small>${b.sub}</small></span><i class="pin-dot"></i></button>`; }
function renderPins() { $('pin-bank-left').innerHTML = ['3V3','GND','PB8','PB9'].map(pinMarkup).join(''); $('pin-bank-right').innerHTML = [board.adcPin,board.uartPin].map(pinMarkup).join(''); }
function renderPresets() { $('preset-list').innerHTML = Object.entries(PRESETS).map(([key,p]) => `<button type="button" class="preset ${state.activePreset === key ? 'active' : ''}" data-preset="${key}">${p.label}</button>`).join(''); }

function renderWires(connection) {
  const bench = $('bench-layout'), svg = $('wire-layer');
  const rect = bench.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
  svg.innerHTML = '';
  for (const [port,pin] of Object.entries(state.wires)) {
    const source = bench.querySelector(`[data-port="${port}"]`), target = bench.querySelector(`[data-pin="${pin}"]`);
    if (!source || !target) continue;
    const a = source.getBoundingClientRect(), b = target.getBoundingClientRect();
    const x1 = a.right - rect.left, y1 = a.top + a.height/2 - rect.top;
    const x2 = b.left - rect.left, y2 = b.top + b.height/2 - rect.top;
    const delta = Math.max(55, Math.abs(x2-x1)*.42);
    const d = `M ${x1} ${y1} C ${x1+delta} ${y1}, ${x2-delta} ${y2}, ${x2} ${y2}`;
    const good = connection.ports[port].status === 'correct';
    const color = wireColors[portKind(port)];
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',d);path.setAttribute('class',`wire-path ${good?'correct':'wrong'}`);path.style.setProperty('--wire-color',color);svg.append(path);
    if (good) { const flow=document.createElementNS('http://www.w3.org/2000/svg','path');flow.setAttribute('d',d);flow.setAttribute('class','wire-flow');svg.append(flow); }
  }
}

function setMessage(msg) { state.message=msg; $('wire-instruction').textContent=msg; }
function render() {
  const result = simulateHardware({boardId:board.id,wires:state.wires,stimulus:state.stimulus,failures:state.failures});
  $('module-grid').innerHTML = Object.keys(MODULES).filter(key=>key!=='camera').map(key=>moduleMarkup(key,result.connection,result.ready,result)).join('');
  document.querySelector('.pi-connection-slot').innerHTML=moduleMarkup('camera',result.connection,result.ready,result);
  pi.sync(state.stimulus,state.failures);pi.render(state.stimulus,result.ready.camera,board);
  $('wire-count').textContent = `${result.connection.correctCount} / ${result.connection.totalCount}`;
  for (const el of document.querySelectorAll('.board-pin')) {
    el.classList.toggle('expected',state.selectedPort != null && EXPECTED_WIRES[state.selectedPort]===el.dataset.pin);
  }
  const name=result.decision.state;
  $('state-name').textContent=stateText(name); $('state-reason').textContent=result.decision.reasons.join(' · ');
  document.querySelector('.result-head').dataset.state=name;
  $('out-green').classList.toggle('on',result.outputs.green);
  $('out-yellow').classList.toggle('on',result.outputs.yellow);
  $('out-red').classList.toggle('on',result.outputs.red);
  $('board-led-green').classList.toggle('active',result.outputs.green);
  $('board-led-yellow').classList.toggle('active',result.outputs.yellow);
  $('board-led-red').classList.toggle('active',result.outputs.red);
  const led=board.outputs[result.outputs.green?'green':result.outputs.yellow?'yellow':'red'];
  $('alarm-text').textContent=`${led} · 부저 ${result.outputs.buzzer}`;
  $('event-grid').innerHTML=result.events.map(e=>`<article class="event ${result.ready[e.key]?'':'off'}"><h3>${e.label}</h3><span class="health">${result.ready[e.key]?'정상 경로':'배선 또는 입력 불가'}</span><dl><dt>센서 출력</dt><dd>${e.raw}</dd><dt>보드 전달</dt><dd>${e.link}</dd><dt>코드 처리</dt><dd>${e.code}</dd></dl></article>`).join('');
  for (const [key,id,suffix] of [['distanceCm','distance-output',' cm'],['soundLevel','sound-output',''],['temperatureC','temperature-output',' °C'],['cameraAgeMs','camera-age-output',' ms']]) {
    $(id).textContent=`${key==='soundLevel'?state.stimulus[key].toFixed(2):state.stimulus[key]}${suffix}`;
  }
  $('scene-distance').textContent=`${state.stimulus.distanceCm} cm`;
  $('worker').style.left=`${Math.max(18,Math.min(82,(state.stimulus.distanceCm-20)/480*64+18))}%`;
  requestAnimationFrame(()=>renderWires(result.connection));
  publishTelemetry(result);
}

const selectorHost=document.createElement('div');document.querySelector('.workbench').before(selectorHost);
const modulesArea=document.querySelector('.modules-area');modulesArea.querySelector('.area-caption').innerHTML='MCU 로컬 센서 <span>아날로그 · 디지털 입력</span>';modulesArea.insertAdjacentHTML('beforeend',piMarkup());
const pi=setupPi(modulesArea,values=>{state.stimulus.person=values.person;state.stimulus.cameraAgeMs=values.age;state.failures.piCsi=!values.csi;state.failures.piService=!values.service;$('person').checked=values.person;$('camera-age').value=values.age;render();});
document.querySelector('.board-art').insertAdjacentHTML('afterend','<img class="board-art-f446" src="./board-f446re.svg" alt="NUCLEO-F446RE 보드 개략도">');
function boardView(){document.getElementById('pcb').dataset.board=board.id;document.querySelector('.board-area>.area-caption').innerHTML=board.name+' <span>보드별 가상 핀 계약</span>';document.querySelector('.board-callout').textContent=board.name+' 개략도 · 실물 핀·전압·AF 설정은 제조사 회로도 확인';document.querySelector('.bank-label').textContent='전원 · I²C1';document.querySelectorAll('.bank-label')[1].textContent='ADC · '+board.uartBus;document.querySelector('.alarm-output small').textContent=board.outputNote;window.dispatchEvent(new CustomEvent('embedlab-board-change',{detail:{boardId:board.id}}));}
mountBoardSelector(selectorHost,board.id,next=>{board=next;BOARD_PINS=board.pins;EXPECTED_WIRES=board.wires;state.wires={...EXPECTED_WIRES};state.selectedPort=null;renderPins();boardView();setMessage('보드 전환: '+board.name+' 기본 결선을 적용했습니다.');render();});
const catalog=document.createElement('div');document.querySelector('.result-section').after(catalog);mountCatalog(catalog);
const serialSection=document.createElement('section');serialSection.className='hardware-serial-section';serialSection.innerHTML='<div class="serial-runbar"><button id="telemetry-run" type="button">▶ 수집 시작</button><label>반복주기<select id="telemetry-period" aria-label="시리얼 수집 주기"><option value="100">100 ms</option><option value="500" selected>500 ms</option><option value="1000">1000 ms</option></select></label><span>기본 수집 코드 · 입력/결선 변경은 즉시 출력 · 주기 실행은 별도 시작</span><a href="./development-studio.html">직접 코드 작성 ↗</a></div><div id="hardware-serial-host"></div><details class="serial-help"><summary>가상 보드 명령과 실행 흐름</summary><p><code>STATUS</code>, <code>distance=72</code>, <code>sound=0.9</code>, <code>temperature=41</code>, <code>person=1</code>, <code>HELP</code>를 LF 개행으로 보내세요. 명령 → 가상 RX → 입력 검증 → 센서 신호 모델 → 위험 판정 → JSON 시리얼 TX로 이어집니다. USB 모드는 실제 데이터 수신 전용 흐름이며 가상 센서 입력을 덮어쓰지 않습니다.</p></details>';
document.querySelector('.control-section').before(serialSection);
function stopTelemetry(){if(telemetryTimer){clearInterval(telemetryTimer);telemetryTimer=null;}$('telemetry-run').textContent='▶ 수집 시작';$('telemetry-run').classList.remove('live-active');}
function publishTelemetry(result){if(!telemetry)return;telemetry.refresh();telemetry.sim(JSON.stringify({type:'sensor',distance_cm:result.input.tofOk?result.input.distanceCm:null,adc:result.ready.mic?result.adcSamples[0]:null,sound_index:result.ready.mic?result.mic.soundIndex:null,temperature_c:result.ready.env?result.input.temperatureC:null,person:result.samples.camera.valid?result.input.cameraPerson:null,valid:{distance:result.input.tofOk,mic:result.ready.mic,environment:result.ready.env,camera:result.samples.camera.valid},state:result.decision.state,led:result.outputs.red?'red':result.outputs.yellow?'yellow':'green',buzzer:result.outputs.buzzer}));}
telemetry=createSerialMonitor($('hardware-serial-host'),{getBoard:()=>board,onModeChange:()=>stopTelemetry(),onSend:text=>{if(new TextEncoder().encode(commandBuffer+text).length>4096){telemetry.system('명령 버퍼 4096 bytes 초과');return;}const inbox=new SerialInbox(commandBuffer+text);let line;while((line=inbox.readLine())!==null){const command=parseHardwareCommand(line);if(command.kind==='input'){state.stimulus[command.field]=command.value;for(const [field,id]of [['distanceCm','distance'],['soundLevel','sound'],['temperatureC','temperature']])$(id).value=state.stimulus[field];$('person').checked=state.stimulus.person;state.activePreset=null;renderPresets();telemetry.sim('OK '+line);render();}else if(command.kind==='status')render();else if(command.kind==='help')telemetry.sim('STATUS | distance=20..500 | sound=0..1 | temperature=-10..60 | person=0/1');else telemetry.sim('ERR '+command.message);}commandBuffer=inbox.remainder();if(commandBuffer)telemetry.system('개행 대기 중 · LF 또는 CRLF로 보내세요.');}});
function telemetryTick(){publishTelemetry(simulateHardware({boardId:board.id,wires:state.wires,stimulus:state.stimulus,failures:state.failures}));}
$('telemetry-run').onclick=()=>{if(telemetryTimer){stopTelemetry();return;}if(!telemetry.isSimulation()){telemetry.system('가상 보드 모드에서 수집을 시작하세요.');return;}telemetryTimer=setInterval(telemetryTick,Number($('telemetry-period').value));$('telemetry-run').textContent='■ 수집 정지';$('telemetry-run').classList.add('live-active');telemetryTick();};
$('telemetry-period').onchange=()=>{if(telemetryTimer){clearInterval(telemetryTimer);telemetryTimer=setInterval(telemetryTick,Number($('telemetry-period').value));}};
window.addEventListener('pagehide',stopTelemetry);
renderPins();boardView();renderPresets();render();
$('bench-layout').addEventListener('click',event=>{
  const remove=event.target.closest('[data-disconnect]');
  if (remove) { delete state.wires[remove.dataset.disconnect]; state.selectedPort=null; setMessage(`${portLabel(remove.dataset.disconnect)} 선을 해제했습니다.`); render(); return; }
  const source=event.target.closest('[data-port]');
  if (source) { state.selectedPort=source.dataset.port; setMessage(`${portLabel(state.selectedPort)} 선택. 보드의 ${EXPECTED_WIRES[state.selectedPort]} 핀을 누르면 연결됩니다. 다른 핀도 시험할 수 있습니다.`); render(); return; }
  const target=event.target.closest('[data-pin]');
  if (target) {
    if (!state.selectedPort) { setMessage('먼저 센서 모듈의 포트를 선택하세요.'); return; }
    const port=state.selectedPort, pin=target.dataset.pin;
    state.wires[port]=pin;state.selectedPort=null;
    setMessage(`${portLabel(port)} → ${pin}: ${EXPECTED_WIRES[port]===pin?'연결 완료':'목표 핀과 다릅니다. 입력이 무효가 됩니다.'}`);render();
  }
});
$('auto-wire').addEventListener('click',()=>{state.wires={...EXPECTED_WIRES};state.selectedPort=null;setMessage('모든 가상 신호선을 목표 핀에 연결했습니다. 포트별 ×로 선을 빼거나 다시 연결할 수 있습니다.');render();});
$('clear-wires').addEventListener('click',()=>{state.wires={};state.selectedPort=null;setMessage('모든 선을 해제했습니다. 센서 포트를 누르고 보드 핀을 골라 배선을 시작하세요.');render();});
$('preset-list').addEventListener('click',event=>{const b=event.target.closest('[data-preset]');if(!b)return;state.activePreset=b.dataset.preset;state.stimulus={...PRESETS[b.dataset.preset]};for(const [key,id] of [['distanceCm','distance'],['soundLevel','sound'],['temperatureC','temperature'],['cameraAgeMs','camera-age']])$(id).value=state.stimulus[key];$('person').checked=state.stimulus.person;renderPresets();render();});
for(const [id,key] of [['distance','distanceCm'],['sound','soundLevel'],['temperature','temperatureC'],['camera-age','cameraAgeMs']]) {
  $(id).addEventListener('input',event=>{state.stimulus[key]=Number(event.target.value);state.activePreset=null;renderPresets();render();});
}
$('person').addEventListener('change',event=>{state.stimulus.person=event.target.checked;state.activePreset=null;renderPresets();render();});
window.addEventListener('resize',()=>renderWires(connectionState(state.wires)));
if('ResizeObserver' in window) new ResizeObserver(()=>renderWires(connectionState(state.wires))).observe($('bench-layout'));
