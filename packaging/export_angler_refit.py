"""Pier 02. Blender 4.5, Z up, metres. Rebuild with
python packaging/export_angler_refit.py --blend "Pier 02.blend"
Uses the bundled CC0 pier-angler.glb as both source and destination. The
last generated batch is replaceable. Original textures, rod animation
targets, pivots and custom guide data are retained without re-export.
"""
from pathlib import Path
from math import cos,sin,tau,pi
import argparse, json, struct, sys
import bpy
import numpy as np
from mathutils import Vector as V, Matrix

root=Path(__file__).parent/'web'/'coast'
p=argparse.ArgumentParser()
p.add_argument('--out',type=Path,default=root/'pier-angler.glb')
p.add_argument('--blend',type=Path)
args=p.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
source=root/'pier-angler.glb'
data=source.read_bytes()
size=struct.unpack_from('<I',data,12)[0]
doc=json.loads(data[20:20+size])
binary=data[28+size:]
tag='P02_BeaconAndTools'
if doc['nodes'][-1]['name']==tag:
    doc['scenes'][0]['nodes'].pop()
    doc['nodes'].pop();doc['meshes'].pop();doc['materials'].pop()
    del doc['accessors'][-4:]
    del doc['bufferViews'][-4:]

# UV coordinates live entirely inside [0,1]. UNORM16 is native glTF 2.0,
# with at most 1/64 pixel error on a 2048 square. No extension or decoder.
streams=[]
for view in doc['bufferViews']:
    start=view.get('byteOffset',0)
    streams.append(binary[start:start+view['byteLength']])
for m in doc['meshes']:
    for prim in m['primitives']:
        # The light AO tints have < 128 shades. Keep deep-colour batches
        # (notably the navy chair and ice chest) at their original precision.
        colour=doc['accessors'][prim['attributes']['COLOR_0']]
        if colour['componentType']==5123 and colour.get('normalized'):
            k=colour['bufferView']
            src=np.frombuffer(streams[k],'<u2')
            if src.min()>=5000:
                streams[k]=np.rint(src/257.).astype('u1').tobytes()
                colour['componentType']=5121
        a=doc['accessors'][prim['attributes']['TEXCOORD_0']]
        if a['componentType']==5123:continue
        j=a['bufferView']
        uv=np.frombuffer(streams[j],'<f4')
        assert uv.min()>=0 and uv.max()<=1 and uv.size==2*a['count']
        streams[j]=np.rint(uv*65535).astype('<u2').tobytes()
        a.update(componentType=5123,normalized=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
pts,faces,tint=[],[],[]
dark,seal,bronze,brass,steel,white=0x193243,0x101e25,0x997043,0xd5a462,0xafc6c9,0xf0e6ca
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))

def loft(rows,c,cap=True):
    j,n=len(pts),len(rows[0])
    for i,row in enumerate(rows):
        for k,v in enumerate(row):
            pts.append(v)
            light=.78+.22*cos(k*tau/n+.75)
            shade=c[i] if isinstance(c,list) else c
            tint.append([((shade>>s&255)/255)**2.2*light for s in (16,8,0)])
        if i:
            for k in range(n):
                a=j+(i-1)*n+k;b=j+(i-1)*n+(k+1)%n
                faces.append((a,b,b+n,a+n))
    if cap:
        faces.append(tuple(reversed(range(j,j+n))))
        faces.append(tuple(range(len(pts)-n,len(pts))))

def pipe(path,r,c,n=7):
    path=list(map(V,path))
    u=(path[1]-path[0]).orthogonal().normalized();rows=[]
    for i,v in enumerate(path):
        axis=(path[min(len(path)-1,i+1)]-path[max(0,i-1)]).normalized()
        u=(u-axis*axis.dot(u)).normalized();w=axis.cross(u)
        rows.append([v+r*(u*cos(k*tau/n)+w*sin(k*tau/n)) for k in range(n)])
    loft(rows,c)
