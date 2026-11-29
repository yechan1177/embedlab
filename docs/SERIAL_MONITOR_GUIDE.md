# 시리얼 모니터 사용 가이드

## 1. 가상 보드 + 직접 작성한 코드

개발 스튜디오에서 보드·센서 결선을 설정하고, 상단 예제 중 **시리얼 입력·응답**을 여세요. 시리얼 모니터 데이터 소스는 **가상 보드 · SIM**, baud는 **115200**, 전송 개행은 **LF**로 둡니다.

1. **연속 실행**을 시작합니다. 수집 반복주기는 100/500/1000 ms 중 선택합니다.
2. 전송 입력에 `LED ON`을 쓰고 **전송**을 누릅니다.
3. SIM RX → 코드의 `Serial.readLine()` → `echo: LED ON` SIM TX → LED RED를 확인합니다.
4. `LED OFF`를 보내거나 센서 슬라이더를 움직여 다음 주기부터 바뀌는 출력과 거리 로그를 확인합니다.
5. 정지 후에도 로그는 남습니다. 단일 실행과 단계 실행에서도 실제로 실행한 출력 이벤트만 새 로그로 추가합니다. 검사 버튼은 코드를 모의 검사하지만 모니터로 송신하지 않습니다.

```javascript
Serial.begin(115200);
if (Serial.available() > 0) {
  const command = Serial.readLine();
  if (command !== null) {
    Serial.print("echo: ");
    Serial.println(command);
    if (command === "LED ON") { io.led("red"); }
    if (command === "LED OFF") { io.led("off"); }
  }
}
const distance = hw.distance("I2C1", 0x29);
Serial.print("distance_cm=");
Serial.println(distance);
```

이 페이지의 Serial은 **Embedded Script API**입니다. Arduino C++를 컴파일하거나 실제 MCU 명령을 실행하는 기능은 아닙니다. 연속 실행은 브라우저가 main.es를 주기마다 새로 실행하며 지역변수·큐는 매 주기 초기화하고, LED·부저의 마지막 출력 상태는 연속 실행 동안 유지합니다. 정확한 RTOS 주기나 가상 MCU 명령어 타이밍을 재현하지 않습니다. 코드를 잘못 쓰거나 결선 때문에 입력을 읽지 못하면 진단 후 연속 실행을 중단합니다.

| API | 의미 |
|---|---|
| `Serial.begin(baud)` | 가상 UART 속도 설정. 기본 115200 |
| `Serial.print(value)` | 개행 없이 가상 UART TX |
| `Serial.println(value)` | LF 개행을 붙여 TX |
| `io.print(label, value)` | 공백으로 결합해 한 줄 TX |
| `Serial.available()` | 가상 RX 버퍼의 UTF-8 바이트 수 |
| `Serial.read()` | 바이트 0~255, 없으면 -1 |
| `Serial.readLine()` | LF까지 한 줄. CRLF도 처리. 완성된 줄이 없으면 null |

소문자 `serial.*` 별칭도 지원합니다. 시리얼 블록 카테고리에서 시작·RX 길이·줄 읽기·출력 블록을 사용할 수 있습니다. 숫자 정밀도·진법 지정 등 Arduino의 전체 API를 구현하지는 않습니다.

## 2. 하드웨어 실습의 기본 수집 코드

하드웨어 실습에서는 기본 처리 모델이 센서 원시 ADC 표본·거리·음향 특징량·온도·영상 유효 상태·위험 판정·LED·부저를 JSON으로 송신합니다. 입력·결선을 바꾸면 즉시 새 상태를 송신합니다. **수집 시작**은 같은 모델을 정해진 브라우저 주기로 반복합니다.

| 명령 | 동작 |
|---|---|
| `STATUS` | 현재 센서·판정 JSON 송신 |
| `distance=72` | 가상 거리 변경, 위험 판정·출력 재계산 |
| `sound=0.9` | 소리 지수 변경, 범위 0~1 |
| `temperature=41` | 온도 변경, 범위 -10~60 °C |
| `person=1` / `person=0` | Pi의 모의 감지 결과 변경 |
| `HELP` | 지원 명령 출력 |

잘못된 명령이나 범위는 ERR로 응답하며 적용하지 않습니다. 가상 USB를 분리하면 새 송신은 모니터에 기록되지 않으며 PC→MCU 전송도 거부합니다. 코드/기본 모델의 baud와 모니터 baud가 다르면 가상 RX를 받지 않고 TX 속도 불일치를 안내합니다. 실제처럼 무작위 깨진 문자를 만들지는 않습니다.

