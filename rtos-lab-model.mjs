import { evaluate, LIMITS } from './model.mjs';

// Educational, deterministic 1 ms scheduler model. These times are design
// assumptions, not measured FreeRTOS task execution times on STM32.
export const RTOS_TASKS = Object.freeze([
  { id: 'alarm', name: '경보 출력', priority: 6, period: null, cost: 2, channel: '결정 큐', color: '#e35b64' },
  { id: 'tof', name: 'ToF 수집', priority: 5, period: 50, cost: 6, channel: 'I²C1', color: '#6366f1' },
  { id: 'fusion', name: '위험 판정', priority: 4, period: 50, cost: 4, channel: '센서 큐', color: '#0891b2' },
  { id: 'camera', name: 'UART 수신', priority: 3, period: 400, cost: 3, channel: '패킷 이벤트', color: '#8b5cf6' },
  { id: 'mic', name: '마이크 ADC', priority: 3, period: 100, cost: 4, channel: 'ADC DMA 가정', color: '#d28b26' },
  { id: 'env', name: '환경 수집', priority: 2, period: 500, cost: 18, channel: 'I²C1', color: '#059669' },
  { id: 'log', name: '이벤트 기록', priority: 1, period: 200, cost: 5, channel: '로그 큐', color: '#64748b' },
  { id: 'load', name: '배경 연산 부하', priority: 3, period: 20, cost: 0, channel: 'CPU', color: '#c026d3' },
]);

export const RTOS_PRESETS = Object.freeze({
  normal: { label: '정상 수집', distanceAfterCm: 350, person: false, cameraDropMs: 2600, tofFault: false, loadCost: 0 },
  approach: { label: '작업자 접근', distanceAfterCm: 185, person: true, cameraDropMs: 2600, tofFault: false, loadCost: 0 },
  danger: { label: '위험 거리', distanceAfterCm: 72, person: true, cameraDropMs: 2600, tofFault: false, loadCost: 0 },
  cameraLoss: { label: '영상 수신 중단', distanceAfterCm: 330, person: true, cameraDropMs: 400, tofFault: false, loadCost: 0 },
  staleDanger: { label: '영상 중단 + 위험 거리', distanceAfterCm: 72, person: true, cameraDropMs: 400, tofFault: false, loadCost: 0 },
  tofFault: { label: 'ToF 센서 오류', distanceAfterCm: 350, person: false, cameraDropMs: 2600, tofFault: true, loadCost: 0 },
  cpuLoad: { label: 'CPU 부하 증가', distanceAfterCm: 72, person: false, cameraDropMs: 2600, tofFault: false, loadCost: 14 },
});

const DEFS = Object.fromEntries(RTOS_TASKS.map(task => [task.id, task]));

