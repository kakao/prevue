@echo off
setlocal
set "ENTRY=%~dp0..\runtime\mcp\index.js"
if not exist "%ENTRY%" set "ENTRY=%~dp0..\src\index.ts"
node "%ENTRY%"
