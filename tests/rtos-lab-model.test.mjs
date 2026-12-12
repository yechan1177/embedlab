import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateRtos } from '../rtos-lab-model.mjs';

test('danger input reaches an alarm task after a fusion decision', () => {
  const run = simulateRtos({ preset: 'danger' });
  const fusion = run.events.find(e => e.time >= 600 && e.kind === 'fusion' && e.text.includes('DANGER'));
  const alarm = run.events.find(e => e.time >= 600 && e.kind === 'output' && e.text.includes('DANGER'));
  assert.ok(fusion);
  assert.ok(alarm);
  assert.ok(alarm.time > fusion.time);
  assert.equal(run.frames.at(-1).output, 'DANGER');
  assert.ok(run.metrics.alarmLatencyMs > 0);
});

test('stale vision degrades normal monitoring but does not suppress local danger', () => {
  const stale = simulateRtos({ preset: 'cameraLoss' });
  const urgent = simulateRtos({ preset: 'staleDanger' });
  assert.equal(stale.frames.at(-1).output, 'DEGRADED');
  assert.equal(urgent.frames.at(-1).output, 'DANGER');
  assert.ok(urgent.frames.at(-1).latest.camera);
  assert.ok(urgent.frames.at(-1).time - urgent.frames.at(-1).latest.camera.time > 1500);
});

test('ToF invalid frame becomes FAULT', () => {
  const run = simulateRtos({ preset: 'tofFault' });
  assert.equal(run.frames.at(-1).output, 'FAULT');
});

test('shared I2C models blocking and priority inheritance', () => {
  const run = simulateRtos({ preset: 'normal' });
  assert.ok(run.metrics.mutexBlocks > 0);
  assert.ok(run.metrics.priorityInheritances > 0);
  assert.ok(run.events.some(e => e.kind === 'mutex' && e.text.includes('ToF 수집 대기')));
});

test('CPU load exposes preemption and missed deadlines without hiding local danger', () => {
  const run = simulateRtos({ preset: 'cpuLoad' });
  assert.ok(run.metrics.preemptions > 0);
  assert.ok(run.metrics.deadlineMisses > 0);
  assert.equal(run.frames.at(-1).output, 'DANGER');
  assert.equal(run.metrics.queueDrops, 0);
});
