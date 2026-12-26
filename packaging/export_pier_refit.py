"""Rebuild Pier 02 in Blender 4.5 with bpy, NumPy and Pillow.
Run python packaging/export_pier_refit.py --blend Pier-02.blend
The GLB contains two modular deck lengths and the west facade equipment.
The editable master includes all seven installed fingers and station envelope.
"""
import argparse
from math import sin, cos, sqrt, pi, tau
from pathlib import Path
from random import Random
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
import bpy
import numpy as np
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont

coast = Path(__file__).parent / 'web' / 'coast'
parser = argparse.ArgumentParser()
parser.add_argument('--out', type=Path, default=coast / 'pier-refit.glb')
parser.add_argument('--blend', type=Path)
parser.add_argument('--preview', type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
rng = Random(20)
uv_labels = {}


def make_plates():
    """One small atlas for the service cover, safety plates and shore sockets."""
    im = Image.new('RGB', (1024, 512), '#f4f3ed')
    p = ImageDraw.Draw(im)
    blue, black, pale, white = '#0f4864', '#202729', '#dfded5', '#ffffff'
    def caption(x, y, text, size, color, bold=False):
        for face in (('arialbd.ttf','DejaVuSans-Bold.ttf') if bold else ('arial.ttf','DejaVuSans.ttf')):
            try:
                font = ImageFont.truetype(face, size)
                break
            except OSError:
                font = ImageFont.load_default(size)
        p.text((x,y), text, fill=color, font=font, anchor='lm')

    def region(name,x,y,w,h):
        uv_labels[name] = [(u/1024,1-v/512) for u,v in [(x,y+h),(x+w,y+h),(x+w,y),(x,y)]]

    region('badge',2,2,507,122)
    p.rectangle((0,0,511,127),fill=blue)
    for i in range(3):
        p.polygon([(22,74+i*14),(62,31+i*14),(98,49+i*14),(60,46+i*14)], fill='#7fd2d1')
    caption(124,67,'NORD AIR',68,white,True)
    region('series',2,132,508,56)
    caption(58,160,'D C    I N V E R T E R',35,black,True)
    region('spec',2,194,508,315)
    p.rectangle((0,192,511,511),fill=pale)
    p.rectangle((8,200,500,501),outline=black,width=3)
    caption(19,226,'HEAT PUMP   /   OUTDOOR UNIT',26,black,True)
    for i,t in enumerate(['MODEL   NA-35H           220-240 V ~  50 Hz',
                          'COOLING      3.50 kW       6.2 A        IPX4',
                          'REFRIGERANT    R32       0.86 kg',
                          'NET MASS     33.0 kg        CLASS I']):
        y = 246+i*41
        p.line((8,y,500,y),fill=black,width=2)
        caption(22,y+21,t,19,black)
    for x in range(26,273,5):
        p.line((x,417,x,466),fill=black,width=rng.randint(1,5))
    caption(44,483,'P 0 2   6 1 9 4 7 3 0 6',16,black)
    caption(333,451,'CE',59,black,True)
    region('warn',518,6,500,203)
    p.rectangle((512,0,1023,215),fill='#efb43a')
    p.polygon([(623,20),(713,186),(535,186)],fill=black)
    p.polygon([(623,42),(696,176),(552,176)],fill='#efb43a')
    p.polygon([(619,77),(644,77),(623,113),(644,108),(608,160),(620,125),(604,128)],fill=black)
    caption(740,63,'CAUTION',54,black,True)
    caption(740,126,'ISOLATE BEFORE',26,black,True)
    caption(740,163,'SERVICING',26,black,True)
    region('power',518,222,500,158)
    p.rectangle((512,216,1023,385),fill='#193942')
    caption(552,267,'SHORE POWER',53,white,True)
    caption(558,339,'230 V     /     16 A     /     IP67',29,'#8acac4',True)
    region('pump',518,392,500,113)
    caption(538,450,'R32',68,black,True)
    caption(701,432,'REFRIGERANT',29,black,True)
    caption(701,473,'HIGH PRESSURE',27,black)
    with TemporaryDirectory() as tmp:
        path = str(Path(tmp)/'Pier02-Plates.png')
        im.save(path)
        image = bpy.data.images.load(path)
        image.pack()
    return image


def finish(name, roughness, metal=0, image=None, glow=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    shader = tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if image:
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])
    else:
        c = tree.nodes.new('ShaderNodeVertexColor')
        c.layer_name = 'Tint'
        tree.links.new(c.outputs['Color'], shader.inputs['Base Color'])
    if glow:
        shader.inputs['Emission Color'].default_value = (*glow, 1)
        shader.inputs['Emission Strength'].default_value = 1.
    return mat


shell = finish('Powdercoat', .45, .06)
anodised = finish('Anodised', .36, .28)
chromium = finish('Brushed', .26, .42)
gasket = finish('EPDM', .72)
light = finish('Opal', .27, glow=(.78,.55,.28))
plate = finish('EquipmentLabels', .57, image=make_plates())
boards = finish('Iroko', .59)
rubber, graphite, gunmetal = 0x242d30, 0x38464c, 0x495c63
steel, satin, bright = 0x87989d, 0xb2c0bf, 0xd9e0dc
white, teal, navy = 0xe3e3da, 0x147071, 0x1f3a44
copper, brass, black = 0xab633d, 0xc5a066, 0x11171b


def rgb(color):
    def f(s):
        return s/12.92 if s<=.04045 else ((s+.055)/1.055)**2.4
    return tuple(f((color>>i & 255)/255) for i in (16,8,0))


def border(x, y, r, steps=2):
    if not r:
        return [(-x,-y),(x,-y),(x,y),(-x,y)]
    return [(a*(x-r)+r*cos(t), b*(y-r)+r*sin(t))
            for k,(a,b) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
            for i in range(steps+1) for t in [(k+i/steps)*pi/2]]


