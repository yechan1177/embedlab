# 과제 2 검증 기록

검사일: 2026-10-09. 대상: `assignment2-model.mjs`, `assignment2.html`, `assignment2.mjs`, 과제 2 발표 PPT.

| 항목 | 결과 | 확인 범위 |
| --- | --- | --- |
| JavaScript 구문 | `node --check` 통과 | 새 모델·UI 모듈 구문 |
| 판정 검사 | `node --test tests/model.test.mjs tests/assignment2-model.test.mjs`: 11/11 통과 | 기존 규칙과 아홉 가지 예제 중 핵심 경계 |
| 로컬 브라우저 | 과제 2 화면 열림, 충격음 `WARNING`, 영상 지연+근접 `DANGER`, ToF 장애 `FAULT` 직접 전환 | 시나리오, 센서 탭, 처리 근거, 출력 텍스트 |
| PPT 파일 | 14장 생성, 구조·레이아웃 검사 통과, 14장 렌더링 후 시각 확인 | 파일 구조와 시각 배치. 실제 PowerPoint 실행 확인 아님 |

웹의 거리 프레임, 마이크 ADC 파형, I²C/UART 이벤트는 **결정론적 설명 예제**다. 제조사 자료로 센서 인터페이스와 보드 핀 기능을 조사했으며 선택한 실제 브레이크아웃 모듈의 회로·전원은 확인하지 않았다.

## 미실시

- 실제 센서 구매·배선, STM32 펌웨어 컴파일·플래시, Pi 사람 추론과 UART 데이터 전송
- 전압·파형·I²C 패킷·경보 지연 실측, 안전거리와 임계값 교정
- SystemC/SpecC 컴파일, Verilog/VHDL 시뮬레이션·합성, 현장 안전 성능 검증
