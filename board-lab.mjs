import {stateText, stateExplanation} from './state-display.mjs';
import {H743_PROFILE,F446_PROFILE,parseBoardProfile,equivalentPin} from './board-profiles.mjs';
import {MODULES} from './hardware-lab-model.mjs';
import {EXPERIMENTS, defaultConnections, experimentInput, runBoard} from './board-lab-model.mjs';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const byId = id => ui[id];
const profiles={h743:H743_PROFILE,f446:F446_PROFILE};
let profile=H743_PROFILE;
let bank='CN7';
let port = null;
let experiment = 'normal';
let result = null;
let compiledDecision;
let {connections, stimulus} = experimentInput(experiment, profile);
ui.source.href = profile.source;

const legend = {
    normal:'모든 센서 정상', present:'영상에서 사람 감지',
    future:'영상 시간이 미래로 기록됨', boundary:'영상이 허용 시간 안에 도착',
    expired:'영상이 허용 시간보다 늦게 도착', uart:'영상 센서 연결 끊김',
    close:'영상 연결이 끊긴 상태에서 사람이 가까이 옴', swap:'거리 센서를 잘못 연결함',
    ground:'마이크 연결 끊김', alternate:'다른 보드 핀에 거리 센서 연결',
  };
  const modules = {tof:'거리 센서',mic:'마이크',env:'온도 센서',camera:'카메라'};
  const terminals = {VCC:'전원',GND:'접지',SCL:'클록',SDA:'데이터',OUT:'출력',TX:'송신'};
  const outputs = {LD1:'초록 표시등',LD2:'노란 표시등',LD3:'빨간 표시등',PE11:'부저'};
  ui.case.add(new Option('직접 설정', ''));
for (const id of Object.keys(EXPERIMENTS)) ui.case.add(new Option(legend[id], id));
ui['profile-example'].textContent=JSON.stringify({
  version:1,name:'보드 이름',source:'https://example.com/manufacturer-pinout',
  pins:['3V3','GND','SCL','SDA','ADC','RX'].map((net,index)=>({header:'J1',number:index+1,name:net,net})),
  bindings:{power:'J1.1',ground:'J1.2',scl:'J1.3',sda:'J1.4',adc:'J1.5',uartRx:'J1.6'},
},null,2);
function chooseProfile(next) {
  profile=next;
  bank=Object.keys(profile.headers)[0];
  port=null;
  experiment='normal';
  ({connections,stimulus}=experimentInput(experiment,profile));
  ui['board-diagram'].hidden=profile!==H743_PROFILE;
  const other=ui['generic-headers'];
  other.hidden=profile===H743_PROFILE;
  other.replaceChildren(...Object.keys(profile.headers).map(name=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.bank=name;
    button.textContent=name;
    return button;
  }));
  ui.source.href=profile.source;
  ui.case.querySelector('option[value=alternate]').hidden=!equivalentPin(profile,'scl');
  ui['profile-note'].textContent=profile.name+' · '+Object.keys(profile.pins).length+'개 핀을 확인할 수 있습니다.';
  ui.query.value='';
  setInputs();renderPins();run();
}
ui['board-profile'].addEventListener('change',()=>chooseProfile(profiles[ui['board-profile'].value]));
ui['profile-file'].addEventListener('change',async event=>{
  const file=event.target.files[0];
  if(!file)return;
  try{
    if(file.size>160000)throw Error('핀 배치 파일은 160 KB 이하여야 합니다.');
    profiles.custom=parseBoardProfile(JSON.parse(await file.text()));
    const select=ui['board-profile'];
    select.querySelector('option[value=custom]')?.remove();
    select.add(new Option(profiles.custom.name,'custom'));
    select.value='custom';
    chooseProfile(profiles.custom);
    ui['profile-message'].textContent='핀 배치를 불러왔습니다. 테스트 상황을 선택할 수 있습니다.';
  }catch(error){
    ui['profile-message'].textContent='파일을 열 수 없습니다. '+error.message;
  }finally{event.target.value='';}
});

for (const [moduleId, module] of Object.entries(MODULES)) {
  const row = document.createElement('div');
  row.className = 'module';
  const name = document.createElement('h3');
  name.textContent = modules[moduleId];
  name.title = module.name;
  row.append(name);
  for (const modulePort of module.ports) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.port = `${moduleId}.${modulePort}`;
    button.append(document.createElement('strong'), document.createElement('span'));
    button.firstChild.textContent = terminals[modulePort];
    button.title = modulePort;
    row.append(button);
  }
  ui.modules.append(row);
}

