"""Deterministic scenery outside the scored route. No network assets."""
from collections import defaultdict
from math import sin, cos, tau, hypot
from random import Random

# ENU metres. The 2-D plot and both sides of the water share the same anchors.
ISLANDS = ((-162, 21, 47, 31), (209, -85, 45, 56), (-98, 172, 76, 32))
ISLAND_LAYOUT = dict(zip(("IslandA", "IslandB", "IslandC"), ISLANDS))
HARBOR = (70, 192)
MOORED_SHIP = (-170, -34)
SAILBOAT = (118, 55)
SUBMARINE = (-47, -92)
BUOYS = ((-183, -21), (-168, -18), (-153, -16), (-138, -15),
         (150, -84), (150, -69), (150, -54))


BUOY_COLORS = {"amber": (1, .43, .035), "white": (.9, .87, .72)}


def buoy_faces(x=0., y=0.):
    """Return the same waterline-relative geometry for the chart and web entities."""
    groups = defaultdict(list)
    for lo, hi, r, s, key in [(-.65, .35, 1, 1, 'amber'), (.35, .72, 1, .38, 'amber'),
                              (.72, 1.4, .38, .28, 'white'), (1.4, 1.65, .28, .28, 'amber')]:
        low, high = [[(x+rad*cos(j*tau/10), y+rad*sin(j*tau/10), z) for j in range(10)]
                     for z, rad in ((lo, r), (hi, s))]
        groups[key].extend((low[j-1],low[j],high[j],high[j-1]) for j in range(10))
        groups[key].extend((low[::-1], high))
    return groups


def island_point(island, angle, radius=1.0):
    cx, cy, rx, ry = island
    w = radius*(1+.064*sin(5*angle)+.036*cos(9*angle)+.02*sin(17*angle))
    return cx+rx*w*cos(angle), cy+ry*w*sin(angle)


def map_geometry():
    """Static chart outlines in east/north metres. Moving positions come from telemetry."""
    x,y=HARBOR
    quay=[(-60,0),(42,0),(42,-26),(60,-26),(60,46),(-60,46)]
    return dict(islands=[[island_point(island, i*tau/112) for i in range(112)]
                         for island in ISLANDS],
                harbor=[(x+u,y+v) for u,v in quay],buoys=list(BUOYS),
                moored_ship=MOORED_SHIP,sailboat=SAILBOAT,submarine=SUBMARINE)


