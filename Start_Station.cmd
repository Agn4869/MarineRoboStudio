@echo off
cd /d "%~dp0ASV_project\gazebo"
python station.py
if errorlevel 1 pause