def post(a,b,r,c,n=7):pipe([a,b],r,c,n)
def plate(v,w,h,d,c,u=X,t=Z):
    q=u.cross(t).normalized()
    loft([[v+u*(w*a/2)+t*(h*b/2)+q*(d*s/2) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]] for s in (-1,1)],c)

# Lamp centre relative to the tackle kit. Existing offshore.js provides the
# tapered standard and luminous cylinder. Preserve every exposed light band.
def point(r,a,z):return V((.39+r*cos(a),.80+r*sin(a),z-1.01))
def section(z,profile,c,n=32):
    loft([[point(r,i*tau/n,z+dz) for i in range(n)] for dz,r in profile],c,False)
def band(z,r,h,c,n=28):
    section(z,[(-h/2,r-.008),(-h*.31,r),(h*.31,r),(h/2,r-.008)],c,n)
for z,r,c in [(1.064,.156,steel),(1.213,.088,dark),(1.238,.083,brass),
              (2.299,.072,steel),(2.384,.139,bronze),(2.569,.139,dark),(2.61,.133,steel)]:
    band(z,r,.014,c)
for z in (2.404,2.478,2.551):band(z,.116,.009,dark,32)
for z in (2.426,2.45,2.501,2.526):
    section(z,[(-.003,.105),(0,.109),(.003,.105)],[0x398b78,0xa1fada,0x6acda9],32)
section(2.658,[(0,.069),(.009,.058),(.013,.051),(.014,.002)],[dark,bronze,brass,brass])
# Protective cage with rolled shoulders and individually clamped guards.
for j in range(6):
    a=tau*j/6+.08
    pipe([point(r,a,z) for r,z in [(.12,2.378),(.13,2.39),(.13,2.56),(.126,2.577)]],.0041,steel)
    for z in (2.395,2.561):post(point(.13,a,z-.006),point(.13,a,z+.006),.0075,brass,6)
    post(point(.13,a,1.063),point(.13,a,1.075),.014,dark,10)
    post(point(.13,a,1.074),point(.13,a,1.084),.0108,steel,6)
    pipe([point(.08,a,1.205),point(.108,a,1.076)],.0085,steel)
# Reflective bands, identification plate and back-fed electrical junction.
for z,r in [(2.101,.072),(1.846,.076)]:
    band(z,r,.032,white)
    band(z-.038,r,.032,0x16846e)
def mark(x,z,d=0):return V((.39+x,.8-.075-d,z-1.01))
plate(mark(0,1.952),.157,.181,.021,dark)
plate(mark(0,1.952,.012),.147,.171,.005,steel)
plate(mark(0,1.952,.016),.138,.162,.005,0x153345)
for x in (-.058,.058):
    for z in (1.885,2.018):post(mark(x,z,.018),mark(x,z,.022),.004,brass)
for x,bars in [(-.028,'abcdef'),(.028,'abdeg')]:
    for k,dx,dz,w,h in [('a',0,.046,.038,.01),('b',.021,.023,.01,.042),
            ('c',.021,-.023,.01,.042),('d',0,-.046,.038,.01),('e',-.021,-.023,.01,.042),
            ('f',-.021,.023,.01,.042),('g',0,0,.044,.01)]:
        if k in bars:plate(mark(x+dx,1.952+dz,.020),w,h,.004,white)
plate(mark(0,1.425),.103,.162,.068,dark)
plate(mark(0,1.425,.036),.109,.167,.011,steel)
plate(mark(0,1.425,.043),.098,.156,.007,0x375462)
for s in (-1,1):
    for t in (-1,1):post(mark(.037*s,1.425+.065*t,.045),mark(.037*s,1.425+.065*t,.049),.0045,steel,6)
    pipe([mark(.021*s,1.35,.019),mark(.022*s,1.28,.019),mark(.023*s,1.246,.013),mark(.024*s,1.13,.002)],.0075,seal)
    post(mark(.021*s,1.34,.019),mark(.021*s,1.315,.019),.012,brass,6)

