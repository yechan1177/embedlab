export const LIMITS = Object.freeze({ watchCm: 250, criticalCm: 100, contextCm: 400, soundIndex: 0.78, temperatureC: 38, visionTimeoutMs: 1500 });

export const scenarios = {
  normal: { label: '정상 순찰', description: '작업자가 감지 영역 밖에 있고 센서 입력이 정상입니다.', input: { distanceCm: 520, soundIndex: 0.23, temperatureC: 26, cameraPerson: false, visionAgeMs: 180, tofOk: true, micOk: true, envOk: true, cameraOk: true } },
  approach: { label: '작업자 접근', description: '카메라가 작업자를 보고 ToF 거리가 주의 구간에 들어옵니다.', input: { distanceCm: 185, soundIndex: 0.32, temperatureC: 27, cameraPerson: true, visionAgeMs: 220, tofOk: true, micOk: true, envOk: true, cameraOk: true } },
  danger: { label: '위험 구역 침범', description: '근거리 침범은 카메라 결과와 관계없이 STM32가 즉시 판정합니다.', input: { distanceCm: 72, soundIndex: 0.84, temperatureC: 29, cameraPerson: true, visionAgeMs: 210, tofOk: true, micOk: true, envOk: true, cameraOk: true } },
  fault: { label: '카메라 연결 끊김', description: '영상 입력이 오래되면 성능 저하를 알리고 거리 경보는 유지합니다.', input: { distanceCm: 330, soundIndex: 0.29, temperatureC: 25, cameraPerson: false, visionAgeMs: 2300, tofOk: true, micOk: true, envOk: true, cameraOk: false } },
};

export const pipeline = [
  { id: 'sample', label: '01 수집', text: 'STM32가 ToF·마이크·환경 입력을 샘플링' },
  { id: 'vision', label: '02 인지', text: 'Pi가 사람 존재 여부와 타임스탬프 전달' },
  { id: 'fusion', label: '03 판정', text: 'STM32가 거리 우선 규칙과 입력 신선도 평가' },
  { id: 'alarm', label: '04 출력', text: '상태에 맞춰 표시등·부저를 구동' },
  { id: 'record', label: '05 기록', text: '상태, 근거, 입력 유효성을 이벤트로 저장' },
];

export function isVisionFresh(cameraOk, ageMs) {
  return Boolean(cameraOk) && Number.isFinite(ageMs) && ageMs >= 0
    && ageMs <= LIMITS.visionTimeoutMs;
}

export function evaluate(input) {
  const reasons = [];
  const visionFresh = isVisionFresh(input.cameraOk, input.visionAgeMs);
  const distanceValid = input.tofOk && Number.isFinite(input.distanceCm) && input.distanceCm >= 0;
  if (!distanceValid) return { state: 'FAULT', severity: 3, reasons: ['거리 센서 입력 무효: 안전 거리 판단 불가'], output: '고장 표시', visionFresh, distanceValid };
  if (input.distanceCm <= LIMITS.criticalCm) {
    reasons.push(`거리 ${input.distanceCm} cm ≤ 긴급 기준 ${LIMITS.criticalCm} cm`);
    return { state: 'DANGER', severity: 3, reasons, output: '적색 표시 + 부저 연속', visionFresh, distanceValid };
  }
  if (input.distanceCm <= LIMITS.watchCm) reasons.push(`거리 ${input.distanceCm} cm ≤ 주의 기준 ${LIMITS.watchCm} cm`);
  if (visionFresh && input.cameraPerson && input.distanceCm <= LIMITS.contextCm) reasons.push('신선한 영상에서 작업자 감지');
  if (input.micOk && input.soundIndex >= LIMITS.soundIndex) reasons.push('음향 특징량 임계 초과');
  if (input.envOk && input.temperatureC >= LIMITS.temperatureC) reasons.push('온도 설계 임계 초과');
  if (reasons.length) return { state: 'WARNING', severity: 2, reasons, output: '황색 표시 + 부저 간헐', visionFresh, distanceValid };
  if (!visionFresh || !input.micOk || !input.envOk) {
    reasons.push(...(!visionFresh ? ['영상 입력 미수신 또는 타임아웃'] : []), ...(!input.micOk ? ['음향 센서 입력 무효'] : []), ...(!input.envOk ? ['환경 센서 입력 무효'] : []));
    return { state: 'DEGRADED', severity: 1, reasons, output: '점검 표시 + 거리 감시 유지', visionFresh, distanceValid };
  }
  return { state: 'NORMAL', severity: 0, reasons: ['감지된 위험 조건 없음'], output: '녹색 표시', visionFresh, distanceValid };
}
