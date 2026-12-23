@echo off
rem Serves the display on this PC and opens it in your browser. Close this window to stop.
cd /d "%~dp0"
start "" http://127.0.0.1:8803/
python -m http.server 8803 --bind 127.0.0.1
pause
