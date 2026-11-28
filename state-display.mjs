const states = {
  NORMAL: {title:'정상', explanation:'현재 조건에서 경보가 울리지 않습니다.'},
  WARNING: {title:'주의', explanation:'주의 조건을 감지해 노란 표시등을 켭니다.'},
  DANGER: {title:'위험 감지', explanation:'빨간 표시등을 켜고 부저를 계속 울립니다.'},
  DEGRADED: {title:'일부 센서 점검', explanation:'일부 입력을 사용할 수 없습니다. 거리 감시는 계속합니다.'},
  FAULT: {title:'센서 오류', explanation:'거리 센서의 입력을 사용할 수 없어 안전 거리를 판단할 수 없습니다.'},
};
export const stateText = code => states[code]?.title ?? code;
export const stateExplanation = code => states[code]?.explanation ?? '';
