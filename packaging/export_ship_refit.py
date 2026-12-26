"""Blender 4.5 master for the M 09 twin-screw coastal survey launch.

Run with the bpy Python wheel or blender -b -P packaging/export_ship_refit.py.
Use --blend FILE for the editable, sectioned master. The four-finish glTF is
Z-up, +X forward, metres, origin at the design waterline. Helm, instruments
and windscreen pantographs remain live components of MarineBridge.
"""
import argparse
from math import sin, cos, pi, sqrt, atan2, radians
from pathlib import Path
import sys
import bpy
from mathutils import Vector as V

parser = argparse.ArgumentParser()
parser.add_argument('--blend', type=Path)
parser.add_argument('--output', type=Path, default=Path(__file__).parent/'web/coast/ship-refit.glb')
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

paint = finish('M09 | Two-pack polyurethane',.275,.09)
metal = finish('M09 | Polished stainless',.235,.78)
matte = finish('M09 | Dry teak & seals',.66,.025)
glass = finish('Glass_M09 | Bonded wheelhouse',.101,.236,.262)
white, frost, shadow = 0xe0e6e5, 0xaabac0, 0x64808b
navy, blue, bottom = 0x234451, 0x35727a, 0x152632
rubber, black, trim = 0x192730, 0x0c161c, 0x344652
chrome, alu, gold = 0xe5eeee, 0xacbfc5, 0xd69d5c
wood = [0xa57a52,0x9a704f,0x996f4d,0xa37652,0xa77854,0x9d744f]
orange = 0xf26125

parts = {}
section = '01 | Welded hull, chine and gunwales'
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


# Raised foredeck with a smooth forefoot. Sheer, chine and keel are drawn
# independently. Mirroring the moulded sections keeps both chines identical.
frames=[
 (-4.255,1.188,.354,-4.228,1.123,-.112,-4.218,-.372),
 (-3.998,1.215,.359,-3.981,1.145,-.121,-3.964,-.398),
 (-3.19,1.241,.366,-3.181,1.163,-.147,-3.17,-.443),
 (-2.23,1.249,.376,-2.23,1.172,-.179,-2.23,-.502),
 (-1.45,1.252,.403,-1.45,1.174,-.198,-1.45,-.532),
 (-.46,1.253,.465,-.46,1.17,-.194,-.48,-.571),
 (.47,1.255,.526,.453,1.154,-.174,.442,-.586),
 (1.24,1.25,.569,1.19,1.109,-.135,1.179,-.571),
 (1.881,1.236,.606,1.803,1.043,-.101,1.757,-.517),
 (2.432,1.19,.643,2.337,.939,-.068,2.258,-.43),
 (2.946,1.078,.679,2.831,.771,-.024,2.73,-.31),
 (3.414,.899,.716,3.239,.593,.021,3.125,-.182),
 (3.852,.632,.751,3.604,.398,.081,3.441,-.055),
 (4.18,.349,.778,3.901,.202,.17,3.708,.063),
 (4.449,0,.813,4.156,0,.264,3.982,.16)]
sheer=fair([p[:3] for p in frames],9)
chine=fair([p[3:6] for p in frames],9)
keel=fair([(p[6],0,p[7]) for p in frames],9)
ix=range(len(sheer))
def along(x):
    for i,b in enumerate(sheer[1:]):
        if b.x>=x:return i+(x-sheer[i].x)/(b.x-sheer[i].x)
    return ix[-1]
def mir(p,s):
    return V((p[0],p[1]*s,p[2]))
def walkz(x):
    return .286+.12*min(1,max(0,(x-1.05)/.26))
def side(i,t,s,d=0):
    p=chine[i].lerp(sheer[i],t)
    p.y+=min(1,p.y/.11)*(.017*sin(t*pi)-.009*sin(2*t*pi)+d)
    return mir(p,s)