class Part:
    def __init__(self, name, mat):
        self.name, self.mat = name, mat
        self.points, self.polys, self.smooth = [], [], []
        self.colors, self.uv = [], []

    def mesh(self, points, faces, col, smooth=False, uv=None, tone=1):
        ix = len(self.points)
        self.points.extend(points)
        self.polys.extend(tuple(ix+i for i in face) for face in faces)
        self.smooth.extend(smooth if isinstance(smooth,list) else [smooth]*len(faces))
        self.colors.extend([tuple(c*tone for c in rgb(col))]*len(points))
        self.uv.extend(uv or [(0,0)]*len(points))

    def loft(self, sections, col, rounded=False, closed=False, caps=True, tone=1):
        n, m = len(sections[0]), len(sections)
        faces = []
        for i in range(m if closed else m-1):
            a,b = i*n,(i+1)%m*n
            for j in range(n):
                k = (j+1)%n
                faces.append((a+j,a+k,b+k,b+j))
        smooth = [rounded]*len(faces)
        if caps and not closed:
            faces.extend([tuple(reversed(range(n))),tuple(range((m-1)*n,m*n))])
            smooth.extend([False, False])
        self.mesh([p for row in sections for p in row],faces,col,smooth,tone=tone)

    def box(self, p, size, col, bevel=0, radius=0, rot=(0,0,0), tone=1, steps=2):
        """Rounded footprint with independent top and bottom chamfers."""
        a,b,h = (u*.5 for u in size)
        bevel = min(bevel,a*.8,b*.8,h*.8)
        radius = min(max(radius, bevel*1.15), a*.999,b*.999)
        levels = [(-h+bevel,0),(h-bevel,0)]
        if bevel:
            levels = [(-h,bevel),*levels,(h,bevel)]
        r = Euler(rot).to_matrix()
        self.loft([[Vector(p)+r@Vector((x,y,z)) for x,y in border(a-d,b-d,radius-d,steps)]
                   for z,d in levels],col,tone=tone)

    def lathe(self, p, axis, profile, col, n=16, closed=False, caps=True, smooth=True):
        d = Vector(axis).normalized()
        m = d.to_track_quat('Z','Y').to_matrix()
        self.loft([[Vector(p)+m@Vector((rad*cos(tau*i/n),rad*sin(tau*i/n),z))
                    for i in range(n)] for z,rad in profile],col,smooth,closed,caps)

    def cyl(self, a, b, r, col, n=12, r2=None):
        d = Vector(b)-Vector(a)
        self.lathe(a,d,[(0,r),(d.length,r2 or r)],col,n,smooth=n>7)

    def path(self, pts, radius, col, n=9):
        pts = [Vector(p) for p in pts]
        side = (pts[1]-pts[0]).orthogonal().normalized()
        sections = []
        for i,p in enumerate(pts):
            t = (pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
            up = t.cross(side).normalized()
            side = up.cross(t).normalized()
            sections.append([p+radius*(side*cos(tau*k/n)+up*sin(tau*k/n)) for k in range(n)])
        self.loft(sections,col,True)

    def sticker(self, name, p, w, h):
        x,y,z = p
        self.mesh([(x,y-u*w/2,z+v*h/2) for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]],
                  [(0,1,2,3)],0xffffff,uv=uv_labels[name])

    def build(self, parent):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.polys)
        mesh.polygons.foreach_set('use_smooth', np.array(self.smooth,dtype=bool))
        mesh.update()
        if self.mat != plate:
            t = mesh.color_attributes.new(name='Tint',type='FLOAT_COLOR',domain='POINT')
            rgba = np.ones((len(self.points),4),np.float32)
            rgba[:,:3] = self.colors
            t.data.foreach_set('color',rgba.ravel())
        if self.mat in (plate,boards) or self.mat.get('use_uv'):
            uv = mesh.uv_layers.new()
            coords = np.array(self.uv,np.float32)
            indices = np.empty(len(mesh.loops),np.int32)
            mesh.loops.foreach_get('vertex_index',indices)
            uv.data.foreach_set('uv',coords[indices].ravel())
        mesh.materials.append(self.mat)
        obj = bpy.data.objects.new(self.name,mesh)
        scene.collection.objects.link(obj)
        obj.parent = parent
        return obj


def group(name,parts,location=(0,0,0),occlude=True):
    node = bpy.data.objects.new(name,None)
    scene.collection.objects.link(node)
    node.location = location
    children = [p.build(node) for p in parts]
    if not occlude:
        return node
    # Bake short range ambient occlusion so small feet and rebates stay grounded.
    xyz, faces = [], []
    for part in parts:
        first = len(xyz)
        xyz.extend(part.points)
        faces.extend(tuple(first+i for i in f) for f in part.polys)
    bvh = BVHTree.FromPolygons(xyz,faces)
    for child in children:
        me = child.data
        if me.materials[0] in (light, plate):
            continue
        colors = me.color_attributes['Tint'].data
        for v in me.vertices:
            n = v.normal
            tangent = n.orthogonal().normalized()
            side = n.cross(tangent)
            occlusion = 0
            for j in range(10):
                z = (j+.5)/10
                d = n*z + (tangent*cos(j*2.4)+side*sin(j*2.4))*sqrt(1-z*z)
                dist = bvh.ray_cast(v.co+n*.001,d,.24)[3]
                if dist is not None:
                    occlusion += (1-dist/.24)**2
            shade = max(.28,1-occlusion*.084)
            if child.name == "AC_panels" and abs(v.co.x+.014)<.0002:
                shade = .72+shade*.28
            colors[v.index].color = (*[x*shade for x in colors[v.index].color[:3]],1)
    return node


