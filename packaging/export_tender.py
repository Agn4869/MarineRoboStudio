"""Build the 6.50 m coastal tender shell and fixed hardware in Blender 4.5.

Run with the bpy wheel or blender -b -P packaging/export_tender.py.
Optional --blend path saves the editable master. Web coordinates are metres,
+X forward, +Y port, Z up. The articulated outboards and interior mount in JS.
"""
import argparse
from math import sin, cos, pi, sqrt, atan2, radians
from pathlib import Path
import sys
import bpy
from mathutils import Vector as V

parser = argparse.ArgumentParser()
parser.add_argument('--blend', type=Path)
parser.add_argument('--output', type=Path, default=Path(__file__).parent/'web/coast/tender-refit.glb')
opt = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0
tau = 2*pi
sides = (-1, 1)

# RGB values are in display space. Store tint and local contact shadows in
# COLOR_0, so the browser can batch parts of the same finish into one draw.
def color(rgb, k=1):
    return tuple(k*((((rgb >> shift) & 255)/255+.055)/1.055)**2.4 for shift in (16,8,0))

def finish(name, roughness, metal=0, alpha=1):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Alpha'].default_value = alpha
    shader.inputs['Base Color'].default_value = (1,1,1,1)
    vc = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Tint'
    vc.location = (-500,300)
    mat.node_tree.links.new(vc.outputs[0], shader.inputs['Base Color'])
    if alpha < 1:
        mat.surface_render_method = 'BLENDED'
    return mat

paint = finish('T65 | Two-pack polyurethane',.275,.09)
metal = finish('T65 | Polished stainless',.235,.78)
matte = finish('T65 | Dry teak & seals',.66,.025)
glass = finish('Glass_T65 | Bonded wheelhouse',.105,.22,.36)
white, frost, shadow = 0xeff3f1, 0xc6d1d2, 0x829498
navy, blue, bottom = 0x163f56, 0x22556b, 0x182c36
rubber, black, trim = 0x192730, 0x0c161c, 0x344652
chrome, alu, gold = 0xe5eeee, 0xacbfc5, 0xd69d5c
wood = [0xb98b65,0xb2855f,0xb48764,0xb78a61,0xbd916b,0xb68d69]
orange = 0xf26125

parts = {}
section = '01 | Deep-V hull'
def grid(rows, c, material=paint, closed=False, caps=False, flip=False, smooth=True):
    """Loft stations along a curve. Each span can carry its own section tint."""
    vs,fs,cs,ss = parts.setdefault((section,material), ([],[],[],[]))
    start,n = len(vs),len(rows[0])
    for i,row in enumerate(rows):
        for j,p in enumerate(row):
            vs.append(tuple(p))
            cs.append(c if isinstance(c,tuple) else color(c) if isinstance(c,int) else c(i,j,p))
        if not i:
            continue
        for j in range(n if closed else n-1):
            a,b = start+(i-1)*n+j,start+(i-1)*n+(j+1)%n
            face = (a,b,b+n,a+n)
            fs.append(face[::-1] if flip else face)
            ss.append(smooth)
    if caps:
        for offset,rev in [(start,True),(len(vs)-n,False)]:
            f = tuple(range(offset,offset+n))
            fs.append(f[::-1] if rev != flip else f)
            ss.append(False)

def cap(points,c,flip=False,material=paint):
    vs,fs,cs,ss=parts.setdefault((section,material),([],[],[],[]))
    f=tuple(range(len(vs),len(vs)+len(points)))
    vs.extend(tuple(p) for p in points)
    cs.extend([color(c)]*len(points))
    fs.append(f[::-1] if flip else f)
    ss.append(False)

def interp(points,t):
    i = min(len(points)-2,max(0,int(t)))
    u=t-i
    b,c=points[i:i+2]
    a=points[i-1] if i else 2*b-c
    d=points[i+2] if i+2<len(points) else 2*c-b
    return b+u*.5*((c-a)+u*((2*a-5*b+4*c-d)+u*(-a+3*b-3*c+d)))

def fair(points,n):
    pts = list(map(V,points))
    return [interp(pts,i/n) for i in range(n*(len(pts)-1)+1)]

