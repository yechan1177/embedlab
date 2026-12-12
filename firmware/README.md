# NUCLEO-H743ZI2 프로토타입

이 폴더는 센서 수집·판정·경보·시리얼을 포함한 교육용 펌웨어다. 현재 검증은 타깃 컴파일과 링크까지다. 현장 안전 인증과 실물 성능은 이 결과에 포함되지 않는다.

## 구성과 배선 후보

| 경로 | NUCLEO-H743ZI2 연결 설계 | 프로그램 처리 |
| --- | --- | --- |
| VL53L5CX | SDA PB9, SCL PB8, 7비트 0x29 | 8×8 프레임 중 양의 status 5 거리 최소값을 cm로 환산 |
| BME688 | 같은 I²C, 7비트 0x76 (선택한 모듈 주소가 일치해야 함) | 보정된 온도, 주기 1000 ms 목표 |
| MAX9814 | OUT PA3 ADC, 공통 GND | 12비트 32표본의 평균 제거 RMS, 교육용 정규화 |
| 옵션 영상 입력 | 3.3 V TTL TX → PD6 RX와 공통 GND | 115200 8N1, A5 + 순번 LE32 + person + CRC-8. 접수 완료를 로컬 밀리초로 기록 |
| 출력 | 보드 LED PB0 / PE1 / PB14, 외부 능동 부저 드라이버 제어 PE11 | 상태 표시와 부저 연속·간헐 |

선택 모듈의 정격, 공급 전압, 공통 접지, 총 I²C 풀업, MAX9814 출력 전압 범위, 보드 솔더 브리지를 전원 인가 전에 확인한다. 부저를 GPIO에 직접 연결하지 않는다. 72 cm 재현은 이동 중인 지게차 대신 정지된 벤치 피사체로 한다. 임계값과 샘플링 주기는 시험 시작값이다.

## Arduino CLI로 빌드

```powershell
arduino-cli core update-index --additional-urls https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json
arduino-cli core install STMicroelectronics:stm32@2.11.0 --additional-urls https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json
arduino-cli lib install "SparkFun VL53L5CX Arduino Library@1.0.3" "Adafruit BME680 Library@2.0.6"
arduino-cli compile --fqbn "STMicroelectronics:stm32:Nucleo_144:pnum=NUCLEO_H743ZI2" --output-dir ./build ./worker_monitor
```

기존 빌드 확인 버전은 Arduino CLI 1.6.0 및 ARM GCC 14.2.1이다. 위 명령으로 이 소스에 대한 bin·hex·elf를 생성한다. 실제 보드에서 장치가 확인된 뒤 ST-LINK와 STM32CubeProgrammer로 HEX를 올리고, ST-LINK VCP에서 115200 8N1 CSV를 기록한다.

## 실물 시험 순서

1. 부품·보드 형번과 배선 사진, 전원 인가 후 정지 상태의 전압·전류를 기록한다. 초기화 행의 tof_init과 env_init을 확인한다.
2. 거리와 온도/음향 자극을 하나씩 바꾸어 CSV 값·유효성·출력을 확인한다. 원 측정값, 자극과 보드 시각을 보존한다.
3. 영상 테스트 송신기는 `python send_vision_fixture.py --port COMx --person 1`로 실행한다. pyserial 필요. COMx는 ST-LINK 로그 포트와 다른 3.3 V USB-UART 송신기를 뜻한다. 합성 UART 픽스처로 표시하고 로직애널라이저 검증이 있다면 원본을 남긴다. 실제 카메라 추론 연동은 별도 작업이다. 기기 없이 패킷 내용을 확인하려면 `python send_vision_fixture.py --file packets.bin`을 사용한다.
4. 거리 330 cm에서 정상 영상 메시지를 넣고, 그 뒤 영상만 멈춰 DEGRADED로 가는지 확인한다. 영상 중단 상태에서 72 cm를 넣어 DANGER가 유지되는지 확인한다. ToF를 멈춘 경우에는 취득 타임아웃 이후 FAULT를 확인한다. 전원 핫플러그를 하지 말고, 장애 주입은 센서 통신이나 입력 제어의 안전한 방법을 선택한다.
5. 케이스별 시험 시각, 기대 결과, 실제 출력, 원본 CSV와 오실로스코프/로직애널라이저 파일, 캡처, 재시험 횟수를 기록한다. LED 또는 출력 핀 전이와 센서 자극은 같은 시간 기준으로 기록해야 실제 지연을 계산할 수 있다.

프로토타입은 협력적 주기 실행이며 실물 FreeRTOS, WCET, 실시간 지연, 영상 종단 간 신선도는 별도 검증 항목이다. 로컬 UART 수신 이후 경과 시간은 영상 발생 이후 총 경과 시간과 다르다.