def condenser():
    # Local origin is the compressor face. Air exits to the west (-X).
    panel = Part('AC_panels',shell)
    metal = Part('AC_chassis',anodised)
    fine = Part('AC_fasteners',chromium)
    grill = Part('AC_guard',anodised)
    labels = Part('AC_plates',plate)
    rotor = Part('AC_impeller',gasket)
    to_west = (-1,0,0)
    unit = (23.464,-45.105,2.822)
    # Formed top lid, folded base, removable service cover and rear screen.
    panel.box((.18,.149,.306),(.397,.974,.035),0xf3f1e8,.005,.024,steps=4)
    metal.box((.179,.149,.284),(.381,.963,.018),0x69716e,.002,.016)
    panel.box((.18,.149,-.302),(.383,.963,.037),0xc2c6c0,.005,.018)
    panel.box((.181,.455,-.004),(.36,.33,.583),0xa9aeab,.008,.013)
    panel.box((-.006,.458,-.004),(.025,.321,.576),0xeceee7,.003,.009)
    metal.box((.332,.006,0),(.05,.649,.58),black)
    # A pierced face and a real return into the bellmouth, not a dark disc.
    outer, inner = [], []
    count = 72
    for j in range(count):
        a = tau*j/count
        u,v = cos(a),sin(a)
        scale = .293/max(abs(u),abs(v))
        outer.append((-.014,scale*u,scale*v))
        inner.append((-.014,.267*u,.267*v))
    panel.loft([inner,outer],white,caps=False)
    panel.lathe((0,0,0),(1,0,0),[(-.014,.269),(-.019,.266),(-.021,.26),
            (-.017,.254),(-.006,.249),(.011,.248)],0xd3d9d5,count,caps=False)
    panel.lathe((0,0,0),(1,0,0),[(.010,.248),(.034,.247),(.131,.249),
            (.148,.261)],0x404a4c,count,caps=False)
    # Return flanges at each edge of the U-bend heat exchanger.
    for x,w in [(.006,.041),(.339,.047)]:
        panel.box((x,-.304,0),(w,.047,.594),white,.005,.009)
    metal.box((.18,-.297,0),(.29,.024,.553),0x18313e)
    for k in range(36):
        x = .032+k*.008
        metal.box((x,-.311,0),(.002,.009,.553),0x54797e)
    for k in range(48):
        metal.box((.301,-.286+k*.012,0),(.017,.003,.56),0x435354)
    for k in range(7):
        z = -.256+k*.085
        metal.cyl((.027,-.324,z),(.318,-.324,z),.004,satin,6)
        metal.cyl((.282,-.281,z),(.282,.279,z),.005,steel,6)
    for x in (.103,.237):
        metal.cyl((x,-.324,-.284),(x,-.324,.284),.004,satin,6)
    # Fan blades have swept tips, a skewed leading edge, a twisted airfoil
    # section, and separate pressure/suction surfaces joined at their edges.
    for blade in range(3):
        sections = []
        for i in range(15):
            u = i/14
            ring = []
            for j in range(22):
                phi = tau*j/22
                v = cos(phi)
                r = .043+.197*u-(.007+.021*v*v)*u**9
                angle = tau*blade/3+.09+.76*u*u+(.54+.17*u)*v
                depth = .077+.032*v*(.56+u*.6)-.014*(1-v*v)+.004*sin(phi)
                ring.append((depth,r*cos(angle),r*sin(angle)))
            sections.append(ring)
        rotor.loft(sections,0x49575c,True)
    rotor.lathe((0,0,0),(1,0,0),[(.015,.037),(.017,.048),(.025,.055),(.101,.06),
                 (.107,.052)],0x30383b,36)
    rotor.cyl((.015,0,0),(.011,0,0),.023,0x566263,20)
    metal.cyl((.097,0,0),(.288,0,0),.061,graphite,24)
    for a in (0,2*pi/3,4*pi/3):
        metal.cyl((.208,0,0),(.208,.34*cos(a),.34*sin(a)),.009,0x68757a)
    # Concentric bent-steel wires fit to a raised four-ear guard.
    for j in range(14):
        r = .034+j*.0164
        x = -.053+.028*(r/.251)**5
        width = .00215 if j<13 else .004
        grill.lathe((x,0,0),(1,0,0),[(width*cos(k*tau/5),r-width*sin(k*tau/5))
                    for k in range(5)],0xb6c1bf,48,closed=True)
    for j in range(12):
        a = (j+.5)*tau/12
        end = [(r*cos(a),r*sin(a)) for r in (.025,.117,.175,.214,.25)]
        grill.path([(-.056+.028*(r/.251)**5,y,z)
                    for (y,z),r in zip(end,(.025,.117,.175,.214,.25))],.0031,0x96a3a3,6)
        if j%3==1:
            y,z = .27*cos(a),.27*sin(a)
            metal.cyl((-.04,*end[-1]),(-.023,y,z),.008,steel)
            panel.cyl((-.013,y,z),(-.03,y,z),.014,bright)
            fine.cyl((-.03,y,z),(-.036,y,z),.007,graphite,6)
    grill.cyl((-.052,0,0),(-.06,0,0),.035,satin,24)
    grill.cyl((-.059,0,0),(-.062,0,0),.028,steel,24)
    # Service panel with pressed slots, access fasteners and data plates.
    labels.sticker('badge',(-.0194,.46,.201),.234,.055)
    labels.sticker('series',(-.0194,.46,.15),.203,.022)
    labels.sticker('spec',(-.0194,.452,-.045),.185,.115)
    labels.sticker('warn',(-.0194,.481,-.146),.126,.051)
    labels.sticker('pump',(-.0194,.484,.069),.115,.026)
    for j in range(3):
        z = -.255+.023*j
        metal.box((-.019,.459,z),(.004,.205,.01),graphite)
        panel.box((-.022,.459,z+.006),(.014,.215,.008),0xd4d9d1,.002,rot=(0,.32,0))
    for y in (-.275,.272,.32,.595):
        for z in (-.261,.259):
            fine.cyl((-.013,y,z),(-.022,y,z),.006,steel,10)
            fine.cyl((-.021,y,z),(-.023,y,z),.003,graphite,6)
    # Wall cleats, angle stock, diagonal gussets, elastomer feet and studs.
    for y in (-.179,.456):
        metal.box((.451,y,-.466),(.022,.066,.411),steel,.003)
        metal.box((.232,y,-.375),(.49,.065,.011),satin,.003)
        metal.box((.232,y-.027,-.393),(.49,.011,.039),steel,.002)
        metal.box((.284,y,-.514),(.402,.029,.028),steel,.002,rot=(0,.661,0))
        metal.box((.477,y,-.463),(.039,.072,.439),graphite,.003)
        for x in (.052,.307):
            metal.box((x,y,-.329),(.136,.066,.015),satin,.003)
            metal.cyl((x,y,-.37),(x,y,-.335),.031,rubber)
            fine.cyl((x-.047,y,-.348),(x-.047,y,-.317),.009,bright,6)
        for z in (-.643,-.301):
            fine.cyl((.441,y,z),(.426,y,z),.012,satin,6)
    # Refrigerant fittings, insulation bends, power whip and drain loop.
    panel.box((.195,.632,.073),(.208,.058,.337),white,.008,.023)
    for j in range(2):
        x,z = .135+j*.103, -.196+j*.092
        metal.cyl((x,.612,z),(x,.705,z),.027,brass,6)
        metal.cyl((x,.669,z),(x,.677,z+.047),.018,brass,6)
        metal.cyl((x,.695,z),(x,.757,z),.013,copper)
        metal.path([(x,.743,z),(x,.826,z),(x+.021,.873,z-.009),(.346,.989,z-.01),
                    (.392,1.039,z),(.392,1.161,z)],.021,0xc8c5b6)
    metal.path([(.108,.654,.029),(.108,.71,-.007),(.123,.736,-.085),(.176,.828,-.24),
                (.237,.912,-.268),(.35,1.009,-.256),(.39,1.16,-.251)],.009,graphite)
    metal.path([(.262,.489,-.312),(.262,.502,-.397),(.317,.547,-.446),
                (.386,.618,-.472),(.394,.732,-.519),(.394,.732,-.855)],.014,satin)
    return group('CondensingUnit',[panel, metal, fine, grill, labels, rotor],unit)


