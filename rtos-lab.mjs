import {stateText} from './state-display.mjs';
import { RTOS_PRESETS, RTOS_TASKS, simulateRtos } from './rtos-lab-model.mjs';

const $ = id => document.getElementById(id);
const taskMap = Object.fromEntries(RTOS_TASKS.map(task => [task.id, task]));
const state = { preset: 'danger', run: null, time: 650, timer: null };

function optionsFromControls() {
  return {
    preset: state.preset,
    onsetMs: Number($('onset').value),
    distanceAfterCm: Number($('distance').value),
    loadCost: Number($('load').value),
    person: $('person').checked,
    cameraDropMs: $('camera-loss').checked ? 400 : 2600,
    tofFault: $('tof-fault').checked,
  };
}
function stop() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  $('play').textContent = '▶ 재생';
}
function applyPreset(key) {
  stop();
  const preset = RTOS_PRESETS[key];
  state.preset = key;
  $('distance').value = preset.distanceAfterCm;
  $('load').value = preset.loadCost;
  $('person').checked = preset.person;
  $('camera-loss').checked = preset.cameraDropMs === 400;
  $('tof-fault').checked = preset.tofFault;
  $('onset').value = 600;
  state.time = key === 'cameraLoss' ? 2050 : 650;
  simulate();
}
function renderPresets() {
  $('preset-list').innerHTML = Object.entries(RTOS_PRESETS).map(([key,p]) =>
    `<button type="button" data-preset="${key}" class="${key===state.preset?'active':''}" aria-pressed="${key===state.preset}">${p.label}</button>`
  ).join('');
}
function simulate() {
  state.run = simulateRtos(optionsFromControls());
  state.time = Math.min(state.time, state.run.config.durationMs);
  $('time').max = state.run.config.durationMs;
  renderPresets(); render();
}
function formatTime(ms) { return `${ms.toLocaleString('ko-KR')} ms`; }
function renderGantt(time) {
  const span = 400, start = Math.max(0,time-span+1), end=time+1;
  const left=122, width=948, row=31, top=36, height=RTOS_TASKS.length*row+top+34;
  const x=t=>left+(t-start)/span*width;
  const elements = [`<svg viewBox="0 0 1100 ${height}" aria-hidden="true">`];
  for(let grid=Math.ceil(start/50)*50;grid<=end;grid+=50){
    const gx=x(grid);
    elements.push(`<line x1="${gx}" y1="28" x2="${gx}" y2="${height-25}" stroke="#e2e8f0" stroke-width="1" opacity=".7"/><text x="${gx+3}" y="19" fill="#94a3b8" font-size="12">${grid}</text>`);
  }
  RTOS_TASKS.forEach((task,i)=>{
    const y=top+i*row;
    elements.push(`<text x="4" y="${y+19}" fill="#52617a" font-size="13">${task.name}</text><line x1="${left}" y1="${y+27}" x2="1070" y2="${y+27}" stroke="#eef1f6"/>`);
    let segmentStart=null;
    for(let t=start;t<=end;t++){
      const running=t<end && state.run.runs[t]===task.id;
      if(running && segmentStart==null) segmentStart=t;
      if(!running && segmentStart!=null){
        elements.push(`<rect x="${x(segmentStart).toFixed(1)}" y="${y+4}" width="${Math.max(2,x(t)-x(segmentStart)).toFixed(1)}" height="19" rx="3" fill="${task.color}"/>`);
        segmentStart=null;
      }
    }
  });
  elements.push(`<line x1="${x(end)}" y1="25" x2="${x(end)}" y2="${height-23}" stroke="#818cf8" stroke-width="2"/>`, '</svg>');
  $('gantt').innerHTML=elements.join('');
  $('gantt-caption').textContent=`${formatTime(start)}~${formatTime(time)}의 CPU 실행 기록. 색 막대가 없으면 태스크는 Ready/Blocked이거나 아직 릴리스되지 않았습니다. 단일 코어이므로 한 순간에 하나만 Running입니다.`;
}
function render() {
  const time=Math.max(0,Math.min(state.time,state.run.config.durationMs));
  state.time=time;
  $('time').value=time;
  const f=state.run.frames[time];
  $('time-value').textContent=formatTime(time);
  $('onset-value').textContent=formatTime(Number($('onset').value));
  $('distance-value').textContent=`${$('distance').value} cm`;
  $('load-value').textContent=`${$('load').value} ms`;
  const runTask=taskMap[f.running];
  $('running').textContent=runTask?.name??'Idle';
  $('running-channel').textContent=runTask ? `${runTask.channel} · 우선순위 ${runTask.priority}` : '실행 가능한 태스크 대기';
  $('decision').textContent=stateText(f.decision);
  $('decision-reason').textContent=f.decisionReason;
  $('decision').closest('article').dataset.state=f.decision;
  $('alarm').textContent=stateText(f.output);
  $('alarm-detail').textContent=f.outputText;
  $('alarm').closest('article').dataset.state=f.output;
  $('latency').textContent=f.output==='DANGER' && state.run.metrics.alarmLatencyMs!=null ? formatTime(state.run.metrics.alarmLatencyMs) : '—';
  $('sensor-queue').textContent=String(f.sensorQueue);
  $('alarm-queue').textContent=String(f.alarmQueue);
  $('mutex-owner').textContent=f.mutexOwner ? taskMap[f.mutexOwner].name : '없음';
  $('sample-tof').textContent=!f.latest.tof?'없음':f.latest.tof.ok?`${f.latest.tof.distanceCm} cm · ${time-f.latest.tof.time} ms 전`:'무효 프레임';
  $('sample-camera').textContent=f.latest.camera?formatTime(time-f.latest.camera.time):'패킷 없음';
  $('preemptions').textContent=String(f.preemptions);
  $('misses').textContent=String(f.deadlineMisses);
  $('inheritances').textContent=String(f.priorityInheritances);
  $('task-rows').innerHTML=RTOS_TASKS.map(task=>{
    const status=f.running===task.id?'Running':f.states[task.id];
    const period=task.id==='alarm'?'결정 도착':task.id==='camera'?'UART 도착':`${task.period} ms`;
    const cost=task.id==='load'?state.run.config.loadCost:task.cost;
    return `<tr data-state="${status}"><td><i class="task-dot" style="background:${task.color}"></i>${task.name}</td><td>${task.priority}</td><td>${period}</td><td>${cost} ms</td><td class="task-status">${status}</td></tr>`;
  }).join('');
  const recent=state.run.events.filter(event=>event.time<=time).slice(-8).reverse();
  $('events').innerHTML=recent.length?recent.map(event=>`<li data-kind="${event.kind}"><time>${formatTime(event.time)}</time><span>${event.text}</span></li>`).join(''):'<li><span>첫 센서 표본과 판정을 기다리는 중입니다.</span></li>';
  renderGantt(time);
}
function move(delta) {stop();state.time=Math.max(0,Math.min(state.run.config.durationMs,state.time+delta));render();}

$('preset-list').addEventListener('click',event=>{
  const b=event.target.closest('[data-preset]');if(b)applyPreset(b.dataset.preset);
});
for(const id of ['onset','distance','load','person','camera-loss','tof-fault']){
  $(id).addEventListener(id==='person'||id==='camera-loss'||id==='tof-fault'?'change':'input',()=>{
    stop();state.preset=null;simulate();
  });
}
$('time').addEventListener('input',event=>{stop();state.time=Number(event.target.value);render();});
$('start').addEventListener('click',()=>{stop();state.time=0;render();});
$('end').addEventListener('click',()=>{stop();state.time=state.run.config.durationMs;render();});
$('back').addEventListener('click',()=>move(-10));
$('forward').addEventListener('click',()=>move(10));
$('play').addEventListener('click',()=>{
  if(state.timer){stop();return;}
  if(state.time>=state.run.config.durationMs)state.time=0;
  $('play').textContent='Ⅱ 일시정지';
  state.timer=setInterval(()=>{
    state.time=Math.min(state.run.config.durationMs,state.time+10);
    render();
    if(state.time>=state.run.config.durationMs)stop();
  },35);
});

applyPreset('danger');
