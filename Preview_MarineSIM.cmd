@echo off
python "%~dp0ASV_project\gazebo\fleet_preview.py" || exit /b 1
cd /d "%~dp0ASV_project\gazebo\fleet"
start "" pythonw.exe desktop.py
