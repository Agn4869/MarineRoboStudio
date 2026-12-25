"""After export_scene.py, build an independent static site in dist/cloud."""
import json
import shutil
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parents[1]
gaz = root / "ASV_project/gazebo"
sys.path.insert(0, str(gaz))
from coast import map_geometry
from vehicle_assets import extend

out = root / "dist/cloud"
shutil.copytree(gaz / "web", out, dirs_exist_ok=True)
shutil.copytree(root / "dist/MarineSIM/scene", out / "scene", dirs_exist_ok=True)
for name in ('index.html','viewer.js','wave_dynamics.js','three.min.js','THREE-LICENSE.txt'):
    shutil.copy2(root / "packaging/web" / name, out / "scene" / name)
shutil.copy2(here / "lite.js", out)
shutil.copy2(here / "lab.js", out)
shutil.copytree(here / "admin", out / "admin", dirs_exist_ok=True)
for license_file in ('NOTICE.md','BlueSim.txt','X500.txt'):
    shutil.copy2(here/'vehicles'/license_file, out/('vehicles.md' if license_file=='NOTICE.md' else license_file))
shutil.copy2(here/'vehicles/newton-source.zip',out)
config = dict(blueROV=True,course=json.loads((gaz / "course.json").read_text(encoding="utf8")), geo=map_geometry())
extend(out/'scene',config['course']['vessel_lengths_m']['surfaced_submarine'])
(out / "config.json").write_text(json.dumps(config), encoding="utf8")


def patch(name, changes):
    file = out / name
    text = file.read_text(encoding="utf8")
    for before, after in changes:
        if before not in text:
            raise ValueError(f"Expected {before!r} in {name}")
        text = text.replace(before, after)
    file.write_text(text, encoding="utf8", newline="\n")


patch("station.js", [
    ("mqtt.connect('ws://127.0.0.1:29001/mqtt',{username:'marine',password:cfg.key,queueQoSZero:false})", "new URLSearchParams(location.search).has('lab') && window.parent!==window && parent.labBridge ? managedStation(cfg,parent.labBridge) : liteStation(cfg)"),
    ("MQTT 在线", "轻量仿真"), ("无人艇回波", "模拟回波")])
patch("index.html", [('src="mqtt.min.js"', 'src="lab.js"></script><script src="lite.js"'), ('<div id="online"', '<div style="display:flex;align-items:center;gap:14px"><a id="consoleLink" style="color:#1467c5;text-decoration:none" href="/admin/">管理后台</a><div id="online"'), ('遥测</div>', '遥测</div></div>'), ("Gazebo", "Lite"),
                     ("等待 ROS 2 遥测", "启动轻量仿真"), ("激光雷达", "模拟回波"), ("激光点云", "模拟点云")])
patch("editor.js", [("Gazebo", "本机"), ("下次启动", "本浏览器下次启动")])
patch("scene/viewer.js", [('location.protocol==="http:"', 'location.protocol!=="file:"')])


from coastal_site import build_coastal_site
build_coastal_site(out)
