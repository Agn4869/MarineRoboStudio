param([string]$Compiler='ISCC.exe',[switch]$ReuseBuild)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!$ReuseBuild) {
    & ./packaging/freeze.ps1
    python packaging/export_scene.py
    if ($LASTEXITCODE) { throw 'Scene export failed' }
}
$target='dist/MarineSIM-Lite'
if (!(Test-Path "$target/MarineSIM-Lite.exe")) { throw 'Missing executable' }
New-Item -ItemType Directory -Force "$target/ASV_project/gazebo","$target/scene" | Out-Null
Copy-Item ASV_project/gazebo/course.json "$target/ASV_project/gazebo/" -Force
Copy-Item dist/MarineSIM/scene/* "$target/scene/" -Recurse -Force
Copy-Item packaging/web/* "$target/scene/" -Force
foreach ($file in 'viewer.js','index.html','scene.json','geometry.bin','three.min.js') {
    if (!(Test-Path "$target/scene/$file")) { throw "Missing $file" }
}
& $Compiler /Qp packaging/lite.iss
if ($LASTEXITCODE) { throw 'Installer build failed' }
