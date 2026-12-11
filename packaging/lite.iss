[Setup]
AppId=MarineSIM.Lite
AppName=MarineSIM Lite
AppVersion=0.1.0
DefaultDirName={localappdata}\Programs\MarineSIM Lite
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..\dist
OutputBaseFilename=MarineSIM-Lite-Setup-win64
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\MarineSIM-Lite.exe
DisableProgramGroupPage=yes
[Languages]
Name: "zh"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
[Files]
Source: "..\dist\MarineSIM-Lite\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{autoprograms}\MarineSIM Lite"; Filename: "{app}\MarineSIM-Lite.exe"
Name: "{autodesktop}\MarineSIM Lite"; Filename: "{app}\MarineSIM-Lite.exe"
[Run]
Filename: "{app}\MarineSIM-Lite.exe"; Description: "启动 MarineSIM Lite"; Flags: nowait postinstall skipifsilent
