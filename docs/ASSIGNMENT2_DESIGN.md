# 과제 2: 센서 신호에서 현장 경보까지

작성일: 2026-10-09<br>
범위: **제조사 사양에 맞춘 연결·처리 설계와 결정론적 브라우저 시뮬레이션**. 현재 보유·결선한 실물 센서나 STM32 측정 로그는 없다.

## 1. 이 과제에서 보여주는 것

작업자가 접근하거나 소리·온도가 변하면 서로 다른 센서가 값을 만든다. 값의 형태(아날로그 전압 또는 디지털 데이터), 통신 버스, NUCLEO-H743ZI2 핀, 드라이버 처리, 위험 판정, LED·부저 출력을 한 사건의 순서로 잇는다. 웹의 수치·파형·8×8 프레임은 **예제 입력**으로 생성하며, 실제 센서의 특정 환경 측정치를 재현한 데이터가 아니다.

## 2. 입력 경로와 핀 근거

| 요소 | 센서에서 나오는 값 | STM32/보드 경로 | 처리 | 확인 근거 |
| --- | --- | --- | --- | --- |
| VL53L5CX | 8×8 구역의 거리(mm)와 target status, 디지털 | 센서 I²C(7비트 0x29) → CN7 D15/PB8(SCL), D14/PB9(SDA) → I²C1 | ST ULD의 `check_data_ready`와 `get_ranging_data`, status=5인 구역의 최소 거리만 cm로 변환 | [ST 데이터시트](https://www.st.com/resource/en/datasheet/vl53l5cx.pdf), [ST ULD 가이드](https://www.st.com/resource/en/user_manual/dm00797144-a-guide-to-using-the-vl53l5cx-multizone-timeofflight-ranging-sensor-with-wide-field-of-view-ultra-lite-driver-uld-stmicroelectronics.pdf), [NUCLEO-H743ZI2 보드](https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf) |
| BME688 | 온도·습도·압력·가스 저항의 디지털 측정 데이터 | 설계상 SDO=GND, CSB=VDDIO로 7비트 주소 0x76 → 같은 I²C1 PB8/PB9 | 강제 측정 후 Bosch BME68x API의 보정 온도 사용 | [Bosch 데이터시트](https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme688-ds000.pdf) |
| MAX9814 + 마이크 | 음압 변화에 따른 AGC 증폭 아날로그 전압 | 증폭기 OUT → CN9 A0/PA3 → ADC1/2 채널 15 | 설계상 3.3 V 기준, 12비트 표본 32개 → DC 평균 제거 → RMS → 0–1 특징량 | [ADI 데이터시트](https://www.analog.com/media/en/technical-documentation/data-sheets/MAX9814.pdf), [NUCLEO-H743ZI2 보드](https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf) |
| Camera Module 3 | CSI-2 영상 프레임 | Pi 5의 카메라 포트에 15→22핀 표준-미니 케이블 → Pi의 영상 처리 → **설계상** USB-UART 3.3V TTL 변환기 송신 → CN9 D52/PD6 USART2_RX | Pi 사람 존재 추정값을 수신한 시각을 STM32 타이머로 기록. 1500 ms보다 오래되면 결과 제외 | [Pi 카메라 문서](https://www.raspberrypi.com/documentation/computers/camera_software.html), [Pi 케이블](https://www.raspberrypi.com/products/camera-cable/), [NUCLEO-H743ZI2 보드](https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf) |

I²C 주소 표기 주의: VL53L5CX 데이터시트의 `0x52` 쓰기·`0x53` 읽기 주소는 R/W 비트가 포함된 8비트 표기다. 여기서는 드라이버 설정에 사용하는 **7비트 주소 0x29**로 표시한다. BME688의 0x76은 SDO를 GND에 두는 경우이며, SDO를 VDDIO로 두면 0x77이다. 한 I²C 버스에 두 장치를 연결하는 설계는 주소가 서로 다르므로 논리적으로 가능하지만, 실제 풀업 저항과 모듈 전압은 선택한 브레이크아웃 회로를 보고 확인해야 한다.

MAX9814는 AGC 때문에 출력 전압을 보정된 음압(dBA)으로 해석하지 않는다. 웹의 1.23 V 중심 파형과 RMS 정규화 기준 0.5 V는 데이터시트의 전압 범위를 참고한 **설명용 가정**이고, 실제 증폭기와 설치 장소에서 교정해야 한다. BME688의 가스 저항은 유독가스 안전 경보로 사용하지 않는다.

## 3. STM32 입력부터 출력까지의 코드 순서

```c
// C 형태의 통합 설계 예시: HAL/드라이버 이식, 컴파일, 보드 실행 미실시
tof_valid = read_vl53l5cx_status5_min_mm(&distance_mm); // I2C1
mic_valid = sample_adc_pa3_and_compute_ac_rms(&sound_index); // ADC1/2 INP15
env_valid = read_bme688_compensated_temperature(&temperature_c); // I2C1
vision_fresh = (HAL_GetTick() - last_valid_uart_rx_ms <= 1500);

if (!tof_valid) state = FAULT;
else if (distance_mm <= 1000) state = DANGER;
else if (distance_mm <= 2500 ||
         (vision_fresh && person && distance_mm <= 4000) ||
         (mic_valid && sound_index >= 0.78f) ||
         (env_valid && temperature_c >= 38.0f)) state = WARNING;
else if (!vision_fresh || !mic_valid || !env_valid) state = DEGRADED;
else state = NORMAL;

// 상태를 보드 LED와 외부 부저 드라이버 신호로 변환한다.
```

실제 펌웨어에서는 VL53L5CX ULD 초기화·펌웨어 전송, BME688 측정 대기 시간, ADC 샘플링 주기, UART 프레이밍·CRC, 타이머 오버플로, 입력 오류 복구가 더 필요하다. 위 코드는 프로젝트 웹 모델의 판정 순서를 설명한다. `assignment2-model.mjs`가 예제 신호를 정규화해 기존 `model.mjs/evaluate()`에 전달하는 **현재 실행 코드**다.

## 4. 출력 경로

| 판정 | 보드 표시 설계안 | 부저 설계안 |
| --- | --- | --- |
| NORMAL | 녹색 LD1: PB0 | 꺼짐 |
| WARNING | 황색 LD2: PE1 | 간헐 |
| DANGER | 적색 LD3: PB14 | 연속 |
| DEGRADED | 황색 LD2: PE1, 점멸 패턴은 추후 확정 | 꺼짐 |
| FAULT | 적색 LD3: PB14, 점멸 패턴은 추후 확정 | 꺼짐 |

보드 사용자 LED의 PB0·PE1·PB14와 HIGH 점등은 [ST UM2407](https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf)에 명시돼 있다. PB0 경로는 보드 솔더 브리지 설정을 확인해야 한다. 외부 부저는 설계상 CN10 D5/PE11(TIM1_CH2)에서 **트랜지스터/MOSFET 드라이버를 거쳐** 구동한다. 부저의 전원, 다이오드, 소비 전류와 드라이버 부품은 미선정이다. GPIO에서 부저 부하를 직접 구동하지 않는다.

## 5. 사건별 입력·처리·출력

| 사건 | 주요 예제 입력 | 코드에서 일어나는 일 | 출력 |
| --- | --- | --- | --- |
| 정상 | ToF 350 cm, 음향 0.22, 온도 26°C, 사람 없음 | 모든 입력 유효, 임계 미달 | NORMAL, 녹색 |
| 작업자 접근 | ToF 185 cm, 사람 있음 | 250 cm 이하 조건 | WARNING, 황색·간헐 부저 |
| 위험 거리 | ToF 72 cm | 100 cm 이하가 영상보다 먼저 평가 | DANGER, 적색·연속 부저 |
| 충격음 | ToF 340 cm, 음향 0.91 | ADC RMS 특징량 0.78 이상 | WARNING |
| 온도 상승 | ToF 345 cm, 41°C | BME688 보정 온도 38°C 이상 | WARNING |
| 영상 지연 | ToF 330 cm, UART 수신 후 2300 ms | 영상 결과 폐기, 거리 감시 유지 | DEGRADED |
| 영상 지연 + 근접 | ToF 72 cm, 영상 2300 ms | 로컬 긴급 거리가 우선 | DANGER |
| ToF 장애 | 유효 프레임 없음 | 거리 판단 불가 | FAULT |
| 환경 센서 장애 | BME688 응답 없음, ToF 330 cm | 거리 감시 유지, 보조 입력 저하 | DEGRADED |

거리 100/250/400 cm, 음향 특징량 0.78, 온도 38°C, 영상 1500 ms는 **교육용 설계 가정**이다. 기계 속도·설치 위치·거리 오차·지연을 측정한 안전 기준이 아니다.

## 6. 실물 구성 전 검사

1. 실제 센서 **모듈/브레이크아웃 제품**을 확정하고 회로도에서 3.3 V 공급·I²C 풀업·MAX9814 출력 전압과 Nucleo 입력 허용 범위를 확인한다.
2. STM32CubeMX에서 PB8/PB9 I²C1, PA3 ADC, PD6 USART2_RX, PE11 TIM1_CH2, PB0/PE1/PB14 GPIO의 핀 충돌과 보드 솔더 브리지를 확인한다.
3. ToF·BME688 I²C 응답, ADC 파형, Pi 카메라 캡처, UART 패킷 및 타임아웃을 **각각** 측정·기록한다.
4. 거리·음향·온도 임계값과 경보 응답 시간은 실험실/현장 조건에서 측정 후 재설정한다.
5. 실제 작업자 보호에 쓰려면 별도의 위험 분석, 독립 안전장치, 인증 요건 검토가 필요하다.

## 7. 현재 검증 경계

웹은 지정된 예제 입력을 브라우저에서 계산한다. 실제 센서 결선, STM32 펌웨어 빌드·플래시, Pi 추론, 전기적 신호 계측, HDL 컴파일·합성, 현장 안전 성능은 **미실시**다.
