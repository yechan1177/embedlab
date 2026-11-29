import {stateText} from './state-display.mjs';
import { buildTrace, CASES, ROUTES, STAGES } from './assignment2-model.mjs';

const $ = id => document.getElementById(id);
const state = { key: 'approach', sensor: 'tof', stage: 0, timer: null };

function stop() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  $('play').textContent = '▶ 재생';
}

function selectCase(key) {
  stop();
  state.key = key;
  state.stage = 0;
  state.sensor = key === 'impact' ? 'mic' : key === 'heat' || key === 'env_fault' ? 'env' : key.includes('camera') || key === 'stale_danger' ? 'camera' : 'tof';
  render();
}

function setStage(index) {
  state.stage = Math.max(0, Math.min(STAGES.length - 1, index));
  render();
}

function play() {
  if (state.timer) { stop(); return; }
  if (state.stage === STAGES.length - 1) state.stage = 0;
  $('play').textContent = 'Ⅱ 일시정지';
  state.timer = setInterval(() => {
    if (state.stage === STAGES.length - 1) { stop(); return; }
    state.stage += 1;
    render();
    if (state.stage === STAGES.length - 1) stop();
  }, 1250);
  render();
}

function reading(sensor, trace) {
  switch (sensor) {
    case 'tof': return trace.input.tofOk ? `${trace.input.distanceCm} cm` : '프레임 무효';
    case 'mic': return `${trace.mic.soundIndex.toFixed(2)} / 1`;
    case 'env': return trace.input.envOk ? `${trace.input.temperatureC} °C` : '응답 없음';
    case 'camera': return `${trace.scenario.person ? '사람=1' : '사람=0'} · ${trace.input.visionAgeMs} ms`;
  }
}

function pinSummary(sensor) {
  return {
    tof: 'I²C1 · CN7 D15/PB8 · D14/PB9',
    mic: 'ADC1/2_INP15 · CN9 A0/PA3',
    env: 'I²C1 · CN7 D15/PB8 · D14/PB9',
    camera: 'CSI-2 → Pi → USB-UART → CN9 D52/PD6',
  }[sensor];
}

function processor(sensor) {
  return {
    tof: 'ST ULD 결과 → status=5 최소 거리',
    mic: '12비트 ADC 표본 → DC 제거·RMS',
    env: 'Bosch API 보정 → 온도',
    camera: 'USART2 수신 시각 → 유효성',
  }[sensor];
}

function renderTof(trace) {
  const cells = trace.tofFrame.map(zone => {
    const label = zone.status === 5 ? Math.round(zone.mm / 10) : '×';
    const cls = zone.status !== 5 ? 'invalid' : zone.mm <= 1000 ? 'critical' : zone.mm <= 2500 ? 'near' : '';
    return `<div class="tof-cell ${cls}" title="${zone.status === 5 ? `${zone.mm} mm · status=5` : 'status=255 · 무효'}">${label}</div>`;
  }).join('');
  return `<div class="tof-grid" aria-label="8×8 ToF 거리 구역, 단위 cm">${cells}</div>`;
}

function renderWaveform(trace) {
  const values = trace.adcSamples;
  const points = values.map((v, i) => `${25 + i * 14},${178 - v / 4095 * 140}`).join(' ');
  return `<svg class="waveform" viewBox="0 0 490 205" role="img" aria-label="MAX9814 아날로그 출력의 ADC 표본 파형"><line class="baseline" x1="20" y1="126" x2="472" y2="126"/><polyline points="${points}"/><text x="20" y="22">3.3 V / 4095</text><text x="20" y="195">0 V / 0</text></svg>`;
}

