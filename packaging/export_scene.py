"""Export the current Gazebo station world into a portable Three.js scene.

Run with Windows Python and NumPy: python packaging/export_scene.py
Coordinates remain ENU metres, Z up. Poses are xyz + roll pitch yaw (ZYX).
Each mesh references a byte offset and vertex count in geometry.bin. The
non-indexed triangle vertices are float32 little-endian xyz, nx ny nz, u v.
"""
from collections import defaultdict
from pathlib import Path
import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
GAZEBO = ROOT / 'ASV_project' / 'gazebo'
DEFAULT_OUT = ROOT / 'dist' / 'MarineSIM' / 'scene'


def numbers(value, fallback):
    return list(map(float, value.split())) if value else list(fallback)


def pose(element):
    return numbers(element.findtext('pose'), (0.,)*6)


def transform(element):
    x, y, z, roll, pitch, yaw = pose(element)
    a, b, c = map(math.cos, (roll, pitch, yaw))
    d, e, f = map(math.sin, (roll, pitch, yaw))
    return np.array([[b*c, d*e*c-a*f, a*e*c+d*f, x],
                     [b*f, d*e*f+a*c, a*e*f-d*c, y],
                     [-e, d*b, a*b, z], [0., 0., 0., 1.]])


def read_mtl(path):
    materials = {}
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        key, _, value = line.strip().partition(' ')
        if key == 'newmtl':
            current = materials[value.strip()] = {}
        elif key in ('Kd', 'Ke', 'map_Kd'):
            current[key] = value.strip()
    return materials


def read_obj(path):
    # First row represents an omitted texture coordinate or normal.
    vertices, tex, normals = [[0.,0.,0.]], [[0.,0.]], [[0.,0.,0.]]
    batches, materials, active = defaultdict(list), {}, ''
    with path.open(encoding='utf-8-sig') as stream:
        for raw in stream:
            parts = raw.split()
            if not parts:
                continue
            kind = parts[0]
            if kind == 'v':
                vertices.append(list(map(float, parts[1:4])))
            elif kind == 'vt':
                tex.append(list(map(float, parts[1:3])))
            elif kind == 'vn':
                normals.append(list(map(float, parts[1:4])))
            elif kind == 'mtllib':
                materials.update(read_mtl(path.parent / ' '.join(parts[1:])))
            elif kind == 'usemtl':
                active = ' '.join(parts[1:])
            elif kind == 'f':
                points = []
                for ref in parts[1:]:
                    fields = ref.split('/')
                    i, j, k = (int(n or 0) for n in fields + ['']*(3-len(fields)))
                    points.append((i if i >= 0 else len(vertices)+i,
                                   j if j >= 0 else len(tex)+j,
                                   k if k >= 0 else len(normals)+k))
                for n in range(2, len(points)):
                    batches[active].extend((points[0], points[n-1], points[n]))
    return tuple(map(np.asarray, (vertices, tex, normals))), batches, materials


