# MCU 펌웨어 시뮬레이터 통합

2026-10-27

## 사용 순서

개발 스튜디오 상단에서 **펌웨어 시뮬레이터 · Wokwi** 탭을 선택하세요. 하드웨어 실습의 **Wokwi 창 열기** 링크 또는 `development-studio.html?engine=wokwi`로도 진입할 수 있습니다.

1. 기본 공개 예제는 Wokwi 공식 STM32 페이지가 소개하는 **urish의 ST Nucleo-C031C6 + I²C LCD** 프로젝트입니다.
2. 창 안의 `sketch.ino`에서 C/C++ 코드를 수정하고 회로 화면 또는 `diagram.json`에서 연결·부품을 편집합니다.
3. Wokwi 창 안의 초록색 **▶**로 컴파일·실행합니다. 기본 예제는 내부 시리얼에 `Hello, STM32!`를 출력합니다.
4. 중지·재시작·컴파일 오류·시리얼 입력은 Wokwi 내부 UI를 사용합니다. 부모 앱 상단 실행 버튼은 내부 실행 버튼의 위치를 안내하며 외부 실행 성공을 추정하지 않습니다.
5. 직접 만든 공개 Wokwi 프로젝트 URL을 입력하면 해당 프로젝트를 같은 위치에 표시합니다. 새 C031 템플릿, 기본 예제, 다시 로드, 전체 화면, 새 창 열기를 제공합니다.

프로젝트 URL만 이 브라우저에 저장합니다. C/C++·회로 편집 내용은 Wokwi의 저장·공유 기능으로 보관해야 합니다. 다시 로드·프로젝트 교체·페이지 이동 전에 외부 편집 내용을 저장하세요. 탭을 전환해도 외부 iframe은 유지하며, Wokwi 실행 중지는 내부 ■ 버튼을 사용합니다.

## 두 실행 엔진의 차이

| 항목 | 설계 모델 | Wokwi iframe |
|---|---|---|
| 코드 | 제한된 Embedded Script | 외부 프로젝트의 C/C++ 등 지원 언어 |
| 실행 | 부모 앱의 AST·센서·RTOS 순차 의미 모델 | Wokwi의 컴파일된 펌웨어 실행 엔진 |
| 대상 | H743ZI2/F446RE 설계 프로필 | Wokwi가 지원하는 MCU·부품 |
| 결선 | 부모 앱의 핀 계약 | Wokwi 회로·diagram.json |
| 시리얼 | 부모 앱 SIM 로그 또는 별도 실물 Web Serial | Wokwi 내부 MCU 시리얼 |
| 오류 표시 | 부모 앱 규칙·실행 진단 | Wokwi 내부 컴파일·실행 UI |

Embedded Script·부모 결선·부모 시리얼·부모 진단을 외부 iframe에 자동 동기화하지 않습니다. 공개 실험용 임베드 예제에 있는 client_id나 미지원 postMessage 프로토콜을 재사용하지 않았습니다. 일반 iframe으로 전체 편집기를 표시하며 외부 도메인의 DOM을 읽어 실행 결과를 생성하지 않습니다. 부모 앱은 iframe 로드 이벤트와 MCU 펌웨어 실행 성공을 구분합니다.

## 하드웨어 지원 경계

Wokwi 공식 지원 목록에 표시된 STM32는 **STM32C031, STM32L031, STM32F103C8**입니다. H743ZI2·F446RE는 현재 이 목록에 없습니다. C031 예제 성공은 H743/F446 멀티센서·RTOS 또는 실물 보드의 검증 결과가 아닙니다. 센서와 Raspberry Pi 5도 기존 구성을 그대로 실행한다고 해석하면 안 됩니다. Raspberry Pi Pico와 Raspberry Pi 5는 다른 장치입니다.

직접 설정한 프로젝트의 실제 보드·부품은 Wokwi 회로에서 확인해야 합니다. 부모 앱은 URL만으로 보드 종류나 실행 성공을 판별하지 않습니다. 외부 프로젝트는 인터넷·서비스 상태·브라우저 정책에 의존합니다. iframe이 차단되거나 비어 있으면 새 창으로 열어 확인하세요. 외부 테마·글꼴은 Wokwi 자체 설정 또는 브라우저 확대를 사용합니다.

## 검증

- 일반 iframe으로 Wokwi C031 편집기·보드·LCD 회로 표시 확인.
- 페이지 내부 ▶ 실행 후 **Restart/Stop/Pause** 전환 및 내부 시리얼 `Hello, STM32!` 확인.
- 실제 앱의 펌웨어 탭에서도 같은 내부 시리얼 출력 확인.
- 설계 탭으로 전환 후 기존 모델 코드의 모의 실행 완료 확인. 다시 펌웨어 탭으로 돌아갈 때 iframe 유지 확인.
- URL 정규화·HTTPS·정확한 도메인·프로젝트 경로·자격 증명 및 임의 URL 거부 검사 추가.
- 상위 작업 공간 `node --test tests/*.test.mjs`: 신규 2개 포함 58개 대상. 실제 C031 실행 결과는 브라우저에서 별도 확인했으며 iframe load만으로 PASS를 만들지 않는다.

H743/F446 펌웨어 실행·기존 멀티센서 전체 과제의 Wokwi 이식·외부 시리얼의 부모 앱 연동·실물 시험: 미구현 또는 NOT RUN. LCD 문구가 최종 출력되는 것과 모든 I²C 경계 조건을 검증한 것으로도 확장하지 않는다. 확인한 외부 실행 증거는 시리얼 출력과 실행 제어 상태다.

## 출처

- [Wokwi 공식 STM32 페이지](https://wokwi.com/stm32)
- [Wokwi 지원 하드웨어](https://docs.wokwi.com/getting-started/supported-hardware)
- [Wokwi 실행 방식 FAQ](https://docs.wokwi.com/faq)
- [표시한 공식 소개 프로젝트 — urish](https://wokwi.com/projects/365421666018061313)
- [Wokwi 공개 임베드 프로토타입 — 정식 지원 아님 명시](https://github.com/wokwi/wokwi-embed-example)
