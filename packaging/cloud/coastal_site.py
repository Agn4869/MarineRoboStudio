"""Build the public wave lab alongside the original Lite / managed station."""
from pathlib import Path
import gzip
import json
import shutil
import struct
import sys
import zlib

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / 'web'
GAZEBO = HERE.parents[1] / 'gazebo' / 'asv'
sys.path.insert(0, str(GAZEBO))
from asv_assets import stage_asv_assets


def text(file):
    return file.read_text(encoding='utf8')


def put(file, content):
    file.write_text(content, encoding='utf8', newline='\n')


def pack_usv_mesh(path):
    """Cache the exact parseOBJ face order, with local position/normal pairs.

    USV1 is a padded JSON directory followed by one block per material.
    Each block holds float32 xyz/nxyz pairs and uint16 triangle indices.
    The original OBJ and MTL remain usable if a future model is incompatible.
    """
    xyz, normals, groups = [], [], {}
    triple = struct.Struct('<3f').pack
    index = struct.Struct('<H').pack
    material = 'default'
    with path.open(encoding='utf8') as obj:
        for raw in obj:
            row = raw.split()
            if not row:
                continue
            if row[0] in ('v', 'vn'):
                target = xyz if row[0] == 'v' else normals
                target.append(triple(float(row[1]), float(row[2]), float(row[3])))
            elif row[0] == 'usemtl':
                material = row[1]
            elif row[0] == 'f':
                if len(row) != 4:
                    raise ValueError('Expected triangulated 175USV geometry')
                if material not in groups:
                    groups[material] = ({}, bytearray(), bytearray())
                lookup, points, faces = groups[material]
                for ref in row[1:]:
                    v, _, n = ref.split('/')
                    key = (v, n)
                    if key not in lookup:
                        if int(v) <= 0 or int(n) <= 0 or len(lookup) >= 65536:
                            raise ValueError('Unsupported 175USV face index')
                        lookup[key] = index(len(lookup))
                        points.extend(xyz[int(v) - 1])
                        points.extend(normals[int(n) - 1])
                    faces.extend(lookup[key])
    if not groups:
        raise ValueError('Empty 175USV geometry')
    directory, payload = [], bytearray()
    for name, (lookup, points, faces) in groups.items():
        directory.append([name, len(lookup), len(faces)//2])
        payload.extend(points)
        payload.extend(faces)
        payload.extend(bytes(-len(faces) % 4))
    info = json.dumps(directory, separators=(',', ':')).encode('ascii')
    info += b' ' * (-len(info) % 4)
    return struct.pack('<4sI', b'USV1', len(info)) + info + payload


def build_coastal_site(out):
    # Keep the console on the same origin: existing scene storage, planner and
    # the managed iframe bridge must remain available without copying accounts.
    station = text(out / 'index.html')
    if 'id="consoleLink"' not in station:
        raise ValueError('Build the Lite control station before the coastal site')
    station = station.replace(
        '<a id="consoleLink"',
        '<a href="/" id="waveLink" style="color:#1467c5;text-decoration:none">三维试航</a><a id="consoleLink"'
    )
    # Keep the original clients available only for the managed bridge and the
    # dedicated scene editor. Plain station bookmarks should open the new viewer.
    station = station.replace('<head>', """<head><script>
      if (!new URLSearchParams(location.search).has('lab') && location.hash !== '#edit') {
        location.replace('/' + location.search + location.hash);
      }
    </script>""")
    put(out / 'station.html', station)
    admin = out / 'admin' / 'app.js'
    put(admin, text(admin).replace("'/?lab=1#'", "'/station.html?lab=1#'"))

    for name in ('three.min.js', 'THREE-LICENSE.txt', 'wave_dynamics.js', 'sensor_suite.js'):
        shutil.copy2(WEB / name, out / name)
    for name in ('locations.html', 'reef.html'):
        shutil.copy2(WEB / name, out / name)
    shutil.copytree(WEB / 'coast', out / 'coast', dirs_exist_ok=True)
    for name in ('chart.js', 'chart.css'):
        shutil.copy2(HERE / name, out / 'coast' / name)
    put(out / 'marine_env.js', text(WEB / 'marine_env.js').replace('../../gazebo/asv/scans/', 'scans/'))

    scans = out / 'scans'
    scans.mkdir(exist_ok=True)
    for model in ('coast_sand_01', 'coast_sand_rocks_02', 'sparse_grass'):
        for suffix in ('Diffuse.jpg', 'nor_gl.jpg'):
            shutil.copy2(GAZEBO / 'scans' / (model + '_' + suffix), scans)
    shutil.copy2(GAZEBO / 'scans' / 'SOURCES.txt', scans)
    fleet = out / 'fleet'
    stage_asv_assets(fleet)
    for model in ('ship', 'survey', 'bluerov2', 'newton', 'jaw', 'x500', 'prop0', 'prop2'):
        source = HERE / 'vehicles' if model in ('survey', 'bluerov2', 'newton', 'jaw', 'x500', 'prop0', 'prop2') else GAZEBO / 'fleet/assets'
        for suffix in ('.obj', '.mtl'):
            shutil.copy2(source / (model + suffix), fleet)
    cache_url = ''
    try:
        packed = pack_usv_mesh(fleet / 'asv_175_hull.obj')
    except (ValueError, IndexError, OverflowError) as error:
        print('175USV will use the original OBJ:', error)
    else:
        mesh = fleet / 'asv_175_hull.mesh'
        mesh.write_bytes(packed)
        cache_url = f'fleet/{mesh.name}?v={zlib.crc32(packed):08x}'
    for file in [*fleet.glob('*.obj'), *fleet.glob('*.mesh'), *(out / 'coast').glob('*.mesh')]:
        file.with_name(file.name + '.gz').write_bytes(gzip.compress(file.read_bytes(), compresslevel=6, mtime=0))

    # The two streaming encodes and their posters are release assets, kept out of Git.
    film = out / 'film'
    film.mkdir(exist_ok=True)
    player = text(HERE / 'film.html')
    if not all((film / (name + '-v5.' + ext)).is_file()
               for name in ('portrait', 'landscape') for ext in ('mp4', 'jpg')):
        # A source-only build can stream the released films without vendoring video.
        player = player.replace("const base=name+", "const base='https://fmu.agncode.top/film/'+name+")
    put(film / 'index.html', player)

    page = text(WEB / 'wave_demo.html')
    page = page.replace('data-usv-mesh=""', f'data-usv-mesh="{cache_url}"')
    page = page.replace('../../gazebo/asv/fleet/assets/', 'fleet/').replace('../../packaging/cloud/vehicles/', 'fleet/')
    page = page.replace('../../gazebo/asv/web/uvdms/', 'uvdms/')
    page = page.replace('<head>', '''<head>
    <script>
      // Only explicit managed sessions need the legacy bridge.
      const entry = new URL(location.href);
      const shortcuts = {asv:'usv175',sub:'submarine',sail:'sailboat',blue:'bluerov2',work:'newton',drone:'x500',uvdms:'uvdms'};
      const old = entry.hash.slice(1);
      if (entry.searchParams.has('lab')) location.replace('/station.html'+entry.search+entry.hash);
      else if (!entry.search && !old) {
        // The bare homepage starts on foot. Preserve scene links and legacy bookmarks.
        entry.searchParams.set('scene','harbor');
        history.replaceState(null,'',entry);
      }
      else if (old === 'free' || old === 'nav') {
        entry.searchParams.set('view',old === 'free' ? 'explore' : 'chart');
        entry.hash='';
        history.replaceState(null,'',entry);
      }
      else if (Object.hasOwn(shortcuts,old)) {
        entry.searchParams.set('vessel',shortcuts[old]);
        entry.hash='';
        history.replaceState(null,'',entry);
      }
    </script>''')
    page = page.replace('</head>', '  <link rel="stylesheet" href="coast/chart.css" />\n  </head>')
    page = page.replace('<script src="three.min.js">', text(HERE / 'chart.html') + '''
    <script src="operator_map.js"></script>
    <script src="lite.js"></script>
    <script src="coast/chart.js"></script>
    <script src="three.min.js">''')
    if '../' in page or 'id="chartShell"' not in page:
        raise ValueError('Invalid wave entrypoint or missing chart')
    put(out / 'index.html', page)
    put(out / 'scene/wave_demo.html', """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>MarineRoboStudio</title><a href="/">进入三维试航</a>
<script>location.replace('/' + location.search + location.hash)</script></html>""")
