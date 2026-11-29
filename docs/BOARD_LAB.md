# NUCLEO-H743ZI2 가상 실험실

브라우저에서 보드의 핀을 찾아 센서를 연결하고, 정해진 조건에서 펌웨어의 경보 판단을 실행한다. 원격 수업에서 기본 배선, 단선·오배선, 영상 수신 지연 실험을 같은 입력으로 반복할 수 있다.

## 실행 방법

1. 로컬에서는 프로젝트 폴더에서 `python serve.py`를 실행하고 `http://127.0.0.1:8000/board-lab.html`을 연다. 사이트에서는 하드웨어 실습 또는 멀티모달 디버깅 페이지에서 **가상 보드**를 연다.
2. 센서 카드에서 단자를 고르고, 보드에서 CN7–CN12 중 하나를 선택해 핀을 연결한다. `PB8`, `D15`, `CN7.2`로 검색할 수 있다.
3. 실험 조건에서 예제를 골라 예상 상태와 C++ 실행 결과를 확인한다. 직접 배선을 바꾸거나 거리·영상 나이 등을 조절할 수 있다.
4. **실행 JSON 저장**으로 보드 모델, 연결 위치, 입력, 변환 값, 신선도, 상태, LED·부저, 이벤트를 보관한다.

가상 보드는 커넥터의 240개 위치를 표시하고 프로젝트에서 사용하는 13개 센서 연결을 실행한다. UM2407 표 18의 CN7.14는 본문과 각주가 달라 각주 PA7을 표시하고, SPI는 이 실습의 실행 범위에서 제외한다. CN9.9/11의 솔더 브리지 대체 기능과 일부 공유 신호는 핀 설명에 표시한다. 입력 센서는 3.3 V 호환 브레이크아웃으로 가정한다. 소리는 정규화 특징량이며, 카메라는 합성 영상 플래그와 나이를 공급한다. [ST UM2407 Rev. 6](https://www.st.com/resource/en/user_manual/dm00499160-stm32h7-nucleo-144-boards-mb1364-stmicroelectronics.pdf)

| 실험 | 기대 결과 |
| --- | --- |
| 정상 배선, 330 cm, 사람 없음 | NORMAL |
| 정상 배선, 사람 있음, 영상 나이 1500 ms | WARNING |
| 정상 배선, 사람 있음, 미래 입력 −30 ms 또는 1501 ms 지연 | DEGRADED |
| UART 단선 상태에서 72 cm | DANGER, LD3 및 PE11 연속 출력 모델 |
| ToF SCL을 SDA로 잘못 연결 | FAULT |
| ToF SCL을 같은 PB8의 CN12.3으로 연결 | NORMAL |

## 소스와 검증

- 보드 지도는 `board-pinmap.mjs`, 연결 계산은 `board-lab-model.mjs`, C++ 판단은 `firmware/worker_monitor/decision.h`에서 확인할 수 있다.
- Ubuntu Clang 18.1.3으로 같은 헤더를 WebAssembly로 빌드했다. 동일한 원본에서 타깃 펌웨어는 ARM ELF로 별도 컴파일한다.
- `node --test tests/board-lab.test.mjs`는 헤더 크기와 주요 핀 17개, 예제 10개, 전체 13개 연결의 단선, 합성 영상 입력 192개를 확인한다. 가상 보드의 192개는 72·185·330·375 cm에 대해 실행했으며, 이전 정책 전후 비교의 520 cm 입력은 센서 앞단이 없는 논리 전용 조건이었다.

```sh
clang++ --target=wasm32 -Os -ffreestanding -nostdlib -fno-exceptions -fno-rtti \
  -I firmware/worker_monitor -Wl,--no-entry,--export=board_decision,--strip-all \
  firmware/browser-decision.cpp -o board-decision.wasm
```

## 선행연구와 도구 비교

| 근거 | 공개 자료에서 확인한 범위 | 논문에서 가져갈 점 |
| --- | --- | --- |
| [Englhardt 외, CHI EA 2024](https://doi.org/10.1145/3613905.3650764) | 임베디드 개발에서 LLM의 디버깅 보조를 실험하고 자동 테스트벤치를 제안 | 코파일럿의 제안을 보드 배선·합성 입력·판정 결과로 재검증 |
| [Kang 외, EMSE 2025](https://doi.org/10.1007/s10664-024-10594-x) | AutoSD에서 가설을 디버거 관측으로 검증 | 가설과 실험 증거의 연결을 보존 |
| [Feng 외, USENIX Security 2020](https://www.usenix.org/conference/usenixsecurity20/presentation/feng) | 주변장치의 추상 모델을 이용한 대상 펌웨어 바이너리 실행 | MCU 명령 에뮬레이션 경로의 선행 근거 |
| [Wokwi 공식 지원 목록](https://docs.wokwi.com/getting-started/supported-hardware) · [회로 편집기](https://docs.wokwi.com/guides/diagram-editor) | 브라우저 회로 편집과 지원 부품 시뮬레이션. 확인한 기본 STM32 목록은 C031, L031, F103C8 | H743ZI2의 확장 헤더와 특정 과제의 고장 재현 흐름에 집중 |
| [Renode 지원 보드](https://renode.readthedocs.io/en/latest/introduction/supported-boards.html) · [자동 검증](https://renode.readthedocs.io/en/latest/introduction/testing.html) | STM32H743 플랫폼 목록과 Robot Framework 자동화 | 다음 단계에서 보드별 애플리케이션 ELF, UART, GPIO, 타이머, I²C/ADC 동작을 검증할 후보 |

원격 대학원 수업, 실물 키트 배포 전 사전 실습, 임베디드 팀의 결함 재현이 적용 후보다. 이번 실험으로 입증한 실용성은 배포된 실습에 동일한 가상 입력을 적용하고 검토 가능한 로그를 남길 수 있다는 점이다. 준비시간 절감, 재현시간 감소, 학습효과와 비용 효과는 실측하지 않았다.

다음 보드 작업은 보드 리비전별 헤더·솔더 브리지·전원·핀 다중화 프로필을 먼저 등록하고 동일한 핀 계약 테스트로 검증한다. CPU 실행 단계에서는 Renode의 STM32H743 지원에서 출발해 실제 ARM ELF 부팅 및 UART/GPIO 트레이스부터 확인한다. MCU 레지스터·IRQ·DMA, I²C 트랜잭션, ADC 입력 모델을 별도 시험으로 확대한다. 실물 없이 검증 가능한 범위는 모델과 대상 보드의 비교 결과에 따라 확장한다.
