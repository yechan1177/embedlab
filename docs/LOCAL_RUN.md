# PC에서 EmbedLab 실행하기

## 압축을 풀고 실습 시작하기

1. 릴리스에서 운영체제와 CPU가 일치하는 파일을 받습니다. 일반적인 Intel·AMD Windows PC는 `windows-x64.zip`, Snapdragon Windows PC는 `windows-arm64.zip`을 선택합니다. Mac의 M 시리즈는 `macos-arm64`, Intel Mac은 `macos-x64`입니다. Linux는 glibc 환경용이며 Intel·AMD는 `linux-x64`, ARM 64비트는 `linux-arm64`입니다. [실행 패키지](https://github.com/yechan1177/embedlab/releases/latest)
2. 파일 **전체**를 압축 해제합니다. Windows는 **모두 추출**, macOS와 Linux는 기본 압축 도구 또는 `tar -xzf 파일이름.tar.gz`를 사용합니다.
3. Windows에서는 **Start-EmbedLab.cmd**를 두 번 클릭합니다. macOS에서는 **Start-EmbedLab.command**를 엽니다. macOS와 Linux의 터미널에서는 압축을 푼 폴더에서 `sh ./Start-EmbedLab.command`를 실행할 수 있습니다.
4. 브라우저에서 **3D 현장 → 보드 코드 실행**을 누릅니다. 브라우저가 열리지 않으면 실행 창에 나온 주소를 직접 엽니다. 실습을 마치면 실행 창에서 **Ctrl+C**를 누릅니다.

작업대에서 편집한 스케치와 선택한 보드는 같은 브라우저와 로컬 주소에서 다시 열 수 있습니다. 펌웨어 IDE의 여러 파일을 다른 PC로 옮길 때는 **프로젝트 내보내기**와 **프로젝트 열기**를 사용하세요. 기본 포트 8000을 다른 앱이 사용하면 실행기가 빈 포트를 선택합니다. 매번 같은 주소가 필요하면 `--port 8001`처럼 원하는 포트를 지정할 수 있습니다.

## 정상 회로와 오배선 비교

| 같은 회로에서 할 일 | 화면에서 확인할 결과 |
| --- | --- |
| 작업자 안전 예제에서 코드를 실행합니다. | 거리 350 cm에서 정상 상태와 녹색 표시등이 나타납니다. |
| **Pi TX 배선 → 다른 핀 연결**을 선택합니다. | 거리가 같은데 표시등이 황색으로 바뀝니다. |
| **디버깅 시작**을 누릅니다. | 가상 전원 전압은 약 3.3 V입니다. Pi TX에는 파형이 있고 수신 핀 PD6에는 파형과 도통이 없습니다. |
| **Pi TX 배선 → 수신 핀 연결**을 선택하고 다시 측정합니다. | 수신 핀에 파형이 들어오고 정상 상태로 복구됩니다. |
| 작업자 거리를 72 cm로 줄입니다. | 거리 경로가 연결된 상태에서 적색 표시등과 부저가 작동합니다. |

배선 편집, 센서 입력, LED·부저, 멀티미터, 오실로스코프, 3D 작업자와 자동 계측은 패키지 안에서 실행됩니다. 3D에는 WebGL을 지원하는 브라우저가 필요합니다. 센서 제조사의 제품 사진과 외부 Wokwi 편집기는 인터넷 연결을 사용합니다.

## AI가 파형을 해석하게 하려면

기본 디버깅은 현재 회로의 가상 측정값을 비교합니다. 파형 이미지와 로그를 모델에 보내 해석하려면 **디버깅 → AI 모델**에서 지원되는 Chrome 내장 모델 또는 **이 PC의 llama.cpp**를 선택합니다.

로컬 모델을 처음 설정할 때는 운영체제에 맞는 llama.cpp의 `llama-server`를 설치하고, Qwen 모델 페이지에서 `Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf`와 `mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf`를 같은 폴더에 내려받습니다. 두 파일은 합계 약 2.8 GB입니다. [llama.cpp 실행 파일](https://github.com/ggml-org/llama.cpp/releases) · [모델과 이미지 인코더](https://huggingface.co/ggml-org/Qwen2.5-VL-3B-Instruct-GGUF/tree/main)

모델 폴더에서 별도 터미널로 다음 명령을 실행합니다. `llama-server`가 PATH에 있으면 그대로 쓸 수 있습니다. 프로그램을 폴더에 풀었다면 실행 파일의 경로를 지정합니다.

```text
llama-server -m Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf --mmproj mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf --alias embedlab-vision --host 127.0.0.1 --port 18081 -c 4096 --parallel 1
```

서버가 준비되면 화면에서 **이 PC의 llama.cpp → 디버깅 시작**을 선택합니다. 모델이 제시한 원인은 계측 결과와 배선 복구 후 재시험으로 확인합니다.

## 펌웨어를 빌드하려면

패키지의 실행기는 **펌웨어 IDE**에도 연결됩니다. 실제 ARM 빌드는 Arduino CLI와 STM32 보드 코어를 설치한 뒤 사용합니다. ST-LINK 업로드에는 STM32CubeProgrammer와 연결한 보드가 필요합니다. 프로젝트 예제와 센서 라이브러리 버전은 펌웨어 폴더에 있습니다. [IDE 설정](./FIRMWARE_IDE.md) · [펌웨어 예제와 배선](../firmware/README.md)

## 소스에서 다시 실행하거나 수정하기

GitHub에서 받은 소스 압축본은 `serve.py`가 있는 폴더에서 실행합니다. 운영체제별 패키지에는 같은 실행 소스가 `app/`에 있습니다.

- Windows에서 `py -3 serve.py --open`을 실행합니다.
- macOS·Linux에서 `python3 serve.py --open`을 실행합니다.
- 소스 실행에는 Python 3.10 이상과 브라우저가 필요합니다. Python 패키지 설치와 프런트엔드 빌드는 필요하지 않습니다.
- 회로 및 센서 모델은 루트의 `circuit-*.mjs`, `board-*.mjs`, 3D 장면·편집기의 번들 원본은 `src/`, 펌웨어는 `firmware/`에 있습니다.
- 원본을 변경해 번들을 새로 만들 때는 Node.js 24와 프로젝트에 지정된 pnpm을 사용해 `pnpm install --frozen-lockfile`, `pnpm run build`, `pnpm test`를 차례로 실행합니다.
- 배포 파일은 `python tools/package_release.py windows-x64`로 만듭니다. 대상 이름을 생략하면 여섯 플랫폼을 생성합니다. 빌더는 고정한 Python 런타임의 SHA-256을 확인한 뒤 파일을 `release/`에 저장합니다. 외부 구성 요소의 고지는 `THIRD_PARTY.txt`, `assets/field/SOURCES.md`, 동봉한 런타임의 라이선스 파일에 있습니다. [Python 런타임 배포본](https://github.com/astral-sh/python-build-standalone/releases/tag/20261211)
