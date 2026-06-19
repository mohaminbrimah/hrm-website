@echo off
set "PATH=C:\Program Files\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is not installed or not on PATH. Install Node.js, then run this file again.
    pause
    exit /b 1
)
node server.js
pause