function renderPins() {
  document.querySelectorAll('[data-bank]').forEach(button => button.setAttribute('aria-pressed', button.dataset.bank === bank));
  const query = ui.query.value.trim().toUpperCase();
  const pins = query ? Object.values(profile.pins).filter(pin => [pin.id, pin.name, pin.net].some(value => value.includes(query))) : profile.headers[bank];
  ui['bank-title'].textContent = query ? `검색 결과 ${pins.length}` : `${bank}  ·  ${pins.length}핀`;
  ui.pins.replaceChildren(...pins.map(pin => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${query ? pin.id : pin.number}  ${pin.name}${pin.name !== pin.net ? ' / ' + pin.net : ''}`;
    button.dataset.pin = pin.id;
    button.title = `${pin.id} · ${pin.note || pin.net}`;
    return button;
  }));
  if (!pins.length) ui.pins.textContent = '일치하는 확장 헤더 핀이 없습니다.';
}

function setInputs() {
  ui.case.value = experiment;
  ui.distance.value = stimulus.distanceCm;
  ui.age.value = stimulus.cameraAgeMs;
  ui.sound.value = stimulus.soundLevel;
  ui.temperature.value = stimulus.temperatureC;
  ui.person.checked = stimulus.person;
}

function renderWiring() {
  const wires = result?.wiring;
  ui.modules.querySelectorAll('button[data-port]').forEach(button => {
    const key = button.dataset.port;
    button.setAttribute('aria-pressed', key === port);
    button.dataset.status = wires?.[key].status ?? 'missing';
    const pin = profile.pins[connections[key]];
    button.lastChild.textContent = pin ? `${pin.id} ${pin.net}` : '단선';
  });
  ui.unplug.disabled = !port || !connections[port];
  ui['wire-hint'].textContent = port ? `${MODULES[port.split('.')[0]].name} ${port.split('.')[1]} → 보드 핀을 선택하세요.` : '단자를 선택하고 보드 핀을 누르세요.';
  ui['wire-count'].textContent = wires ? `${Object.values(wires).filter(wire => wire.status === 'correct').length} / 13 연결` : '';
}

function run() {
  if (!compiledDecision) return;
  result = runBoard({connections: {...connections}, stimulus: {...stimulus}}, compiledDecision, profile);
  renderWiring();
  ui.state.textContent = stateText(result.actual);
  ui['result-reason'].textContent = stateExplanation(result.actual);
  ui['condition-preview'].textContent = `거리 ${stimulus.distanceCm} cm · 온도 ${stimulus.temperatureC} °C`;
  ui.state.dataset.state = result.actual;
  const expected = EXPERIMENTS[experiment]?.expected;
  ui.comparison.textContent = expected ? (result.actual === expected ? '예상대로 작동했습니다.' : `예상과 다릅니다. 예상 결과는 ‘${stateText(expected)}’입니다.`) : '';
  ui.outputs.replaceChildren(...Object.entries(result.outputs).map(([name, value]) => {
    const chip = document.createElement('span');
    chip.dataset.output = name;
    chip.dataset.on = typeof value === 'boolean' ? value : value !== '꺼짐';
    chip.textContent = outputs[name] + ' ' + (typeof value === 'boolean' ? (value ? '켜짐' : '꺼짐') : value);
    return chip;
  }));
  ui.trace.replaceChildren(...result.events.map(({label, link, code}) => {
    const row = document.createElement('p');
    row.textContent = `${label} · ${link} → ${code}`;
    return row;
  }));
  ui.export.disabled = false;
}

function custom() {
  experiment = '';
  ui.case.value = '';
}
function setWire(pin) {
  connections[port] = pin;
  custom();
  renderWiring();
  run();
}
function selectBank(event) {
  const button = event.target.closest('[data-bank]');
  if (!button) return;
  bank = button.dataset.bank;
  ui.query.value = '';
  renderPins();
}
ui['board-diagram'].addEventListener('click',selectBank);
ui['generic-headers'].addEventListener('click',selectBank);
ui.query.addEventListener('input', renderPins);
ui.pins.addEventListener('click', event => {
  const button = event.target.closest('[data-pin]');
  if (!button) return;
  const pin = profile.pins[button.dataset.pin];
  if (port) setWire(pin.id);
  ui['pin-note'].textContent = `${pin.id} · ${pin.name} → ${pin.net}${pin.note ? ' · ' + pin.note : ''}`;
});
ui.modules.addEventListener('click', event => {
  const button = event.target.closest('[data-port]');
  if (!button) return;
  port = port === button.dataset.port ? null : button.dataset.port;
  renderWiring();
});
ui.unplug.addEventListener('click', () => setWire(''));
ui.reset.addEventListener('click', () => {
  connections = defaultConnections(profile);
  custom();
  renderWiring();
  run();
});
ui.case.addEventListener('change', () => {
  experiment = ui.case.value;
  if (!experiment) return run();
  ({connections, stimulus} = experimentInput(experiment, profile));
  setInputs();
  renderWiring();
  run();
});

for (const [id, field] of Object.entries({distance:'distanceCm', age:'cameraAgeMs', sound:'soundLevel', temperature:'temperatureC', person:'person'})) {
  byId(id).addEventListener('change', () => {
    const input = byId(id);
    if (input.type !== 'checkbox' && !input.validity.valid) {
      input.reportValidity();
      return;
    }
    if (input.type !== 'checkbox' && !Number.isFinite(input.valueAsNumber)) return;
    stimulus[field] = input.type === 'checkbox' ? input.checked : input.valueAsNumber;
    custom();
    run();
  });
}
ui.export.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({schema: 1, experiment: experiment || null, ...result}, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'embedlab-h743-experiment.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

renderPins();
setInputs();
renderWiring();
try {
  const response = await fetch(new URL('./board-decision.wasm',import.meta.url));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  compiledDecision = instance.exports.board_decision;
  run();
} catch (error) {
  ui.state.textContent = '실행할 수 없음';
  ui.comparison.textContent = '페이지를 새로고침해 다시 시도하세요.';
  ui.trace.textContent = error.message;
}
