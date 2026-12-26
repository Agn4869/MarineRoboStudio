"""Build the inboard pilothouse as an editable Blender assembly, then export Z-up glTF.

Run with Blender's Python (bpy 4.5, numpy and Pillow) from the project's root.
Coordinates are millimetres relative to the standing helmsman's feet. The wheel,
lever trunnions, needle pivots and display apertures export as individual objects.
"""
from collections import defaultdict
from math import sin, cos, pi, sqrt, atan2
from pathlib import Path
import os, sys, tempfile
import bpy
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else BASE.parent / 'outputs'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
scene.unit_settings.system = 'METRIC'
tmp = tempfile.TemporaryDirectory()
TAU = 2*pi
X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
def orient(a,b,c):
    return Matrix((a,b,c)).transposed()
ID = Matrix.Identity(3)
FRONT = orient(-Y,Z,-X)
TABLE = orient(-Y,X,Z)
def rot(angle,axis='Z'):
    return Matrix.Rotation(angle,3,axis)
# The same face normal applies to the steel escutcheon and the display glass.
tilt = .48
FACE = rot(tilt,'Y') @ FRONT
WHEEL = FACE
orig = V((605,0,893))
def front(y,h=0,d=0):
    return orig+FACE @ V((-y,h,d))
def local(p,frame,x=0,y=0,z=0):
    return V(p)+frame @ V((x,y,z))
def unit(a):
    return V((cos(a),sin(a),0))