def pipe(points,r,c=chrome,m=metal,n=10,sub=1,taper=None,closed=False):
    path = fair(points,sub) if sub>1 else list(map(V,points))
    axis = (path[1]-path[0]).normalized()
    e = axis.orthogonal().normalized()
    rows=[]
    for i,p in enumerate(path):
        tangent=(path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        e = (e-e.dot(tangent)*tangent).normalized()
        f = tangent.cross(e)
        radius = r if taper is None else r+(taper-r)*i/(len(path)-1)
        rows.append([p+radius*(e*cos(j*tau/n)+f*sin(j*tau/n)) for j in range(n)])
    grid(rows,c,m,True,not closed)

def post(x,y,z,h,r,c=chrome,m=metal,top=None,n=20):
    pipe([(x,y,z),(x,y,z+h)],r,c,m,n,taper=top)

def rounded(u,v,r,n=5):
    r=min(u*.998,v*.998,r)
    return [(x*(u-r)+r*cos(a),y*(v-r)+r*sin(a))
            for k,(x,y) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
            for a in [(k+j/n)*pi*.5 for j in range(n+1)]]

def panel(center,dim,c=white,r=.025,m=paint,normal=(0,0,1),axis=(1,0,0),bevel=.004,n=4):
    origin=V(center)
    z=V(normal).normalized()
    y=z.cross(V(axis)).normalized()
    x=y.cross(z)
    l,w,h=[a*.5 for a in dim]
    e=min(bevel,r*.82,h*.8,w*.7,l*.7)
    rings=[(e,-h),(.24*e,-h+.27*e),(0,-h+e),(0,h-e),(.24*e,h-.27*e),(e,h)]
    if e<=.0001:
        rings=[(0,-h),(0,h)]
    rows=[[origin+x*u+y*v+z*t for u,v in rounded(l-b,w-b,r-b,n)] for b,t in rings]
    grid(rows,c,m,True,True)

def ring(center,r,d,c=chrome,m=metal,normal=(0,0,1),a=0,b=tau,n=36):
    z=V(normal).normalized()
    x=z.orthogonal().normalized()
    y=z.cross(x)
    rows=[]
    for i in range(n+1):
        angle=a+(b-a)*i/n
        radial=cos(angle)*x+sin(angle)*y
        rows.append([V(center)+(r+d*cos(j*tau/10))*radial-z*(d*sin(j*tau/10)) for j in range(10)])
    grid(rows,c,m,True)

def foot(p,r=.033):
    x,y,z=p
    post(x,y,z-.004,.011,r,rubber,matte)
    post(x,y,z+.006,.013,r,alu,metal,r*.67)

# Section offsets from the keel line, with a fine entry, rising chine,
# slight tumblehome aft, raked stem and an independent flared bow.
# Sheer x/half-beam/z, chine x/half-beam/z, keel x/z.
frames=[
    (-3.25,1.009,.616,-3.25,.922,-.071,-3.25,-.341),
    (-2.70,1.036,.618,-2.70,.940,-.080,-2.70,-.358),
    (-1.96,1.057,.623,-1.96,.957,-.089,-1.96,-.377),
    (-1.18,1.070,.635,-1.18,.963,-.095,-1.18,-.385),
    (-.50,1.072,.652,-.50,.958,-.089,-.50,-.385),
    (.12,1.064,.679,.12,.937,-.070,.12,-.376),
    (.70,1.038,.718,.687,.885,-.043,.67,-.353),
    (1.20,.984,.758,1.168,.799,.006,1.13,-.310),
    (1.65,.890,.800,1.585,.676,.074,1.51,-.245),
    (2.08,.740,.845,1.951,.517,.159,1.836,-.150),
    (2.47,.552,.890,2.280,.351,.255,2.12,-.012),
    (2.81,.333,.928,2.559,.198,.366,2.38,.156),
    (3.07,.149,.958,2.769,.083,.463,2.58,.322),
    (3.25,.000,.977,2.913,.000,.537,2.746,.456)]
sheer=fair([f[:3] for f in frames],10)
chine=fair([f[3:6] for f in frames],10)
keel=fair([(f[6],0,f[7]) for f in frames],10)
def station(x):
    for i,b in enumerate(sheer[1:]):
        if b.x>=x:
            return i+(x-sheer[i].x)/(b.x-sheer[i].x)
    return len(sheer)-1
def mirror(p,s):
    return V((p[0],s*p[1],p[2]))
def side(i,t,s,delta=0):
    a,b=interp(chine,i),interp(sheer,i)
    p=a.lerp(b,t)
    p.y += min(1,b.y*4)*(.024*sin(t*pi)-.009*sin(t*tau)+delta)
    return mirror(p,s)
def sill(x,s,offset=0,h=0):
    p=interp(sheer,station(x))
    return V((x,s*(p.y-offset),p.z+h))
def flank(x,z,s,offset=0):
    i=station(x)
    t=(z-interp(chine,i).z)/(interp(sheer,i).z-interp(chine,i).z)
    return side(i,t,s,offset)

for s in sides:
    ix=range(len(sheer))
    # Continuous bottom planking, reverse chine ledge and moulded lifting strakes.
    def floor(i,t):
        p=keel[i].lerp(chine[i],t)
        p.z += min(1,chine[i].y/.24)*(.022*t*min(1,i/7)-.035*sin(t*pi))
        return mirror(p,s)
    grid([[floor(i,j/7) for j in range(8)] for i in ix],bottom,flip=s<0)
    grid([[floor(i,1),side(i,0,s)] for i in ix],bottom,flip=s<0)
    for t,end in [(.47,99),(.77,113)]:
        rows=[]
        for i in range(end):
            a,b = floor(i,t),floor(i,t+.08)
            m=V((b.x,b.y,a.z-.017)).lerp(b,max(0,(i-end+16)/15,1-i/6))
            rows.append([a,m,b])
        grid(rows,bottom,flip=s<0,smooth=False)
    def shade(i,j,p):
        k=.62+.38*min(1,(.925-ts[j])*8,ts[j]*7)
        return color(navy,max(.53,k))
    ts=[0,.045,.11,.22,.38,.57,.71,.812,.886,.92]
    grid([[side(i,t,s) for t in ts] for i in ix],shade,flip=s<0)
    grid([[side(i,t,s) for t in (.92,.964,.99,1)] for i in ix],white,flip=s<0)
    # Swept silver bootstripe, fine painted cove line and the rubrail's stainless insert.
    for lo,hi,c in ((.107,.141,frost),(.154,.162,gold),(.808,.824,gold)):
        grid([[side(i,t,s,.002) for t in (lo,hi)] for i in ix],c,flip=s<0)
    for t,r,d,c,m in ((.942,.029,.001,rubber,matte),(.945,.007,.028,chrome,metal)):
        # Wrap both the rubber fender and its insert around the same bend.
        p=side(0,t,s,.001)
        bend=[p+V((-.025-d,-s*.114,0))]
        for k in range(9):
            angle=k*pi/16
            bend.append(p+V((.019-(.044+d)*cos(angle),s*((.044+d)*sin(angle)-.044),0)))
        pipe(bend+[side(i,t,s,d) for i in ix if i>0],r,c,m,14)
    # Curved coaming with a rounded cap and recessed toe space.
    def coaming(i,d,h):
        p=sheer[i]
        return mirror((p.x,max(0,p.y-d*min(1,p.y/.16)),p.z+h),s)
    lip=[(0,0),(.004,.012),(.015,.018),(.036,.019),
         (.107,.019),(.125,.015),(.137,.006),(.142,-.01)]
    grid([[coaming(i,d,h) for d,h in lip] for i in ix],white,flip=s<0)
    # The forebody is flared and raked. Trace the actual hull at sole
    # height, then tuck the liner inside that waterline on both sides.
    sole_z=.253
    waterline=[side(i,(sole_z-chine[i].z)/(sheer[i].z-chine[i].z),1)
               for i in range(90)]
    def toe(i):
        a=coaming(i,.142,-.01)
        j=next(k for k,p in enumerate(waterline[1:],1) if p.x>=a.x)
        b,c=waterline[j-1:j+1]
        limit=b.lerp(c,(a.x-b.x)/(c.x-b.x)).y-.036
        return V((a.x,s*min(abs(a.y),limit),sole_z))
    grid([[coaming(i,.142,-.01),coaming(i,.142,-.065),toe(i)] for i in range(82)],
         lambda i,j,p:color(frost,(.8,1,.59)[j]),flip=s<0)
    # Match every end vertex, including the chine ledge, the bulwark cap
    # and the inner toe. A straight plate across those curves left gaps.
    stern=lambda t:side(0,t,s)
    mid=lambda t:V((-3.25,0,stern(t).z))
    cap([floor(0,j/7) for j in range(8)]+[stern(.045),mid(.045)],bottom,s>0)
    cap([mid(.045),stern(.045),stern(.11),stern(.22),stern(.38),
         V((-3.25,s*.922,.253)),toe(0),V((-3.25,0,.253))],navy,s>0)
    cap([stern(t) for t in (.38,.57,.71,.812,.886,.92)]+[
         coaming(0,.142,-.065),toe(0),V((-3.25,s*.922,.253))],navy,s>0)
    cap([stern(t) for t in (.92,.964,.99)]+[coaming(0,d,h) for d,h in lip]+
        [coaming(0,.142,-.065)],white,s>0)
    for lo,hi,c in ((.107,.141,frost),(.154,.162,gold)):
        cap([(-3.252,y,stern(t).z) for t,y in [(lo,0),(lo,stern(lo).y),
             (hi,stern(hi).y),(hi,0)]],c,s>0)
    # Cockpit floor and raised side decks continue underneath the house.
    grid([[toe(i),(-3.25 if i==0 else sheer[i].x,0,.253)] for i in range(82)],shadow,flip=s<0)
    gangway=[-.85+i*(1.44+.85)/40 for i in range(41)]
    grid([[sill(x,s,.136,-.015),sill(x,s,.136,-.006),V((x,.685*s,sill(x,s).z-.006))] for x in gangway],white,flip=s<0)
    for d in [.018,.086]:
        grid([[sill(x,s,d+.145,-.003),sill(x,s,d+.205,-.003)] for x in gangway],0xb19778,matte,flip=s<0)
    for x,top in [(-.85,sill(-.85,s).z),(-1.055,.449)]:
        panel((x,s*.811,top-.017),(.27,.26,.045),white,.03)
        panel((x,s*.811,top+.008),(.21,.206,.008),wood[0],.02,matte)
        for a in (-.052,0,.052):
            panel((x+a,s*.811,top+.012),(.004,.186,.002),trim,.001,matte,bevel=0,n=1)
    grid([[(x,s*.694,.253),(x,s*.694,sill(x,s).z-.006)] for x in gangway],frost,flip=s>0)
    # Close the face of the two steps down to the cockpit.
    panel((-.91,.804*s,.434),(.12,.244,.348),frost,.025)
    panel((-1.044,.804*s,.346),(.204,.246,.183),frost,.024)


section='02 | Cockpit, teak and splashwell'
# A continuous mounting board, local scuppers and three access hatches.
panel((-3.2225,0,.363),(.055,1.768,.274),frost,.007)
panel((-3.254,0,.238),(.014,1.784,.039),navy,.006)
for s in sides:
    panel((-3.225,s*.873,.421),(.063,.037,.354),frost,.008)
panel((-2.966,0,.265),(.462,1.781,.046),shadow,.025)
panel((-2.695,0,.424),(.094,1.824,.35),white,.03,bevel=.012)
panel((-2.695,0,.602),(.113,1.827,.02),frost,.028)
for y in (-.655,0,.655):
    pipe([(-3.11,y+.205,.35),(-3.035,y+.198,.333),(-2.919,y+.145,.308),
          (-2.821,y+.142,.341),(-2.746,y+.142,.362)],.014,rubber,matte,12,5)
    for x,r,c in [(-2.75,.034,rubber),(-2.769,.024,alu)]:
        pipe([(x,y+.142,.362),(x+.014,y+.142,.362)],r,c,metal,16)
    for sign in sides:
        panel((-2.96,y+.124*sign,.296),(.43,.024,.022),frost,.012,bevel=.005)
    for x,c,l,h in [(-2.643,rubber,.362,.212),(-2.636,frost,.351,.201),(-2.629,white,.332,.182)]:
        panel((x,y,.436),(l,h,.011),c,.027,paint,(1,0,0),(0,1,0))
    panel((-2.62,y,.405),(.093,.035,.012),rubber,.012,matte,(1,0,0),(0,1,0))
    for d in sides:
        panel((-2.616,y+d*.11,.515),(.051,.023,.012),alu,.005,metal,(1,0,0),(0,1,0),n=2)
        pipe([(-2.617,y+d*.025,.406),(-2.613,y,.411),(-2.617,y-d*.025,.406)],.004,n=7)
for s in sides:
    for r,x,c in [(.036,-3.263,alu),(.027,-3.267,black)]:
        pipe([(-3.25,.32*s,.305),(x,.32*s,.305)],r,c,metal,18)
    pipe([(-3.25,s*.856,.17),(-3.298,s*.856,.174),(-3.313,s*.856,.205),
          (-3.298,s*.856,.235),(-3.25,s*.856,.239)],.009,sub=4)

# Individually fitted cockpit planks with a margin board and two dogged hatches.
panel((-1.584,0,.26),(2.114,1.779,.014),trim,.068,matte)
for j in range(-11,12):
    y=j*.076
    end=-.542 if abs(j)<9 else -1.131
    panel(((-2.602+end)/2,y,.27),(end+2.602,.072,.012),wood[j%6],.004,matte,bevel=.0012,n=1)
for x in (-2.086,-1.195):
    panel((x,0,.277),(.781,.987,.006),rubber,.051,matte,bevel=0)
    panel((x,0,.28),(.767,.969,.006),alu,.047,metal,bevel=0)
    panel((x,0,.283),(.751,.95,.006),trim,.042,matte,bevel=0)
    for j in range(-6,7):
        panel((x,j*.072,.287),(.737,.068,.006),wood[(j+3)%6],.009,matte,bevel=.001,n=2)
    for d in sides:
        panel((x+d*.244,.476,.292),(.087,.046,.009),alu,.009,metal,n=2)
        pipe([(x+d*.244+a,.476,.295) for a in (-.038,.038)],.006)
    post(x,-.361,.29,.004,.049,chrome,metal,n=22)
    post(x,-.361,.294,.003,.039,rubber,matte,n=22)
    ring((x,-.361,.298),.031,.004,n=18)
    pipe([(x+a,-.361,.299) for a in (-.032,.032)],.004)
for s in sides:
    for x in [-2.392,-1.666,-1.278]:
        y=sill(x,s,.15).y
        panel((x,y,.425),(.064,.066,.325),frost,.02)
        panel((x,y-s*.037,.412),(.046,.017,.247),white,.006)
    for x in [-2.153,-1.43]:
        y=sill(x,s,.145).y
        panel((x,y,.443),(.408,.159,.017),rubber,.034,matte,(0,-s,0))
        panel((x,y-s*.012,.444),(.374,.128,.01),trim,.018,matte,(0,-s,0))
        pipe([(x+d*.191,y-s*.026,.392) for d in sides],.009)
    # Padded inwales.
    for start,end in [(-2.61,-1.946),(-1.285,-.885)]:
        panel(((start+end)*.5,sill((start+end)*.5,s,.151).y,.56),(end-start,.084,.062),frost,.027,bevel=.017)
    for x in (-2.503,-1.406):
        y=.712*s
        panel((x,y,.282),(.128,.094,.011),alu,.023,metal,n=3)
        pipe([(x-.04,y,.282),(x-.033,y,.314),(x+.033,y,.314),(x+.04,y,.282)],.007,sub=3)

section='03 | Foredeck, windlass and fittings'
# The crowned deck follows the sheer. Leave open space below the helm.
def deck(x,y,extra=0):
    p=sill(x,1)
    return V((x,y,p.z+.012+.022*(1-(y/p.y)**2)+extra))
for s in sides:
    track=[1.432+i*(3.249-1.432)/56 for i in range(57)]
    grid([[deck(x,s*sill(x,1).y*.94*(1-j/7)) for j in range(8)] for x in track],white,flip=s<0)
    grid([[(1.432,0,.25),(1.432,s*.658,.25)],[deck(1.432,0),deck(1.432,s*.821)]],frost,flip=s>0)
    # Carry the inwale taper all the way to the stem. A constant offset
    # here crosses the centreline and pokes through the opposite fender.
    grid([[sill(x,s,.141*min(1,sill(x,1).y/.16),-.01),
           deck(x,s*sill(x,1).y*.94)] for x in track],frost,flip=s<0)
    # Tapered teak planks bordered by the moulded walkway.
    for j in range(10):
        y=.006+j*.071
        end=2.95
        while sill(end,1).y<y+.222 and end>1.61:
            end-=.008
        if end<=1.61:
            continue
        grid([[deck(x,s*(y+.067),.0035),deck(x,s*y,.0035)]
              for x in [1.535+(end-1.535)*k/16 for k in range(17)]],wood[j%6],matte,flip=s<0)

normal=(-.106,0,1)
for offset,c,l,w in [(.01,rubber,.623,.767),(.025,chrome,.606,.753),(.039,rubber,.566,.713),(.048,0x223f49,.537,.686)]:
    panel(deck(1.968,0,offset),(l,w,.021),c,.083,metal if c==chrome else paint,normal)
for s in sides:
    for x in (1.73,2.235):
        panel(deck(x,.228*s,.072),(.049,.111,.028),alu,.012,metal,normal)
    pipe([deck(1.726,.218*s,.092),deck(1.805,.22*s,.103)],.014,rubber,matte)
for h,t,r,c in [(0,.038,.108,rubber),(.038,.054,.075,chrome),(.092,.023,.079,alu),(.115,.014,.055,chrome)]:
    post(2.648,0,deck(2.648,0).z+h,t,r,c,metal,n=32)
panel((2.98,0,.996),(.379,.155,.031),rubber,.018,matte,normal=(-.09,0,1))
for s in sides:
    panel((3.068,.055*s,1.032),(.472,.017,.094),alu,.021,metal,bevel=.005)
    for x in (2.883,3.083,3.251):
        pipe([(x,.061*s,1.043),(x,.074*s,1.043)],.014,chrome,metal,8)
    pipe([(3.185,.054*s,1.074),(3.218,.053*s,1.116),
          (3.258,.034*s,1.136),(3.258,0,1.136)],.006,chrome,metal,8,4)
for x,r in ((3.083,.031),(3.251,.038)):
    pipe([(x,-.047,1.043),(x,.047,1.043)],r,rubber,matte,20)
# Alternating links run from the windlass gypsy to the retaining shackle.
for j in range(11):
    p=V((2.714+j*.021,0,1.04+j*.0018))
    v=V((0,1,0)) if j%2 else V((0,0,1))
    pipe([p+V((.017*cos(k*tau/14),0,0))+v*(.009*sin(k*tau/14))
          for k in range(15)],.0034,chrome,metal,7,closed=True)
ring((2.94,0,1.061),.014,.005,chrome,metal,(0,1,0),n=16)
# A solid plough anchor sits over the nylon bow roller. Folded, tapered
# flukes meet at the central cutting ridge and brace against the shank.
shank=[(2.945,1.063,.012),(3.111,1.084,.018),(3.252,1.101,.019),
       (3.301,1.076,.022),(3.322,1.023,.023),(3.318,.962,.022),
       (3.28,.90,.021),(3.204,.845,.015)]
rows=[]
for i,(x,z,w) in enumerate(shank):
    a,b=shank[max(0,i-1)],shank[min(len(shank)-1,i+1)]
    v=V((a[1]-b[1],0,b[0]-a[0])).normalized()
    rows.append([V((x,u,z))+v*h for u,h in rounded(.012,w,.003,2)])
grid(rows,chrome,metal,True,True)
pipe([(3.101,0,.732),(3.229,0,.84),(3.314,0,.906)],.009,chrome,metal,10)
for s in sides:
    blades=[]
    for x,y,z,h in [(3.095,.004,.732,.002),(3.166,.065,.794,.014),
                    (3.236,.119,.847,.035),(3.286,.139,.886,.045),(3.315,.123,.91,.061)]:
        blades.append([(x,0,z),(x,y*s*.68,z+h*.4),(x,y*s,z+h),
                       (x,y*s,z+h-.007),(x,y*s*.68,z+h*.4-.007),(x,0,z-.012)])
    grid(blades,0x788e99,metal,True,True,flip=s>0,smooth=False)
    pipe([(3.315,0,.944),(3.295,.121*s,.936)],.009)
    # Double-height pulpit with welded returns and through-bolted stanchions.
    def rail(x,h,offset=.083):
        return sill(x,s,min(offset,sill(x,1).y*.49),h)
    stations=[-.739,-.251,.37,1.071,1.774,2.342,2.769,3.007]
    tops=[rail(x,.364) for x in stations]
    for x,p in zip(stations,tops):
        a=rail(x-.075,.015,.075)
        foot(a)
        pipe([a,p],.014)
    a=rail(-1.068,.016,.074)
    b=rail(3.036,.016,.044)
    foot(a)
    foot(b)
    pipe([a,rail(-.973,.233),rail(-.913,.329),rail(-.851,.36),*tops,
          rail(3.047,.347,.045),rail(3.055,.294,.042),b],.018,sub=6,n=14)
    pipe([rail(x-.033,.195,.079) for x in stations],.009,sub=6)
    a,b=[rail(x,.015,.071) for x in (-2.702,-2.152)]
    foot(a)
    foot(b)
    pipe([a,a+V((.018,0,.12)),a+V((.067,0,.159)),b+V((-.071,0,.159)),
         b+V((-.013,0,.128)),b],.016,sub=5)
    for x in (-2.91,-1.901,1.263,2.448):
        p=rail(x,.027,.069)
        axis=(rail(x+.01,.027,.069)-rail(x-.01,.027,.069)).normalized()
        def cleat(u,h):
            return p+axis*u+V((0,0,h))
        panel(p,(.203,.062,.014),alu,.022,metal,axis=axis)
        for d in sides:
            pipe([cleat(d*.046,.005),cleat(d*.05,.051)],.016,taper=.012)
            pipe([cleat(d*.05,.051),cleat(d*.114,.064)],.014,taper=.009)
        pipe([cleat(-.05,.051),cleat(.05,.051)],.014)
    # Stainless fuel caps.
    p=rail(-1.209,.014,.061)
    post(*p,.013,.044,alu)
    post(*rail(-1.209,.027,.061),.004,.033,rubber,matte)
    post(*rail(-1.209,.031,.061),.005,.028,chrome)


section='04 | Coachwork and bonded glazing'
# The sidewall and the two windscreen halves share a raked corner.
# Returns around true window apertures provide full depth inside and out.
A,H=-.65,1.71
def width(z):
    return .71-max(z-.965,0)*.118
def stem(z):
    return 1.452-max(z-.965,0)*.447
def window(fn,normal,w,h,flip):
    normal=V(normal).normalized()
    def edge(u,v,d):
        return V(fn((u+w*.5)/w,(v+h*.5)/h))+normal*d
    def loop(dx,dy,r,d):
        return [edge(u,v,d) for u,v in rounded(w*.5-dx,h*.5-dy,r,6)]
    # Align the outside quad exactly with its neighbours. The concealed
    # rear flange lies 22 mm inside the outer skin.
    def perimeter(d):
        return loop(0,0,.00001,d)
    def frame(dx,dy,d=0):
        return loop(dx,dy,min(.069,w*.144),d)
    grid([perimeter(0),frame(.009,.016)],white,flip=flip,smooth=False,closed=True)
    grid([frame(.009,.016),frame(.014,.02,.009),frame(.021,.027,.015),frame(.036,.043,.015)],
         rubber,matte,True,flip=flip)
    grid([frame(.036,.043,.015),frame(.041,.048,.016),frame(.045,.052,.013)],alu,metal,True,flip=flip)
    grid([frame(.045,.052,.013),frame(.071,.078,.012),frame(.077,.084,.008),frame(.077,.084,-.013),
          frame(.068,.071,-.022)],black,paint,True,flip=flip)
    grid([frame(.068,.071,-.022),perimeter(-.022)],frost,paint,True,flip=flip)
    grid([perimeter(-.022),perimeter(0)],trim,paint,True,flip=flip,smooth=False)
    rim=frame(.077,.084,.003)
    p=sum(rim,V((0,0,0)))/len(rim)
    # Flat centre cap, inset from the neoprene lip.
    grid([rim,[p.lerp(x,.015) for x in rim]],0x5f93a5,glass,True,flip=flip)
    grid([[p.lerp(x,.015) for x in rim],[p for x in rim]],0x5f93a5,glass,True,flip=flip)

for s in sides:
    def profile(z):
        b=width(z)
        return [(A,s*.304,z),(A,s*b,z),(stem(z),s*b,z),(stem(z)+.058,0,z)]
    for z0,z1,c in [(.25,.679,frost),(.679,.843,white),(.843,.905,white),
                    (.905,.958,frost),(.958,.966,trim)]:
        grid([profile(z0),profile(z1)],c,flip=s<0,smooth=False)
    # Minor radii on vertical posts.
    for x in [A,1.452]:
        pipe([(x,s*.697,.279),(x,s*.697,.96)],.016,white,paint)
    for l in [0,1]:
        def sidewindow(u,v):
            z=.965+(H-.965)*v
            split=.264-.119*v
            x1,x2=(A,split) if l==0 else (split,stem(z))
            return (x1+u*(x2-x1),width(z)*s,z)
        window(sidewindow,(0,s,.118),.85 if not l else 1.071,H-.965,s>0)
    def windshield(u,v):
        z=.965+(H-.965)*v
        return (stem(z)+.058*(1-u),s*width(z)*u,z)
    window(windshield,(1,.083*s,.447),.665,H-.965,s<0)
    def rear(u,v):
        z=.965+(H-.965)*v
        return (A,s*(.304+(width(z)-.304)*u),z)
    window(rear,(-1,0,0),.371,H-.965,s>0)
    for j in (1,2):
        pipe([profile(z)[j] for z in (.965,H)],.027,white,paint,14)
    for z,d,r,c,m in [(.955,.007,.012,rubber,matte),(.973,.01,.008,chrome,metal)]:
        pipe([(A,.31*s,z),(A,s*(.71+d),z)],r,c,m)
        pipe([(A,s*(.71+d),z),(1.45,s*(.71+d),z)],r,c,m)
        pipe([(1.45+d,s*.71,z),(1.51+d,0,z)],r,c,m)
    # Animated pantograph wipers are attached at runtime.
    # Flush port-side vents with rolled lips and a longitudinal handrail.
    def wall(x,z,l,h,d,c,m=paint):
        panel((x,s*.722,z),(l,h,d),c,min(.034,h*.45),m,(0,s,0))
    wall(-.362,.787,.425,.166,.023,trim)
    for j in range(5):
        panel((-.362,s*.739,.73+.027*j),(.364,.018,.023),alu,.008,metal,(0,s,.458),n=3)
    pipe([(-.579,s*.709,.902),(-.555,s*.762,.902),(-.489,s*.778,.902),
          (.073,s*.778,.902),(.696,s*.778,.902),(1.169,s*.778,.902),
          (1.263,s*.764,.902),(1.305,s*.709,.902)],.015,sub=5,n=12)
    for x in (-.58,.174,.887,1.306):
        pipe([(x,s*.71,.902),(x,s*(.776 if .1<x<.99 else .731),.902)],.017)
        pipe([(x,s*.708,.902),(x,s*.73,.902)],.027,alu,metal,14,taper=.017)

# Life ring and wall cradle, outside the companionway.
for s in sides:
    panel((A-.044,.491+s*.115,.743),(.091,.041,.214),trim,.019)
    pipe([(A-.032,.491+s*.111,.728),(A-.136,.491+s*.111,.715),
          (A-.148,.491+s*.111,.751)],.01,sub=4)
buoy=(A-.109,.502,.766)
ring(buoy,.143,.043,orange,paint,(-1,0,0),n=64)
for i in range(4):
    a=pi*(.19+i*.5)
    ring(buoy,.143,.045,white,paint,(-1,0,0),a,a+.378,8)
    angle=a+.189
    # A grab line with light slack between its attachment points.
    pts=[]
    for j in range(13):
        t=angle+j*pi/24
        r=.182+.026*sin(pi*j/12)
        pts.append((A-.109,.502+r*sin(t),.766+r*cos(t)))
    pipe(pts,.0045,white,matte,7)
panel((A-.018,-.511,.65),(.222,.431,.032),frost,.026,paint,(-1,0,0),(0,1,0))
for j in range(6):
    panel((A-.038,-.511,.548+j*.028),(.186,.017,.018),trim,.007,matte,(-1,0,0),(0,1,0),n=2)
pipe([(A,-.591,.491),(A-.063,-.591,.534),(A-.063,-.591,.888),(A,-.591,.928)],.013,sub=4)

section='05 | Laminated hardtop and navigation gear'
# Multi-radius crown with rounded corners, a thin dark drip rail and visor.
def roof(rings,c,m):
    grid([[(x+.258,y,z) for x,y in rounded(l*.5,w*.5,r,10)]
          for z,l,w,r in rings],c,m,True,True)
roof([(1.694,1.922,1.236,.091),(1.708,2.109,1.416,.14),(1.72,2.144,1.458,.159),
      (1.743,2.149,1.464,.17)],rubber,matte)
roof([(1.736,2.149,1.468,.17),(1.746,2.18,1.493,.166),(1.763,2.191,1.496,.171),
      (1.786,2.168,1.47,.179),(1.803,2.091,1.397,.188),(1.815,1.95,1.295,.198),
      (1.824,1.736,1.122,.21)],white,paint)
for z,l,w,c in [(1.825,.724,.856,trim),(1.844,.697,.832,alu),(1.861,.648,.783,rubber),
                (1.872,.602,.737,0x173648)]:
    panel((.726,0,z),(l,w,.025),c,.087,metal if c==alu else paint,bevel=.008,n=6)
for s in sides:
    for x in (-.526,.238,1.03):
        foot((x,s*.581,1.807))
        post(x,s*.581,1.826,.066,.012)
    pipe([(-.663,.581*s,1.808),(-.649,.581*s,1.86),(-.59,.581*s,1.89),
          (-.369,.581*s,1.892),(.249,.581*s,1.892),(.898,.581*s,1.892),
          (1.111,.581*s,1.889),(1.174,.581*s,1.852),(1.193,.581*s,1.81)],.016,n=12,sub=5)
    # Bi-colour navigation lights, hinges and deck floods.
    for z,c,l,w,h in [(1.821,trim,.17,.081,.047),(1.855,0xcf3432 if s>0 else 0x19aa83,.134,.078,.037),
                      (1.877,rubber,.153,.092,.011)]:
        panel((.792,s*.661,z),(l,w,h),c,.032,bevel=.005)
    panel((.383,s*.221,1.868),(.071,.134,.022),alu,.012,metal)
    pipe([(.38,s*.164,1.882),(.38,s*.278,1.882)],.013)
    panel((-.726,s*.431,1.684),(.117,.217,.084),trim,.028,bevel=.012)
    panel((-.786,s*.431,1.666),(.183,.054,.019),alu,.015,metal,(-1,0,-.31),(0,1,0))
    for j in range(-2,3):
        pipe([(-.791,s*.431+.032*j,1.663),(-.801,s*.431+.032*j,1.66)],.012,white,paint)
    # Open tubular mast. Cross-braces seat on a separate bolted flange.
    for x in (-.475,.136):
        foot((x,.361*s,1.824),.052)
        pipe([(x,.361*s,1.833),(-.164,.084*s,2.21)],.024,n=14)
    pipe([(-.329,.238*s,2.008),(-.004,.238*s,2.008)],.018)
    foot((-.519,.468*s,1.815),.037)
    post(-.519,.468*s,1.822,.093,.023,trim,paint,.015)
    pipe([(-.519,.468*s,1.913),(-.646,.468*s,2.822 if s==-1 else 2.595)],.007,taper=.003)
panel((-.164,0,2.211),(.273,.324,.029),alu,.066,metal)
# Turned radome profile, split shell and gasket seam.
for profile,c in [([(2.222,.11),(2.24,.157),(2.251,.192)],frost),
                  ([(2.251,.192),(2.274,.196)],trim),
                  ([(2.274,.196),(2.289,.197),(2.354,.186),(2.371,.165),
                    (2.387,.116),(2.394,.062),(2.395,.006)],white)]:
    grid([[(-.164+r*cos(j*tau/48),r*sin(j*tau/48),z) for j in range(48)]
          for z,r in profile],c,paint,True,True)
foot((-.614,0,1.817))
post(-.614,0,1.825,.331,.013)
for z,h,r,c in [(2.156,.03,.048,rubber),(2.186,.055,.044,white),(2.241,.017,.049,trim)]:
    post(-.614,0,z,h,r,c,paint)

# Keep the editable master in named assemblies. Coalesce by finish for the
# runtime model. Shared material slots keep the shell to four draw calls.
for (assembly,mat),(vs,fs,cs,ss) in parts.items():
    collection=bpy.data.collections.get(assembly)
    if collection is None:
        collection=bpy.data.collections.new(assembly)
        scene.collection.children.link(collection)
    name=assembly.split(' | ')[1]+' / '+mat.name
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vs,[],fs)
    mesh.update()
    mesh.polygons.foreach_set('use_smooth',ss)
    attr=mesh.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='POINT')
    attr.data.foreach_set('color',[v for rgb in cs for v in (*rgb,1)])
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
if opt.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(opt.blend.resolve()))
for mat in (paint,metal,matte,glass):
    bpy.ops.object.select_all(action='DESELECT')
    sub=[o for o in scene.objects if o.type=='MESH' and o.data.materials[0]==mat]
    for ob in sub:
        ob.select_set(True)
    bpy.context.view_layer.objects.active=sub[0]
    if len(sub)>1:
        bpy.ops.object.join()
    sub[0].name=mat.name
bpy.ops.export_scene.gltf(filepath=str(opt.output.resolve()),export_format='GLB',
    export_yup=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False,
    export_texcoords=False,export_cameras=False,export_lights=False,export_extras=False)