def railpt(x,s,h=.004,d=.064):
    a=interp(sheer,along(x))
    return V((a.x,s*max(0,a.y-d*min(1,a.y/.18)),a.z+h))
def seat(x,s):
    return railpt(x,s,.009)
def down(i,t,s):
    p=keel[i].lerp(chine[i],t)
    p.z-=.036*sin(pi*t)*min(1,chine[i].y/.26)
    return mir(p,s)
for s in sides:
    grid([[down(i,j/10,s) for j in range(11)] for i in ix],bottom,flip=s<0)
    for j in [.36,.59,.79]:
        rows=[]
        for i in range(105):
            a,b=down(i,j,s),down(i,j+.065,s)
            m=V((b.x,b.y,a.z-.017)).lerp(b,max(0,1-i/6,(i-87)/17))
            rows.append([a,m,b])
        grid(rows,0x243942,flip=s<0,smooth=False)
    ts=[0,.03,.083,.18,.32,.478,.621,.758,.869,.925,1]
    def shade(i,j,p):
        return color(0x587484,.68+min(.32,ts[j]*1.16,(1-ts[j])*.93))
    grid([[side(i,t,s) for t in ts] for i in ix],shade,flip=s<0)
    for a,b,c in [(.0,.106,navy),(.102,.119,alu),(.157,.184,orange),
                  (.712,.861,navy),(.867,.877,frost)]:
        grid([[side(i,t,s,.0029) for t in (a,b)] for i in ix],c,flip=s<0)
    for t,r,d,c,m in [(.784,.041,.006,rubber,matte),(.782,.009,.042,chrome,metal),(.953,.018,.004,alu,metal)]:
        pipe([side(i,t,s,d) for i in ix],r,c,m,12)
    # Bulwark inner face follows the flare rather than the outboard edge.
    def trimline(i):
        x,y,z=sheer[i]
        k=min(1,y/.27)
        floor=walkz(x)-.023
        if x>3.28:floor+=(z-floor)*min(1,(x-3.28)/1.169)**1.87
        dy=min(y*.93,.102*k+max(0,x-2)*.083*k)
        return [V((x,s*(y-d),h)) for d,h in [(0,z),(.004*k,z+.008),(.015*k,z+.012),
               (.093*k,z+.012),(.112*k,z+.006),(.115*k,z-.007),(dy,floor)]]
    def plank(i):
        p=trimline(i)[-1]
        return [p,V((p.x,0,p.z))]
    grid([trimline(i) for i in ix],lambda i,j,p:color([white,white,white,white,alu,frost,shadow][j],.66 if j==6 else 1),flip=s<0)
    grid([plank(i) for i in ix],0x425762,flip=s<0)
    # Fine sheer stripe on the coaming and reinforced bow shoulder.
    pipe([railpt(sheer[i].x,s,.013,.035) for i in ix],.006,alu,metal,8)
    cap([down(0,j/10,s) for j in range(11)]+[side(0,t,s) for t in ts[1:-1]]+
        trimline(0)+[plank(0)[-1]],navy,s>0)
    # Upper transom reinforcement at both sides of the swim gate.
    panel((-4.256,.848*s,.193),(.669,.271,.035),frost,.046,paint,(-1,0,0),(0,1,0))
    for y in (.661,1.048):
        pipe([(-4.266,s*y,.185),(-4.296,s*y,.185)],.068,black,matte,24)
        ring((-4.298,s*y,.185),.063,.008,chrome,metal,(-1,0,0),n=24)
        panel((-4.301,s*y,.21),(.124,.079,.012),trim,.017,paint,(-1,0,0),(0,1,0))
    pipe([(-4.218,s*1.197,.256),(-4.263,s*1.184,.248),(-4.275,s*1.152,.235),
          (-4.276,s*1.105,.232)],.033,rubber,matte,12,4)

