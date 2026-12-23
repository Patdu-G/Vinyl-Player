@echo off
rem Serves the display on this PC and opens it in your browser. Close this window to stop.
cd /d "%~dp0"
start "" http://127.0.0.1:8803/
python -c "import http.server as h; h.ThreadingHTTPServer.request_queue_size = 64; h.ThreadingHTTPServer(('127.0.0.1', 8803), h.SimpleHTTPRequestHandler).serve_forever()"
pause