function renderSensor(trace) {
  const sensor = state.sensor;
  const route = ROUTES[sensor];
  $('sensor-tabs').innerHTML = Object.entries(ROUTES).map(([key, item]) => `<button type="button" class="sensor-tab ${key === sensor ? 'active' : ''}" data-sensor="${key}" role="tab" aria-selected="${key === sensor}">${item.name}</button>`).join('');
  $('sensor-kind').textContent = route.kind;
  $('sensor-title').textContent = route.name;
  $('sensor-reading').textContent = reading(sensor, trace);
  $('sensor-route').innerHTML = route.path.map(step => `<li>${step}</li>`).join('');
  if (sensor === 'tof') {
    $('sensor-visual').innerHTML = renderTof(trace);
    $('sensor-caption').textContent = '숫자는 cm로 표시한 8×8 예제 프레임입니다. ST ULD의 target_status=5만 유효하다고 보고 최소 유효 거리를 선택합니다. 실제 수광 데이터나 측정 로그가 아닙니다.';
  } else if (sensor === 'mic') {
    $('sensor-visual').innerHTML = renderWaveform(trace);
    $('sensor-caption').textContent = `예제 파형 32점을 3.3 V 기준 12비트 ADC 코드로 변환했습니다. 평균 ${trace.mic.meanCounts} count를 뺀 RMS ${trace.mic.rmsV.toFixed(3)} V → 특징량 ${trace.mic.soundIndex.toFixed(2)}. AGC와 실제 음압 교정은 모델링하지 않았습니다.`;
  } else if (sensor === 'env') {
    $('sensor-visual').innerHTML = `<div class="value-visual"><div class="value-row"><span>I²C 7비트 주소</span><strong>0x76</strong></div><div class="value-row"><span>드라이버 보정 후 온도</span><strong>${trace.input.envOk ? `${trace.input.temperatureC} °C` : '응답 없음'}</strong></div><div class="value-row"><span>데이터 유효</span><strong>${trace.input.envOk ? '예' : '아니오'}</strong></div></div>`;
    $('sensor-caption').textContent = 'BME688의 보정 전 레지스터 바이트는 표시하지 않습니다. 이 예제는 Bosch 드라이버가 보정해 낸 온도를 입력으로 가정합니다. 가스 저항을 유독가스 안전 경보로 해석하지 않습니다.';
  } else {
    $('sensor-visual').innerHTML = `<div class="value-visual"><div class="value-row"><span>Pi의 사람 존재 추정</span><strong>${trace.scenario.person ? 'person=1' : 'person=0'}</strong></div><div class="value-row"><span>STM32에서 마지막 정상 수신 후</span><strong>${trace.input.visionAgeMs} ms</strong></div><div class="value-row"><span>사용 가능</span><strong>${trace.decision.visionFresh ? '예' : '아니오'}</strong></div></div>`;
    $('sensor-caption').textContent = '영상 추론 결과와 USB-UART 패킷은 설계안입니다. 실제 Pi에서 사람 감지 모델을 실행하거나 STM32가 패킷을 수신한 기록은 없습니다.';
  }
}

function busEvents(sensor, trace) {
  const value = reading(sensor, trace);
  return {
    tof: [
      ['I²C1', 'PB8 SCL/PB9 SDA에서 7비트 주소 0x29를 사용'],
      ['ST ULD', trace.input.tofOk ? `check_data_ready → get_ranging_data → ${value}` : '새 유효 프레임 없음 → tof_valid=0'],
      ['주의', '0x52/0x53은 같은 장치의 8비트 읽기/쓰기 주소 표기'],
    ],
    mic: [
      ['아날로그', 'MAX9814 OUT → A0/PA3, 3.3 V 기준 ADC 입력 범위 확인 필요'],
      ['ADC', `12비트 표본 32점 → DC 제거 → RMS ${trace.mic.rmsV.toFixed(3)} V`],
      ['특징량', `예제 정규화 결과 ${trace.mic.soundIndex.toFixed(2)} (dBA 아님)`],
    ],
    env: [
      ['I²C1', 'BME688 주소 0x76 (SDO=GND, CSB=VDDIO 설계안)'],
      ['측정', trace.input.envOk ? '강제 측정 → 필드 데이터 읽기 → Bosch 보정 API' : '버스 응답 없음 → env_valid=0'],
      ['온도', value],
    ],
    camera: [
      ['CSI-2', 'Camera Module 3 → Pi 5 카메라 포트'],
      ['추론', `Pi의 예제 결과 person=${trace.scenario.person ? 1 : 0}`],
      ['USART2', `USB-UART 3.3V TTL → PD6 RX, 마지막 정상 수신 후 ${trace.input.visionAgeMs} ms`],
    ],
  }[sensor];
}

function codeText(sensor, trace) {
  const { input, decision, mic } = trace;
  const common = `// 사례: ${trace.scenario.label} (교육용 처리 예시)\n`;
  const sensorCode = {
    tof: `// I2C1: PB8=SCL, PB9=SDA, 7-bit addr=0x29\nuint8_t ready = 0;\nint status = vl53l5cx_check_data_ready(&dev, &ready);\nif (status == 0 && ready &&\n    vl53l5cx_get_ranging_data(&dev, &frame) == 0) {\n  distance_cm = min_status5_mm(frame) / 10;\n  tof_valid = 1;\n} else { tof_valid = 0; }\n// 예제 결과: ${input.tofOk ? `${input.distanceCm} cm` : 'tof_valid=0'}`,
    mic: `// CN9 A0/PA3 → ADC1/2 channel 15\nadc_dma_read(samples, 32);  // 설계상 12-bit\nfloat ac_rms = rms_after_dc_removal(samples);\nsound_index = clamp01(ac_rms / calibration_ref);\n// 예제: mean=${mic.meanCounts}, RMS=${mic.rmsV.toFixed(3)} V\n// sound_index=${mic.soundIndex.toFixed(2)}; dBA 아님`,
    env: `// BME688: I2C1 addr=0x76 (SDO=GND)\nbme68x_set_op_mode(BME68X_FORCED_MODE, &dev);\nuint8_t n_data = 0;\nif (bme68x_get_data(BME68X_FORCED_MODE,\n                    &data, &n_data, &dev) == 0 && n_data) {\n  temperature_c = data.temperature; // 보정값\n  env_valid = 1;\n} else { env_valid = 0; }\n// 예제: ${input.envOk ? `${input.temperatureC} °C` : 'env_valid=0'}`,
    camera: `// Pi: CSI-2 frame → 사람 추정(추후 구현)\n// Pi USB-UART TX → STM32 CN9 D52/PD6 RX\nif (uart_packet_ok && crc_ok) {\n  person = packet.person;\n  last_rx_ms = HAL_GetTick();\n}\nvision_fresh = (HAL_GetTick() - last_rx_ms <= 1500);\n// 예제: person=${trace.scenario.person ? 1 : 0}, age=${input.visionAgeMs} ms`,
  }[sensor];
  const risk = `\n\n// 공통 위험 판정 순서\nif (!tof_valid) state = FAULT;\nelse if (distance_cm <= 100) state = DANGER;\nelse if (distance_cm <= 250 ||\n  (vision_fresh && person && distance_cm <= 400) ||\n  (mic_valid && sound_index >= .78) ||\n  (env_valid && temperature_c >= 38))\n  state = WARNING;\nelse if (!vision_fresh || !mic_valid || !env_valid)\n  state = DEGRADED;\nelse state = NORMAL;\n// 현재 결과: ${decision.state}\n// LED: PB0 녹색, PE1 황색, PB14 적색\n// 부저: PE11/TIM1_CH2 → 외부 드라이버`;
  return common + sensorCode + risk;
}

