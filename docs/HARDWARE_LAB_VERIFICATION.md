# 가상 하드웨어 실습대 검증 기록

2026-10-09. 대상: `/hardware-lab.html`, `hardware-lab.mjs`, `hardware-lab-model.mjs`.

## 구현 결과

- NUCLEO-H743ZI2, VL53L5CX, MAX9814, BME688, Camera Module 3 + Pi 5의 **설명용 SVG 개략도**.
- 센서 포트 선택 → 보드 핀 선택, 포트별 연결 해제, 전체 해제, 정답 배선, 오배선 표시와 신호 흐름 애니메이션.
- 거리·소리·온도·영상 패킷 나이·사람 감지 조작 및 상황 예제. 센서 출력 예제, 버스/핀, 코드 처리, 보드 LED·부저 설계 출력이 함께 갱신됨.
- 거리 입력 무효는 `FAULT`; 정상 거리의 보조 입력 무효는 `DEGRADED`; 긴급 거리는 영상 지연과 관계없이 `DANGER`.

## 확인 결과

1. `node --test tests\\model.test.mjs tests\\assignment2-model.test.mjs tests\\hardware-lab-model.test.mjs`: 16 PASS, 0 FAIL.
2. 로컬 HTTP `GET /hardware-lab.html`: 200.
3. 브라우저 UI: 초기 올바른 배선 `13/13`·`NORMAL`; 전체 해제 `0/13`·`FAULT`; VL53L5CX VCC→3V3 `1/13`; 정답 배선 후 위험 거리 `72 cm`·`DANGER`·적색 LED/부저 연속; SCL→PB9 오배선 `12/13`·`FAULT` 확인.
4. 첫 화면 스크린샷에서 모듈·보드 그래픽, 가상 전선, 핀 버튼, 상황 조작부가 표시되는 것을 확인.

## 검증되지 않은 범위

- 실물 Nucleo 보드의 배선·펌웨어 실행·I²C ACK·ADC 전압·UART 패킷·LED/부저 구동은 실행하지 않았다.
- 센서 SVG는 특정 판매 제품의 PCB 사진이나 정확한 치수 도면이 아니다.
- 3V3 전원은 호환 브레이크아웃을 선택한 설계 가정이다. 각 모듈의 전원, 풀업, 레벨 시프터, 보드 솔더 브리지는 실제 구매 부품과 보드 리비전을 기준으로 재확인해야 한다.
- 입력값과 임계값은 수업용 결정론적 예제이며 현장 안전 성능을 의미하지 않는다.
