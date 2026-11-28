# EmbedLab

STM32 보드 배선, 멀티미터, 오실로스코프, PWM·RC 실습을 제공하는 정적 웹사이트입니다. **센서 실험**에서도 NUCLEO-H743ZI2와 보드의 WebAssembly 판단 코드를 실행할 수 있습니다.

- 일반 호스팅은 이 폴더의 파일을 같은 경로에 업로드하면 됩니다. 시작 페이지는 index.html입니다.
- GitHub Pages는 Settings → Pages에서 Deploy from a branch를 선택하고 main의 /(root)를 게시합니다.
- 로컬 웹 서버는 이 폴더에서 `python -m http.server 8000`을 실행한 뒤 http://localhost:8000/을 엽니다.
- 브라우저 시뮬레이션은 정적 HTML, JavaScript, WebAssembly로 실행됩니다.
