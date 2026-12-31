@echo off
python "%~dp0gazebo\asv\fleet_preview.py" || exit /b 1
cd /d "%~dp0gazebo\asv\fleet"
start "" pythonw.exe desktop.py
