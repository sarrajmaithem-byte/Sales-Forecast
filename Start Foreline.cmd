@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if not exist "frontend\dist\index.html" goto setup
echo Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop the server.
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
if errorlevel 1 pause
exit /b
:setup
echo Follow the setup steps in README.md first.
pause