def finger(span, code):
    """Build outwards from the head in a 1.56 m reserved navigation strip."""
    wood = Part(code+'_staves',boards)
    trim = Part(code+'_wale',anodised)
    pad = Part(code+'_rubber',gasket)
    peg = Part(code+'_cleats',chromium)
    fine = Part(code+'_fixings',anodised)
    power = Part(code+'_shore',shell)
    lamps = Part(code+'_lamps',light)
    labels = Part(code+'_labels',plate)
    up = (0,0,1)
    # Narrow transverse timber staves with a 5 mm drainage gap and eased edges.
    # Each stave samples the interior of a board in the existing timber map.
    x0, x1 = .232, span-.055
    num = round((x1-x0)/.151)
    dx = (x1-x0)/num
    grain = [0,56,111,172,229,286,343,401,457,515,573,630,687,743,801,858,916,974,1024]
    pad.box(((x0+x1)*.5,0,.818),(x1-x0+.1,1.031,.279),graphite)
    for i in range(num):
        x = x0+dx*(i+.5)
        w = dx*.5-.0025
        k = rng.randrange(len(grain)-1)
        u0,u1 = (grain[k]+4)/1024,(grain[k+1]-4)/1024
        v = rng.uniform(.28,.72)
        # Sweep a chamfered board section along +Y.
        section = [(-w,.952),(-w,1.001),(-w+.004,1.005),(w-.004,1.005),(w,1.001),(w,.952)]
        vs = [(x+a,b,z) for b in (-.499,.499) for a,z in section]
        uv = [(u0+(u1-u0)*(.5+a/(2*w)),v+b*.49) for b in (-.499,.499) for a,z in section]
        faces = [(j,(j+1)%6,(j+1)%6+6,6+j) for j in range(6)]
        wood.mesh(vs,faces+[(5,4,3,2,1,0),tuple(range(6,12))],
                  rng.choice([0xfff5e8,0xf7f1e7,0xffefdd,0xfff9ed]),uv=uv,tone=rng.uniform(.82,1.0))
        # Flush fasteners, kept as low-poly recessed disks for close-ups.
        for s in (-1,1):
            y = s*.425
            points = [(x+.009*cos(k*tau/7),y+.009*sin(k*tau/7),1.0065) for k in range(7)]
            fine.mesh(points,[tuple(range(7))],0x655443)
    # The side extrusion has two T-slots, a black spline and a narrow toe lip.
    length = span-.225
    mid = .19+length/2
    bays = 6 if span>8 else 3
    for s in (-1,1):
        trim.box((mid,s*.559,.803),(length,.123,.384),steel,.009)
        trim.box((mid,s*.544,1.002),(length,.104,.025),satin,.003)
        trim.box((mid,s*.607,1.012),(length,.034,.032),bright,.005)
        trim.box((mid,s*.548,1.015),(length,.018,.003),gunmetal)
        trim.box((mid,s*.624,.973),(length,.018,.024),bright,.002)
        trim.box((mid,s*.624,.926),(length,.012,.048),gunmetal)
        trim.box((mid,s*.633,.931),(length,.012,.025),rubber)
        trim.box((mid,s*.621,.881),(length,.022,.016),satin)
        # D-section EPDM fenders fixed to individual backing ends. Max y = .771.
        for j in range(bays):
            a = .208+j*(length-.043)/bays
            b = .208+(j+1)*(length-.043)/bays
            section = [(.605,.483),(.659,.483),(.708,.493),(.747,.526),(.766,.579),
                       (.771,.614),(.76,.62),(.76,.636),(.771,.642),(.771,.697),
                       (.76,.703),(.76,.719),(.769,.724),(.746,.784),(.7,.818),(.605,.82)]
            rings = []
            for x,h in [(a,.80),(a+.041,1),(b-.041,1),(b,.80)]:
                rings.append([(x,s*(.605+(y-.605)*h),.651+(z-.651)*h)
                              for y,z in section[::s]])
            pad.loft(rings,0x303538)
            for x in (a+.112,b-.112):
                fine.cyl((x,.619*s,.887),(x,.64*s,.887),.013,bright,6)
            if j>0:
                trim.box((a,s*.557,1.018),(.201,.117,.012),steel,.002,.012)
                for k in (-1,1):
                    fine.cyl((a+k*.07,s*.556,1.024),(a+k*.07,s*.556,1.033),.012,bright,6)
    # Wrap-around mooring nose with rounded corners and a bolt-down capping plate.
    pad.box((.156,0,.695),(.309,1.53,.43),0x30383a,.046,.143,steps=6)
    for z in (.577,.791):
        pad.box((.156,0,z),(.312,1.538,.022),rubber,.006,.148,steps=6)
    trim.box((.201,0,.95),(.214,1.231,.112),steel,.009,.083,steps=5)
    trim.box((.187,0,1.005),(.125,1.199,.014),satin,.003,.056,steps=5)
    trim.box((.199,0,1.012),(.038,1.047,.004),navy,.001,.014)
    for s in (-1,1):
        for y in (.119,.371,.546):
            fine.cyl((.154,s*y,1.01),(.154,s*y,1.019),.012,bright,6)
        # Cast twin-post cleats. The horn has a tapered oval cross-section and
        # swept ends. Feet and studs land on the outer frame, clear of the path.
        for x in ([1.186,4.986,8.79,11.49] if span>8 else [1.146,3.638]):
            y = .502*s
            peg.box((x,y,1.026),(.319,.131,.024),0x839194,.004,.034)
            for d in (-1,1):
                peg.lathe((x+d*.073,y,1.032),up,
                        [(0,.052),(.013,.043),(.026,.033),(.078,.028),(.1,.037)],0xc1c8c5,10)
                for e in (-1,1):
                    fine.cyl((x+d*.128,y+e*.031,1.034),(x+d*.128,y+e*.031,1.046),.011,gunmetal,6)
            sections = []
            for a,r,h in [(-.204,.009,.025),(-.196,.019,.026),(-.173,.024,.022),
                          (-.124,.028,.009),(-.083,.036,0),(0,.029,-.003),(.083,.036,0),
                          (.124,.028,.009),(.173,.024,.022),(.196,.019,.026),(.204,.009,.025)]:
                sections.append([(x+a,y+r*1.11*cos(k*tau/10),1.13+h+r*.71*sin(k*tau/10)) for k in range(10)])
            peg.loft(sections,0xdce2de,True)
    # Bollard light at the outer corner, leaving the centreline free.
    x,y = .483,.429
    power.lathe((x,y,1.005),up,[(0,.109),(.013,.109),(.018,.102),(.026,.082),
           (.047,.073),(.069,.069),(.328,.061),(.341,.07),(.351,.082),(.368,.082)],navy,24)
    for z,r,h,c in [(1.094,.07,.008,satin),(1.335,.067,.012,satin),(1.358,.084,.009,steel)]:
        trim.cyl((x,y,z),(x,y,z+h),r,c,24)
    lamps.lathe((x,y,1.372),up,[(0,.066),(.108,.067),(.119,.061)],0xf1e2cc,24)
    for j in range(4):
        t = tau*j/4+.4
        u,v = x+.072*cos(t),y+.072*sin(t)
        fine.cyl((u,v,1.366),(u,v,1.496),.006,gunmetal,8)
        fine.cyl((x+.091*cos(t),y+.091*sin(t),1.023),
                 (x+.091*cos(t),y+.091*sin(t),1.034),.008,bright,6)
    for j in range(3):
        z = 1.394+j*.03
        fine.cyl((x,y,z),(x,y,z+.005),.069,gunmetal,20)
    power.lathe((x,y,1.479),up,[(0,.084),(.012,.093),(.023,.093),
          (.031,.086),(.046,.052),(.051,.023)],0x22383e,24)
    # Dock utilities with impact cap, labels, breakers, key switch and IEC outlets.
    x,y = span-.795,.385
    power.box((x,y,1.051),(.309,.372,.087),gunmetal,.009,.043)
    power.box((x,y,1.427),(.234,.322,.704),white,.008,.042)
    power.box((x,y,1.753),(.268,.346,.097),navy,.012,.051)
    power.box((x,y,1.802),(.266,.344,.025),teal,.009,.048)
    power.box((x-.117,y,1.485),(.016,.277,.354),0x687476,.003)
    power.box((x-.127,y,1.485),(.012,.263,.334),0xd7d7cb,.002)
    labels.sticker('power',(x-.136,y,1.601),.234,.074)
    for s in (-1,1):
        v = y+s*.062
        power.cyl((x-.131,v,1.447),(x-.166,v,1.447),.054,graphite,16)
        power.cyl((x-.165,v,1.447),(x-.204,v,1.447),.049,0x266099,16)
        trim.cyl((x-.205,v,1.447),(x-.211,v,1.447),.038,0x4687af,16)
        fine.box((x-.206,v,1.497),(.041,.058,.016),gunmetal,.003)
        fine.box((x-.211,v,1.405),(.039,.047,.014),0x5897b4,.002)
        fine.box((x-.14,v,1.526),(.01,.073,.024),graphite)
        fine.box((x-.147,v,1.526),(.01,.051,.015),satin)
        power.box((x,y+s*.16,1.404),(.075,.019,.608),teal,.003)
        for k in range(5):
            fine.box((x-.116,v,1.166+.018*k),(.012,.083,.007),gunmetal)
    lamps.box((x-.139,y,1.719),(.011,.236,.022),white,.002)
    # Four bolts on the two halves of the expansion connection to the main walk.
    trim.box((span-.04,0,.996),(.078,1.236,.029),gunmetal,.005)
    for s in (-1,1):
        trim.box((span-.107,s*.404,1.012),(.197,.22,.013),steel,.003,.019)
        for d in (-1,1):
            fine.cyl((span-.154,s*.404+.067*d,1.018),
                     (span-.154,s*.404+.067*d,1.027),.013,bright,6)
    return group(code,[wood,trim,pad,peg,power,lamps,fine,labels])