section='02 | Twin shafts, bronze screws and rudders'
for s in sides:
    y=.598*s
    # Leave clearance for the full swept disc, including the side of
    # each blade nearest the keel. Lowest tip stays inside the .6 m draft.
    pipe([(-2.61,y,-.156),(-3.733,y,-.462)],.028,chrome,metal,20)
    pipe([(-2.627,y,-.157),(-3.314,y,-.346)],.051,trim,paint,22,.037)
    panel((-3.504,y,-.325),(.171,.046,.204),trim,.016,metal,bevel=.011)
    pipe([(-3.39,y,-.369),(-3.592,y,-.424)],.054,shadow,metal,24,.041)
    pipe([(-3.686,y,-.462),(-3.821,y,-.462)],.043,0xb48341,metal,26,.033)
    pipe([(-3.816,y,-.462),(-3.859,y,-.462)],.033,0xaf8149,metal,20,.009)
    for k in range(4):
        rows=[]
        for j in range(14):
            t=j/13
            r=.036+.098*t
            band=[]
            for i in range(16):
                a=i*tau/16
                chord=.027+.029*sin(t*pi)-.026*t**9
                dx=cos(a)*chord
                b=k*pi/2+s*(t*.57+dx/r)
                band.append((-3.753+s*dx*(1.07-.71*t)+.006*sin(a)+t*.020,
                             y+sin(b)*r,-.462+cos(b)*r))
            rows.append(band)
        grid(rows,0xc79a55,metal,True,True,flip=s<0)
    post(-4.016,y,-.52,.358,.033,chrome,metal)
    outlines=[]
    for z,cx,r in [(-.557,-4.062,.092),(-.52,-4.039,.135),(-.331,-4.026,.134),(-.313,-4.023,.101)]:
        outlines.append([(cx+u,y+v,z) for u,v in rounded(r,.023,.017)])
    grid(outlines,navy,paint,True,True)

section='03 | Working deck and boarding platform'
# Planks are clipped to the port and starboard inner skins. The centre
# walkway and hatch surfaces sit at the height used by the captain rig.
def room(x):
    y=interp(sheer,along(x)).y
    return y-.129-max(0,x-2)*.084
for j in range(-14,15):
    y=j*.077
    end=3.281
    while room(end)<abs(y)+.038:end-=.016
    start=-4.244
    while room(start)<abs(y)+.038:start+=.044
    spans=[(start,-.965),(1.846,end)] if abs(j)<=12 else [(start,end)]
    for a,b in spans:
        if b<=a:continue
        knots=[a]+[k for k in (1.05,1.31) if a<k<b]+[b]
        cuts=[]
        for m,n in zip(knots,knots[1:]):
            cuts.extend([m+(n-m)*i/9 for i in range(9)])
        cuts.append(b)
        def grain(i,k,p):
            scale=(.45,.92,.99,1,.983,.917,.43)[k]
            return color(wood[j%6],scale*(.95+.044*sin(1.6*i+.71*k+.61*j)))
        def plank_point(x,dy,dz):
            # Scribe the plank ends to the margin board at the bow.
            if b>1.9 and x==b and b<3.28:
                x+=max(-.078,min(.078,(room(x)-abs(y+dy))/(room(x-.01)-room(x+.01))*.02))
            return (x,y+dy,walkz(x)+dz)
        grid([[plank_point(x,dy,dz) for dy,dz in [(-.036,-.025),(-.036,-.002),(-.034,0),
                (-.003,.0004),(.034,0),(.036,-.002),(.036,-.025)]] for x in cuts],grain,matte,flip=True)
for s in sides:
    grid([[(x,s*(room(x)+d),.408) for d in [-.011,.026]] for x in
          [1.942+i*(3.29-1.942)/40 for i in range(41)]],wood[1],matte,flip=s>0)
    for x in (-4.184,-3.37,-2.987,-1.877,2.34,2.93):
        for yy in ([.618,.769,.926] if x<0 else [.154,.306,.46]):
            post(x,s*yy,walkz(x),.0016,.006,0x735237,matte,n=8)

