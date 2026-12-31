@echo off
cd /d "%~dp0gazebo\asv"
python station.py
if errorlevel 1 pause
