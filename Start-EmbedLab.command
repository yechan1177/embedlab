#!/bin/sh
set -eu
base=$(CDPATH= cd -P "$(dirname "$0")" && pwd)
entry="$base/serve.py"
if [ -f "$base/app/serve.py" ]; then entry="$base/app/serve.py"; fi
python="$base/runtime/bin/python3.13"
if [ ! -x "$python" ]; then
    python=python3
    if ! command -v "$python" >/dev/null 2>&1; then
        echo "Extract the package for this OS and CPU, or install Python 3.10+ for the source edition." >&2
        exit 1
    fi
fi
exec "$python" -E -s -B -X utf8 "$entry" --open "$@"