# Integrated swim step, rubber fascia, battened surface and recessed rungs.
panel((-4.356,0,.098),(.273,2.259,.11),navy,.106,bevel=.019)
panel((-4.358,0,.151),(.262,2.236,.036),alu,.101,metal,bevel=.012)
for i in range(-9,10):
    panel((-4.374,.111*i,.174),(.195,.105,.016),wood[i%6],.008,matte,n=2)
panel((-4.266,0,.239),(.062,.953,.096),shadow,.017)
panel((-4.256,0,.28),(.119,.985,.028),alu,.014,metal)
for s in sides:
    pipe([(-4.267,.295*s,.145),(-4.386,.295*s,.038),(-4.425,.295*s,-.118),
          (-4.427,.295*s,-.367)],.021,sub=4)
    pipe([(-4.233,.58*s,.342),(-4.331,.58*s,.344),(-4.394,.58*s,.26),
          (-4.398,.58*s,.165)],.019,sub=5)
    for y in (.509,.918):
        panel((-4.32,s*y,.026),(.137,.04,.134),trim,.018,metal)
for z in (-.046,-.275):
    panel((-4.417,0,z),(.077,.594,.028),alu,.013,metal)
    for i in (-1,0,1):panel((-4.417+.022*i,0,z+.017),(.012,.533,.009),rubber,.003,matte,n=1)

def hinge(x,y,z):
    for k in (-1,1):
        panel((x+.029*k,y,z),(.051,.123,.01),alu,.009,metal,n=2)
        for d in (-.038,.038):post(x+.033*k,y+d,z+.004,.005,.006,trim,metal,n=8)
    pipe([(x,y-.06,z+.008),(x,y+.06,z+.008)],.011)
def dog(x,y,z):
    panel((x,y,z),(.141,.113,.009),black,.019,matte)
    panel((x,y,z+.004),(.127,.099,.011),alu,.016,metal)
    panel((x,y,z+.01),(.097,.071,.008),trim,.013,matte)
    pipe([(x-.034,y,z+.016),(x-.031,y-.024,z+.023),(x+.031,y-.024,z+.023),
          (x+.034,y,z+.016)],.007,chrome,metal,8,3)

for x in (-3.591,-2.391):
    panel((x,0,.289),(1.019,1.108,.012),rubber,.072,matte)
    panel((x,0,.296),(.987,1.078,.014),alu,.062,metal)
    panel((x,0,.302),(.961,1.052,.016),navy,.043)
    panel((x,0,.311),(.931,1.026,.016),0x6f858d,.038)
    for i in range(-5,6):
        l=.53 if i==5 else .842
        panel((x+i*.071,0,.319),(.026,l,.006),0x91a6ac,.012,metal,bevel=.002,n=2)
    for s in sides:
        hinge(x-.453,s*.343,.318)
        dog(x+.341,s*.381,.321)
        for dy in [-.42,0,.42]:
            post(x+dy,s*.478,.321,.003,.008,alu,metal,n=8)