def envelope():
    """Harbour office with back-primed lap boards and a folded oxide roof.
    Colour references, no photograph textures:
    https://www.geograph.org.uk/photo/7257133
    https://www.geograph.org.uk/photo/6346232
    """
    x,y=26.75,-42.48
    dark=0x223a42
    bone=0xe2ddca
    blue=0x406069
    red=0x984432
    r=Random(3908)
    rand=np.random.default_rng(239)
    def patina(name,rgb,metal=False):
        n=1024
        def noise(w,h):
            a=rand.normal(0,1,(h,w)).astype('float32')
            return np.asarray(Image.fromarray(a).resize((n,n),Image.Resampling.BICUBIC))
        u,v=np.meshgrid(np.arange(n)/n,np.arange(n)/n)
        wear=noise(630,50)
        tide=noise(10,16)
        pigment=5*noise(n,n)+5*noise(48,7)+4*tide
        if metal:
            pigment+=5*wear+3*noise(312,77)+5*noise(117,4)-31*np.exp(-v*23)
            scale=np.clip((noise(163,29)*.58+tide+wear*.38-1.76),0,.87)
        else:
            pigment+=5*noise(5,542)+6*noise(12,740)+2*noise(9,150)
            pigment-=np.exp(-v*18)*35+np.exp((v-1)*22)*(54+12*wear)
            scale=np.clip((noise(12,671)*.51+tide+wear*.3-1.87),0,.88)
        colour=np.array(rgb)+pigment[:,:,None]+scale[:,:,None]*np.array([43,24,10])
        with TemporaryDirectory() as tmp:
            path=str(Path(tmp)/(name+'.jpg'))
            Image.fromarray(np.clip(colour,0,255).astype('uint8')).save(path,quality=90)
            im=bpy.data.images.load(path)
            im.pack()
        m=finish(name,.61 if metal else .78,.22 if metal else .015,image=im)
        m['use_uv']=1
        return m
    siding=Part('Painted lap siding',patina('Salt washed boards',(183,199,186)))
    roof=Part('Standing seam roof',patina('Oxide zinc',(157,76,57),True))
    cast=Part('Eaves and cornices',shell)
    iron=Part('PierHardware',anodised)
    concrete=Part('Footings',patina('Splashed plinth',(134,130,117)))
    panes=Part('Window reflection',finish('Coastal glazing',.134,.65))
    # Actual dimensions match the live doors, inspection panels and work apron.
    cast.box((x,y,3.892),(5.46,6.783,3.571),dark)
    cast.box((x,y,2.004),(5.612,6.87,.371),0x858278)
    for side in (-1,1):
        for axis in (0,1):
            def at(a,b,z):
                return (x+side*b,y+side*a,z) if axis==0 else (x-side*a,y+side*b,z)
            w=3.389 if axis==0 else 2.726
            b=2.74 if axis==0 else 3.41
            def rail(a,d,z,l,t,h,c):
                cast.box(at(a,d,z),(t,l,h) if axis==0 else (l,t,h),c)
            def plane(part,a0,a1,z0,z1,d0,d1,uv,tone=1):
                part.mesh([at(a0,d0,z0),at(a1,d0,z0),at(a1,d1,z1),at(a0,d1,z1)],
                          [(0,1,2,3)],white,uv=uv,tone=tone)
            plane(concrete,-w-.09,w+.09,1.819,2.21,b+.092,b+.092,
                  [(0,0),(2,0),(2,1),(0,1)])
            rail(0,b+.067,1.856,2*w+.145,.087,.072,0x44483e)
            rail(0,b+.056,2.215,w*2+.135,.106,.115,dark)
            rail(0,b+.071,2.269,w*2+.116,.116,.025,0x939c96)
            # Real 145 mm weatherboards. Exposed foot projects 14 mm over the next course.
            for j in range(32 if axis else 24):
                z=2.271+j*.144
                width=min(w,(6.76-z)/.353) if axis else w
                if width<=0: continue
                top=min(w,(6.76-z-.15)/.353) if axis else w
                top=max(.01,top)
                f=j*.144/4.6
                u0=(side+.5*axis)*.365
                siding.mesh([at(-width,b+.054,z),at(width,b+.054,z),
                            at(top,b+.031,z+.15),at(-top,b+.031,z+.15)],
                    [(0,1,2,3)],white,uv=[(u0+.5+a/4.11,1-f-k*.031) for a,k in
                    [(-width,0),(width,0),(top,1),(-top,1)]],tone=r.uniform(.86,1.045))
                rail(0,b+.037,z,width*2,.038,.009,0x4e605a)
            for s in (-1,1):
                rail(s*(w-.036),b+.046,3.961,.139,.099,3.416,bone)
                for n in range(10):
                    a=s*(w-.037)
                    iron.cyl(at(a,b+.092,2.425+n*.343),at(a,b+.099,2.425+n*.343),.007,steel,6)
            rail(0,b+.045,5.585,w*2,.119,.164,bone)
            if axis:
                # Trimmed triangular gable and louvred attic vent.
                cast.mesh([at(-w,b,5.534),at(w,b,5.534),at(0,b,6.714)],[(0,1,2)],dark)
                rail(0,b+.073,6.354,.772,.091,.307,bone)
                rail(0,b+.127,6.354,.695,.031,.245,dark)
                for i in range(4):rail(0,b+.156,6.263+.059*i,.68,.049,.024,steel)
                if side==1:
                    rail(0,b+.091,5.909,2.82,.105,.714,dark)
            if axis==0 and side==1 or axis==1 and side==-1:
                # Return elevation: cap, drip and deep side reveals.
                for q in [-1.284,1.284]:
                    rail(q,b+.091,4.016,1.771,.144,1.605,bone)
                    rail(q,b+.171,4.016,1.675,.032,1.503,dark)
                    for k in (-1,1):
                        for t in (-1,1):
                            a=q+k*.407
                            z=4.092+t*.354-(.077 if t==-1 else 0)
                            panes.mesh([at(a+i*.367,b+.194,z+j*(.368 if t==-1 else .277))
                                for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]],[(0,1,2,3)],0x416171)
                        rail(q+.875*k,b+.139,4.016,.082,.21,1.657,bone)
                    rail(q,b+.171,3.192,1.893,.365,.071,blue)
                    rail(q,b+.141,4.851,1.93,.389,.081,blue)
                    rail(q,b+.197,4.01,.057,.047,1.518,bone)
                    rail(q,b+.194,4.129,1.693,.051,.054,bone)
        # Folded zinc with double-lock seams, standing clips and a verge return.
        a=.344*side
        def sheet(dx,yy,z,length,w,h,c):
            cast.box((x+side*dx,yy,z),(length,w,h),c,rot=(0,a,0))
        sheet(1.521,y,6.164,3.262,7.406,.129,0x4d5352)
        for k in range(18):
            v=y-3.708+k*.412
            pts=[(x+side*dx,t,6.781-.358*dx) for dx,t in
                [(0,v),(3.073,v),(3.073,v+.412),(0,v+.412)]]
            roof.mesh(pts,[(0,1,2,3) if side>0 else (3,2,1,0)],white,
                uv=[(k/18,1),(k/18,0),((k+1)/18,0),((k+1)/18,1)],tone=r.uniform(.88,1.064))
            sheet(1.545,v,6.248,3.219,.018,.053,0x84422e)
            sheet(1.546,v,6.271,3.224,.022,.012,0xbc7554)
            for d in (.229,2.889):
                iron.cyl((x+side*d,v,6.813-d*.358),(x+side*d,v,6.846-d*.358),.012,steel,6)
        sheet(.106,y,6.814,.259,7.539,.043,0x863d2e)
        sheet(.225,y,6.748,.032,7.542,.065,0x5d3025)
        for k in range(6):sheet(.118,y-3.693+1.471*k,6.827,.253,.036,.039,0xb56546)
        for end in (-1,1):
            v=y+end*3.716
            sheet(1.533,v,6.152,3.28,.073,.193,bone)
            sheet(1.534,v+end*.028,6.241,3.283,.095,.068,red)
            sheet(1.514,v+end*.036,6.097,3.212,.042,.041,blue)
            for j in range(8):
                d=.173+.389*j
                iron.cyl((x+side*d,v,6.681-d*.358),(x+side*d,v+end*.053,6.681-d*.358),.015,satin,6)
        # Soffit, open rafter tails, gutter and drain shoes.
        cast.box((x+side*2.947,y,5.518),(.35,7.378,.061),0x717568)
        cast.box((x+side*3.022,y,5.607),(.074,7.391,.183),bone)
        for j in range(13):sheet(2.915,y-3.441+j*.573,5.487,.378,.077,.117,0xc6bba1)
        gutter=x+side*3.164
        cast.cyl((gutter,y-3.654,5.56),(gutter,y+3.654,5.56),.092,steel,12)
        cast.box((gutter,y,5.621),(.183,7.289,.054),0x475658)
        for j in range(10):
            v=y-3.529+j*.78
            iron.cyl((gutter,v,5.56),(gutter,v+.039,5.56),.1,0x485c5f,10)
        d=x+side*2.937
        cast.path([(gutter,-45.726,5.596),(gutter,-45.726,5.407),
                   (d,-45.726,5.169),(d,-45.726,2.102),(d+side*.132,-45.726,1.924)],.061,blue,12)
        for j in range(5):
            z=2.158+j*.744
            iron.cyl((d,-45.726,z),(d,-45.726,z+.059),.075,steel)
            iron.box((x+side*2.827,-45.726,z+.021),(.18,.064,.025),steel)
    # Insulated glass set into the west rebates. Rolled-metal rain aprons.
    for v in (-44.56,-42.56):
        for s in (-1,1):
            cast.box((23.892,v+s*.889,4.01),(.239,.072,1.636),bone)
            cast.box((23.787,v+s*.901,4.01),(.047,.032,1.643),blue)
        cast.box((23.882,v,3.155),(.189,1.792,.074),bone)
    # East shore supply: service panel, armoured drops and inspection elbows.
    for j in range(2):
        d=29.692+j*.059
        cast.path([(d,-43.83,1.85),(d,-43.83,2.484),(d,-43.724,2.597),
                   (d,-42.64,2.597),(d,-42.547,2.734),(d,-42.547,3.266)],.021,dark)
    cast.box((29.656,-42.548,3.652),(.246,.515,.855),blue,.019)
    cast.box((29.787,-42.548,3.652),(.033,.456,.784),0xc5c6b7,.009)
    cast.box((29.815,-42.714,3.664),(.045,.036,.171),dark)
    for j in range(6):cast.box((29.801,-42.515,3.346+j*.038),(.04,.276,.019),0x666c65)
    for j in range(2):
        iron.cyl((25.46,-45,6.301+j*.152),(25.46,-45,6.365+j*.152),.141-j*.039,0x494537,12)
    return group('OfficeEnvelope',[cast,siding,roof,iron,panes,concrete],occlude=False)


