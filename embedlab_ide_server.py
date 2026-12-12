"""Serve the local firmware IDE and compile sketches using the host's tools."""
import argparse
from collections import OrderedDict
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

BOARDS = {
    "h743": ("STMicroelectronics:stm32:Nucleo_144:pnum=NUCLEO_H743ZI2", 0x450),
    "f446": ("STMicroelectronics:stm32:Nucleo_64:pnum=NUCLEO_F446RE", 0x421),
}
NAME = re.compile(r"[a-zA-Z][\w-]{0,39}", re.ASCII)
SOURCE = re.compile(r"([a-zA-Z][\w-]{0,39})\.(ino|c|cpp|h|hpp)", re.ASCII)
RESERVED = re.compile(r"(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])", re.I)
DIAGNOSTIC = re.compile(r"^.*?[\\/]?([a-zA-Z][\w-]{0,39}\.(?:ino|cpp|c|hpp|h)):(\d+):(\d+):\s*(fatal error|error|warning):\s*(.*)$")
SERIAL = re.compile(r"(?:ST[- ]?LINK\s+(?:SN|serial number)|Serial number)\s*:\s*([a-fA-F0-9]{8,40})\b", re.I)


def is_name(value):
    return isinstance(value, str) and NAME.fullmatch(value) and not RESERVED.fullmatch(value)


def validate_project(data):
    if not isinstance(data, dict):
        raise ValueError("프로젝트 형식을 확인하세요.")
    board = data.get("board")
    name = data.get("name")
    files = data.get("files")
    if board not in BOARDS or not is_name(name):
        raise ValueError("대상 보드와 프로젝트 이름을 확인하세요.")
    if not isinstance(files, dict) or not 1 <= len(files) <= 32 or name + ".ino" not in files:
        raise ValueError("프로젝트와 이름이 같은 .ino 파일을 포함해 32개 이하를 저장하세요.")
    folded = {entry.lower() for entry in files}
    if len(folded) != len(files):
        raise ValueError("대소문자만 다른 파일 이름은 사용할 수 없습니다.")
    total = 0
    for filename, source in files.items():
        valid = SOURCE.fullmatch(filename)
        if not valid or not is_name(valid.group(1)) or not isinstance(source, str) or "\0" in source:
            raise ValueError("지원하는 소스 파일 확장자와 이름을 확인하세요.")
        try:
            total += len(source.encode("utf-8"))
        except UnicodeEncodeError as error:
            raise ValueError("소스는 UTF-8 텍스트여야 합니다.") from error
    if total > 720_000:
        raise ValueError("전체 소스 크기는 720 KB 이하여야 합니다.")
    return board, name, files


def resolve_tool(configured, default):
    if configured:
        candidate = Path(configured).expanduser().resolve()
        if candidate.is_file():
            return str(candidate)
        found = shutil.which(configured)
        if found:
            return found
        raise SystemExit(f"실행 파일을 찾을 수 없습니다. {configured}")
    return shutil.which(default)


def run(args, timeout=180):
    environment = {**os.environ, "NO_COLOR": "1"}
    try:
        completed = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                   encoding="utf-8", errors="replace", env=environment,
                                   timeout=timeout, check=False)
        return completed.returncode, completed.stdout[-130_000:].replace("\x1b", "")
    except subprocess.TimeoutExpired:
        return 124, "제한 시간 안에 작업이 끝나지 않았습니다."
    except OSError as error:
        return 1, str(error)


def diagnostics(log, files):
    issues = []
    for line in log.splitlines():
        match = DIAGNOSTIC.match(line)
        if match and match[1] in files:
            filename, row, col, level, message = match.groups()
            record = {"file": filename, "line": int(row), "column": int(col),
                      "severity": "warning" if level == "warning" else "error",
                      "message": message[:700]}
            if record not in issues:
                issues.append(record)
            if len(issues) == 100:
                break
    return issues