# Recessed, louvred paired storage boxes either side of the open passage.
for s in sides:
    y=s*.771
    panel((-1.483,y,.307),(.806,.528,.043),navy,.056,bevel=.013)
    panel((-1.483,y,.482),(.773,.49,.354),frost,.042,bevel=.012)
    panel((-1.483,y,.654),(.776,.498,.027),rubber,.038,matte)
    panel((-1.483,y,.677),(.803,.519,.052),white,.042,bevel=.016)
    def face(x,z,l,h,c,m=paint):
        panel((x,y,z),(l,h,.013),c,.023,m,(-1,0,0),(0,1,0))
    face(-1.871,.476,.368,.235,trim)
    face(-1.881,.476,.346,.214,black)
    for k in range(5):
        panel((-1.889,y,.398+k*.037),(.306,.027,.02),shadow,.008,metal,(-1,0,.54),(0,1,0),n=2)
    for d in sides:
        panel((-1.875,y+d*.182,.621),(.046,.012,.071),alu,.007,metal,(0,1,0))
    # Matching liferings recessed into the two lids. Alternating bands,
    # keeper straps and a slack floating line return to the chocks.
    center=(-1.488,y,.754)
    ring(center,.186,.049,orange,paint,n=44)
    for j in range(4):
        a=pi*(.167+j*.5)
        ring(center,.186,.051,white,paint,(0,0,1),a,a+.337,6)
        pts=[]
        for k in range(11):
            t=a+.168+k*pi/20
            r=.231+.025*sin(k*pi/10)
            pts.append((center[0]+sin(t)*r,center[1]-cos(t)*r,.758-.016*sin(k*pi/10)))
        pipe(pts,.005,white,matte,6)
    for t in (-1,1):
        panel((-1.488+t*.259,y,.738),(.037,.079,.075),trim,.011)
    # Mooring line runs as a single spiral with a tail led to a cleat.
    cx,cy=-3.535,.809*s
    rope=[]
    for i in range(123):
        t=i/20*tau
        r=.044+t*.00323
        rope.append((cx+r*cos(t),cy+s*r*sin(t),.295))
    rope.extend([(cx+.108,cy+.163*s,.296),(-3.936,1*s,.301),(-4.002,1.014*s,.365)])
    pipe(rope,.0098,0xb69965,matte,7)

section='04 | Guardrails, fairleads and windlass'
def mooring(x,y,h):
    panel((x,y,h+.006),(.33,.128,.016),trim,.026,matte)
    panel((x,y,h+.021),(.303,.108,.021),alu,.017,metal)
    for d in sides:
        post(x+.083*d,y,h+.025,.082,.031,chrome,metal,.023,n=12)
        pipe([(x+.075*d,y,h+.105),(x+.189*d,y,h+.129)],.024,chrome,metal,10,taper=.014)
        for t in sides:post(x+d*.128,y+t*.027,h+.031,.006,.009,trim,metal,n=6)
    pipe([(x-.076,y,h+.106),(x+.076,y,h+.106)],.022)
for s in sides:
    # Leave a clear 850 mm side entry in the way of the aft hatch.
    for group in [(-4.15,-3.521,-2.857),(-1.962,-1.43,-.839),(.918,1.58,2.38,3.022,3.54,3.944,4.218,4.391)]:
        pts=[]
        for x in group:
            p=seat(x,s)
            foot(p,.041)
            dx=.058 if x>0 else 0
            q=V((p.x+dx,p.y,.918+.194*max(0,(x-.92)/3.47)))
            pipe([p,q],.02,chrome,metal,10)
            pipe([p,p.lerp(q,.127)],.026,alu,metal,10)
            pts.append(q)
        for z,r in [(0,.021),(-.215,.013)]:
            row=[p+V((0,0,z)) for p in pts]
            if group[0]<-4:
                h=.918+z
                row=[V((-4.182,s*.583,h)),V((-4.182,s*.949,h)),
                     V((-4.176,s*1.063,h))]+row
            elif group[0]>0:
                row+=[V((4.462,s*.029,1.085+z)),V((4.468,0,1.081+z))]
            pipe(row,r,chrome,metal,10,sub=4)
    panel((-4.176,.588*s,.303),(.132,.126,.028),trim,.019)
    pipe([(-4.176,.588*s,.31),(-4.182,.583*s,.918)],.021)
    for x in (-4.013,-3.078,2.58):mooring(x,s*(.993 if x<0 else .934),walkz(x))
    for x in (-3.535,-1.43):
        p=seat(x,s)
        y=s*1.321
        pipe([(p.x,p.y,.822),(p.x,p.y-.019*s,.912),(p.x,p.y+.023*s,.947),
              (x-.014,y,.744),(x,y,.626)],.011,0xa78254,matte,8,4)
        post(x,y,.181,.412,.071,white,paint,n=14)
        for z in (.159,.579):
            post(x,y,z,.046,.072,navy,paint,n=14)
        post(x,y,.122,.041,.04,navy,paint,.071,n=14)
        post(x,y,.62,.036,.071,navy,paint,.026,n=14)
        pipe([(x-.031,y,.651),(x,y,.694),(x+.031,y,.651)],.009,trim,matte,8,4)
    for x in (-.367,.391):
        # Handhold attached to the pilot house rather than a loose rail.
        pipe([(x-.158,.997*s,.955),(x-.131,1.062*s,.977),(x,1.078*s,.978),
              (x+.131,1.062*s,.977),(x+.158,.997*s,.955)],.015,sub=4)
    # Protected side walkway and reinforced chafe plate.
    pipe([(-.83,1.146*s,.346),(-.82,1.158*s,.385),(-.724,1.165*s,.409),
          (.792,1.164*s,.541),(.938,1.164*s,.547)],.018,chrome,metal,10,4)
    # Rope guide rollers under the central bow platform.
    panel((3.876,.152*s,.669),(.534,.097,.108),shadow,.017,paint,normal=(-.26,0,1))
    pipe([(4.016,.082*s,.707),(4.016,.212*s,.707)],.053,rubber,matte,18)
