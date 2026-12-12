"""Unpack a published archive and exercise its bundled launcher on a matching host."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tarfile
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import urlopen
import zipfile


def verify(archive):
    with tempfile.TemporaryDirectory(prefix="EmbedLab test ") as temp:
        root = Path(temp) / "한글 폴더"
        root.mkdir()
        if archive.suffix == ".zip":
            with zipfile.ZipFile(archive) as package:
                package.extractall(root)
        else:
            with tarfile.open(archive) as package:
                package.extractall(root, filter="data")
        (folder,) = root.iterdir()
        for name in ("README.txt", "app/src/field-scene.mjs", "app/tests/circuit-diagnostics.test.mjs",
                     "app/firmware/worker_monitor/worker_monitor.ino", "app/docs/LOCAL_RUN.md"):
            assert (folder / name).is_file(), name
        win = os.name == "nt"
        if win:
            assert (folder / "runtime/python.exe").is_file()
            args = [os.environ["COMSPEC"], "/d", "/c", "Start-EmbedLab.cmd", "--no-browser", "--port", "0"]
        else:
            assert os.access(folder / "runtime/bin/python3.13", os.X_OK)
            args = ["sh", str(folder / "Start-EmbedLab.command"), "--no-browser", "--port", "0"]
        opts = {} if win else {"start_new_session": True}
        log = root / "server.log"
        with log.open("wb") as output:
            process = subprocess.Popen(args, cwd=folder if win else root, stdout=output, stderr=output, **opts)
            try:
                for _ in range(100):
                    message = log.read_bytes().decode("utf-8", "replace")
                    match = re.search(r"http://127\.0\.0\.1:\d+", message)
                    if match:
                        break
                    if process.poll() is not None:
                        raise RuntimeError(message)
                    time.sleep(.1)
                if not match:
                    raise RuntimeError("Startup timed out: " + message)
                origin = match.group(0)
                for path, mime in (("/index.html?lab=safety", "text/html"),
                                   ("/circuit-diagnostics.mjs", "text/javascript"),
                                   ("/board-decision.wasm", "application/wasm"),
                                   ("/assets/field/worker.glb", "model/gltf-binary"),
                                   ("/firmware-ide.html", "text/html")):
                    with urlopen(origin + path, timeout=12) as response:
                        assert response.headers.get_content_type() == mime, path
                        body = response.read()
                        assert body, path
                        if path.startswith("/index"):
                            assert b'id="field-debug"' in body
                        if path.endswith(".wasm"):
                            assert body.startswith(b"\x00asm")
                        if path.endswith(".glb"):
                            assert body.startswith(b"glTF")
                with urlopen(origin + "/api/ide/status", timeout=25) as response:
                    assert json.load(response)["token"]
                try:
                    urlopen(origin + "/.git/config", timeout=5).close()
                except HTTPError as error:
                    assert error.code == 404
                else:
                    raise AssertionError("Private project files must stay private")
                print("Portable launcher, simulator, 3D assets, WASM, IDE and source OK", flush=True)
            finally:
                if process.poll() is None:
                    if win:
                        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], check=False,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    else:
                        os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--checksums", type=Path)
    args = parser.parse_args()
    if args.checksums:
        hashes = dict(line.split("  ", 1)[::-1] for line in args.checksums.read_text().splitlines())
        assert hashlib.sha256(args.archive.read_bytes()).hexdigest() == hashes[args.archive.name]
    verify(args.archive)
