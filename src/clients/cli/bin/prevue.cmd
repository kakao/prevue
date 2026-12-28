@echo off
setlocal
set "PYTHONUTF8=1"
set "ENTRY=%~dp0..\cli\clients\cli\main.py"
if not exist "%ENTRY%" set "ENTRY=%~dp0..\..\cli\main.py"
python -X utf8 "%ENTRY%" %*
