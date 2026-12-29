@echo off
setlocal
set "PYTHONUTF8=1"
set "ENTRY=%~dp0..\prevue_mcp.py"
if not exist "%ENTRY%" set "ENTRY=%~dp0..\runtime\clients\mcp\prevue_mcp.py"
python -X utf8 "%ENTRY%" %*
