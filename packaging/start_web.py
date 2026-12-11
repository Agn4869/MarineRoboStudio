import json,shutil,subprocess,sys,time,urllib.request,webbrowser
from pathlib import Path
root=Path(__file__).resolve().parents[1]
gaz=root/'ASV_project/gazebo'
url='http://127.0.0.1:18765/'
def live():
    try:
        with urllib.request.urlopen(url+'config.json',timeout=1) as r:
            return 'course' in json.load(r)
    except (OSError,ValueError):return False
if '--stop' in sys.argv:
    for path in sorted((gaz.parent/'results').glob('web-*'),reverse=True):
        if (path/'broker.log').exists() and not (path/'stop').exists():
            (path/'stop').touch()
            break
    sys.exit()
if not live():
    scene=root/'dist/MarineSIM/scene'
    manifest=scene/'scene.json'
    inputs=[gaz/name for name in ('course.json','make_world.py','sailboat.py')]
    if (not manifest.exists() or any(p.stat().st_mtime > manifest.stat().st_mtime for p in inputs)
            or 'IslandA' not in manifest.read_text(encoding='utf8')):
        subprocess.run([sys.executable,str(root/'packaging/export_scene.py')],check=True)
    shutil.copytree(root/'packaging/web',scene,dirs_exist_ok=True)
    with (gaz/'web.log').open('wb') as out,(gaz/'web-error.log').open('wb') as err:
        proc=subprocess.Popen(['wsl.exe','-e','bash','web_run.sh'],cwd=gaz,stdout=out,stderr=err,
                              creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(40):
        if live():break
        if proc.poll() is not None:raise RuntimeError('See web-error.log')
        time.sleep(.5)
    else:raise RuntimeError('Startup timed out')
if '--background' not in sys.argv:
    webbrowser.open(url+('#edit' if '--edit' in sys.argv else '#uvdms' if '--uvdms' in sys.argv else ''))
