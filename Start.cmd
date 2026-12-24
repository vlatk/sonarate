@echo off
cd /d "%~dp0"
node scripts/build.mjs || (pause & exit /b 1)
start "" /b cmd /c "timeout /t 2 >nul & start http://127.0.0.1:4188"
node server/local.mjs
pause