def workshop():
    trims = Part('House_flashing',anodised)
    detail = Part('House_hardware',chromium)
    conduits = Part('House_services',shell)
    labels = Part('House_plates',plate)
    glass = Part('House_glass',shell)
    # Front returns on the observation room's two window hoods and entry hood.
    for y,w,x,z,length,slope in [(-44.56,1.941,23.68,4.934,.663,.18),
                                  (-42.56,1.941,23.68,4.934,.663,.18),
                                  (-40.383,1.922,23.507,4.868,1.06,.14)]:
        edge = x-length*.5*cos(slope)
        bottom = z-length*.5*sin(slope)
        trims.box((edge,y,bottom-.012),(.035,w,.094),0x627478,.004)
        trims.box((edge-.019,y,bottom+.031),(.012,w,.023),satin,.002)
        trims.box((edge+.029,y,bottom-.062),(.082,w,.022),graphite,.003)
        for k in range(7):
            v = y+(k-3)*.313
            trims.box((x-.009,v,z+.05),(length,.024,.036),gunmetal,.003,rot=(0,-slope,0))
            detail.cyl((edge-.018,v,bottom-.013),(edge-.025,v,bottom-.013),.008,bright,6)
        for s in (-1,1):
            v = y+s*(.863 if y>-41 else .789)
            trims.box((x,v,z-.054),(length,.038,.046),0x415357,.003,rot=(0,-slope,0))
            trims.box((23.931,v,4.624 if y<-41 else 4.337),(.034,.086,.229),steel,.005)
            if y<-41:
                trims.box((23.607,y+s*.929,3.282),(.032,.037,.116),satin,.005)
                trims.box((23.697,y+s*.828,3.935),(.014,.015,1.305),0x7b8c86)
                detail.box((23.665,y+s*.826,4.344),(.027,.021,.149),bright,.003)
        if y<-41:
            trims.box((23.592,y,3.223),(.014,1.883,.054),satin,.002)
            trims.box((23.618,y,3.192),(.059,1.879,.023),gunmetal,.003)
            for i in range(4):
                trims.box((23.969,y-.77+.509*i,3.129),(.107,.042,.201),gunmetal,.004)
    # Folded skirt, under-eave ventilation, fascia return and gutter hooks.
    for z,h,c in [(2.249,.036,steel),(2.515,.024,gunmetal),(5.448,.054,graphite),(5.502,.021,satin)]:
        trims.box((23.886,-42.482,z),(.058,6.707,h),c,.003)
    for i in range(12):
        y = -45.88+i*.613
        detail.box((23.686,y,5.488),(.224,.033,.03),steel,.004)
        detail.box((23.563,y,5.528),(.028,.033,.115),satin,.004)
        detail.box((23.822,y,5.511),(.055,.036,.089),gunmetal,.004)
    for i in range(20):
        y = -45.728+i*.343
        detail.cyl((23.866,y,2.366),(23.852,y,2.366),.009,satin,6)
    # A weatherproof disconnect with a lockout handle, louvres and cable glands.
    y = -41.487
    conduits.box((23.846,y,3.047),(.231,.35,.789),0x889695,.012,.021)
    conduits.box((23.721,y,3.047),(.034,.354,.768),rubber,.005,.011)
    conduits.box((23.692,y,3.047),(.037,.342,.761),0xd8d7cc,.006,.012)
    conduits.box((23.835,y,3.445),(.353,.405,.039),steel,.006,.017)
    labels.sticker('warn',(23.672,y,3.284),.208,.082)
    conduits.cyl((23.677,y,3.088),(23.65,y,3.088),.084,0xeeb559,28)
    conduits.cyl((23.649,y,3.088),(23.632,y,3.088),.043,0xb54228,16)
    conduits.box((23.626,y,3.088),(.03,.037,.127),0xc34527,.004,.009,rot=(.23,0,0))
    for k in range(4):
        z = 2.758+k*.034
        conduits.box((23.674,y,z),(.005,.23,.014),graphite)
        conduits.box((23.667,y,z+.01),(.024,.236,.011),satin,.003,rot=(0,.31,0))
    for k in (-1,1):
        v = y+k*.143
        for h in (2.712,3.38):
            detail.cyl((23.677,v,h),(23.665,v,h),.008,steel,6)
    # Supply/return leave the curved stubs on the condenser. A separate cable
    # rises to the switch, leaving the actual refrigerant lines on the wall.
    for j in range(3):
        z = [2.626,2.718,2.571][j]
        r = .009 if j==2 else .021
        c = graphite if j==2 else 0xc8c5b6
        if j==2:
            conduits.path([(23.854,-43.959,z),(23.854,-41.593,z),(23.857,-41.529,z+.012),
                    (23.857,y,z+.044),(23.857,y,2.674)],r,c)
            detail.cyl((23.857,y,2.623),(23.857,y,2.664),.022,brass,8)
        else:
            end = -41.832+j*.073
            conduits.path([(23.856,-43.955,z),(23.856,end,z),(23.868,end+.03,z),
                    (23.893,end+.051,z),(23.996,end+.051,z)],r,c)
            detail.cyl((23.949,end+.051,z),(23.98,end+.051,z),.044,gunmetal)
        for k in range(4):
            v = -43.75+.589*k
            detail.cyl((23.856,v-.013,z),(23.856,v+.013,z),r+.005,steel)
    for k in range(4):
        v = -43.75+.589*k
        trims.box((23.922,v,2.651),(.105,.038,.19),gunmetal,.002)
    # Glazed inspection panels on the sectional workshop door, rails, bottom
    # weather-strip and folding pulls. Existing door and call controls stay live.
    for i in range(4):
        x = 25.076+i*.683
        trims.box((x,-38.817,3.505),(.601,.035,.317),graphite,.006,.014)
        glass.box((x,-38.794,3.505),(.541,.012,.257),0x30464d,.004)
        trims.box((x,-38.785,3.62),(.556,.014,.012),steel)
        trims.box((x,-38.784,3.39),(.556,.015,.013),steel)
    for s in (-1,1):
        x = 26.1+s*.937
        detail.path([(x-.138,-38.844,2.357),(x-.138,-38.79,2.357),
                     (x-.116,-38.762,2.357),(x+.116,-38.762,2.357),
                     (x+.138,-38.79,2.357),(x+.138,-38.844,2.357)],.014,bright)
        trims.box((26.1+s*1.512,-38.778,3.408),(.039,.033,3.146),steel,.004)
    for i in range(12):
        x = 24.236+i*.455
        trims.box((x,-38.734,5.356),(.023,.855,.046),steel,.002)
    trims.box((26.75,-38.299,5.252),(5.157,.042,.103),steel,.004)
    trims.box((26.75,-38.278,5.208),(5.154,.022,.02),graphite,.002)
    return group('WorkshopFlashing',[trims,detail,conduits,glass,labels])


