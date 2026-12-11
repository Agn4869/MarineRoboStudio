$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
python -m PyInstaller --noconfirm --clean --onedir --windowed --name MarineSIM-Lite --exclude-module numpy --exclude-module matplotlib --exclude-module scipy --exclude-module IPython --exclude-module pandas --exclude-module tkinter --exclude-module torch --exclude-module cryptography --exclude-module PySide6 ASV_project/gazebo/lite.py
if ($LASTEXITCODE) { throw 'PyInstaller failed' }