class BuildTools:
    def __init__(self, args):
        self.cli = resolve_tool(args.cli, "arduino-cli")
        self.programmer = resolve_tool(args.programmer, "STM32_Programmer_CLI")
        self.config = ["--config-file", str(Path(args.config).resolve())] if args.config else []
        self.token = secrets.token_urlsafe(32)
        self.jobs = OrderedDict()
        self.operation = threading.Lock()

    def status(self):
        if not self.cli:
            return {"available": False, "programmer": bool(self.programmer),
                    "message": "Arduino CLI를 설치하고 PATH에 추가하세요."}
        code, output = run([self.cli, *self.config, "--no-color", "core", "list"], timeout=20)
        available = code == 0 and bool(re.search(r"^STMicroelectronics:stm32\s", output, re.M))
        return {"available": available, "programmer": bool(self.programmer),
                "message": "로컬 STM32 빌드 준비됨" if available else "Arduino CLI의 STM32 코어 설치를 확인하세요."}

    def compile(self, data):
        board, name, files = validate_project(data)
        if not self.cli:
            raise ValueError("Arduino CLI를 찾을 수 없습니다.")
        with tempfile.TemporaryDirectory(prefix="embedlab-firmware-") as temp:
            root = Path(temp)
            sketch = root / name
            sketch.mkdir()
            for filename, source in files.items():
                (sketch / filename).write_text(source, encoding="utf-8", newline="\n")
            destination = root / "build"
            arguments = [self.cli, *self.config, "--no-color", "compile", "--fqbn", BOARDS[board][0],
                         "--warnings", "all", "--jobs", "2", "--output-dir", str(destination)]
            if data.get("debug") is True:
                arguments.append("--optimize-for-debug")
            code, log = run([*arguments, str(sketch)])
            location = str(sketch)
            log = log.replace(location + os.sep, "").replace(location.replace("\\", "/") + "/", "")
            issues = diagnostics(log, files)
            if code != 0:
                return {"ok": False, "log": log, "issues": issues}
            artifacts = {path.name: path.read_bytes() for path in destination.glob(name + ".ino.*")
                         if path.is_file() and path.suffix in {".elf", ".hex", ".bin", ".map"}}
            if not {name + ".ino" + suffix for suffix in (".elf", ".hex", ".bin")} <= artifacts.keys():
                return {"ok": False, "log": log + "\nELF·HEX·BIN 생성 결과를 확인할 수 없습니다.", "issues": issues}
            payload = io.BytesIO()
            with ZipFile(payload, "w", ZIP_DEFLATED) as archive:
                for filename, artifact in artifacts.items():
                    archive.writestr(filename, artifact)
            key = secrets.token_urlsafe(18)
            self.jobs[key] = (board, name, payload.getvalue(), artifacts[name + ".ino.hex"])
            if len(self.jobs) > 3:
                self.jobs.popitem(last=False)
            return {"ok": True, "log": log, "issues": issues, "buildId": key,
                    "files": sorted(artifacts)}

    def devices(self):
        if not self.programmer:
            raise ValueError("STM32CubeProgrammer CLI를 찾을 수 없습니다.")
        _, log = run([self.programmer, "-l", "st-link"], timeout=20)
        return {"serials": sorted(set(serial.upper() for serial in SERIAL.findall(log))), "log": log}

    def upload(self, data):
        job_id = data.get("buildId")
        serial = data.get("serial")
        if not isinstance(job_id, str) or job_id not in self.jobs:
            raise ValueError("먼저 현재 프로젝트를 빌드하세요.")
        if not self.programmer or not isinstance(serial, str) or not re.fullmatch(r"[0-9A-F]{8,40}", serial):
            raise ValueError("ST-LINK 연결과 일련번호를 확인하세요.")
        board, name, _, hex_data = self.jobs[job_id]
        connect = [self.programmer, "-c", "port=SWD", "sn=" + serial]
        status, log = run(connect, timeout=25)
        target = re.search(r"Device\s+ID\s*:\s*(0x[\da-fA-F]+)", log, re.I)
        if status != 0 or not target or int(target[1], 16) != BOARDS[board][1]:
            return {"ok": False, "log": "연결한 MCU의 기기 ID와 선택한 대상이 일치하는지 확인하세요.\n" + log}
        with tempfile.TemporaryDirectory(prefix="embedlab-upload-") as folder:
            destination = Path(folder) / (name + ".hex")
            destination.write_bytes(hex_data)
            status, log = run([*connect, "-w", str(destination), "-v", "-rst"], timeout=85)
            return {"ok": status == 0 and bool(re.search(r"verification[^\n]*(?:success|done)|verif(?:ied|ication successful)", log, re.I)),
                    "log": log}


