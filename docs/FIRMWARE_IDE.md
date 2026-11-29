
# STM32 펌웨어 IDE 사용 방법

**대상 보드** NUCLEO-H743ZI2, NUCLEO-F446RE

## 공개 페이지

- 여러 파일을 편집하고 찾기·바꾸기, 실행 취소, 자동 들여쓰기, 코드 접기 기능을 사용할 수 있습니다.
- 저장은 현재 브라우저에 기록합니다. 다른 PC로 옮길 때는 프로젝트 JSON을 내보냅니다.
- 센서와 블록 코드의 실행, 중단점, 단계 실행, 변수와 시리얼 확인은 가상 실행·디버거 메뉴에서 합니다.
- C/C++ 탭의 USB 시리얼은 장치 연결을 지원하는 데스크톱 Chrome이나 Edge에서 사용합니다.

## PC에서 빌드하기

Arduino CLI 1.6과 Arduino STM32 코어가 필요합니다. 터미널에서 CLI를 찾을 수 있도록 PATH에 추가하고 다음 명령을 사용합니다.

```powershell
arduino-cli core update-index --additional-urls https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json
arduino-cli core install STMicroelectronics:stm32@2.11.0 --additional-urls https://github.com/stm32duino/BoardManagerFiles/raw/main/package_stmicroelectronics_index.json
python embedlab_ide_server.py
```

압축을 푼 폴더에서 서버 실행 명령을 입력하고 표시되는 localhost 주소를 엽니다. STM32 코어가 이미 별도 구성에 설치된 경우 서버 실행 시 `--cli`와 `--config` 옵션을 쓸 수 있습니다. 서버는 127.0.0.1에서만 수신합니다.

편집기의 **빌드** 버튼으로 선택한 보드를 실제 컴파일합니다. 빌드 결과에 문제가 있으면 문제 목록의 파일과 줄을 누릅니다. 성공하면 펌웨어 받기에서 ELF, HEX, BIN을 저장할 수 있습니다. 파일을 수정하면 다시 빌드합니다.

**업로드**는 STM32CubeProgrammer의 CLI가 설치된 경우에만 사용할 수 있습니다. `STM32_Programmer_CLI`를 PATH에 넣거나 로컬 서버를 `--programmer` 옵션과 함께 실행합니다. ST-LINK 일련번호와 선택한 대상 MCU를 확인한 뒤 업로드를 승인합니다. 실물 중단점 및 레지스터 관찰은 디버그 빌드의 ELF를 STM32CubeIDE 같은 SWD 디버거에서 엽니다.

## 공식 자료

- [Arduino CLI compile](https://arduino.github.io/arduino-cli/1.6/commands/arduino-cli_compile/)
- [STM32CubeProgrammer 명령](https://dev.st.com/stm32cube-docs/prog/2.23.0/en/docs/markup/CubeProg_Command_Lines.html)
