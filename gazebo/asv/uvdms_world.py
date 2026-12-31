#!/usr/bin/env python3
"""Bake the web UVDMS rig at zero joint angles into an existing Gazebo world.

UVDMS by Agn4869, https://github.com/Agn4869/Robotics-Digital-Assets
CC BY-NC 4.0. Source details and warranty disclaimer: web/uvdms/NOTICE.md.
Changes: zero-pose assembly, grouped STL exports, normals and SDF materials.
"""
import argparse
import json
import math
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

import numpy as np


SOURCE = Path(__file__).resolve().parent / 'web' / 'uvdms'
COLORS = {'hull': '0.94 0.52 0.035 1', 'arms': '0.48 0.58 0.65 1',
          'grippers': '0.28 0.36 0.41 1', 'jaws': '0.055 0.085 0.11 1'}
FACET = np.dtype([('normal', '<f4', (3,)), ('points', '<f4', (3, 3)),
                  ('attribute', '<u2')])


def transform(xyz, rpy):
    """Match the web viewer's intrinsic ZYX rotation, with input roll/pitch/yaw."""
    cr, cp, cy = map(math.cos, rpy)
    sr, sp, sy = map(math.sin, rpy)
    return np.array([[cy*cp, cy*sp*sr-sy*cr, cy*sp*cr+sy*sr, xyz[0]],
                     [sy*cp, sy*sp*sr+cy*cr, sy*sp*cr-cy*sr, xyz[1]],
                     [-sp, cp*sr, cp*cr, xyz[2]], [0., 0., 0., 1.]])


def assemble():
    rig = json.loads((SOURCE / 'rig.json').read_text(encoding='utf-8'))
    data = (SOURCE / 'parts.bin').read_bytes()
    joints = {j['child']: j for j in rig['joints']}
    frames = {'base_link': np.eye(4)}

    def frame(name):
        if name not in frames:
            joint = joints[name]
            # Zero angle also zeros all mimic joints in this rig.
            if joint.get('mimic') and joint['mimic'][2]:
                raise ValueError('Nonzero mimic offset in ' + name)
            frames[name] = frame(joint['parent']) @ transform(*joint['origin'])
        return frames[name]

    groups = {key: [] for key in COLORS}
    for name, visual in rig['links'].items():
        if not visual:  # The two tool centre frames have no visual geometry.
            continue
        file, xyz, rpy = visual
        offset, n, count = rig['meshes'][file]
        vertices = np.frombuffer(data, '<f4', 3*n, offset).reshape(n, 3)
        indices = np.frombuffer(data, '<u4', 3*count, offset + n*12).reshape(count, 3)
        pose = frame(name) @ transform(xyz, rpy)
        vertices = (vertices @ pose[:3, :3].T + pose[:3, 3]).astype('<f4')
        category = ('hull' if name == 'base_link' else 'jaws' if 'jaw' in name
                    else 'grippers' if 'gripper' in name else 'arms')
        groups[category].append(vertices[indices])
    return groups


def write_stl(path, chunks):
    triangles = np.concatenate(chunks)
    a, b, c = triangles.transpose(1, 0, 2)
    normals = np.cross(b-a, c-a)
    lengths = np.linalg.norm(normals, axis=1)
    keep = lengths > 1e-14
    records = np.zeros(int(keep.sum()), dtype=FACET)
    records['points'] = triangles[keep]
    records['normal'] = normals[keep] / lengths[keep, None]
    if not len(records) or not np.isfinite(records['normal']).all():
        raise ValueError('Invalid facets in ' + path.name)
    with path.open('wb') as out:
        out.write(struct.pack('<80sI', b'UVDMS / Agn4869 / CC BY-NC 4.0 / zero-pose derivative',
                              len(records)))
        records.tofile(out)


def add_uvdms(path):
    path = Path(path)
    tree = ET.parse(path, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))
    world = tree.find('world')
    if world is None:
        raise ValueError('Expected an SDF containing a world')
    assets = path.parent / 'assets'
    assets.mkdir(exist_ok=True)
    for previous in world.findall("model[@name='uvdms']"):
        world.remove(previous)
    model = ET.SubElement(world, 'model', name='uvdms')
    ET.SubElement(model, 'static').text = 'true'
    ET.SubElement(model, 'pose').text = '-76 -84 -6 0 0 0'
    link = ET.SubElement(model, 'link', name='base_link')
    for key, chunks in assemble().items():
        mesh_path = assets / ('uvdms_' + key + '.stl')
        write_stl(mesh_path, chunks)
        visual = ET.SubElement(link, 'visual', name=key)
        # Bits 0/1 are renderer-reserved. Bit 2 is the ASV LiDAR target mask.
        ET.SubElement(visual, 'visibility_flags').text = str(0x0FFFFFFF & ~(1 << 2))
        mesh = ET.SubElement(ET.SubElement(visual, 'geometry'), 'mesh')
        ET.SubElement(mesh, 'uri').text = 'assets/' + mesh_path.name
        material = ET.SubElement(visual, 'material')
        for channel in ('ambient', 'diffuse'):
            ET.SubElement(material, channel).text = COLORS[key]
        ET.SubElement(material, 'double_sided').text = 'true'
    ET.indent(tree)
    tree.write(path, encoding='utf-8', xml_declaration=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('world', type=Path)
    path = parser.parse_args().world
    add_uvdms(path)
    import os
    if os.environ.get('MARINE_KEY'):
        from ship_scene import prepare
        prepare(path)
