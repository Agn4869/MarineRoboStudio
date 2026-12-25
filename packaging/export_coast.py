"""Rebuild coastal scenery with Blender 4.5 (bpy). Metres, ENU +Z up.

Use --scans <directory> for the CC0 1K glTF packages described in
web/coast/SOURCES.txt. Pass --rocks-only to keep the station unchanged and
--blend path.blend to save an editable, packed master with the source scans.
"""
import argparse
import json
import math
import random
from math import sin, cos, pi
from pathlib import Path
import struct
import sys

import bpy
import bmesh
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
parser = argparse.ArgumentParser()
parser.add_argument('--blend', type=Path)
parser.add_argument('--out', type=Path, default=Path(__file__).parent / 'web' / 'coast')
parser.add_argument('--scans', type=Path, required=True, help='Folder of extracted Poly Haven 1K glTF packages')
parser.add_argument('--rocks-only', action='store_true')
args = parser.parse_args(argv)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(175)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
steel, slate, iron, ivory, cedar = 0x839295, 0x354951, 0x172c32, 0xdedfd0, 0x975e37
dark, red, brass = 0x101b21, 0xb24226, 0xc79648


def linear(hexcode):
    return tuple(((hexcode >> bit & 255) / 255) ** 2.2 for bit in (16, 8, 0))


