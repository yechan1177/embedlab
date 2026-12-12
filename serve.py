"""Run the EmbedLab circuit simulator and the optional firmware IDE on this PC."""
import argparse
import errno
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

from embedlab_ide_server import BuildTools, LocalIDE


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, help="Listen on this port (default 8000, or a free port if busy)")
    parser.add_argument("--open", action="store_true", dest="browser", help="Open the simulator in a browser")
    parser.add_argument("--no-browser", action="store_false", dest="browser")
    parser.set_defaults(browser=False)
    parser.add_argument("--cli", help="Path to arduino-cli")
    parser.add_argument("--config", help="Arduino CLI configuration file")
    parser.add_argument("--programmer", help="Path to STM32_Programmer_CLI")
    args = parser.parse_args()
    if sys.version_info < (3, 10):
        parser.exit(1, "EmbedLab에는 Python 3.10 이상이 필요합니다. 실행 패키지에는 Python이 포함돼 있습니다.\n")
    if args.port is not None and not 0 <= args.port <= 65535:
        parser.error("--port 값은 0에서 65535 사이로 입력하세요.")
    root = Path(__file__).resolve().parent
    if not (root / "index.html").is_file():
        parser.exit(1, "index.html을 찾을 수 없습니다. 패키지 전체를 한 폴더에 압축 해제해 주세요.\n")
    handler = partial(LocalIDE, directory=str(root), tools=BuildTools(args))
    host = "127.0.0.1"
    try:
        server = ThreadingHTTPServer((host, args.port if args.port is not None else 8000), handler)
    except OSError as error:
        if args.port is not None or error.errno not in {errno.EADDRINUSE, errno.EACCES, 10048, 10013}:
            parser.exit(1, f"서버를 시작하지 못했습니다. {error}\n")
        server = ThreadingHTTPServer((host, 0), handler)
    with server:
        url = f"http://{host}:{server.server_port}/index.html?lab=safety"
        print(f"EmbedLab  {url}", flush=True)
        print("이 창을 열어 두세요. 종료하려면 Ctrl+C를 누르세요.", flush=True)
        if args.browser:
            try:
                webbrowser.open(url, new=2)
            except (OSError, webbrowser.Error):
                print("브라우저 주소창에 위 주소를 입력해 주세요.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