## 3. 실제 USB 시리얼 수신·송신

데스크톱 Chrome/Edge 등 Web Serial을 지원하는 브라우저에서 배포 HTTPS 주소를 직접 여세요. 미지원 브라우저·정책 차단·포트 선택 취소·다른 앱의 포트 점유 등은 연결 성공으로 처리하지 않습니다.

1. 보드에 UART 콘솔을 송수신하는 펌웨어를 **별도 도구로 준비**합니다.
2. ST-LINK USB VCP 또는 적절한 USB–UART 장치를 컴퓨터에 연결합니다.
3. 모니터 데이터 소스를 **실물 USB · Web Serial**로 바꾸고 baud를 펌웨어와 맞춥니다. 프레임 형식은 **8N1**, flow control 없음, UTF-8 텍스트입니다.
4. **USB 포트 선택**을 눌러 브라우저 선택 창에서 원하는 장치를 선택합니다. 연결 후 실제 수신은 USB RX에 표시됩니다. 입력 후 전송은 USB TX이며, MCU가 처리했다는 확인 응답을 뜻하지는 않습니다.
5. **USB 연결 해제**로 읽기를 취소하고 스트림 잠금을 해제합니다.

| 보드 | PC 콘솔 VCP 경로 | Pi 결과 수신 경로 |
|---|---|---|
| H743ZI2 | USART3 TX PD8 / RX PD9 → ST-LINK | USART2 RX PD6 |
| F446RE | USART2 TX PA2 / RX PA3 → ST-LINK | USART1 RX PA10 |

선택한 보드 프로필은 연결 기준입니다. 임의 USB 장치를 실제 H743/F446라고 자동 판별하지 않습니다. 제공되는 경우 USB VID/PID를 로그 메타데이터에 기록합니다. 실제 장치 데이터는 가상 센서·작성 코드에 자동 전달되지 않습니다. 웹에서 펌웨어 플래싱·STM32 C/C++ 컴파일·SWD 디버깅은 하지 않습니다. 콘솔 UART 설정·솔더 브리지·장치 드라이버·전기적 배선은 실제 보드에서 확인해야 합니다.

## 4. 로그와 수신 버퍼

- SIM/USB, 보드 또는 USB 식별자, 포트, 방향, 시간을 함께 기록합니다. SIM RX는 가상 MCU가 받은 데이터이고 SIM TX는 코드 출력입니다. USB RX/TX는 PC 기준 수신/전송입니다.
- 표시 일시 정지는 수신·실행을 중단하지 않습니다. 로그 검색·시간 표시·자동 스크롤·로그 지우기·텍스트 파일 저장을 지원합니다.
- 가상 RX 최대 4096 bytes. `RX 버퍼 비우기`는 가상 입력만 비우며 로그 지우기는 표시 로그만 지웁니다.
- 모니터는 최근 1200개 항목, 개별 항목 최대 4096자를 보관합니다. 긴 출력은 제한되며 오래된 항목은 제외합니다. 모델 실행 기록은 최근 100개 시리얼 이벤트를 프레임에 보관합니다.
- 로그와 실제 장치 데이터는 브라우저 메모리에서 처리합니다. 자동 서버 전송·자동 저장은 하지 않습니다. 로그 파일 저장은 사용자가 버튼을 누를 때 수행합니다. 프로젝트 JSON에는 RX 버퍼와 실제 USB 데이터가 포함되지 않습니다.

## 근거 및 검증 경계

[Chrome 공식 Web Serial 문서](https://developer.chrome.com/docs/capabilities/serial), [ST UM2407 USART3 VCP 및 Table 10](https://www.st.com/resource/en/user_manual/um2407-stm32h7-nucleo144-board-stmicroelectronics.pdf), [ST UM1724 USART2 VCP](https://www.st.com/resource/en/user_manual/dm00105823.pdf).

브라우저의 가상 입력→코드→시리얼→출력 흐름과 테스트용 스트림의 분할 UTF-8 수신·송신·취소·읽기 오류·포트 열기 실패·잠금 해제를 검증합니다. **실물 USB 장치를 연결한 수신·송신 및 실제 STM32 UART 펌웨어 시험은 NOT RUN**입니다. 테스트용 스트림 통과를 실제 장치 통신 성공으로 해석하지 않습니다.
