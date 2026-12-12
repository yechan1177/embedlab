# EmbedLab

멀티센서로 공장 작업자의 접근을 감지하는 회로를 브라우저에서 실습합니다. 센서를 배선하고 코드를 실행한 뒤, 3D 현장의 경보와 가상 계측기의 전압·도통·파형을 비교할 수 있습니다.

**[운영체제별 실행 패키지 받기](https://github.com/yechan1177/embedlab/releases/latest)** · [설치 없이 웹에서 실습하기](https://yechan1177.github.io/embedlab/index.html?lab=safety) · [소스 ZIP 받기](https://github.com/yechan1177/embedlab/archive/refs/heads/main.zip)

## 내 PC에서 바로 실행하기

1. 일반적인 Windows 평가 PC에서는 `EmbedLab-1.0.0-windows-x64.zip`을 받습니다. Mac 또는 Linux에서는 릴리스에서 운영체제와 CPU에 맞는 파일을 선택합니다.
2. **전체 압축을 해제**한 뒤 Windows는 `Start-EmbedLab.cmd`, Mac은 `Start-EmbedLab.command`를 엽니다. Linux는 해당 폴더에서 `sh ./Start-EmbedLab.command`를 실행합니다. 실행 패키지에는 Python과 수정 가능한 소스가 들어 있습니다.
3. 브라우저에서 **3D 현장 → 보드 코드 실행**을 누릅니다. Pi TX를 다른 핀으로 옮기고 **디버깅 시작**을 눌러 송신·수신 파형을 비교합니다. 실습을 마치면 실행 창에서 **Ctrl+C**를 누릅니다.

센서 입력, 가상 계측과 3D 실습은 로컬에서 실행됩니다. 비전 모델의 파형 해석, 외부 제품 사진, 실물 펌웨어 빌드에 필요한 설정은 실행 안내에 있습니다. [실행 안내 및 선택 기능](./docs/LOCAL_RUN.md)

## 소스에서 실행하기

Python 3.10 이상이 있는 PC에서 저장소를 복제하거나 소스 ZIP을 풀고, `serve.py`가 있는 폴더에서 실행합니다. 기본 실습에는 pip 또는 Node.js 설치가 필요하지 않습니다.

```sh
# Windows
py -3 serve.py --open

# macOS / Linux
python3 serve.py --open
```

- `index.html`, `circuit-*.mjs` — 회로 작업대, 센서 배선, 가상 계측과 디버깅
- `src/` — 개발 스튜디오, 펌웨어 IDE, 인터프리터와 3D 장면의 번들 원본
- `firmware/`, `specs/` — STM32 예제 소스와 하드웨어 명세
- `tests/` — 보드·센서 모델, 판정 로직과 오류 복구 테스트
- `tools/package_release.py` — 런타임을 포함한 운영체제별 패키지 생성