function render(trace = buildTrace(state.key)) {
  $('cases').innerHTML = Object.entries(CASES).map(([key, item], i) => `<button type="button" class="case-button ${key === state.key ? 'active' : ''}" data-case="${key}" aria-pressed="${key === state.key}"><strong>${item.label}</strong><small>${String(i + 1).padStart(2, '0')}</small></button>`).join('');
  $('stage-list').innerHTML = STAGES.map((stage, i) => `<button type="button" class="stage ${i === state.stage ? 'active' : i < state.stage ? 'passed' : ''}" data-stage="${i}" aria-pressed="${i === state.stage}"><b>${String(i + 1).padStart(2, '0')}</b>${stage.label}</button>`).join('');
  $('stage-detail').textContent = STAGES[state.stage].detail;
  $('case-title').textContent = trace.scenario.label;
  $('case-scene').textContent = trace.scenario.scene;
  $('result-state').textContent = stateText(trace.decision.state);
  $('result-state').closest('.state-card').dataset.state = trace.decision.state;
  $('result-reason').textContent = trace.decision.reasons.join(' · ');
  $('result-output').textContent = trace.decision.output;
  $('signal-rows').innerHTML = Object.entries(ROUTES).map(([key, route]) => `<tr class="${key === state.sensor ? 'active' : ''}" data-sensor="${key}"><td>${route.name}<span class="signal-kind">${route.kind}</span></td><td>${route.unit}</td><td>${pinSummary(key)}</td><td>${processor(key)}</td><td class="current">${reading(key, trace)}</td></tr>`).join('');
  renderSensor(trace);
  $('bus-events').innerHTML = busEvents(state.sensor, trace).map(([head, body]) => `<div class="bus-event"><strong>${head}</strong> · ${body}</div>`).join('');
  $('code-view').textContent = codeText(state.sensor, trace);
  const o = trace.outputs;
  $('led-green').classList.toggle('on', o.green);
  $('led-yellow').classList.toggle('on', o.yellow);
  $('led-red').classList.toggle('on', o.red);
  $('buzzer-state').textContent = o.buzzer;
  $('output-state').textContent = stateText(trace.decision.state);
  $('output-explanation').textContent = `${trace.decision.reasons.join(' · ')}. GPIO 표시등과 부저 패턴은 교육용 출력 규칙이며 실제 회로에서 측정되지 않았습니다.`;
  for (const id of ['signal-section', 'sensor-section', 'code-section', 'output-section']) $(id).classList.remove('focus');
  const focus = ['sensor-section', 'sensor-section', 'signal-section', 'code-section', 'code-section', 'output-section'][state.stage];
  $(focus).classList.add('focus');
}

$('cases').addEventListener('click', event => { const key = event.target.closest('[data-case]')?.dataset.case; if (key) selectCase(key); });
$('stage-list').addEventListener('click', event => { const value = event.target.closest('[data-stage]')?.dataset.stage; if (value != null) { stop(); setStage(Number(value)); } });
$('sensor-tabs').addEventListener('click', event => { const sensor = event.target.closest('[data-sensor]')?.dataset.sensor; if (sensor) { state.sensor = sensor; render(); } });
$('signal-rows').addEventListener('click', event => { const sensor = event.target.closest('[data-sensor]')?.dataset.sensor; if (sensor) { state.sensor = sensor; render(); } });
$('previous').addEventListener('click', () => { stop(); setStage(state.stage - 1); });
$('next').addEventListener('click', () => { stop(); setStage(state.stage + 1); });
$('play').addEventListener('click', play);
const requestedCase = new URLSearchParams(location.search).get('case');
if (requestedCase && Object.hasOwn(CASES, requestedCase)) selectCase(requestedCase);
render();