if __name__ == '__main__':
    ac = condenser()
    facade = workshop()
    walls = envelope()
    long = finger(12.68,'FingerL')
    short = finger(5.48,'FingerS')
    bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()), export_format='GLB',
                              export_yup=False, export_animations=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    print('Exported',args.out,args.out.stat().st_size)


def place_copy(source, name, position, angle=0):
    """Linked meshes share identical vertex buffers in the exported scene."""
    copy = source.copy()
    copy.name = name
    scene.collection.objects.link(copy)
    for original in source.children:
        item = original.copy()
        scene.collection.objects.link(item)
        item.parent = copy
    copy.location = position
    copy.rotation_euler.z = angle
    return copy


def timber_material():
    # Keep the same timber map in Blender as the running simulator.
    image = bpy.data.images.load(str(coast/'weathered_planks_diff_1k.jpg'))
    image.pack()
    tree = boards.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    mul = tree.nodes.new('ShaderNodeMixRGB')
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1
    mul.inputs[2].default_value = (3.95,3.63,3.12,1)
    tree.links.new(tex.outputs[0],mul.inputs[1])
    tree.links.new(mul.outputs[0],tree.nodes.get('Principled BSDF').inputs['Base Color'])


def reference_shell():
    """Load the same shell and fixed, non-interactive workshop details as the client."""
    source = """
    const T = require('../three.min.js');
    global.window = {createPierCrane:()=>({})};
    global.document = {createElement:()=>({
      getContext:()=>new Proxy({},{get:()=>()=>({addColorStop(){}})})
    })};
    require('./offshore.js');
    const root=new T.Group();
    const env={T,root,_texture:name=>({name}),_shadow(){},seabedZ:()=>-8,
        submerged:m=>m,time:{value:0},stationTrim:Promise.resolve(null)};
    new window.OffshoreStation(env);
    const pier = root.getObjectByName('PIER 02 • distant shell').parent;
    const meshes=[];
    for(const obj of pier.children) {
      if(!obj.isMesh || obj.material.transparent || obj.material.map?.isCanvasTexture)continue;
      const g=obj.geometry, e=g.attributes;
      meshes.push({p:[...e.position.array],c:[...e.color.array],i:[...g.index.array]});
    }
    process.stdout.write(JSON.stringify(meshes));
    """
    meshes = json.loads(subprocess.check_output(['node','-e',source],cwd=coast))
    parent = bpy.data.objects.new('Station service apron',None)
    scene.collection.objects.link(parent)
    for i,data in enumerate(meshes):
        p = Part(f'Station_{i:02d}',shell)
        points = np.array(data['p']).reshape(-1,3)
        index = np.array(data['i']).reshape(-1,3)
        centres = points[index].mean(axis=1)
        mask = ((centres[:,0]>22) & (centres[:,0]<30.1) &
                (centres[:,1]>-47.6) & (centres[:,1]<-38.1) & (centres[:,2]>1.65))
        if not np.any(mask):
            continue
        active, remap = np.unique(index[mask].ravel(),return_inverse=True)
        p.mesh(points[active].tolist(),remap.reshape(-1,3).tolist(),white)
        p.colors = np.array(data['c']).reshape(-1,3)[active]
        p.build(parent)


