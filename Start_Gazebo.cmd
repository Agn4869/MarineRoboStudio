@echo off
setlocal
rem Use this computer's default WSL distribution. ASV_WSL_DISTRO overrides it.
if defined ASV_WSL_DISTRO (
    wsl.exe -d "%ASV_WSL_DISTRO%" --cd "%~dp0ASV_project\gazebo" -e bash run.sh --gui %*
) else (
    wsl.exe --cd "%~dp0ASV_project\gazebo" -e bash run.sh --gui %*
)
set "ASV_EXIT_CODE=%ERRORLEVEL%"
if not "%ASV_EXIT_CODE%"=="0" (
    echo.
    echo Startup failed. Check the error above.
    echo Run wsl -l -v to check the default distribution.
    pause
)
exit /b %ASV_EXIT_CODE%
