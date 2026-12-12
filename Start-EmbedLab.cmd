@echo off
setlocal
set "entry=%~dp0serve.py"
if exist "%~dp0app\serve.py" set "entry=%~dp0app\serve.py"
if exist "%~dp0runtime\python.exe" (
    "%~dp0runtime\python.exe" -E -s -B -X utf8 "%entry%" --open %*
) else (
    where py.exe >nul 2>nul
    if not errorlevel 1 (
        py -3 -E -s -B -X utf8 "%entry%" --open %*
    ) else (
        python -E -s -B -X utf8 "%entry%" --open %*
    )
)
if not errorlevel 1 exit /b 0
echo Extract the entire Windows package, or install Python 3.10+ for the source edition.
if "%~1"=="" pause
exit /b 1
