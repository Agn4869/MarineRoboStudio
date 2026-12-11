@echo off
setlocal
set "ASV_COAST=scan"
set "WSLENV=ASV_COAST/u:%WSLENV%"
call "%~dp0Start_Gazebo.cmd" %*
