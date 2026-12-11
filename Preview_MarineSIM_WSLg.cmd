@echo off
python "%~dp0ASV_project\gazebo\fleet_preview.py" || exit /b 1
setlocal
set "dest=%~dp0dist\gallery"
wsl --cd "%dest%" -e bash -c "source /opt/ros/jazzy/setup.bash && export GZ_PARTITION=marine_gallery_%RANDOM%_%RANDOM% QT_QPA_PLATFORM=xcb && gz sim -r asv_demo.sdf"
