import {replay, replayCases} from './assignment3-model.mjs';
import {stateText} from './state-display.mjs';

const situations = {
  future: ['영상 시간이 미래로 기록됨', '잘못된 영상 입력을 제외합니다. 거리 감시는 계속합니다.'],
  fresh: ['영상이 제때 도착함', '영상에서 사람이 감지되어 주의 상태를 표시합니다.'],
  expired: ['영상이 너무 늦게 도착함', '늦게 들어온 영상은 경보 판단에 사용하지 않습니다.'],
  critical: ['영상 오류 중 사람이 가까이 옴', '영상 오류가 있어도 사람이 가까우면 위험 경보가 울립니다.'],
  tof: ['거리 센서에서 값이 오지 않음', '거리 센서 입력을 받지 못해 센서 오류를 알립니다.'],
};

const picker = document.querySelector('#case');
for (const spec of replayCases) picker.add(new Option(situations[spec.key][0],spec.key));
let result;

function run() {
  result = replay(replayCases.find(spec => spec.key === picker.value));
  const cards = document.querySelector('#cards');
  document.querySelector('#outcome').dataset.pass = result.pass;
  document.querySelector('#test-status').textContent = result.pass ? '경보가 예상대로 동작했습니다' : '경보가 예상과 다르게 동작했습니다';
  document.querySelector('#test-explanation').textContent = result.pass
    ? situations[result.case][1] : `예상한 결과는 ‘${stateText(result.expected)}’입니다. 개선 후 결과를 확인하세요.`;
  cards.replaceChildren();
  for (const [label, state] of [['개선 전', result.original.state], ['개선 후', result.corrected.state]]) {
    const node = document.createElement('article');
    const heading = document.createElement('p');
    const text = document.createElement('strong');
    heading.textContent = label;
    text.textContent = stateText(state);
    text.dataset.state = state;
    node.append(heading,text);
    cards.append(node);
  }
  const {distanceCm, visionAgeMs, tofOk} = result.input;
  document.querySelector('#condition-summary').textContent =
    `${tofOk ? `거리 ${distanceCm} cm` : '거리 센서 입력 없음'} · 영상 시간차 ${visionAgeMs} ms · 예상 결과 ${stateText(result.expected)}`;
  document.querySelector('#log').textContent = JSON.stringify(result,null,2);
}
picker.addEventListener('change',run);
document.querySelector('#run').addEventListener('click',run);
document.querySelector('#download').addEventListener('click',() => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({scope:'synthetic browser replay', ...result},null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = `assignment3-${result.case}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
run();