def save_master(centre,eye):
    # Keep the default solid view centred on the detailed module instead of
    # the empty world origin. The master contains no external texture paths.
    scene.world = bpy.data.worlds.new('Overcast')
    scene.world.color = (.63,.72,.79)
    sun = bpy.data.lights.new('Afternoon', 'SUN')
    sun.energy = 2.5
    obj = bpy.data.objects.new('Afternoon',sun)
    scene.collection.objects.link(obj)
    obj.rotation_euler=(.47,-.61,.19)
    obj.location=eye
    cam = bpy.data.objects.new('Inspection',bpy.data.cameras.new('Camera'))
    scene.collection.objects.link(cam)
    cam.location=eye
    cam.rotation_euler=(Vector(centre)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
    cam.data.clip_end=1800
    scene.camera=cam
    scene.render.engine='CYCLES'
    scene.cycles.samples=18
    scene.render.resolution_x=1280
    scene.render.resolution_y=760
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                region=area.spaces.active.region_3d
                region.view_location = centre
                region.view_distance = (Vector(centre)-Vector(eye)).length
                region.view_rotation = cam.rotation_euler.to_quaternion()
                area.spaces.active.shading.color_type = 'VERTEX'
                area.spaces.active.overlay.show_floor = False
    bpy.ops.object.select_all(action='DESELECT')
    if args.blend:
        target = args.blend.resolve()
        target.parent.mkdir(parents=True,exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(target),compress=True)
    if args.preview:
        args.preview.mkdir(parents=True,exist_ok=True)
        scene.render.filepath=str((args.preview/(args.out.stem+'.png')).resolve())
        bpy.ops.render.render(write_still=True)


if __name__=='__main__' and (args.blend or args.preview):
    reference_shell()
    timber_material()
    long.location = (5.48,-24.77,0)
    short.location = (12.68,-44.71,0)
    for i,y in enumerate([-30.33,-35.89,-41.45]):
        place_copy(long,f'Long_{i+2}',(5.48,y,0))
    for i,y in enumerate([-47.97,-51.23]):
        place_copy(short,f'Short_{i+2}',(12.68,y,0))
    save_master((25.45,-42.57,3.74),(11.89,-36.42,7.13))

