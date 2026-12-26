"""Preprocess the two OSM extracts into the local Z-up scene, in metres.

python packaging/export_yujiahu.py <yujiahu_osm.json> <yushore.json>
Needs numpy, scipy and shapely 2. The shoreline, road alignments and building
footprints come from OpenStreetMap contributors, ODbL 1.0. Terrain, the fill-in
path and vegetation are illustrative, not measurements.
"""
import argparse
import json
import struct
from pathlib import Path

import numpy as np
import shapely as shp
from scipy.spatial import Delaunay, cKDTree
from shapely.geometry import Polygon, LineString, box

parser = argparse.ArgumentParser()
parser.add_argument('lake', type=Path)
parser.add_argument('shore', type=Path)
args = parser.parse_args()
out = Path(__file__).parent/'web/coast/yujiahu.bin'
def elements(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))['elements']

def points(a):
    return [(round((p['lon']-114.42755)*95990,2), round((p['lat']-30.52628)*110860,2))
            for p in a['geometry']]

def lines(obj):
    if obj.geom_type=='LineString':
        yield obj
    else:
        yield from (g for g in obj.geoms if g.geom_type=='LineString')

rel=next(a for a in elements(args.lake) if a['id']==20203998)
shore=elements(args.shore)
ring=shp.line_merge(shp.MultiLineString([points(a) for a in rel['members'] if a['role']=='outer']))
assert ring.is_closed and len(ring.coords)>150
lake=Polygon(ring)
river=next(LineString(points(a)) for a in shore if a['tags'].get('name')=='湖溪河')
water=lake.union(river.intersection(box(-500,-1110,300,-400)).buffer(6.45)).buffer(0)
edge=water.boundary
rng=np.random.default_rng(97307)
limits=box(-1070,-990,1040,1100)
def dist(q):
    return shp.distance(edge,shp.points(q))
def terrain(q,d):
    x,y=q.T
    h=np.interp(d,[0,1.4,4,9,16,38,134],[0,.49,1.04,1.62,2.05,2.34,2.95])
    # Yujia Hill, Ma'anshan and the two lower ridge lines across the north inlet.
    dome=lambda a,b,l,w:np.exp(-((x-a)/l)**2-((y-b)/w)**2)
    hills=(119*dome(-1270,-197,551,467)+65*dome(-1042,281,409,504)+
           104*dome(974,-76,521,539)+55*dome(569,459,385,379)+
           55*dome(1220,-742,480,380)+59*dome(-557,1417,540,338)+
           98*dome(1360,1079,515,789))
    f=np.clip((d-85)/370,0,1)
    hills*=f*f*(3-2*f)
    h+=hills*(1+.071*np.sin(.013*x+.009*y)+.057*np.sin(.023*y-.02*x))
    h+=np.minimum(1,hills/12)*(1.26*np.sin(x*.09)*np.sin(y*.066)+1.75*np.cos(x*.038+y*.081))
    h+=.084*np.sin(x*.387+y*.65)*np.sin(.861*y)*np.minimum(1,d/6)
    # Shallow approach rises either side of the Chuidi West Road crossing.
    ramp=np.clip(1-np.abs(y+670-.285*(x+9))/15,0,1)*np.clip((60-np.abs(x+8))/32,0,1)
    h+=np.minimum(1,d/3)*ramp*max_bridge
    return h
max_bridge=1.75
roads=[]
buildings=[]
free=[]
def add_road(line,width,kind,extra=0):
    for part in lines(line.intersection(limits)):
        if part.length<1:continue
        q=np.array(part.segmentize(5).coords)
        z=terrain(q,dist(q))+.08+extra
        if kind=='bridge':
            z[:]=np.linspace(z[0],z[-1],len(z))
        if kind=='viaduct':
            z[:]=12.6
        if kind=='cycle' and np.max(q[:,0])<0:
            z+=.025
        roads.append([kind,width,np.c_[q,z].round(2).tolist()])
        free.append(part.buffer(width*.5+1.55))
