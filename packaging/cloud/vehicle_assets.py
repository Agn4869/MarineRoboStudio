"""Add normalized inspection meshes without changing the base scene binary."""
import hashlib
import json
import sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from export_scene import read_obj, interleave


def extend(scene, length):
    file = scene/'scene.json'
    manifest = json.loads(file.read_text(encoding='utf8'))
    sub = next(m for m in manifest['models'] if m['name']=='surfaced_submarine')
    for m in sub['meshes']:
        m['skin']='classic'
    blue = dict(name='bluerov2',pose=[-55,-85,-4,0,0,0],meshes=[])
    manifest['models'].append(blue)
    work = dict(name='workrov',pose=[-62,-90,-5,0,0,0],meshes=[])
    drone = dict(name='drone',pose=[-70,-57,8,0,0,0],meshes=[])
    manifest['models'].extend([work,drone])
    buf = bytearray()
    extra = []
    for name, group, metres in [('survey',sub,length), ('bluerov2',blue,.45),
                                ('newton',work,1),('jaw',work,1),
                                ('x500',drone,1),('prop0',drone,1),('prop2',drone,1)]:
        arrays, batches, materials = read_obj(HERE/'vehicles'/f'{name}.obj')
        transform = np.diag([metres,metres,metres,1])
        for key, refs in batches.items():
            rows = interleave(arrays,refs,transform)
            assert np.isfinite(rows).all()
            mesh = dict(name=name,material=key,color=list(map(float,materials[key]['Kd'].split())),
                        doubleSided=True,offset=len(buf),count=len(rows))
            if group is sub:mesh['skin']='survey'
            extra.append(mesh)
            group['meshes'].append(mesh)
            buf.extend(rows.tobytes())
    filename='vehicles-'+hashlib.sha256(buf).hexdigest()[:12]+'.bin'
    for mesh in extra:mesh['file']=filename
    (scene/filename).write_bytes(buf)
    file.write_text(json.dumps(manifest,separators=(',',':')),encoding='utf8')