# Raised chain locker and paired, captive anchor warps at the stem.
for z,l,w,c in [(.486,.94,1.09,navy),(.566,.91,1.064,frost),(.625,.939,1.087,alu)]:
    panel((3.127,0,z),(l,w,.163 if z<.5 else .094 if z<.59 else .044),c,.057,bevel=.011)
for s in sides:
    panel((3.288,.312*s,.648),(.438,.342,.015),trim,.041,matte)
    panel((3.288,.312*s,.658),(.411,.314,.014),white,.031)
    dog(3.16,.312*s,.666)
    hinge(3.476,.312*s,.664)
for z,h,r,c in [(.646,.04,.169,rubber),(.686,.043,.147,alu),(.729,.06,.108,chrome),
                (.789,.024,.136,trim),(.813,.021,.123,alu),(.834,.009,.065,chrome)]:
    post(2.904,0,z,h,r,c,metal,n=28)
for s in sides:
    pipe([(2.909,.109*s,.759),(3.219,.119*s,.712),(3.685,.146*s,.734),
          (4.017,.147*s,.769),(4.116,.136*s,.711)],.018,0x927a58,matte,10,5)
    pipe([(4.078,.144*s,.739),(4.131,.141*s,.727),(4.19,.131*s,.761)],.019,alu,metal,10,4)

section='05 | Reverse-rake wheelhouse'
A,H=-1.04,1.995
sillz=1.052
# The glass plane, inner headroom, door reveal and helm sightline match
# MarineBridge.plan.ship and the two animated pantograph carrier planes.
def outline(s,z):
    k=(z-sillz)/(H-sillz)
    w=.99-.062*k if k>=0 else .99-.034*(z-sillz)
    front=1.784+.184*k if k>=0 else 1.784-.176*(z-sillz)
    return [V((front,0,z)),V((front,s*.69*w,z)),V((front-.278,s*w,z)),
            V((.388-.114*k,s*w,z)),V((A,s*w,z)),V((A,s*.416,z))]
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
    grid([rim,[p.lerp(x,.015) for x in rim]],0x477482,glass,True,flip=flip)
    grid([[p.lerp(x,.015) for x in rim],[p for x in rim]],0x5f93a5,glass,True,flip=flip)