for a in shore:
    t=a['tags']
    if t.get('tunnel') or t.get('area')=='yes':continue
    line=LineString(points(a))
    if not limits.intersects(line):continue
    if t.get('building'):
        if a['id'] in (1049100832,1049100833,1049100834):
            continue
        obb=Polygon(line).minimum_rotated_rectangle
        if not isinstance(obb,Polygon): continue
        c=np.array(obb.exterior.coords)
        p=obb.centroid
        axis=c[1]-c[0]
        l,w=np.linalg.norm(axis),np.linalg.norm(c[2]-c[1])
        angle=np.arctan2(axis[1],axis[0])
        if w>l:l,w,angle=w,l,angle+np.pi*.5
        floors=int(t.get('building:levels') or (6 if t.get('name') and not t.get('sport') else 2))
        if t.get('sport') or a['id']==1049100831:floors=1
        buildings.append([round(p.x,2),round(p.y,2),round(l,2),round(w,2),round(angle,5),floors])
        free.append(obb.buffer(3))
        continue
    typ=t.get('highway')
    if not typ: continue
    if t.get('bridge') and typ.startswith('trunk'):
        add_road(line,8,'viaduct')
    elif typ.startswith('trunk'):continue
    elif t.get('bridge'):
        add_road(line,3.4 if typ=='footway' else 8.1,'bridge',.15)
    elif typ in ('footway','path','cycleway','pedestrian'):
        if not box(431,-576,525,-473).contains(line):
            add_road(line,3.8 if typ=='cycleway' else 2.6,'cycle')
    elif typ=='service' and t.get('bicycle')=='yes' and t.get('foot')=='yes':
        add_road(line,5.1,'green')
    elif typ in ('unclassified','secondary','secondary_link','residential','service','tertiary'):
        w=8.1 if typ=='unclassified' else 8.6 if typ=='secondary' else 4.9
        add_road(line,w,'road',.02)
free.extend([box(443,-571,514,-492),box(-44,-687,32,-659),
             box(425,-545,453,-512),box(98,-14,163,54)])
forbid=shp.unary_union(free)
shp.prepare(forbid)
shp.prepare(water)
# Sample curving banks far more densely than the outlying hills.
def sample(size,radius,near,far,jitter):
    z=np.arange(-radius,radius+1,size)
    q=np.column_stack([p.ravel() for p in np.meshgrid(z,z)])
    q=q+rng.uniform(-jitter*size,jitter*size,q.shape)
    q=q[~shp.contains_xy(water,q[:,0],q[:,1])]
    d=dist(q)
    return q[(d>=near)&(d<far)]
trees=[]
for radius,size,a,b in [(1070,6.65,4.5,109),(1400,9.6,109,359),(1710,14.8,359,890)]:
    q=sample(size,radius,a,b,.46)
    q=q[~shp.contains_xy(forbid,q[:,0],q[:,1])]
    q=q[(q[:,1]>-745)|(np.abs(q[:,0])<320)]
    d=dist(q)
    keep=rng.random(len(d)) < np.interp(d,[0,17,28,70,320,900],[.15,.44,.71,.87,.96,.91])
    q=q[keep]
    d=d[keep]
    z=terrain(q,d)-.23
    height=rng.uniform(.71,1.32,len(q))*np.interp(d,[5,14,60,250,580],[6,9,11,16,21])
    trees.append(np.c_[q,z,height])
trees=np.vstack(trees)
print('trees',len(trees))
terrain_points=[]
for size,radius,a,b in [(4.2,1200,.16,19),(10.1,1230,19,75),(23.9,1290,75,460),(53,2480,460,5000)]:
    terrain_points.append(sample(size,radius,a,b,.31))
q=np.concatenate(terrain_points)
shore_pts=[]
for offset in (-.8,.12,1.4,4,8):
    geom=water.buffer(offset,quad_segs=3).simplify(.25).boundary
    for part in lines(geom):
        p=np.array(part.segmentize(5.4).coords)[:-1]
        shore_pts.append(p)
q=np.unique(np.round(np.vstack([q,*shore_pts]),2),axis=0)
d=dist(q)
z=terrain(q,d)
z[shp.contains_xy(water,q[:,0],q[:,1])]=-.345
z+=rng.uniform(-.035,.035,len(q))
# Bake the soft contact shadow beneath each crown into the terrain.
near,idx=cKDTree(trees[:,:2]).query(q)
occl=1-.69*np.exp(-(near/(trees[idx,3]*.47))**2)
value=255*occl*rng.uniform(.81,.998,len(q))
tri=Delaunay(q).simplices
tri=tri[np.any(z[tri]>0,axis=1)]
print('terrain',len(q),len(tri),'roads',len(roads))
# X/Y decimetres, Z centimetres, distance from bank and ambient intensity.
terrain_blob=np.c_[q*10,z*100,np.minimum(255,d*3),value].round().astype('<i2')
trees_blob=np.c_[trees[:,0:2]*10,trees[:,2:]*100].round().astype('<i2')
header={'source':'© OpenStreetMap contributors, ODbL 1.0 · yujiahu relation 20203998',
        'roads':roads,'blocks':buildings,'vertices':len(q),'faces':len(tri),'trees':len(trees),
        'edge':[np.array(water.exterior.segmentize(3.1).coords).round(2).tolist()]}
data=json.dumps(header,separators=(',',':'),ensure_ascii=False).encode('utf-8')
data+=b' '*(-len(data)%4)
with out.open('wb') as f:
    f.write(struct.pack('<I',len(data)))
    f.write(data)
    f.write(terrain_blob.tobytes())
    f.write(tri.astype('<u4' if len(q)>65535 else '<u2').tobytes())
    f.write(trees_blob.tobytes())
print(out,out.stat().st_size)

