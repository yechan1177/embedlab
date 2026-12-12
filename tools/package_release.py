"""Build portable EmbedLab packages from this checkout or an extracted GitHub source archive."""
import argparse
import copy
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import tempfile
from urllib.parse import quote
from urllib.request import urlopen
import zipfile

ROOT = Path(__file__).resolve().parent.parent
RUNTIMES = json.loads((ROOT / "tools/runtimes.json").read_text(encoding="utf-8"))
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
PREFIX = "EmbedLab-" + VERSION
ROOT_GLOBS = ("*.html", "*.css", "*.js", "*.mjs", "*.svg", "*.wasm", "*.json", "*.yaml")
ROOT_FILES = ("serve.py", "embedlab_ide_server.py", "README.md", "THIRD_PARTY.txt",
              "Start-EmbedLab.cmd", "Start-EmbedLab.command")
FOLDERS = ("assets", "docs", "firmware", "scripts", "specs", "src", "tests", "tools", "vendor")
# These two course resources are linked by presentation-guide.html.
PRESENTATION_FILES = ("output/assignment2_demo_script.docx", "output/worker_safety_assignment2_report_style.pptx")


def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def cached_runtime(target, cache):
    triple, expected = RUNTIMES["targets"][target]
    tag = RUNTIMES["release"]
    name = "cpython-{}+{}-{}-install_only_stripped.tar.gz".format(RUNTIMES["python"], tag, triple)
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / name
    if archive.is_file() and checksum(archive) == expected:
        return archive
    url = "https://github.com/astral-sh/python-build-standalone/releases/download/" + tag + "/" + quote(name)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as temp:
        partial = Path(temp.name)
    try:
        with urlopen(url, timeout=120) as response, partial.open("wb") as out:
            shutil.copyfileobj(response, out)
        if checksum(partial) != expected:
            raise ValueError("Runtime checksum mismatch: " + name)
        partial.replace(archive)
    finally:
        partial.unlink(missing_ok=True)
    return archive


def app_files():
    files = {ROOT / name for name in ROOT_FILES + PRESENTATION_FILES}
    for pattern in ROOT_GLOBS:
        files.update(ROOT.glob(pattern))
    for name in FOLDERS:
        files.update(p for p in (ROOT / name).rglob("*")
                     if p.is_file() and "__pycache__" not in p.parts and not p.name.startswith("."))
    for path in sorted(files):
        yield "app/" + path.relative_to(ROOT).as_posix(), path
    for name in ("Start-EmbedLab.cmd", "Start-EmbedLab.command"):
        yield name, ROOT / name
    yield "README.txt", ROOT / "tools/START_HERE.txt"


def package(target, out_dir, cache):
    runtime = cached_runtime(target, cache)
    is_windows = target.startswith("windows-")
    suffix = ".zip" if is_windows else ".tar.gz"
    dest = out_dir / (PREFIX + "-" + target + suffix)
    with tempfile.NamedTemporaryFile(dir=out_dir, delete=False) as temp:
        part = Path(temp.name)
    try:
        with tarfile.open(runtime, "r|gz") as upstream:
            if is_windows:
                with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
                    for name, path in app_files():
                        data = path.read_bytes()
                        if name.endswith(".cmd"):
                            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
                        if name.endswith(".command"):
                            data = data.replace(b"\r\n", b"\n")
                        info = zipfile.ZipInfo(PREFIX + "/" + name)
                        info.create_system = 3
                        info.external_attr = (0o100755 if name.endswith(".command") else 0o100644) << 16
                        out.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
                    for member in upstream:
                        if member.isdir():
                            continue
                        if not member.isfile():
                            raise ValueError("Unexpected Windows runtime entry: " + member.name)
                        name = PurePosixPath(member.name).relative_to("python")
                        with upstream.extractfile(member) as source, out.open(PREFIX + "/runtime/" + str(name), "w") as sink:
                            shutil.copyfileobj(source, sink)
            else:
                with part.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", compresslevel=6, mtime=0) as gz, tarfile.open(fileobj=gz, mode="w|") as out:
                    for name, path in app_files():
                        data = path.read_bytes()
                        if name.endswith(".command"):
                            data = data.replace(b"\r\n", b"\n")
                        info = tarfile.TarInfo(PREFIX + "/" + name)
                        info.size, info.mode = len(data), (0o755 if name.endswith(".command") else 0o644)
                        out.addfile(info, io.BytesIO(data))
                    for member in upstream:
                        relative = PurePosixPath(member.name).relative_to("python")
                        info = copy.copy(member)
                        info.name = str(PurePosixPath(PREFIX, "runtime", relative))
                        if member.islnk():
                            info.linkname = str(PurePosixPath(PREFIX, "runtime", PurePosixPath(member.linkname).relative_to("python")))
                        out.addfile(info, upstream.extractfile(member) if member.isfile() else None)
        os.replace(part, dest)
    finally:
        part.unlink(missing_ok=True)
    print(dest, flush=True)
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("targets", nargs="*", metavar="TARGET", help=", ".join(RUNTIMES["targets"]))
    parser.add_argument("--out", type=Path, default=ROOT / "release")
    parser.add_argument("--cache", type=Path, default=ROOT / ".build/runtimes")
    args = parser.parse_args()
    targets = list(dict.fromkeys(args.targets or RUNTIMES["targets"]))
    if set(targets) - RUNTIMES["targets"].keys():
        parser.error("Targets: " + ", ".join(RUNTIMES["targets"]))
    args.out.mkdir(parents=True, exist_ok=True)
    packages = [package(target, args.out, args.cache) for target in targets]
    (args.out / "SHA256SUMS.txt").write_text("".join(checksum(p) + "  " + p.name + "\n" for p in packages),
                                              encoding="ascii", newline="\n")


if __name__ == "__main__":
    main()
