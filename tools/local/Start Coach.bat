@echo off
rem Starts the Warhammer Matchup Coach on this computer at http://localhost:8000/
rem Close the window that opens to stop it.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
if errorlevel 1 pause
