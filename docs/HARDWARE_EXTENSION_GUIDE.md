# 보드·센서 확장 가이드

## 현재 지원 범위

| 항목 | NUCLEO-H743ZI2 | NUCLEO-F446RE |
|---|---|---|
| MCU 계열 | STM32H7 | STM32F4 |
| 마이크 ADC | PA3 / ADC1·2 INP15 | PA0 / ADC1·2·3 IN0 / CN8 A0 |
| I²C1 SCL/SDA | PB8 / PB9 | PB8 / PB9 / CN5 D15·D14 / AF4 |
| Pi 패킷 RX | PD6 / USART2 | PA10 / USART1 / CN9 D2 / AF7 |
| 경보 LED | 보드 LD1·LD2·LD3 PB0/PE1/PB14 | 외부 LED PB0/PB1/PB2 설계안 |
| 부저 | PE11 → 외부 드라이버 설계안 | PB10 → 외부 드라이버 설계안 |

F446RE 내장 LD2는 PA5 단색 LED다. 화면의 3색 경보를 내장 RGB LED로 해석하면 안 된다. 외부 LED에는 전류 제한 저항이 필요하며 부저는 정격에 맞는 드라이버가 필요하다. 화면의 신호 핀은 설계 계약이고 실제 배선·전기적 동작은 미검증이다. UART는 115200 8N1 등 양측 일치 설정을 구현 단계에서 확정해야 하며, 웹은 물리 UART 타이밍을 실행하지 않는다.

보드 선택은 **하드웨어 실습 / 개발 스튜디오**에서 지원한다. 기존 설계·센서 추적·RTOS 시간축 페이지는 H743 기준 참조 모델로 유지된다. 선택 보드는 브라우저에 보관되며, 저장된 개발 프로젝트를 불러오면 그 파일의 보드가 우선한다. 보드를 바꾸면 결선은 해당 보드의 기본값으로 초기화한다. 직접 입력한 코드는 보존하므로 새 핀 계약에 맞춰 검사하고 수정한다.

## Raspberry Pi 영역

Camera Module 3 → CSI-2 케이블 → Raspberry Pi 5 영상 처리 → USB–UART 어댑터(3.3V 신호) → MCU RX와 공통 GND.

- Pi 5는 별도 전원 노드다. 카메라를 MCU ADC나 I²C 핀에 직접 연결하지 않는다.
- CSI 연결, Pi 서비스, 사람 여부, 패킷 나이를 조작할 수 있다. 모의 패킷에는 감지 여부·나이·유효 상태를 표시한다.
- CSI 또는 서비스가 중단되면 Pi 영상 입력을 제외한다. 패킷 나이 1500 ms 초과 시 영상 결과를 제외한다. 거리 센서의 로컬 경보 경로는 독립적으로 남는다.
- 실제 CSI 프레임, 카메라 드라이버, 신경망 추론, USB 장치, UART 통신은 실행하지 않는다. 화면 값은 조작 가능한 교육용 데이터다.

## 새 보드 추가

1. `hardware-registry.mjs`의 `BOARD_PROFILES`에 고유 ID·이름·핀·ADC/UART 계약·기본 결선·출력 설명·SVG·제조사 자료를 등록한다.
2. `validateBoardProfile()`로 모든 경로가 등록 핀에 연결되는지 검사한다. 알 수 없는 ID는 `getBoard()`가 거부한다.
3. 기본 결선·미연결·잘못된 핀·ADC 코드·UART 코드·출력 계약 시험을 추가한다. 프로필만 등록했다고 실제 보드가 지원되는 것으로 표현하지 않는다.
4. 현재 공통 UI는 전원·GND·I²C·ADC·UART와 3색 논리 출력 계약을 사용한다. 다른 주변장치나 출력 형태는 UI·실행 모델을 함께 확장해야 한다.

## 새 센서 추가

1. `SENSOR_CATALOG`에 `id/name/owner/interface/ports/adapter` 기술자를 등록하고 `validateSensorDescriptor()`로 검사한다.
2. `sensor-adapters.mjs`의 `SENSOR_ADAPTERS`에 물리 입력→원시 신호→공학값 변환 어댑터를 구현한다. `readSensor()`는 미등록 센서·어댑터를 거부한다.
3. `hardware-lab-model.mjs`의 모듈·결선·수집 목록·위험 판정 입력, `hardware-lab.mjs`의 그래픽·입력 조작, 필요 시 Embedded Script API·블록·진단을 추가한다. 현재 위험 판정은 거리·소리·온도·영상 보조 4개 채널을 소비한다.
4. 경계값·무효 데이터·통신 단절·주소/핀 충돌·변환식·경보 반영 시험과 제조사 근거를 추가한다.

ADC / I²C / SPI / GPIO / UART / CSI-2는 기술자 스키마에서 구분할 수 있다. SPI·새 센서의 실제 수집 모델은 현재 미구현이며 등록만으로 실행되지 않는다. 임의 JSON이나 네트워크 코드 플러그인을 자동 실행하지 않는다.

## 화면 설정

상단 **◐ 화면**에서 시스템/라이트/다크 테마, 90~140% 글자 크기를 조절한다. 코드·진단·실습 문구에 적용되며 브라우저 로컬 저장과 같은 출처의 열린 탭 간 동기화를 지원한다. 코드 자체가 길면 편집기 내부에서 가로 스크롤한다.

## 제조사 근거 및 경계

- [ST UM2407: H743ZI2 Nucleo-144](https://www.st.com/resource/en/user_manual/um2407-stm32h7-nucleo144-board-stmicroelectronics.pdf)
- [ST UM1724 Rev17: F446RE, Table 19 및 Morpho 핀](https://www.st.com/resource/en/user_manual/dm00105823.pdf)
- [ST DS10693: STM32F446, PA10 USART1_RX AF7](https://www.st.com/content/ccc/resource/technical/document/datasheet/65/cb/75/50/53/d6/48/24/DM00141306.pdf/files/DM00141306.pdf/jcr%3Acontent/translations/en.DM00141306.pdf)
- [Raspberry Pi 공식 Camera 문서: Pi 5의 22핀 커넥터](https://www.raspberrypi.com/documentation/accessories/camera.html)

핀 기능의 문서 확인과 브라우저 모델 검사는 실물 회로·솔더 브리지·ADC 설정·노이즈·전원·정격·실제 FreeRTOS 검증을 대신하지 않는다. 실물 구현 및 시험: NOT RUN.