# Three sprung clips in the recessed wells of the open lure-case lid.
# Plane sampled from the model. The underside is 3.4 mm above the shell.
u=V((1,-.1105,0)).normalized()
t=V((0,.269,1)).normalized()
q=u.cross(t).normalized()
t=q.cross(u)
def loc(x,z,d=0):return V((-.023,.12334,.560))+x*u+z*t+d*q
def lid(x,z,w,h,d,c,y):plate(loc(x,z,y),w,h,d,c,u,t)
for x in (-.105,0,.105):
    lid(x,0,.077,.139,.003,0x344c46,.0015)
    lid(x,0,.072,.134,.002,0x50665c,.003)
    lid(x,-.008,.083,.014,.007,seal,.015)
    for s in (-1,1):
        a,b=loc(x+.036*s,-.008,.003),loc(x+.036*s,-.008,.021)
        post(a,b,.0045,brass)
# Split-ring pliers, steel tips and safety-orange rubberised handles.
for s in (-1,1):
    pipe([loc(-.105+s*x,z,.009) for x,z in [(.003,.065),(.009,.031),(.004,.008),(-.012,-.019),(-.018,-.056)]],.004,steel)
    pipe([loc(-.105+s*x,z,.009) for x,z in [(-.010,-.017),(-.015,-.036),(-.018,-.054),(-.017,-.062)]],.006,0xec7937)
post(loc(-.105,.008,.005),loc(-.105,.008,.017),.009,brass,10)
# Gauge rule, cm subdivisions and strapped-in spinners.
lid(0,0,.041,.127,.005,white,.007)
for i in range(25):
    w=.024 if i%2==0 else .013
    lid(-.019+w/2,-.060+i*.005,w,.00135,.0015,dark,.010)
for j,c in enumerate([0xe6b335,0xe06c46,0x89ded0]):
    x=.105+.021*(j-1);z=.016*(j%2)
    post(loc(x,z-.039,.009),loc(x,z+.031,.009),.0016,steel)
    loft([[loc(x+r*cos(i*tau/8),z+b,.009-.48*r*sin(i*tau/8)) for i in range(8)]
        for b,r in [(-.032,.002),(-.023,.007),(.012,.008),(.024,.002)]],[bronze,c,c,steel])
    pipe([loc(x+dx,z+dz,.009) for dx,dz in [(0,-.035),(0,-.047),(.005,-.05),(.009,-.046),(.008,-.041)]],.0012,steel,5)

mesh=bpy.data.meshes.new(tag)
mesh.from_pydata(pts,[],faces);mesh.update()
obj=bpy.data.objects.new(tag,mesh);scene.collection.objects.link(obj)
vc=mesh.color_attributes.new(name='Tint',type='FLOAT_COLOR',domain='POINT')
for i,c in enumerate(tint):vc.data[i].color=(*c,1)
mat=bpy.data.materials.new('Marine anodised fittings');mat.use_nodes=True
bs=mat.node_tree.nodes.get('Principled BSDF')
bs.inputs['Metallic'].default_value=.36;bs.inputs['Roughness'].default_value=.36
node=mat.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name='Tint'
mat.node_tree.links.new(node.outputs[0],bs.inputs['Base Color']);mesh.materials.append(mat)
for poly in mesh.polygons:poly.use_smooth=len(poly.vertices)==4
mesh.calc_loop_triangles()

# Append one indexed mesh to the base asset. No rig remapping or texture edits.
def attribute(values,component,kind):
    a={'bufferView':len(streams),'count':len(values),'componentType':component,'type':kind}
    if kind=='VEC4':a['normalized']=True
    raw=values.tobytes()
    doc['bufferViews'].append({'buffer':0,'target':34963 if kind=='SCALAR' else 34962})
    streams.append(raw);doc['accessors'].append(a)
    return len(doc['accessors'])-1