def populate(world, assets, static_link, mesh_visual, flags, *, separate_buoys=False, island_models=None):
    rng = Random(175)
    rand = rng.uniform
    faces = defaultdict(list)
    link = static_link(world, "coastal_scenery", 0, 0)
    backdrop = link
    separate = island_models is not None
    if separate:
        # Generate each prototype exactly once, in the same random order as the
        # monolithic scenery. New instances will share its mesh and textures.
        links = {name:static_link(island_models, name, 0, 0) for name in ISLAND_LAYOUT}
        link = links["IslandA"]
    foliage_rng = Random(917)
    colors = dict(wet=(.51,.38,.21), sand=(.85,.71,.46), dune=(.69,.58,.33),
                  grass=(.27,.35,.12), rock=(.27,.27,.24), slate=(.16,.19,.19),
                  bark=(.31,.19,.10), wood=(.64,.48,.29), leaf=(.10,.29,.095),
                  pine=(.065,.205,.125), tip=(.29,.43,.115), **BUOY_COLORS,
                  shark=(.15,.25,.31), belly=(.68,.75,.74), eye=(.02,.025,.03))
    def bridge(a,b,key):
        for i in range(len(a)):
            faces[key].append((a[i-1],a[i],b[i],b[i-1]))
    def pole(a,b,r,s,key):
        x,y,z=(j-i for i,j in zip(a,b))
        h=hypot(x,y) or 1
        u=(-y/h,x/h,0) if x or y else (1,0,0)
        l=hypot(x,y,z)
        v=(-z*u[1]/l,z*u[0]/l,(x*u[1]-y*u[0])/l)
        def ring(p,r):
            return [tuple(t+r*(c*cos(i*tau/10)+d*sin(i*tau/10)) for t,c,d in zip(p,u,v)) for i in range(10)]
        A,B=ring(a,r),ring(b,s)
        bridge(A,B,key)
        faces[key].extend([A[::-1],B])
    def stone(x,y,z,r,key):
        last=None
        for h,w in [(-.55,.8),(.12,1),(.64,.72),(.95,.27),(1,0)]:
            row=[]
            for j in range(9):
                a=j*tau/9
                t=w*r*rand(.8,1.15)
                row.append((x+t*cos(a)+h*r*.16,y+t*sin(a)*.78,z+r*(h+rand(-.08,.08)*w)))
            if last: bridge(last,row,key)
            last=row
    import os, shutil, xml.etree.ElementTree as ET
    from pathlib import Path
    scanned = os.environ.get("ASV_COAST", "simple") != "simple"
    if scanned:
        for src in Path(__file__).with_name("scans").glob("*"):
            if src.suffix in (".obj", ".jpg", ".png"):
                shutil.copyfile(src, assets / src.name)
        west, north = (0, 0) if separate else ISLANDS[0][:2]
        for name,position,scale in [
                ("coast_rocks_01",f"{west+12} {north-30} 0.41 0 0 0.12","0.39 0.39 1.05"),
                ("dead_tree_trunk",f"{west-2} {north-26} 0.42 0 -0.065 0.24","3 3 3")]:
            visual = ET.SubElement(link,"visual",name=name)
            ET.SubElement(visual,"pose").text=position
            ET.SubElement(visual,"visibility_flags").text=str(flags)
            mesh=ET.SubElement(ET.SubElement(visual,"geometry"),"mesh")
            ET.SubElement(mesh,"uri").text="assets/"+name+".obj"
            ET.SubElement(mesh,"scale").text=scale
            material=ET.SubElement(visual,"material")
            for key in ("ambient","diffuse"):
                ET.SubElement(material,key).text="1 1 1 1"
            metal=ET.SubElement(ET.SubElement(material,"pbr"),"metal")
            ET.SubElement(metal,"albedo_map").text="assets/"+name+"_diff_1k.jpg"
            ET.SubElement(metal,"normal_map").text="assets/"+name+"_nor_gl_1k.jpg"
            ET.SubElement(metal,"roughness").text="0.86"
            ET.SubElement(metal,"metalness").text="0"
        drift_material = link.find("visual[@name='dead_tree_trunk']/material")

    def emit(target, prefix, islands):
        if scanned and islands:
            from shoreline import dress
            dress(target, assets, flags, faces, islands=islands, rng=foliage_rng, prefix=prefix)
        for key, polys in faces.items():
            mesh_visual(target,assets,prefix+'coast_'+key,polys,colors[key],.84,0,
                        flags=flags,double_sided=True)

    for label, island in ISLAND_LAYOUT.items():
        cx,cy,rx,ry = island
        local = (0,0,rx,ry) if separate else island
        if separate:
            link = links[label]
        def point(a,r,z):
            return (*island_point(local,a,r),z)
        prev=None
        for r,z,k in [(1.12,-2,''),(1,.16,'wet'),(.95,.42,'wet'),(.82,1.12,'sand'),(.73,1.8,'dune'),(.57,2.6,'grass'),(.3,4,'grass'),(0,4.3,'grass')]:
            row=[point(i*tau/112,r,z+rand(-.12,.12)*r) for i in range(112)]
            if scanned and .7 < r < 1.01:
                row = [point(i*tau/112, r+.017*sin(i*.93)+.009*cos(i*2.1), p[2]) for i,p in enumerate(row)]
            if prev: bridge(prev,row,k)
            prev=row
        for j in range(66):
            a=rng.choice([.3,2.8,4.96])+rand(-.34,.34)
            x,y,_=point(a,rand(.84,1.09),0)
            if scanned and island == ISLANDS[0] and a > 4: continue
            stone(x,y,-.28,rand(.55,3.7),rng.choice(['rock','slate']))
        for j in range(0 if scanned else 55):
            a=rand(0,tau)
            r=rand(.1,.69)
            x,y,_=point(a,r,0)
            z=4.1-3.5*r
            h=rand(4,12)
            pole((x,y,z-1),(x,y,z+h),.26,.09,'bark')
            for t in range(4):
                p=z+h*(.23+.16*t)
                pole((x,y,p),(x,y,p+.43*h),h*(.24-.033*t),.025,rng.choice(['leaf','pine','tip'] if t==3 else ['leaf','pine']))
        for a in ((4.16,5.52) if scanned else (4.16,4.48,5.52,3.8)):
            if scanned:
                if island == ISLANDS[0] and a > 4.4: continue
                x,y,z=point(a,.91,.56)
                drift=ET.SubElement(link,"visual",name=f"drift_{abs(cx)}_{int(a*100)}")
                ET.SubElement(drift,"pose").text=f"{x} {y} {z} 0 0 {a+1.4}"
                ET.SubElement(drift,"visibility_flags").text=str(flags)
                mesh=ET.SubElement(ET.SubElement(drift,"geometry"),"mesh")
                ET.SubElement(mesh,"uri").text="assets/dead_tree_trunk.obj"
                ET.SubElement(mesh,"scale").text="1.7 1.7 1.7"
                from copy import deepcopy
                drift.append(deepcopy(drift_material))
                continue
            x,y,z=point(a,.925,.6)
            pole((x-4,y,z),(x+4,y+1,z+.32),.43,.26,'bark')
            for j in range(6):
                pole((x+j-3,y+.13*j,z+.15),(x+j-4,y+rand(-1.7,1.6),z+rand(.5,1.9)),.15,.035,'wood')
        if scanned and island == ISLANDS[0]:
            for j in range(145):
                a=rng.choice([4.58,4.75,5.12,5.33])+rand(-.105,.105)
                r=rand(.91,1.01)
                x,y,z=point(a,r,.16+5.3*(1-r))
                stone(x,y,z-.09,rand(.14,.47),rng.choice(["rock","slate"]))
        if separate:
            emit(link, label+"_", (island,))
            faces.clear()
    if not separate_buoys:
        for x,y in BUOYS:
            for key, polygons in buoy_faces(x,y).items():
                faces[key].extend(polygons)
    for x,y,z,a in [(-54,-88,-.37,.36),(-64,-93,-.68,2.5)]:
        def P(u,v,w):
            return x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+w
        last=None
        for u,r in [(-2.5,.05),(-2,.15),(-1,.36),(.45,.56),(1.5,.44),(2.25,.22),(2.6,.01)]:
            row=[P(u,r*cos(i*tau/16),r*sin(i*tau/16)) for i in range(16)]
            if last:
                for i in range(16):
                    faces['belly' if i>=10 else 'shark'].append((last[i-1],last[i],row[i],row[i-1]))
            last=row
        for fin in [[(-.7,0,.34),(.45,0,.48),(-.48,0,1.34),(-.38,0,.8)],
                    [(-2.4,0,0),(-3.32,0,1.1),(-2.93,0,.05),(-3.15,0,-.58)]]:
            faces['shark'].append([P(*p) for p in fin])
        for side in (-1,1):
            faces['shark'].append([P(.95,.32*side,0),P(-.6,1.52*side,-.27),P(.05,.31*side,-.16)])
            stone(*P(1.75,.37*side,.06),.055,'eye')
    emit(backdrop, "", () if separate else ISLANDS)