def interleave(arrays, refs, matrix):
    verts, uv, norms = arrays
    ids = np.asarray(refs, dtype=np.int32)
    linear = matrix[:3,:3]
    xyz = verts[ids[:,0]] @ linear.T + matrix[:3,3]
    normal = norms[ids[:,2]] @ np.linalg.inv(linear)
    missing = np.linalg.norm(normal, axis=1) < 1e-9
    if missing.any():
        tri = xyz.reshape(-1,3,3)
        face = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
        normal[missing] = face[np.flatnonzero(missing)//3]
    length = np.linalg.norm(normal, axis=1)
    normal[length < 1e-9] = (0,0,1)
    normal /= np.linalg.norm(normal, axis=1)[:,None]
    result = np.column_stack((xyz, normal, uv[ids[:,1]])).astype('<f4')
    if not np.isfinite(result).all() or len(result) % 3:
        raise ValueError('Invalid mesh geometry')
    return result


def export(sdf, output):
    output.mkdir(exist_ok=True, parents=True)
    textures = output / 'textures'
    textures.mkdir(exist_ok=True)
    copied = {}
    def texture(uri):
        if not uri:
            return None
        src = (sdf.parent / uri).resolve()
        if src not in copied:
            dest = textures / src.name
            if dest.name in [p.name for p in copied]:
                raise ValueError(f'Duplicate texture basename: {src.name}')
            shutil.copyfile(src, dest)
            copied[src] = 'textures/' + dest.name
        return copied[src]

    world = ET.parse(sdf).find('world')
    models = []
    cache = {}
    with (output/'geometry.bin').open('wb') as binary:
        for model in world.findall('model'):
            name = model.get('name')
            if name in ('water', 'shore_camera'):
                continue
            meshes = []
            for link in model.findall('link'):
                for visual in link.findall('visual'):
                    label = visual.get('name')
                    if name == 'dive_habitat' and label in ('surface', 'horizon'):
                        continue
                    mesh = visual.find('geometry/mesh')
                    if mesh is None:
                        raise ValueError(f'Unsupported visual {name}/{label}')
                    path = sdf.parent / mesh.findtext('uri')
                    if path not in cache:
                        cache[path] = read_obj(path)
                    arrays, batches, library = cache[path]
                    mat = transform(link) @ transform(visual)
                    mat[:3,:3] *= numbers(mesh.findtext('scale'), (1,1,1))
                    pbr = 'material/pbr/metal/'
                    for key,refs in batches.items():
                        mtl = library.get(key,{})
                        rows = interleave(arrays, refs, mat)
                        albedo = visual.findtext(pbr+'albedo_map')
                        if not albedo and mtl.get('map_Kd'):
                            albedo = (path.parent / mtl['map_Kd']).relative_to(sdf.parent)
                        image = texture(albedo)
                        meshes.append(dict(
                            name=label, material=key, file='geometry.bin',
                            offset=binary.tell(), count=len(rows),
                            color=numbers(visual.findtext('material/diffuse') or mtl.get('Kd'), (1,1,1))[:3],
                            emissive=numbers(visual.findtext('material/emissive') or mtl.get('Ke'), (0,0,0))[:3],
                            texture=image, normalMap=texture(visual.findtext(pbr+'normal_map')),
                            alphaTest=.42 if image and image.lower().endswith('.png') else 0,
                            doubleSided=True, roughness=float(visual.findtext(pbr+'roughness','.65')),
                            metalness=float(visual.findtext(pbr+'metalness','0'))))
                        binary.write(rows.tobytes())
                    if path.name != 'dead_tree_trunk.obj':
                        del cache[path]
            if meshes:
                models.append(dict(name=name, pose=pose(model), meshes=meshes))
    manifest = dict(version=1, up='Z', models=models)
    (output/'scene.json').write_text(json.dumps(manifest, allow_nan=False,
        ensure_ascii=False, separators=(',',':')),encoding='utf-8')
    print('Exported', len(models), 'models,', sum(len(m['meshes']) for m in models),
          'mesh batches,', len(copied), 'textures to', output)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--sdf',type=Path,help='Existing generated station SDF')
    cli.add_argument('--output',type=Path,default=DEFAULT_OUT)
    args = cli.parse_args()
    if args.sdf:
        export(args.sdf.resolve(), args.output)
    else:
        with tempfile.TemporaryDirectory(prefix='MarineSIM-export-') as temp:
            env = dict(os.environ, ASV_STATION_DIR=temp, ASV_COAST='scan', MARINE_KEY='export',
                       PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1')
            subprocess.run([sys.executable, str(GAZEBO/'make_world.py'),
                '--course', str(GAZEBO/'course.json'), '--output', temp],
                cwd=GAZEBO, env=env, check=True)
            export(Path(temp)/'asv_demo.sdf', args.output)