class Assembly:
    """One material per batch. Chamfer exposed arrises before joining."""
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.tint = self.bm.verts.layers.float_color.new('Tint')

    def piece(self, pts, faces, color, bevel=0, tone=1):
        vs = [self.bm.verts.new(p) for p in pts]
        for f in faces:
            self.bm.faces.new([vs[i] for i in f])
        for v in vs:
            v[self.tint] = (*[c*tone for c in linear(color)], 1.)
        if bevel:
            edges = {edge for v in vs for edge in v.link_edges}
            bmesh.ops.bevel(self.bm, geom=list(edges), offset=bevel, segments=1,
                            affect='EDGES', clamp_overlap=True)

    def box(self, p, size, color, bevel=0, rot=(0,0,0), tone=1):
        m = Euler(rot).to_matrix()
        a, b, c = [t*.5 for t in size]
        vs = [Vector(p)+m@Vector((i*a,j*b,k*c)) for k in (-1,1)
              for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.piece(vs, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),
                        (2,3,7,6),(3,0,4,7)], color, bevel, tone)

    def pipe(self, a, b, r, color, n=10):
        d = Vector(b)-Vector(a)
        m = d.to_track_quat('Z','Y').to_matrix()
        vs = [Vector(p)+m@Vector((r*cos(2*pi*j/n),r*sin(2*pi*j/n),0))
              for p in (a,b) for j in range(n)]
        faces = [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
        self.piece(vs, faces+[tuple(reversed(range(n))),tuple(range(n,2*n))],color)

    def finish(self):
        bm = self.bm
        bm.normal_update()
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        me.update()
        ob = bpy.data.objects.new(self.name,me)
        scene.collection.objects.link(ob)
        mat = bpy.data.materials.new(self.name)
        mat.use_nodes = True
        attr = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Tint'
        shader = mat.node_tree.nodes.get('Principled BSDF')
        mat.node_tree.links.new(attr.outputs['Color'], shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value = .32 if 'Glass' in self.name else .68
        me.materials.append(mat)
        return ob


def station():
    shell = Assembly('PierCladding')
    trim = Assembly('PierJoinery')
    pane = Assembly('PierGlass')
    detail = Assembly('PierHardware')
    # Base and corner returns follow the actual door jambs in offshore.js.
    shell.box((0,0,2.002),(5.66,6.96,.36),0x828980,.018)
    shell.box((0,0,3.936),(5.418,6.738,3.56),0x203839)
    for s in (-1,1):
        for end in (-1,1):
            trim.box((s*2.745,end*3.40,3.922),(.143,.167,3.73),ivory,.012)
        for z in (2.26,5.61):
            trim.box((s*2.74,0,z),(.135,6.86,.145),ivory)
            trim.box((0,s*3.406,z),(5.48,.123,.145),ivory)
        # Lapped fibre-cement boards with a vertical rebate and a slight
        # board-to-board variation, cut to the actual gable profile.
        for side, count, half, span in [(False,31,3.404,5.38),(True,39,2.741,6.68)]:
            for j in range(count):
                width = span/count
                a = (j+.5)*width-span/2
                top = 5.656 if side else 6.70-.356*abs(a)
                centre = (top+2.301)/2
                pos = (s*half,a,centre) if side else (a,s*half,centre)
                size = (.075,width-.007,top-2.301) if side else (width-.007,.080,top-2.301)
                shell.box(pos,size,0x40736e,tone=rng.uniform(.83,1.12))
                if side:
                    shell.box((s*(half+.041),a-width*.5,centre),(.028,.028,size[2]),0x537d75)
                else:
                    shell.box((a-width*.5,s*(half+.042),centre),(.029,.026,size[2]),0x4c6d64)
        angle = s*.344
        trim.box((s*1.53,0,6.193),(3.30,7.46,.127),slate,.014,(0,angle,0))
        for j in range(22):
            y = -3.68+j*.35
            trim.box((s*1.532,y,6.265),(3.28,.027,.046),0x53666b,rot=(0,angle,0))
        for end in (-1,1):
            trim.box((s*1.532,end*3.728,6.191),(3.304,.099,.207),ivory,.012,(0,angle,0))
            trim.box((s*1.532,end*3.782,6.281),(3.318,.032,.057),steel,rot=(0,angle,0))
        for j in range(13):
            y = -3.52+j*.586
            detail.box((s*2.89,y,5.62),(.492,.094,.15),cedar,.009,(0,angle,0))
        trim.box((s*3.055,0,5.583),(.073,7.49,.165),ivory)
        trim.pipe((s*3.109,-3.68,5.536),(s*3.109,3.68,5.536),.078,steel,12)
        # Routed downpipe with strap brackets, end shoe and couplings.
        x = s*2.917
        path = [(s*3.105,-3.18,5.545),(s*3.105,-3.18,5.387),
                (x,-3.18,5.172),(x,-3.18,2.024),(s*3.079,-3.18,1.913)]
        for a,b in zip(path,path[1:]):
            trim.pipe(a,b,.051,steel)
        for z in (2.34,3.54,4.74,5.135):
            detail.pipe((x,-3.18,z-.022),(x,-3.18,z+.022),.064,iron)
            detail.box((s*2.82,-3.18,z),(.184,.046,.032),steel)
    trim.box((0,0,6.793),(.215,7.61,.082),steel,.022)
    # Timber-lined reveals. Fore and west access fittings stay interactive.
    def window(u,side,width):
        def pos(x,d,z):
            return (2.792+d,u+x,z) if side else (u+x,-3.456-d,z)
        def panel(obj,x,d,z,w,t,h,c,bevel=0):
            obj.box(pos(x,d,z),(t,w,h) if side else (w,t,h),c,bevel)
        panel(trim,0,.01,4.03,width+.24,.131,1.63,cedar,.011)
        panel(trim,0,.077,4.03,width+.11,.048,1.49,iron)
        for s in (-1,1):
            panel(trim,s*(width/2+.054),.118,4.03,.088,.155,1.54,ivory,.009)
            panel(trim,0,.122,4.03+.723*s,width+.175,.152,.078,ivory,.008)
        panel(trim,0,.161,3.232,width+.317,.368,.102,steel,.009)
        panel(trim,0,.191,4.872,width+.396,.481,.07,slate,.01)
        panel(detail,0,.44,4.851,width+.396,.037,.091,steel)
        for s in (-1,1):
            x=s*(width/2+.065)
            detail.pipe(pos(x,.111,4.46),pos(x,.394,4.846),.022,iron)
        for i in range(3):
            x = (i-1)*(width/3)
            for z,h in ((3.824,.914),(4.514,.363)):
                panel(pane,x,.107,z,width/3-.042,.028,h,0x214052)
            if i!=1:
                panel(trim,x*.5,.146,4.03,.047,.061,1.38,ivory)
            panel(detail,x,.137,3.426,.105,.025,.033,steel)
        panel(trim,0,.145,4.308,width,.077,.054,ivory)
    for x in (-1.235,1.235):
        window(x,False,1.764)
    for y in (-1.88,.03,1.94):
        window(y,True,1.436)
    # Ventilated loft, rain louvres and gable flashing on the seaward side.
    trim.box((0,-3.491,5.99),(1.04,.122,.527),ivory,.02)
    trim.box((0,-3.558,5.99),(.913,.043,.428),iron)
    for i in range(6):
        detail.box((0,-3.609,5.806+i*.068),(.908,.119,.029),steel,rot=(.34,0,0))
    for x in (-2.26,-.74,.74,2.26):
        detail.box((x,-3.469,2.757),(.493,.09,.312),0x263639)
        for i in range(4):
            detail.box((x,-3.525,2.638+i*.072),(.462,.045,.026),steel)
    # Cable run and a cut-off box beneath the east sill.
    trim.pipe((2.85,-3.365,2.599),(2.85,3.355,2.599),.026,steel)
    for y in (-2.74,-1.03,.94,2.775):
        detail.box((2.832,y,2.599),(.123,.07,.122),iron)
    trim.box((2.903,1.13,2.749),(.237,.453,.659),0x9aacae,.027)
    detail.box((3.033,1.13,2.825),(.038,.269,.148),dark)
    detail.pipe((3.058,1.13,2.653),(3.107,1.13,2.653),.071,red)
    return [batch.finish() for batch in (shell,trim,pane,detail)]

def keeper():
    # Tevy house local coordinates, before the 0.57 station scale.
    kit = Assembly('KeeperTimber')
    paint = 0x30504b
    for x in (1.409,5.889):
        for side in (-1,1):
            u = x+side*.866
            kit.box((u,-2.678,3.238),(.466,.094,1.419),paint,.016)
            kit.box((u,-2.729,3.238),(.382,.024,1.201),dark)
            for j in range(12):
                kit.box((u,-2.753,2.708+.096*j),(.37,.064,.062),0x44605a,
                        rot=(.34,0,0),tone=rng.uniform(.81,1.13))
            for z in (2.705,3.745):
                kit.box((u+side*.129,-2.783,z),(.231,.025,.049),iron)
            kit.box((x+side*.555,-2.701,3.244),(.076,.118,1.452),ivory,.008)
        kit.box((x,-2.741,2.53),(1.347,.279,.081),0xacaa97,.016)
        kit.box((x,-2.73,3.982),(1.307,.284,.081),ivory,.01)
    # Stone threshold and a small zinc-clad canopy above the keeper's entrance.
    for s in (-1,1):
        x = 3.7+s*.635
        kit.box((x,-2.711,3.084),(.094,.152,2.052),paint,.009)
        kit.pipe((x,-2.711,3.721),(x,-3.121,4.061),.037,cedar)
    kit.box((3.7,-2.926,4.102),(1.651,.743,.077),slate,.012,(.132,0,0))
    kit.box((3.7,-3.302,4.053),(1.711,.059,.089),ivory)
    for i in range(11):
        kit.box((1.464+i*.615,-2.936,4.211),(.099,.637,.104),0x76673e,rot=(.144,0,0))
    for x in (1.908,6.484):
        kit.box((x,-2.74,2.159),(.374,.072,.189),iron,.009)
        for j in range(4):
            kit.box((x,-2.801,2.091+j*.043),(.342,.039,.024),steel)
    return kit.finish()


# The glTF packages must include the matching .bin and textures/ directory.
# Download the 1K glTF versions from Poly Haven (CC0), see coast/SOURCES.txt.
SCANS = ('namaqualand_cliff_02', 'namaqualand_boulder_02')


def crag(i):
    """Shape the scanned face to sit in the bank, keeping its actual UV islands."""
    name = SCANS[i % 2]
    bpy.ops.import_scene.gltf(filepath=str((args.scans/name/(name+'.gltf')).resolve()),
                             merge_vertices=True, import_pack_images=bool(args.blend))
    ob = bpy.context.object
    ob.name = 'Headland'+str(i)
    me = ob.data
    me.name = ob.name
    if me.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.0001)
    for v in bm.verts:
        x, y, z = v.co
        if i == 1:
            # Boulders at the base of the cliff, with the lowest edge buried.
            v.co = ((x-.09)*3.36, 1.08+3.42*y, 4.14*z+.14)
        else:
            u = (x-.44)*.435
            # Wrap the ends inland around the curved bank. Roll the scanned
            # upper lip back into the turf so it has no exposed cut edge.
            t = max(0., y-1.74)
            back = .43 + y*.67 + .077*u*u + .38*t
            h = .703*z + .17 - .24*t*t
            # Turn the cropped flanks into the hillside; at each end the
            # bottom boundary of the raw survey is several metres off grade.
            end = max(0.,abs(u)-1.78)
            h -= .382*end*end
            back += .17*end*end
            u -= math.copysign(.118*end*end, u)
            if i == 2:
                v.co = (-u, back+.23*sin(u*1.2)+.27, h*(.85-.047*u))
            else:
                v.co = (u, back, h)
    if i == 2:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()
    return ob


def shore_lod(ob, budget):
    result = lod(ob, min(1., budget / len(ob.data.polygons)))
    result.name = ob.name+'Near'
    mesh = result.data
    tint = mesh.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT')
    for v in mesh.vertices:
        # Subtle warm granite above the tide, cooler and darker inside joints.
        light = .80+.17*max(0.,v.normal.z)
        hue = (.61,.83,.97) if ob.name=='Headland1' else (.87,.95,1.)
        tint.data[v.index].color = (*(c*light for c in hue),1.)
    occlude([result])
    return result


def occlude(objects):
    # Short rays only. Distant and directional shadows remain live in Three.js.
    verts,faces = [],[]
    for ob in objects:
        start = len(verts)
        verts.extend(v.co.copy() for v in ob.data.vertices)
        faces.extend([start+i for i in f.vertices] for f in ob.data.polygons)
    tree = BVHTree.FromPolygons(verts,faces)
    dirs = []
    for j in range(10):
        z = (j+.5)/10
        r = math.sqrt(1-z*z)
        dirs.append(Vector((cos(j*2.4)*r,sin(j*2.4)*r,z)))
    for ob in objects:
        mesh = ob.data
        tint = mesh.color_attributes['Tint'].data
        for v in mesh.vertices:
            n = v.normal
            q = n.to_track_quat('Z','Y')
            start = v.co+.013*n
            total = 0
            for vec in dirs:
                d = tree.ray_cast(start,q@vec,.768)[3]
                if d is not None:
                    total += 1.-d/.768
            shade = max(.22,1.-total*.088)
            tint[v.index].color = (*[c*shade for c in tint[v.index].color[:3]],1.)


def lod(ob,ratio):
    copy = ob.copy()
    copy.name = ob.name+'Far'
    scene.collection.objects.link(copy)
    mod = copy.modifiers.new('Simplify distant ledges','DECIMATE')
    mod.ratio = ratio
    bpy.context.view_layer.update()
    copy.data = bpy.data.meshes.new_from_object(copy.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    copy.modifiers.clear()
    copy.hide_render = True
    copy.hide_set(True)
    return copy

def glb(objects, target):
    # Interchange layout: Y up, standard glTF, no extension or decoder.
    # Share indexed corners, 8-bit linear AO/tint, uint16 triangle elements.
    doc = dict(extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],asset=dict(version='2.0',generator='MarineRoboStudio / Blender '+bpy.app.version_string),
               scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[])
    binary = bytearray()

    def attr(values, fmt, component, kind, **extra):
        start = len(binary)
        st = struct.Struct('<'+fmt)
        for row in values:
            binary.extend(st.pack(*row))
        view = dict(buffer=0,byteOffset=start,byteLength=len(binary)-start)
        if fmt in ('3bx','3h2x'):
            view['byteStride'] = st.size
        doc['bufferViews'].append(view)
        binary.extend(bytes(-len(binary)%4))
        count = len(values)*3 if kind=='SCALAR' else len(values)
        doc['accessors'].append(dict(bufferView=len(doc['bufferViews'])-1, count=count,
                                     type=kind,componentType=component,**extra))
        return len(doc['accessors'])-1

    for obj in objects:
        rock = obj.name.startswith('Headland')
        obj.data.calc_loop_triangles()
        colors = obj.data.color_attributes['Tint'].data
        xyz, normal, rgb, uv, faces, cache = [],[],[],[],[],{}
        for face in obj.data.loop_triangles:
            indices = []
            for i, loop in zip(face.vertices, face.loops):
                vertex = obj.data.vertices[i]
                n = vertex.normal if rock else face.normal
                # Three's external TextureLoader flips the source vertically.
                # Split UV seams even where the two faces share a normal.
                coord = tuple(obj.data.uv_layers.active.data[loop].uv) if rock else ()
                key = (i, *coord, *(round(c,3) for c in n))
                if key not in cache:
                    cache[key] = len(xyz)
                    x,y,z = vertex.co
                    xyz.append((x,z,-y))
                    normal.append((n.x,n.z,-n.y))
                    rgb.append(tuple(round(255*max(.0,min(a,1))) for a in colors[i].color))
                    if rock:
                        uv.append(coord)
                    else:
                        uv.append(((x+y)*.54,z*.54))
                indices.append(cache[key])
            faces.append(indices)
        assert len(xyz)<65536
        # The shore walker reads float positions from the rock buffer directly.
        # Joinery instead uses signed millimetres and packed unit normals.
        if not rock:
            xyz = [tuple(round(x*1000) for x in p) for p in xyz]
            normal = [tuple(round(x*127) for x in p) for p in normal]
        fields = dict(POSITION=attr(xyz,'3f' if rock else '3h2x',5126 if rock else 5122,
                                    'VEC3',min=list(map(min,zip(*xyz))),max=list(map(max,zip(*xyz)))),
                      NORMAL=attr(normal,'3f' if rock else '3bx',5126 if rock else 5120,
                                  'VEC3',normalized=not rock),
                      COLOR_0=attr(rgb,'4B',5121,'VEC4',normalized=True))
        if rock or obj.name=='PierCladding':
            fields['TEXCOORD_0']=attr(uv,'2f',5126,'VEC2')
        doc['scenes'][0]['nodes'].append(len(doc['nodes']))
        doc['nodes'].append(dict(mesh=len(doc['meshes']),name=obj.name,scale=[1 if rock else .001]*3))
        doc['meshes'].append(dict(primitives=[dict(attributes=fields,indices=attr(faces,'3H',5123,'SCALAR'))]))
        print(obj.name,len(xyz),'vertices',len(faces),'triangles')
    doc['buffers'] = [dict(byteLength=len(binary))]
    js = json.dumps(doc,separators=(',',':')).encode()
    js += b' '*(-len(js)%4)
    target.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(js)+len(binary),len(js),b'JSON')+
                       js+struct.pack('<I4s',len(binary),b'BIN\x00')+binary)
    print(target.name,target.stat().st_size)


if not args.rocks_only:
    pier = station()
    cottage = keeper()
    occlude(pier)
    occlude([cottage])
    glb(pier+[cottage],args.out/'station-trim.glb')

ledges = [crag(i) for i in range(3)]
near = [shore_lod(ob,budget) for ob,budget in zip(ledges,(6800,4100,4900))]
far = [lod(ob,.22) for ob in near]
glb(near+far,args.out/'shore-ledges.glb')
if args.blend:
    if not args.rocks_only:
        cottage.location.x = 8
    for index,ob in enumerate(ledges):
        ob.location = (index*10,10,0)
        near[index].location = far[index].location = ob.location
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)