class LocalIDE(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript", ".js": "text/javascript",
        ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".webp": "image/webp",
    }

    def __init__(self, *args, tools, **kwargs):
        self.tools = tools
        super().__init__(*args, **kwargs)

    def address_ok(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def respond(self, status, value):
        encoded = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if not self.address_ok():
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        path = urlsplit(self.path).path
        if path == "/api/ide/status":
            self.respond(200, {"token": self.tools.token, **self.tools.status()})
            return
        if path.startswith("/api/ide/artifacts/"):
            job = self.tools.jobs.get(path.rsplit("/", 1)[-1])
            if not job:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            _, name, artifact, _ = job
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition", f'attachment; filename="{name}-firmware.zip"')
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(artifact)))
            self.end_headers()
            self.wfile.write(artifact)
            return
        super().do_GET()

    def do_HEAD(self):
        if not self.address_ok():
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        super().do_HEAD()

    def do_POST(self):
        path = urlsplit(self.path).path
        actions = {"/api/ide/build": self.tools.compile, "/api/ide/devices": lambda _: self.tools.devices(),
                   "/api/ide/upload": self.tools.upload}
        action = actions.get(path)
        origin = f"http://127.0.0.1:{self.server.server_port}"
        if not self.address_ok() or self.headers.get("Origin") != origin or not secrets.compare_digest(
          self.headers.get("X-EmbedLab-Token", ""), self.tools.token
        ):
            self.respond(403, {"message": "실행 중인 로컬 IDE에서 요청하세요."})
            return
        if action is None:
            self.respond(404, {"message": "지원하지 않는 동작입니다."})
            return
        if self.headers.get_content_type() != "application/json":
            self.respond(415, {"message": "JSON 요청을 사용하세요."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= 1_600_000:
                raise ValueError("요청 크기가 허용 범위를 넘었습니다.")
            document = json.loads(self.rfile.read(length))
            if not isinstance(document, dict):
                raise ValueError("요청 형식을 확인하세요.")
            if not self.tools.operation.acquire(blocking=False):
                self.respond(409, {"message": "진행 중인 작업이 끝난 후 다시 시도하세요."})
                return
            try:
                self.respond(200, action(document))
            finally:
                self.tools.operation.release()
        except (ValueError, TypeError) as error:
            self.respond(400, {"message": str(error)})
        except OSError as error:
            self.respond(500, {"message": str(error)})

    def list_directory(self, path):
        self.send_error(HTTPStatus.FORBIDDEN)

    def send_head(self):
        root = Path(self.directory).resolve()
        requested = Path(self.translate_path(self.path)).resolve()
        if not requested.is_relative_to(root) or any(
            part.startswith(".") or part in {"__pycache__", "node_modules"}
            for part in requested.relative_to(root).parts
        ):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    here = Path(__file__).resolve().parent
    choices = [here / "dist", here / "site/dist", here.parent / "dist", here]
    parser.add_argument("--dist", default=next((item for item in choices if (item / "firmware-ide.html").is_file()), here))
    parser.add_argument("--cli")
    parser.add_argument("--config")
    parser.add_argument("--programmer")
    args = parser.parse_args()
    content = Path(args.dist).resolve()
    if not (content / "firmware-ide.html").is_file():
        parser.error("배포 폴더에서 firmware-ide.html을 찾지 못했습니다. --dist 경로를 확인하세요.")
    handler = partial(LocalIDE, directory=str(content), tools=BuildTools(args))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"EmbedLab 펌웨어 IDE: http://127.0.0.1:{server.server_port}/firmware-ide.html", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