export function simulateRtos(options = {}) {
  const preset = RTOS_PRESETS[options.preset ?? 'danger'] ?? RTOS_PRESETS.danger;
  const config = {
    durationMs: 2600,
    onsetMs: 600,
    ...preset,
    ...options,
  };
  config.durationMs = Math.max(200, Math.min(5000, Math.round(Number(config.durationMs) || 2600)));
  config.onsetMs = Math.max(0, Math.min(config.durationMs - 20, Math.round(Number(config.onsetMs) || 600)));
  config.distanceAfterCm = Math.max(20, Math.min(500, Math.round(Number(config.distanceAfterCm) || 350)));
  config.loadCost = Math.max(0, Math.min(18, Math.round(Number(config.loadCost) || 0)));

  const jobs = [];
  const sensorQueue = [];
  const alarmQueue = [];
  const latest = { tof: null, mic: null, env: null, camera: null };
  const frames = [];
  const events = [];
  const runs = [];
  const metrics = { preemptions: 0, deadlineMisses: 0, queueDrops: 0, mutexBlocks: 0, priorityInheritances: 0, alarmLatencyMs: null };
  let serial = 0, mutexOwner = null, previousJob = null;
  let decision = { state: 'PENDING', reasons: ['첫 판정 대기'], output: '경보 대기' };
  let output = { state: 'PENDING', text: '첫 판정 대기', time: null };

  const log = (time, kind, text) => events.push({ time, kind, text });
  function enqueue(queue, value, time, name, capacity = 12) {
    if (queue.length >= capacity) {
      queue.shift(); metrics.queueDrops++;
      log(time, 'drop', `${name} 가득 참: 가장 오래된 메시지 폐기`);
    }
    queue.push(value);
  }
  function release(id, time, override = {}) {
    if (jobs.some(job => job.id === id)) {
      metrics.deadlineMisses++;
      log(time, 'miss', `${DEFS[id].name} 이전 작업 미완료: 이번 주기 누락`);
      return null;
    }
    const d = DEFS[id];
    const job = { id, key: ++serial, release: time, remaining: override.cost ?? d.cost,
      basePriority: d.priority, deadline: time + (d.period ?? 50), bus: d.channel === 'I²C1' ? 'I²C1' : null,
      missed: false };
    jobs.push(job);
    return job;
  }
  function finish(job, time) {
    jobs.splice(jobs.indexOf(job), 1);
    if (mutexOwner === job.key) mutexOwner = null;
    const phase = time >= config.onsetMs;
    if (job.id === 'tof') {
      const value = { time, ok: !(phase && config.tofFault), distanceCm: phase ? config.distanceAfterCm : 350 };
      enqueue(sensorQueue, { type: 'tof', value }, time, '센서 큐');
      if (!value.ok) log(time, 'fault', 'ToF 유효 프레임 없음 → 센서 큐');
      else if (phase && value.distanceCm <= 250) log(time, 'sensor', `ToF ${value.distanceCm} cm → 센서 큐`);
    } else if (job.id === 'mic') {
      enqueue(sensorQueue, { type: 'mic', value: { time, ok: true, soundIndex: 0.22 } }, time, '센서 큐');
    } else if (job.id === 'env') {
      enqueue(sensorQueue, { type: 'env', value: { time, ok: true, temperatureC: 26 } }, time, '센서 큐');
    } else if (job.id === 'camera') {
      enqueue(sensorQueue, { type: 'camera', value: { time, ok: true, person: !!config.person } }, time, '센서 큐');
      log(time, 'uart', `UART 사람=${config.person ? 1 : 0} 패킷 → 센서 큐`);
    } else if (job.id === 'fusion') {
      const count = sensorQueue.length;
      while (sensorQueue.length) { const msg = sensorQueue.shift(); latest[msg.type] = msg.value; }
      const tof = latest.tof, mic = latest.mic, env = latest.env, camera = latest.camera;
      const input = {
        distanceCm: tof?.distanceCm ?? NaN,
        tofOk: !!tof?.ok && time - tof.time <= 150,
        soundIndex: mic?.soundIndex ?? NaN,
        micOk: !!mic?.ok && time - mic.time <= 250,
        temperatureC: env?.temperatureC ?? NaN,
        envOk: !!env?.ok && time - env.time <= 1050,
        cameraPerson: !!camera?.person,
        cameraOk: !!camera?.ok,
        visionAgeMs: camera ? time - camera.time : Infinity,
      };
      const next = evaluate(input);
      if (next.state !== decision.state) log(time, 'decision', `${decision.state} → ${next.state}: ${next.reasons[0]}`);
      decision = next;
      enqueue(alarmQueue, { time, decision: next }, time, '경보 큐', 8);
      if (!jobs.some(x => x.id === 'alarm')) release('alarm', time);
      log(time, 'fusion', `센서 큐 ${count}건 소비 → ${next.state} 결정 → 경보 큐`);
    } else if (job.id === 'alarm') {
      const message = alarmQueue.shift();
      if (message) {
        if (output.state !== message.decision.state) log(time, 'output', `LD/부저 출력 ${output.state} → ${message.decision.state}`);
        output = { state: message.decision.state, text: message.decision.output, time };
        if (phase && config.distanceAfterCm <= LIMITS.criticalCm && output.state === 'DANGER' && metrics.alarmLatencyMs == null)
          metrics.alarmLatencyMs = time - config.onsetMs;
      }
      if (alarmQueue.length) release('alarm', time);
    }
  }

  for (let t = 0; t <= config.durationMs; t++) {
    if (t % 50 === 0) release('tof', t);
    if (t % 100 === 0) release('mic', t);
    if (t % 500 === 40) release('env', t);
    if (t % 50 === 10) release('fusion', t);
    if (t % 200 === 20) release('log', t);
    if (config.loadCost && t % 20 === 0) release('load', t, { cost: config.loadCost });
    if (t % 400 === 15 && t <= config.cameraDropMs) release('camera', t);

    for (const job of jobs) if (!job.missed && t >= job.deadline) {
      job.missed = true; metrics.deadlineMisses++;
      log(t, 'miss', `${DEFS[job.id].name} 마감시간 초과`);
    }
    const owner = jobs.find(job => job.key === mutexOwner);
    const waiters = jobs.filter(job => job.bus && mutexOwner != null && job.key !== mutexOwner);
    if (owner && waiters.some(waiter => waiter.basePriority > owner.basePriority) && !owner.inherited) {
      owner.inherited = true; metrics.priorityInheritances++;
      const highest = waiters.reduce((best, waiter) => waiter.basePriority > best.basePriority ? waiter : best);
      log(t, 'mutex', `I²C1: ${DEFS[owner.id].name} 우선순위 상속, ${DEFS[highest.id].name} 대기`);
    }
    if (waiters.length && !waiters[0].blockedNoted) { waiters[0].blockedNoted = true; metrics.mutexBlocks++; }
    const runnable = jobs.filter(job => !job.bus || mutexOwner == null || mutexOwner === job.key);
    const effective = job => job.key === mutexOwner
      ? Math.max(job.basePriority, ...waiters.map(other => other.basePriority))
      : job.basePriority;
    runnable.sort((a,b) => effective(b)-effective(a) || a.release-b.release || a.key-b.key);
    const running = runnable[0] ?? null;
    if (previousJob && running && previousJob.key !== running.key && jobs.includes(previousJob) && running.basePriority > previousJob.basePriority) {
      metrics.preemptions++;
      if (events.length < 350) log(t, 'preempt', `${DEFS[running.id].name}이 ${DEFS[previousJob.id].name} 선점`);
    }
    if (running?.bus && mutexOwner == null) mutexOwner = running.key;
    if (running) {
      running.remaining--;
      if (running.remaining === 0) finish(running, t + 1);
    }
    previousJob = running && jobs.includes(running) ? running : null;
    const states = Object.fromEntries(RTOS_TASKS.map(d => {
      const job = jobs.find(x => x.id === d.id);
      const value = !job ? 'Blocked' : job.bus && mutexOwner != null && mutexOwner !== job.key ? 'Blocked · I²C' : running?.key === job.key ? 'Running' : 'Ready';
      return [d.id, value];
    }));
    runs.push(running?.id ?? 'idle');
    frames.push({ time: t, running: running?.id ?? 'idle', states,
      sensorQueue: sensorQueue.length, alarmQueue: alarmQueue.length,
      mutexOwner: jobs.find(x => x.key === mutexOwner)?.id ?? null,
      decision: decision.state, decisionReason: decision.reasons[0], output: output.state, outputText: output.text,
      latest: Object.fromEntries(Object.entries(latest).map(([key,value]) => [key, value && { ...value }])),
      deadlineMisses: metrics.deadlineMisses, preemptions: metrics.preemptions,
      priorityInheritances: metrics.priorityInheritances });
  }
  return { config, tasks: RTOS_TASKS, frames, events, runs, metrics };
}