for s in sides:
    for z0,z1,c in [(.264,.436,frost),(.436,.467,navy),(.467,.479,orange),
                    (.479,.972,white),(.972,1.012,frost),(1.012,sillz,trim)]:
        grid([outline(s,z0),outline(s,z1)],c,flip=s<0,smooth=False)
    a,b=outline(s,sillz),outline(s,H)
    for j in range(5):
        def point(u,v):
            return a[j].lerp(a[j+1],u).lerp(b[j].lerp(b[j+1],u),v)
        normal=(a[j+1]-a[j]).cross(b[j]-a[j]).normalized()*s
        width=((a[j+1]-a[j]).length+(b[j+1]-b[j]).length)*.5
        window(point,normal,width,H-sillz,s<0)
    for j in [1,2,4]:
        pipe([outline(s,z)[j] for z in [.422,1.045,1.052,H]],.022,frost,paint,10)
    for z,r,c,m in [(1.014,.017,rubber,matte),(1.036,.011,chrome,metal)]:
        path=outline(s,z)
        path=[p+V((.011,0,0)) if j<2 else p+V((0,.012*s,0))
              for j,p in enumerate(path)]
        pipe(path,r,c,m)
    # The door sill, grab rails and running instruments are runtime components.
    # The forehatches and two bays of louvres have real projecting flanges.
    n=V((1,0,.176)).normalized()
    center=V((1.847,s*.335,.689))
    for d,w,l,c,mat in [(0,.448,.357,rubber,matte),(.018,.423,.331,alu,metal),
                        (.032,.389,.303,white,paint)]:
        panel(center+n*d,(w,l,.031),c,.038,mat,n,(0,1,0))
    for t in sides:
        panel((1.873,s*.328+t*.141,.83),(.088,.041,.03),trim,.008,metal,n,(0,1,0))
    pipe([(1.929,.333*s-.078,.596),(1.958,.333*s-.061,.596),(1.958,.333*s+.061,.596),
          (1.929,.333*s+.078,.596)],.009,sub=4)
    def wall(x,z,l,h,r,c,m=paint,d=.017):
        panel((x,s*(.99-.034*(z-sillz)+d),z),(l,h,.027),c,r,m,(0,s,.034))
    wall(-.674,.716,.516,.299,.032,navy)
    wall(-.674,.716,.482,.251,.023,black,matte,.03)
    for j in range(6):
        panel((-.674,1.05*s,.619+.037*j),(.446,.028,.019),alu,.009,metal,(0,s,.611),n=3)
    for x in (-.017,.929):
        wall(x,.719,.763,.349,.032,trim,matte)
        wall(x,.719,.723,.321,.023,frost,paint,.034)
        wall(x,.719,.679,.269,.017,white,paint,.051)
        wall(x,.631,.136,.042,.011,trim,matte,.067)
        for dx in [-.243,.243]:wall(x+dx,.849,.089,.044,.008,alu,metal,.067)
    pipe([(-.977,.991*s,1.025),(-.92,1.056*s,1.078),(-.826,1.077*s,1.091),
          (1.289,1.074*s,1.091),(1.387,1.052*s,1.078),(1.426,.982*s,1.029)],.016,sub=5)
    for x in (-.616,.069,.767,1.28):pipe([(x,.979*s,1.079),(x,1.078*s,1.092)],.014)
panel((.408,0,.326),(2.897,1.894,.082),trim,.057,paint)
panel((-.992,0,.302),(.188,.839,.023),alu,.008,metal)

section='06 | Hardtop, searchlights and radar gantry'
# Bevelled overhangs and a dark drip edge. Soft corners follow the
# three front panes without interrupting the reverse-rake sightline.
def roof(profiles,c,m=paint):
    grid([[(.468+u,v,z) for u,v in rounded(r,w,b,9)] for z,r,w,b in profiles],c,m,True,True)
roof([(1.981,1.479,.934,.16),(1.993,1.559,.981,.213),(2.014,1.618,1.046,.282),
      (2.026,1.635,1.057,.292)],navy)
roof([(2.019,1.626,1.054,.294),(2.031,1.644,1.069,.291),(2.074,1.652,1.072,.291),
      (2.111,1.633,1.059,.28),(2.128,1.578,1.004,.224),(2.143,1.418,.883,.184)],frost)