def rect(w,h,r,n=5):
    r=min(r,.499*w,.499*h)
    return [(sx*(w*.5-r)+r*cos(a),sy*(h*.5-r)+r*sin(a))
            for j,(sx,sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
            for k in range(n+1) for a in [(j+k/n)*pi*.5]]
def rgb(s):
    return tuple((int(s[i:i+2],16)/255)**2.2 for i in (0,2,4))

# Diffuse micrograin and corresponding tangent-space relief. The long grain on
# the sill follows its transverse veneer, independent of the instrument rake.
def img(key,data):
    file = Path(tmp.name)/(key+'.png')
    im=data if isinstance(data,Image.Image) else Image.fromarray(np.uint8(np.clip(data,0,255)))
    im.save(file)
    image=bpy.data.images.load(str(file))
    image.pack()
    return image
def relief(key,h,factor):
    ny,nx=np.gradient(h*factor)
    b=np.stack((-nx,ny,np.ones_like(nx)),axis=2)
    return img(key,127.5+127.5*b/np.linalg.norm(b,axis=2,keepdims=True))
rng=np.random.default_rng(43)
def noise(w,h,W=512,H=512):
    source=Image.fromarray(rng.standard_normal((h,w)).astype(np.float32))
    return np.asarray(source.resize((W,H),Image.Resampling.BICUBIC))
leather=(noise(132,132)*.55+noise(320,320)*.27+noise(512,512)*.18)
pores=np.minimum(1,np.abs(leather)*1.3)
poretex=img('Pebble calf',np.repeat((207+pores*43)[:,:,None],3,axis=2))
porenor=relief('Calf emboss',pores,1.7)
v,u=np.mgrid[:512,:1024]
phase=(v+11*np.sin(.004*u+v*.013)+noise(4,14,1024)*2)*.57
stripe=10*np.cos(phase*.32)+6*np.cos(phase)+noise(4,210,1024)*8+noise(52,512,1024)*5+noise(1024,512,1024)*3
woodtex=img('Quarter cut smoked teak',np.array([143,82,45])+stripe[:,:,None]*np.array([1,.73,.51]))
woodnor=relief('Open pores',stripe,.02)

# Vector artwork on a common atlas. Each dial is individually calibrated to
# the sweep angles used at runtime. The three-dimensional pointers sit above it.
atlas=Image.new('RGB',(2048,2048),(14,22,29))
d=ImageDraw.Draw(atlas)
font_path=next((str(i) for i in (Path('C:/Windows/Fonts/arialbd.ttf'),
                Path('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')) if i.exists()),'DejaVuSans.ttf')
fonts={}
def text(x,y,s,sz=28,col='#f1f4ed'):
    if sz not in fonts: fonts[sz]=ImageFont.truetype(font_path,sz)
    d.text((x,y),s,font=fonts[sz],fill=col,anchor='mm')
def art(x,y,w,h):
    return (x/2048,1-(y+h)/2048,w/2048,h/2048)
for j in range(2):
    cx,cy=512+1024*j,512
    for r,col in [(512,'#060d13'),(493,'#4b606e'),(490,'#0b171e'),(354,'#243844'),(350,'#13242f')]:
        d.ellipse((cx-r,cy-r,cx+r,cy+r),fill=col)
    def point(a,r): return (cx+r*sin(a),cy-r*cos(a))
    for i in range(81):
        a=(i/80-.5)*4.68
        bold=i%10==0
        col=('#fd724e' if i<40 else '#39dfb0' if i>40 else '#f2f9ef') if j else (
            '#ff8660' if i>=70 else '#fcf9e9')
        d.line((point(a,386 if bold else 416 if i%5==0 else 442),point(a,475)),col,14 if bold else 7)
        if bold: text(*point(a,312),str(abs(i-40) if j else i//5),68)
    text(cx,342,'RUDDER' if j else 'SOG',44,'#d6edf3')
    text(cx,659,'DEG' if j else 'KNOTS',38,'#b2c9ce')
    text(cx,843,'P   •   S' if j else 'GNSS',29,'#a6c7ca')
    for i in [-1,1]: d.line((cx+i*82,843,cx+i*182,843),'#8399a0',5)
d.rectangle((0,1024,792,1332),fill='#9accb5')
text(230,1174,'16',250,'#183736')
text(559,1119,'INT     HI',54,'#183736')
text(559,1234,'CALL',48,'#183736')
for i in range(6):
    d.rectangle((429+i*31,1291-8*i,450+i*31,1303),fill='#183736')
d.rectangle((810,1024,2047,1332),fill='#152029')
text(1428,1174,'M A R I N E    /    V H F',83)
labels={}
for i,s in enumerate(['NAV','ANCHOR','BILGE','HORN','WIPER','DECK','START','STOP','M O D E','S T B Y','PWR','TRIM',
                       'V O L','S Q L','DISTRESS','16','F','N','R','AUTO','MENU','+','–','◀','▶','OK','M F D   /   1','M F D   /   2','HELM','AUX','USB','DIM']):
    x,y=256*(i%8),1344+168*(i//8)
    d.rectangle((x,y,x+255,y+167),fill='#11191f')
    text(x+128,y+82,s,min(102,round(341/max(3,len(s)))), '#fff4dd')
    labels[s]=art(x+2,y+3,252,162)
printtex=img('Fascia legends and dial faces',atlas)
materials={}
def mat(name,metal=0.,rough=.5,diff=None,bump=None,glow=0.):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    b=tree.nodes.get('Principled BSDF')
    b.inputs['Metallic'].default_value=metal
    b.inputs['Roughness'].default_value=rough
    if diff:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=diff
        tex.location=(-640,280)
        source=tex.outputs['Color']
    else:
        col=tree.nodes.new('ShaderNodeVertexColor')
        col.layer_name='Tint'
        col.location=(-480,280)
        source=col.outputs['Color']
    tree.links.new(source,b.inputs['Base Color'])
    if glow:
        b.inputs['Emission Strength'].default_value=glow
        tree.links.new(source,b.inputs['Emission Color'])
    if bump:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bump
        tex.image.colorspace_settings.name='Non-Color'
        tex.location=(-720,-200)
        nn=tree.nodes.new('ShaderNodeNormalMap')
        nn.location=(-340,-170)
        nn.inputs['Strength'].default_value=.42
        tree.links.new(tex.outputs['Color'],nn.inputs['Color'])
        tree.links.new(nn.outputs['Normal'],b.inputs['Normal'])
    # glTF vertex colors are multiplied by the texture in the renderer.
    materials[name]=m
    return name
ABS=mat('Porcelain and polymer',.07,.46)
SAT=mat('Satin alloy',.67,.29)
CHR=mat('Polished marine steel',.84,.16)
HIDE=mat('Embossed leather',.01,.59,poretex,porenor)
TEAK=mat('Oiled teak',.03,.36,woodtex,woodnor)
INK=mat('Backlit engraving',.02,.58,printtex,None,.65)
LED=mat('Status lights',.05,.3,None,None,.55)
LCD=mat('MFD cover glass',.09,.16)
steel='c5ced3'; pearl='dfdacf'; coal='0f161b'; rubber='182027'; carbon='293841'
navy='253744'; umber='a35c38'; thread='e2c7a6'; sand='bd915a'; grey='70808b'
alert='eb4b28'; mint='5ceec4'; white='ffffff'; shadow='05090c'
# Indexed rings share normals through the radius but separate planar end caps.
bins=defaultdict(lambda:[[],[],[],[]])
pivots={'Console':V((0,0,0))}
part='Console'
def mesh(ps,faces,m,c,uv=None):
    pp,ff,cc,tt=bins[part,m]
    base=len(pp)
    pp.extend(ps)
    ff.extend([tuple(base+j for j in f) for f in faces])
    cc.extend([rgb(c)]*len(ps))
    if uv is None:
        if m==TEAK:
            uv=[(p.y/875-.15*p.x/875,(p.z+p.x*.68)/306) for p in ps]
        elif m==HIDE:
            uv=[((p.y+p.x*.6)/235,(p.z+p.x*.79)/235) for p in ps]
        else: uv=[(0,0)]*len(ps)
    tt.extend(uv)
def rings(rows,m,c,cap=True,loop=False):
    n=len(rows[0]); count=len(rows)
    ps=[p for row in rows for p in row]
    faces=[]
    for j in range(count if loop else count-1):
        k=(j+1)%count
        for i in range(n):
            h=(i+1)%n
            faces.append((j*n+i,j*n+h,k*n+h,k*n+i))
    if cap and not loop:
        a=len(ps)
        ps.extend(rows[0]);ps.extend(rows[-1])
        faces+= [tuple(reversed(range(a,a+n))),tuple(range(a+n,a+2*n))]
    mesh(ps,faces,m,c)
def pad(p,f,w,h,t,r,m,c,b=1.5,n=4):
    b=min(b,r*.9,t*.47)
    profile=[(0,0),(0,t)] if b<.05 else [(b,0),(.3*b,.25*b),(0,b),(0,t-b),(.3*b,t-.25*b),(b,t)]
    rings([[local(p,f,x,y,z) for x,y in rect(w-2*a,h-2*a,r-a,n)] for a,z in profile],m,c)
def turn(p,f,shape,m,c,n=40,closed=False):
    radial=[f@unit(TAU*j/n) for j in range(n)]
    axis=f@Z
    rings([[V(p)+axis*z+v*r for v in radial] for r,z in shape],m,c,loop=closed)
def disk(p,f,r,t,m,c,b=0,n=32):
    b=min(b,t*.49,r*.33)
    turn(p,f,[(r,0),(r,t)] if not b else [(r-b,0),(r,b),(r,t-b),(r-b,t)],m,c,n)
def torus(p,f,r,t,m,c,n=52,div=9):
    turn(p,f,[(r+cos(i*TAU/div)*t,sin(i*TAU/div)*t) for i in range(div)],m,c,n,True)
def cable(points,r,m,c,n=8):
    pts=list(map(V,points))
    rows=[]; prev=None
    for i,p in enumerate(pts):
        v=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        s=(prev or v.orthogonal()).cross(v).normalized()
        prev=v.cross(s)
        rows.append([p+(prev*cos(a)-s*sin(a))*r for a in [TAU*j/n for j in range(n)]])
    rings(rows,m,c)
def rod(a,b,r,m,c,n=10):
    cable([a,b],r,m,c,n)
def decal(p,f,w,h,uv,m=INK,radial=False):
    s,t,sw,sh=uv
    pts=[(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)] if not radial else [
        (cos(k*TAU/72)*.5,sin(k*TAU/72)*.5) for k in range(72)]
    mesh([local(p,f,x*w,y*h) for x,y in pts],[tuple(range(len(pts)))],m,white,
         [(s+sw*(x+.5),t+sh*(y+.5)) for x,y in pts])
def label(p,f,word,w):
    decal(p,f,w,w*.48,labels[word])
def screw(p,f,r=2.9):
    disk(p,f,r*1.22,.72,ABS,shadow,n=12)
    disk(local(p,f,z=.36),f,r,1.2,SAT,steel,.32,12)
    disk(local(p,f,z=1.57),f,r*.54,.06,ABS,shadow,n=6)
def dial_knob(p,f,r,n=24):
    disk(p,f,r+3,3,ABS,shadow,1)
    disk(local(p,f,z=2),f,r+1.6,3,CHR,steel,1)
    turn(p,f,[(r*.84,4),(r,6),(r,16),(r*.92,18)],ABS,rubber,n*2)
    for i in range(n):
        k=f@rot(TAU*i/n)
        rod(local(p,k,r,0,6),local(p,k,r,0,15),.53,SAT,grey,5)
    disk(local(p,f,z=18),f,r*.85,1.2,SAT,grey,.4)
    rod(local(p,f,0,r*.5,19.15),local(p,f,0,r*.88,19.15),.77,ABS,pearl)

# A tapered GRP cabinet. The return below the dash leaves knee and boot space.
# The darker recesses sit under the door edges and the upholstered overhang.
def shell(levels,m,c):
    rings([[V((x+u,220+v,z)) for u,v in rect(l,w,r,9)] for z,x,l,w,r in levels],m,c)
shell([(0,738,342,1224,57),(19,738,346,1224,57),(120,738,330,1216,42),
       (480,738,344,1220,47),(595,723,389,1266,55),(631,707,417,1330,64)],ABS,navy)
shell([(24,742,355,1229,48),(38,742,352,1229,48)],SAT,grey)
for i,y in enumerate((593,219,-155)):
    p=V((562,y,317))
    pad(p,FRONT,351,441,14,27,ABS,coal,5)
    pad(p-12*X,FRONT,340,430,17,23,TEAK if i!=1 else ABS,white if i!=1 else carbon,5)
    pad(p-27*X+150*Z,FRONT,121,29,6,13,ABS,shadow)
    rod(p-38*X+150*Z-49*Y,p-38*X+150*Z+49*Y,6,CHR,steel,16)
    for s in (-1,1):
        rod(p-31*X+150*Z+49*Y*s,p-38*X+150*Z+49*Y*s,7,CHR,grey)
    if i==1:
        for h in range(7): pad(p-29*X+Z*(h*14-133),FRONT,205,8,3,3,ABS,shadow)
for y in (-253,502):
    for s in (0,234):
        rod((570,y+s,83),(405,y+s,178),14,SAT,grey)
    rod((405,y,178),(405,y+234,178),19,ABS,rubber,18)
    for s in range(12):
        rod((405,y+17*s+22,178),(405,y+17*s+27,178),20,ABS,carbon)
shell([(581,709,395,1287,58),(601,681,458,1320,61),(620,661,501,1344,66),
       (637,658,518,1350,69)],ABS,coal)
shell([(631,660,515,1350,69),(634,660,525,1358,72),(675,660,527,1362,72),
       (680,660,520,1354,68)],TEAK,white)
shell([(663,660,532,1365,74),(670,660,532,1365,74)],CHR,steel)
shell([(679,659,527,1360,67),(687,655,545,1368,71),(699,655,546,1368,71),
       (706,655,538,1363,68)],HIDE,carbon)
# Continuous leather and bound seams along both crash pads.
for z,x in [(691,381),(1051,612)]:
    rod((x,-374,z),(x,814,z),1.65,HIDE,umber,8)
    for y in range(-372,815,11):
        rod((x-1,y,z+1.3),(x-1,y+6,z+1.3),.49,ABS,thread,5)
shell([(694,713,406,1327,59),(715,711,394,1328,52),(1015,786,232,1328,48),
       (1042,786,211,1317,47)],ABS,carbon)
pad(front(220,-16,-32),FACE,1334,376,33,43,TEAK,white,9,8)
pad(front(220,-12,0),FACE,1305,351,5,32,SAT,steel,2,8)
pad(front(220,-12,4),FACE,1299,345,6,30,HIDE,navy,2,8)
# Sculpted cap on the sun hood, welt, overhanging underside and satin strip.
shell([(1025,769,259,1333,55),(1035,759,285,1355,63),(1040,758,288,1355,63)],ABS,shadow)
shell([(1038,759,288,1355,68),(1042,759,294,1362,69),(1048,759,294,1363,70)],SAT,grey)
shell([(1046,759,295,1365,73),(1050,757,296,1368,72),(1057,761,288,1364,70),
       (1066,777,256,1340,67),(1069,789,227,1302,58)],HIDE,rubber)

# Two full-bleed instrument apertures with optically bonded glass. The motion
# layer replaces the cover glass material only, using the authored UV seam.
for i,y in enumerate((597,291)):
    p=front(y,37,10)
    def dpos(x=0,h=0,t=0): return local(p,FACE,x,h,t)
    pad(p,FACE,299,226,5,21,ABS,shadow,2,7)
    pad(dpos(t=4),FACE,292,219,7,17,SAT,grey,2,7)
    pad(dpos(t=9),FACE,288,215,14,16,ABS,rubber,4,6)
    pad(dpos(0,9,21),FACE,273,177,3.8,8,ABS,shadow)
    pad(dpos(0,9,24),FACE,262,166,2,5,SAT,carbon,.7)
    part='GlassPort' if i==0 else 'GlassStbd'
    pivots[part]=dpos(0,9,26.2)
    decal(pivots[part],FACE,256,160,(0,0,1,1),LCD)
    part='Console'
    for s in (-1,1):
        for a in (-1,1): screw(dpos(135*s,96*a,22.6),FACE,2.5)
    label(dpos(0,100,23.2),FACE,'M F D   /   '+str(i+1),30)
    disk(dpos(-119,-90,23),FACE,3,1,LED,mint,0,16)
    for j,word in enumerate(['PWR','MENU','–','+','◀','▶','OK']):
        q=dpos(-96+j*30,-90,22)
        pad(q,FACE,25,14,4.3,4,ABS,shadow)
        pad(q+FACE@Z*4,FACE,22,12,3,3,SAT,carbon)
        label(q+FACE@Z*7.05,FACE,word,19)
    dial_knob(dpos(112,-87,22),FACE,13)
# Backlit membrane switches and mechanical breakers underneath both displays.
for i,y in enumerate((597,291)):
    panel=front(y,-123,10)
    pad(panel,FACE,292,75,6,13,ABS,shadow)
    pad(panel+FACE@Z*5,FACE,286,69,5,10,SAT,carbon)
    for s in (-1,1):
        for a in (-1,1): screw(local(panel,FACE,134*s,25*a,10),FACE)
    for j,word in enumerate((('NAV','ANCHOR','BILGE','HORN','WIPER','DECK'),('AUX','TRIM','USB','DIM','AUTO','S T B Y'))[i]):
        q=local(panel,FACE,43*(j-2.5),0,10)
        pad(q,FACE,36,59,5,6,ABS,coal)
        rock=FACE@rot(.18 if j%3==0 else -.16,'X')
        a=q+FACE@Z*5
        pad(a,rock,31,51,8,5,ABS,rubber,2)
        label(local(a,rock,0,-3,8.2),rock,word,28)
        pad(local(a,rock,0,15,8),rock,19,3,1,1,LED,mint if j in (0,2) else sand if j==4 else grey)
        for l in (-16,-20): rod(local(a,rock,-9,l,8),local(a,rock,9,l,8),.63,ABS,grey,5)
# Twin independent, calibrated needle instruments above the steering column.
def gauge(y,j):
    global part
    p=front(y,84,10)
    def pos(x=0,h=0,t=0): return local(p,FACE,x,h,t)
    turn(p,FACE,[(67,-2),(68,1),(67,6),(63,12),(62,17),(61,20)],ABS,shadow,80)
    turn(p,FACE,[(62,11),(64,13),(64,22),(62,25),(58,28),(56,28),(54,25),(54,12)],CHR,steel,80,True)
    torus(pos(t=23),FACE,53.8,1.6,SAT,carbon,84)
    torus(pos(t=25),FACE,59.5,.78,SAT,pearl,84)
    decal(pos(t=20.5),FACE,108,108,art(j*1024,0,1024,1024),INK,True)
    part='PointerRudder' if j else 'PointerSpeed'
    pivots[part]=pos(t=21)
    q=pivots[part]
    # Counterweight, tapered orange needle and concentric spindle.
    rings([[local(q,FACE,x,h,t) for x,h in [(-2.3,-16),(2.3,-16),(.63,46),(-.63,46)]] for t in (1,2.6)],LED,alert)
    disk(q,FACE,8,4,ABS,coal,1)
    disk(q+FACE@Z*4,FACE,5.2,1.4,CHR,steel,.6)
    disk(q+FACE@Z*5.4,FACE,3.9,.4,SAT,carbon)
    part='Console'
    for a in (-1,1): screw(pos(46*a,-48,2),FACE,2.2)
gauge(69,0);gauge(-69,1)
# VHF transceiver, protected distress key, perforated speaker and coiled lead.
q0=front(-279,69,10)
def vh(x=0,h=0,z=0): return local(q0,FACE,x,h,z)
pad(q0,FACE,258,146,7,20,ABS,shadow)
pad(vh(z=6),FACE,251,140,13,18,SAT,grey,5)
pad(vh(z=15),FACE,248,136,13,17,ABS,rubber,5)
pad(vh(-30,12,27),FACE,146,65,4,8,ABS,shadow)
decal(vh(-30,12,31.3),FACE,136,53,art(0,1024,792,308))
decal(vh(-35,54,28.3),FACE,68,13,art(810,1024,1238,308))
for a in (-1,1):
    for s in (-1,1): screw(vh(a*111,s*55,28),FACE)
for j in range(10):
    pad(vh(78,6+5*j,28),FACE,49,2.7,1.1,1,ABS,shadow,b=.4,n=2)
for j in range(2):
    dial_knob(vh(49+41*j,-30,28),FACE,14)
    label(vh(49+41*j,-54,28.3),FACE,['V O L','S Q L'][j],23)
for j in range(4):
    q=vh(-89+j*34,-38,28)
    pad(q,FACE,29,24,7,5,ABS,alert if j==0 else carbon)
    label(q+FACE@Z*7.1,FACE,['16','–','+','MENU'][j],24)
# Rubber handset with a recessed ear grille, speaker holes and orange PTT.
hp=front(811,13,10)
hand=FACE@rot(.108)
def handpos(x=0,h=0,d=0): return local(hp,hand,x,h,d)
pad(hp,hand,106,183,24,26,ABS,shadow,8)
pad(handpos(d=19),hand,90,163,37,36,ABS,carbon,14,7)
pad(handpos(d=43),hand,85,159,16,35,ABS,rubber,7)
pad(handpos(-41,0,32),hand,12,56,17,6,ABS,alert,4)
for i in range(7):
    pad(handpos(0,19+i*6,59),hand,58-abs(i-3)*3,3,1.8,1.4,ABS,shadow)
for i in range(3):
    for j in range(5): disk(handpos((j-2)*10,-15-8*i,59),hand,2.6,1.5,ABS,shadow,n=10)
pad(handpos(0,-52,58),hand,33,16,5,6,SAT,grey)
rod(handpos(0,-64,29),handpos(0,-99,29),9,ABS,coal,12)
p1,p2=handpos(0,-98,29),front(774,-131,32)
disk(front(774,-131,10),FACE,19,15,CHR,steel,2)
disk(front(774,-131,25),FACE,15,12,ABS,rubber,2)
# Rounded strain reliefs lead both branches clear of the overhanging sill.
path=[p1,V((453,848,772)),V((365,851,744)),V((325,842,698)),V((320,835,557)),
      V((321,818,495)),V((327,780,483)),V((339,745,521)),V((337,735,701)),
      V((366,737,744)),V((454,751,757)),p2]
points=[]
for j in range(len(path)-1):
    a,b,c,d=path[max(0,j-1)],path[j],path[j+1],path[min(j+2,len(path)-1)]
    for k in range(24):
        t=k/24
        points.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t))
points.append(p2)
arc=np.cumsum([0]+[(b-a).length for a,b in zip(points,points[1:])])
lead=[]
for j in range(501):
    t=j/500
    i=min(len(arc)-2,max(0,np.searchsorted(arc,t*arc[-1])-1))
    q=points[i].lerp(points[i+1],(t*arc[-1]-arc[i])/(arc[i+1]-arc[i]))
    v=(points[i+1]-points[i]).normalized()
    a=v.cross(Y).normalized();b=v.normalized().cross(a)
    lead.append(q+(a*cos(44*TAU*t)+b*sin(44*TAU*t))*9)
cable(lead,3.25,ABS,coal,7)
# Engine controls with guarded red stop, detent tracks and parallel Morse levers.
for i in (-1,1):
    p=front(-278+60*i,-50,10)
    disk(p,FACE,36,8,ABS,coal,3)
    torus(p+FACE@Z*8,FACE,31,3,CHR,steel)
    disk(p+FACE@Z*8,FACE,26,8,ABS,alert if i==1 else mint,3)
    label(p+FACE@Z*16.1,FACE,'STOP' if i==1 else 'START',37)
pad((473,-307,662),ID,217,213,65,60,HIDE,carbon,18,8)
pad((458,-307,717),ID,183,195,23,47,SAT,grey,8,8)
pad((458,-307,735),ID,173,184,17,43,ABS,coal,6)
# Sideways axle. The leather grip and both shafts move as a single linkage.
axle=V((449,-307,781))
side=orient(X,Z,-Y)
for s in (-1,1):
    p=axle+Y*(s*19)
    disk(p,side,67,33,ABS,rubber,4,64)
    for j in range(13):
        a=(j-6)*.115
        q=p+V((67*sin(a),-17,67*cos(a)))
        rod(q-4*Y,q+4*Y,1.3,ABS,alert if j==6 else pearl,7)
for s in (-1,1):
    f=side if s==-1 else orient(-X,Z,Y)
    p=axle+Y*(s*40)
    disk(p,f,71,8,CHR,steel,2,64)
    disk(p+Y*s*7,f,62,4,SAT,grey,1,64)
    disk(p+Y*s*10,f,48,8,HIDE,coal,3,64)
    disk(p+Y*s*17,f,26,3,CHR,steel,1)
for j,word in enumerate(['F','N','R']):
    label((494-45*j,-382,752.2),TABLE,word,20)
part='TwinMorse';pivots[part]=axle
for s in (-1,1):
    p=axle+Y*(s*65)
    rings([[p+V((u-shift,v,z)) for u,v in rect(w,l,5,4)]
           for z,w,l,shift in [(0,47,14,0),(21,43,14,0),(80,18,14,5),(132,27,16,18),(146,28,20,21)]],CHR,steel)
    disk(p+Y*11,side,24,21,CHR,steel,4)
    disk(p+Y*12,side,15,23,SAT,carbon,2)
    p+=V((-19,0,143))
    turn(p,side,[(21,-29),(25,-25),(27,-14),(25,17),(23,25),(18,28)],HIDE,rubber,44)
    for j in (-1,1):
        torus(p+Y*(j*22),side,23,1.8,CHR,steel)
        disk(p+Y*(j*28+1),side,17,3,SAT,grey,1)
    torus(p,side,26,1.5,ABS,umber)
part='Console'

# Project the hub onto the instrument face so the mounting ring, accordion
# boot, column and steering hub all share a single uninterrupted centreline.
axis=V((320,0,941))
q=front(axis.y,(axis-orig).dot(FACE@Y),10)
turn(q,FACE,[(83,0),(84,6),(76,14),(65,25),(55,64)],ABS,rubber,72)
torus(q+FACE@Z*11,FACE,75,3,SAT,grey,72)
for j in range(8):
    screw(q+FACE@unit(TAU*j/8)*72+FACE@Z*13,FACE,3.5)
cowl=axis-WHEEL@Z*93
stub=q+FACE@Z*46
fwd=(cowl-stub).normalized()
fc=orient(-Y,fwd.cross(-Y),fwd)
L=(cowl-stub).length
profile=[(52,0)]+[(51-8*k/6+dr,L*(k+dz)/6) for k in range(6)
                  for dz,dr in ((.15,3),(.32,4),(.45,3),(.9,-3))]
turn(stub,fc,profile+[(39,L)],ABS,rubber,56)
turn(axis,WHEEL,[(43,-121),(48,-110),(49,-97),(47,-65),(44,-60),(28,-56),(25,-18)],ABS,coal,64)
turn(axis,WHEEL,[(47,-82),(48,-81),(48,-71),(46,-68)],CHR,steel,64)
torus(axis-WHEEL@Z*63,WHEEL,44,2,SAT,grey)
# Build the moving assembly in its local neutral plane. For the editable
# source an object rotation carries the column tilt. Runtime supplies its own.
part='LeatherHelm'
pivots[part]=axis
def hub(z=0): return axis+FRONT@Z*z
def polar(a,r,z=0):
    return hub(z)+FRONT@unit(a)*r
N=168
grip=[]
for i in range(24):
    b=TAU*i/24
    row=[]
    for j in range(N):
        a=TAU*j/N
        thumb=4.5*abs(cos(a))**12
        recess=1.25*(1+cos(a*28))*.5*max(0,-sin(b))
        row.append(polar(a,140+cos(b)*(14+thumb-recess),sin(b)*(16+thumb-recess)))
    grip.append(row)
rings(grip,HIDE,rubber,False,True)
# Split leather, saddle stitching and a bound centre index.
for a,width,col in [(pi*.5,.106,umber),(pi*.5-.065,.012,thread),(pi*.5+.065,.012,thread),
                    (0,.018,coal),(pi,.018,coal),(pi*1.5,.018,coal)]:
    rows=[]
    for j in range(6):
        t=a+width*(j/5-.5)
        thumb=4.5*abs(cos(t))**12
        rows.append([polar(t,140+(14.5+thumb)*cos(-b),(16.5+thumb)*sin(-b))
                     for b in [TAU*k/24 for k in range(24)]])
    rings(rows,ABS,col,False)
for direction in (-1,1):
    pts=[]
    for k in range(N+1):
        t=TAU*k/N
        thumb=4.5*abs(cos(t))**12
        pts.append(polar(t,132-thumb*.56+direction*1.6,12.5+thumb*.8+direction*1.05))
    cable(pts,.76,HIDE,coal,6)
for k in range(112):
    t=TAU*k/112
    thumb=4.5*abs(cos(t))**12
    for j in (-1,1):
        a=polar(t-.014,132-thumb*.56-1.7*j,13.5+thumb*.8-1.09*j)
        b=polar(t+.014,132-thumb*.56+1.7*j,13.5+thumb*.8+1.09*j)
        rod(a,b,.54,ABS,sand,5)
# Open-frame cast stainless spokes with dark backing, bead-blasted centres,
# relief channels, black thumb pads and paired socket-head screws.
for angle in (.123,pi-.123,1.5*pi):
    f=FRONT@rot(angle)
    def sp(x=0,y=0,z=0): return local(axis,f,x,y,z)
    pad(sp(124,0,-12),f,32,44,22,15,HIDE,coal,7)
    for j in (-1,1):
        # Variable chord and rake with a through-slot between the branches.
        direction=orient(f@Y,f@Z,f@X)
        rows=[]
        for x,w,h,g,z in [(33,19,9,11,-14),(48,18,9,12,-13),(74,11,7,13,-7),
                          (102,9,7,11,-2),(116,15,9,10,0),(125,18,9,9,0)]:
            rows.append([sp(x,j*g+u,z+v) for u,v in rect(w,h,3,4)])
        rings(rows,CHR,steel)
        screw(sp(115,j*10,4.4),f,3)
    pad(sp(53,0,-16),f,36,27,9,11,SAT,grey,2)
    pad(sp(52,0,-7),f,23,13,2,5,ABS,carbon,.8)
    for j in (-1,0,1):
        rod(sp(49+4*j,-4,-5),sp(49+4*j,4,-5),.67,SAT,steel,6)
turn(axis,FRONT,[(28,-50),(36,-44),(44,-26),(47,-20),(47,-12),(44,-6),(36,-5)],SAT,grey,80)
turn(axis,FRONT,[(43,-11),(46,-8),(46,-4),(43,0),(27,0),(25,-3)],CHR,steel,80)
torus(hub(-2),FRONT,43.3,1.6,ABS,rubber,80)
disk(hub(-2),FRONT,28,5,ABS,shadow,1,64)
disk(hub(2),FRONT,25,5,SAT,steel,1,64)
disk(hub(6),FRONT,22,7,CHR,steel,2,6)
disk(hub(12),FRONT,16.5,1.5,ABS,coal,.6)
for j in range(6):
    a=TAU*(j+.5)/6
    screw(polar(a,35,0),FRONT,4)
for j in range(8):
    a=j*pi*.25
    mesh([hub(14.4),polar(a-.4,4,13.6),polar(a,13 if j%2==0 else 9,14),polar(a+.4,4,13.6)],
         [(0,1,2),(0,2,3)],SAT,steel if j else sand)
# Suspension seat offset to port, separate from the central passage.
part='ObserverSeat'
seat=V((-136,865,0))
pivots[part]=seat
def chair(x=0,y=0,z=0):
    return seat+V((x,y,z))
turn(seat,ID,[(138,0),(140,4),(136,12),(120,15),(79,22),(59,40),(57,220),(49,230)],SAT,grey,56)
for i in range(8): screw(seat+unit(TAU*i/8)*111+Z*16,ID,7)
for i in range(6): torus(chair(z=189+i*7),ID,56,3,ABS,coal)
disk(chair(z=207),ID,46,176,CHR,steel,3,40)
pad(chair(z=360),ID,351,333,41,36,ABS,rubber,12)
pad(chair(z=396),ID,437,476,55,62,TEAK,white,16,8)
pad(chair(z=434),ID,451,481,84,70,HIDE,navy,39,8)
for i in range(5):
    pad(chair(5,(i-2)*64,506),ID,418,68,27,29,HIDE,umber,13,6)
back=rot(-.14,'Y')@orient(Y,Z,X)
cp=chair(-257,0,747)
def seatpad(x=0,y=0,z=0): return local(cp,back,x,y,z)
pad(cp,back,476,625,58,79,ABS,rubber,21,8)
pad(seatpad(z=34),back,464,603,59,79,HIDE,navy,22,8)
pad(seatpad(0,184,80),back,351,161,63,64,HIDE,umber,27,8)
for j in range(5):
    pad(seatpad(0,67-76*j,78),back,321,80,41,36,HIDE,umber,19,7)
for s in (-1,1):
    pad(seatpad(s*190,-35,77),back,78,482,95,37,HIDE,navy,31,7)
    cable([seatpad(s*153,-246,117),seatpad(s*151,-50,123),seatpad(s*151,142,122)],2,ABS,thread)
    pad(chair(16,s*196,494),ID,386,83,76,35,HIDE,navy,27,7)
    cable([chair(-161,s*210,425),chair(-112,s*239,473),chair(-76,s*241,657),
           chair(-52,s*241,683),chair(115,s*241,683)],14,SAT,steel,14)
    pad(chair(18,s*241,680),ID,282,66,49,31,HIDE,carbon,19,7)
    rod(chair(-92,s*270,703),chair(125,s*270,703),1.6,ABS,thread)
    cable([chair(-180,s*189,445),chair(-240,s*193,494),chair(-258,s*193,780)],12,CHR,steel,16)
# Assemble one indexed mesh per material and mechanism to limit draw calls.
# Cast short hemisphere rays against the actual assembly for local occlusion.
objects=[]
allp=[]; allf=[]
for (name,m),(ps,ff,cc,tt) in bins.items():
    base=len(allp)
    pivot=pivots[name]
    r=rot(tilt,'Y') if name=='LeatherHelm' else ID
    allp.extend([pivot+r@(p-pivot) for p in ps])
    allf.extend([tuple(base+i for i in f) for f in ff])
    shape=bpy.data.meshes.new(name+' / '+m)
    shape.from_pydata([(p-pivot)*.001 for p in ps],[],ff)
    shape.update()
    shape.materials.append(materials[m])
    for f in shape.polygons: f.use_smooth=True
    if m in [LCD,INK,HIDE,TEAK]:
        uv=shape.uv_layers.new(name='UVMap')
        idx=np.empty(len(shape.loops),dtype=np.int32)
        shape.loops.foreach_get('vertex_index',idx)
        uv.data.foreach_set('uv',np.array(tt,np.float32)[idx,:].ravel())
    obj=bpy.data.objects.new(name if name!='Console' else 'Cabinet',shape)
    scene.collection.objects.link(obj)
    obj.location=pivot*.001
    if name=='LeatherHelm': obj.rotation_euler.y=tilt
    objects.append((obj,m,base,r,cc))
print('Occlusion:',len(allp),'vertices',len(allf),'faces',flush=True)
bvh=BVHTree.FromPolygons(allp,allf)
for obj,m,base,r,cc in objects:
    if m in [LCD,INK,TEAK]: continue
    shape=obj.data
    tint=shape.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='POINT')
    shape.color_attributes.active_color=tint
    values=np.ones((len(cc),4),np.float32)
    values[:,:3]=np.array(cc)
    # A short falloff preserves the open highlights on tubular fittings.
    ns=10
    rays=[V((cos(k*2.39996)*sqrt(1-h*h),sin(k*2.39996)*sqrt(1-h*h),h))
          for k in range(ns) for h in [sqrt((k+.44)/ns)]]
    if m!=LED and 'HELM_DRAFT' not in os.environ:
        for i,v in enumerate(shape.vertices):
            normal=r@v.normal
            o=allp[base+i]+normal*.26
            q=Z.rotation_difference(normal)
            ao=0.
            for ray in rays:
                hit=bvh.ray_cast(o,q@ray,68)[3]
                if hit is not None: ao+=(1-hit/68)**2
            values[i,:3]*=max(.22,(1-.83*ao/ns))
    tint.data.foreach_set('color',values.ravel())
# The neutral Blender assembly is fully editable, with labelled pivots.
for obj,m,base,r,cc in objects:
    if m==HIDE:
        tree=materials[m].node_tree
        node=tree.nodes['Principled BSDF']
        inp=node.inputs['Base Color']
        tex=inp.links[0].from_socket
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1
        col=tree.nodes.new('ShaderNodeVertexColor');col.layer_name='Tint'
        tree.links.new(tex,mix.inputs[1]);tree.links.new(col.outputs['Color'],mix.inputs[2])
        tree.links.new(mix.outputs[0],inp)
        break
world=scene.world=bpy.data.worlds.new('Cloudy harbour')
world.color=(.45,.52,.59)
scene.render.engine='CYCLES'
scene.cycles.samples=6
scene.render.resolution_x=1400;scene.render.resolution_y=850
scene.render.resolution_percentage=100
def area(p,energy,size):
    bpy.ops.object.light_add(type='AREA',location=p)
    light=bpy.context.object
    light.data.energy=energy;light.data.shape='DISK';light.data.size=size
    light.rotation_euler=(V((.45,.1,.77))-V(p)).to_track_quat('-Z','Y').to_euler()
area((-.25,.65,2.6),32,1.4)
area((.1,-1.03,1.86),17,1.1)
bpy.ops.object.camera_add(location=(-.11,.115,1.29))
scene.camera=bpy.context.object
scene.camera.rotation_euler=V((1,0,-.331)).to_track_quat('-Z','Y').to_euler()
scene.camera.data.lens=17.6
scene.camera.data.clip_start=.02
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'helm-refit.blend'))
# Three's glTF shader multiplies COLOR_0 by baseColorTexture.
tree.links.new(tex,inp)
for obj,*_ in objects:
    if obj.name.startswith('LeatherHelm'): obj.rotation_euler.y=0
bpy.ops.export_scene.gltf(filepath=str(BASE/'web'/'coast'/'helm-refit.glb'),
                          export_format='GLB',export_yup=False,export_cameras=False,export_lights=False,
                          export_vertex_color='ACTIVE',export_all_vertex_colors=False,
                          export_attributes=False,export_apply=False)
if 'HELM_RENDER' in os.environ:
    tree.links.new(mix.outputs[0],inp)
    for obj,*_ in objects:
        if obj.name.startswith('LeatherHelm'): obj.rotation_euler.y=tilt
    (OUT.parent/'work').mkdir(exist_ok=True)
    scene.render.filepath=str(OUT.parent/'work'/'helm-check.png')
    bpy.ops.render.render(write_still=True)
tmp.cleanup()