P=np.array([v.co[:] for v in mesh.vertices],dtype='<f4')
N=np.array([v.normal[:] for v in mesh.vertices],dtype='<f4')
C=np.array([(*[round(255*x) for x in c],255) for c in tint],dtype='u1')
I=np.array([tri.vertices[:] for tri in mesh.loop_triangles],dtype='<u2').reshape(-1)
assert np.isfinite(P).all() and np.isfinite(N).all() and len(P)<65535
index=attribute(P,5126,'VEC3')
doc['accessors'][index].update(min=P.min(axis=0).tolist(),max=P.max(axis=0).tolist())
attributes={'POSITION':index,'NORMAL':attribute(N,5126,'VEC3'),'COLOR_0':attribute(C,5121,'VEC4')}
prim={'attributes':attributes,'indices':attribute(I,5123,'SCALAR'),'material':len(doc['materials'])}
doc['materials'].append({'name':mat.name,'pbrMetallicRoughness':{'metallicFactor':.36,'roughnessFactor':.36}})
doc['scenes'][0]['nodes'].append(len(doc['nodes']))
doc['nodes'].append({'mesh':len(doc['meshes']),'name':tag})
doc['meshes'].append({'name':tag,'primitives':[prim]})
payload=bytearray()
for v,s in zip(doc['bufferViews'],streams,strict=True):
    v.update(byteOffset=len(payload),byteLength=len(s))
    payload.extend(s);payload.extend(bytes(-len(s)%4))
doc['buffers'][0]['byteLength']=len(payload)
body=json.dumps(doc,separators=(',',':')).encode()
body+=b' '*(-len(body)%4)
out=struct.pack('<4sIII4s',b'glTF',2,28+len(payload)+len(body),len(body),b'JSON')+body+struct.pack('<I4s',len(payload),b'BIN\0')+payload
print('Vertices',len(P),'triangles',len(I)//3,'original',len(data),'output',len(out),flush=True)
assert len(out)<=3151632

if args.blend:
    # Import the existing assembly as an editable context and rotate Blender's
    # automatic Y-up conversion back to the source coordinate system.
    bpy.ops.import_scene.gltf(filepath=str(source),import_pack_images=True)
    turn=Matrix.Rotation(-pi/2,4,'X')
    for part in list(scene.objects):
        if part==obj:continue
        if part.name.startswith(tag):bpy.data.objects.remove(part,do_unlink=True);continue
        if part.parent is not None:continue
        part.matrix_world=turn@part.matrix_world
        if part.name=='SurfChair':part.location+=V((-.72,.8,0))
        if part.name in ['RodBlank','RodCrank','RodRotor','RodFloat']:
            rest=Matrix.Translation(V((.304,.025,.279)))@Matrix.Rotation(-1.485,4,'Y')
            pivot={'RodCrank':(.002,.054,-.108),'RodFloat':(.47,0,-.05)}.get(part.name,(0,0,0))
            part.matrix_world=rest@Matrix.Translation(V(pivot))@part.matrix_world
    # In the viewer the pole is supplied by offshore.js. Show its mating
    # surfaces in the master only so the cage and clamps can be edited in situ.
    guide=bpy.data.collections.new('Reference only | offshore.js navigation light')
    scene.collection.children.link(guide)
    for z,r,h,r2,c in [(1.038,.173,.056,.157,dark),(1.139,.112,.162,.081,steel),
        (1.784,.079,1.224,.058,dark),(2.35,.08,.086,.136,dark),
        (2.48,.106,.192,.106,0x65fec4),(2.597,.136,.053,.123,dark),
        (2.644,.12,.045,.037,steel)]:
        bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=r,radius2=r2,depth=h,
                                        location=(.39,.8,z-1.01))
        o=bpy.context.object
        o.users_collection[0].objects.unlink(o);guide.objects.link(o)
        finish=bpy.data.materials.new('Beacon reference')
        finish.diffuse_color=(*[((c>>s&255)/255)**2.2 for s in (16,8,0)],1)
        o.data.materials.append(finish)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)
args.out.write_bytes(out)