roof([(2.04,1.648,1.071,.289),(2.047,1.652,1.074,.292)],alu,metal)
for z,l,w,c in [(2.15,.884,.958,trim),(2.163,.847,.922,alu),(2.176,.809,.884,rubber),
                (2.186,.768,.833,0x1e353f)]:
    panel((.819,0,z),(l,w,.022),c,.044)
for k in range(-3,4):
    for j in range(-2,3):
        panel((.819+k*.106,j*.159,2.197),(.1,.153,.004),0x284959 if (k+j)%2 else 0x274556,.006,n=1)
for s in sides:
    # Continuous grab rails, sealed navigation lights and service searchlights.
    for x in (-.918,-.198,.626,1.382):
        foot((x,s*.829,2.135))
        post(x,s*.829,2.145,.109,.017)
    pipe([(-1.015,.829*s,2.138),(-1.012,.829*s,2.217),(-.969,.829*s,2.254),
          (-.846,.829*s,2.254),(1.381,.829*s,2.254),(1.497,.829*s,2.25),
          (1.556,.829*s,2.206),(1.562,.829*s,2.13)],.019,sub=4)
    p=.93*s
    for z,l,w,h,c in [(2.127,.251,.143,.052,trim),(2.179,.205,.129,.069,0xcb3026 if s>0 else 0x1aaf6f),
                      (2.222,.222,.132,.022,black),(2.233,.228,.141,.014,alu)]:
        panel((.544,p,z),(l,w,h),c,.041)
    p=.515*s
    panel((1.804,p,2.157),(.274,.227,.052),trim,.032)
    post(1.813,p,2.171,.069,.076,alu,metal)
    for x,r,c in [(1.741,.086,navy),(1.792,.087,trim),(1.868,.102,alu),(1.91,.094,rubber),(1.931,.088,white)]:
        pipe([(x-.048,p,2.285),(x,p,2.285)],r,c,paint if c!=alu else metal,20)
    for t in sides:pipe([(1.769,p+t*.087,2.166),(1.786,p+t*.087,2.291)],.018,alu,metal)
    panel((-1.084,s*.577,2.05),(.109,.278,.092),navy,.019)
    for j in range(4):
        pipe([(-1.139,s*.577-.089+j*.059,2.048),(-1.152,s*.577-.089+j*.059,2.048)],.024,white,paint,14)
    for x in [-.748,.116]:
        panel((x,.567*s,2.159),(.169,.151,.059),trim,.018)
        pipe([(x,.567*s,2.184),(-.266,.432*s,2.744)],.038,alu,metal,12)
    pipe([(-.743,.557*s,2.188),(-.26,.602*s,2.556),(.117,.557*s,2.188)],.021,chrome,metal,10)
    post(-.241,.678*s,2.756,.136,.029,alu,metal,.017)
    post(-.241,.678*s,2.882,.728,.009,black,matte,.004,n=8)
panel((-.241,0,2.74),(.302,1.545,.089),navy,.046,bevel=.016)
panel((-.241,0,2.783),(.285,1.526,.023),frost,.041)
post(-.241,0,2.793,.054,.176,trim,matte,n=32)
for profile,c in [([(2.842,.184),(2.863,.248),(2.916,.263)],white),
                  ([(2.914,.263),(2.929,.266)],navy),
                  ([(2.928,.266),(2.988,.255),(3.017,.212),(3.046,.149),(3.056,.012)],white)]:
    grid([[(-.241+r*cos(j*tau/48),r*sin(j*tau/48),z) for j in range(48)]
           for z,r in profile],c,paint,True,True)
post(-.948,0,2.122,.041,.077,alu,metal)
post(-.948,0,2.16,.405,.023,chrome,metal,.017)
for z,r,h,c in [(2.561,.047,.025,navy),(2.586,.047,.061,white),(2.647,.051,.022,trim)]:
    post(-.948,0,z,h,r,c,paint)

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
