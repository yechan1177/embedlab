import {HEADERS, PINS, PINMAP_SOURCE} from './board-pinmap.mjs';
import {MODULES} from './hardware-lab-model.mjs';
import {EXPERIMENTS, DEFAULT_CONNECTIONS, experimentInput, runBoard} from './board-lab-model.mjs';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const byId = id => ui[id];
let bank = 'CN7';
let port = null;
let experiment = 'normal';
let result = null;
let compiledDecision;
let {connections, stimulus} = experimentInput(experiment);
ui.source.href = PINMAP_SOURCE;

ui.case.add(new Option('직접 설정', ''));
for (const [id, item] of Object.entries(EXPERIMENTS)) ui.case.add(new Option(item.label, id));

for (const [moduleId, module] of Object.entries(MODULES)) {
  const row = document.createElement('div');
  row.className = 'module';
  const name = document.createElement('h3');
  name.textContent = module.name;
  row.append(name);
  for (const modulePort of module.ports) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.port = `${moduleId}.${modulePort}`;
    button.append(document.createElement('strong'), document.createElement('span'));
    button.firstChild.textContent = modulePort;
    row.append(button);
  }
  ui.modules.append(row);
}

function renderPins() {
  document.querySelectorAll('[data-bank]').forEach(button => button.setAttribute('aria-pressed', button.dataset.bank === bank));
  const query = ui.query.value.trim().toUpperCase();
  const pins = query ? Object.values(PINS).filter(pin => [pin.id, pin.name, pin.net].some(value => value.includes(query))) : HEADERS[bank];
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
    const pin = PINS[connections[key]];
    button.lastChild.textContent = pin ? `${pin.id} ${pin.net}` : '단선';
  });
  ui.unplug.disabled = !port || !connections[port];
  ui['wire-hint'].textContent = port ? `${MODULES[port.split('.')[0]].name} ${port.split('.')[1]} → 보드 핀을 선택하세요.` : '단자를 선택하고 보드 핀을 누르세요.';
  ui['wire-count'].textContent = wires ? `${Object.values(wires).filter(wire => wire.status === 'correct').length} / 13 연결` : '';
}

function run() {
  if (!compiledDecision) return;
  result = runBoard({connections: {...connections}, stimulus: {...stimulus}}, compiledDecision);
  renderWiring();
  ui.state.textContent = result.actual;
  ui.state.dataset.state = result.actual;
  const expected = EXPERIMENTS[experiment]?.expected;
  ui.comparison.textContent = expected ? `C++ · 예측 ${expected} ${result.actual === expected ? '일치' : '불일치'}` : 'C++ · WebAssembly';
  ui.outputs.replaceChildren(...Object.entries(result.outputs).map(([name, value]) => {
    const chip = document.createElement('span');
    chip.dataset.output = name;
    chip.dataset.on = typeof value === 'boolean' ? value : value !== '꺼짐';
    chip.textContent = name + ' ' + (typeof value === 'boolean' ? (value ? '켜짐' : '꺼짐') : value);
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
document.querySelector('.pcb').addEventListener('click', event => {
  const button = event.target.closest('[data-bank]');
  if (!button) return;
  bank = button.dataset.bank;
  ui.query.value = '';
  renderPins();
});
ui.query.addEventListener('input', renderPins);
ui.pins.addEventListener('click', event => {
  const button = event.target.closest('[data-pin]');
  if (!button) return;
  const pin = PINS[button.dataset.pin];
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
  connections = {...DEFAULT_CONNECTIONS};
  custom();
  renderWiring();
  run();
});
ui.case.addEventListener('change', () => {
  experiment = ui.case.value;
  if (!experiment) return run();
  ({connections, stimulus} = experimentInput(experiment));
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
  ui.state.textContent = '실행 모듈 로딩 실패';
  ui.comparison.textContent = error.message;
}
