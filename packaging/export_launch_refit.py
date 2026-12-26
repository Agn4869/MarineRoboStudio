"""Kestrel 108. Metric, ENU, X forward and Z zero at the design waterline.

Rebuild: python packaging/export_launch_refit.py --blend Kestrel-108.blend
The hull offsets and glazing follow the simulator's existing Kestrel. Rail
arrangement, two-colour topsides and equipment are informed by the Chasewell
patrol launch https://www.hamiltonjet.com/assets/main/hybrid-patrol-pilot.pdf
This is an illustrative model, not construction data.
"""
from pathlib import Path
from math import atan2, sqrt, hypot
from tempfile import TemporaryDirectory
from random import Random
import json
import sys
import subprocess
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_pier_refit import (Part,group,save_master,finish,args,scene,coast,bpy,
    Vector,pi,tau,sin,cos,Image,ImageDraw,ImageFont,np,anodised,chromium,gasket,
    shell,steel,bright,gunmetal,brass)

if args.out==coast/'pier-refit.glb':
    args.out=coast/'launch-hull.glb'

V=Vector
Z=V((0,0,1));X=V((1,0,0));Y=V((0,1,0))
cold,ice,white=0xb9c6c9,0xe0e7e4,0xeff2ea
black,gun,ink,seal=0x111c21,0x34454d,0x162f3a,0x232c2f
orange,yellow,rust=0xfa571d,0xf5bd4c,0x9f4321
blue,teal,foam=0x204559,0x2e6572,0x86b8b1
darksteel=0x647981
rng=Random(381)
hull=Part('K108_Hull',finish('Blue grey polyurethane',.32,.122))
coat=Part('K108_Cabin',shell)
deck=Part('K108_Nonskid',finish('Cast nonskid',.76,.07))
metal=Part('K108_Inox',chromium)
rubber=Part('K108_Gasket',gasket)
port=Part('K108_Panes',finish('Laminated glazing',.105,.43))
alloy=Part('K108_Outfit',anodised)
fix=Part('K108_Fasteners',chromium)
life=Part('K108_Rescue',shell)
cord=Part('K108_Lines',gasket)

def labels():
    atlas=Image.new('RGBA',(1024,1024),(0,0,0,0))
    p=ImageDraw.Draw(atlas)
    for j,(text,size,ink,bg) in enumerate([
        ('K E S T R E L',132,'#f7f5ec',None),('K   1 0 8',162,'#fff5e6',None),
        ('KESTREL     /     108',92,'#143345','#e6e8dc'),
        ('WATERJET   01',113,'#e7e1ca','#1b3339'),('WATERJET   02',113,'#e7e1ca','#1b3339'),
        ('RESCUE',157,'#ffffff','#de491b'),('ENGINE ACCESS',109,'#d8d8cb','#1b2c35'),
        ('KEEP  CLEAR',127,'#242626','#f6b740')]):
        yy=j*128
        if bg:
            p.rounded_rectangle((1,yy+2,1022,yy+125),radius=13,fill=bg)
        try: font=ImageFont.truetype('arialbd.ttf',size)
        except OSError: font=ImageFont.load_default(size)
        p.text((512,yy+61),text,fill=ink,font=font,anchor='mm')
    with TemporaryDirectory() as tmp:
        path=str(Path(tmp)/'Kestrel-markings.png')
        atlas.save(path)
        im=bpy.data.images.load(path)
        im.pack()
    mat=finish('Launch markings',.53,image=im)
    mat['use_uv']=1
    mat.blend_method='CLIP'
    nodes=mat.node_tree.nodes
    cmp=nodes.new('ShaderNodeMath')
    cmp.operation='GREATER_THAN'
    cmp.inputs[1].default_value=.422
    mat.node_tree.links.new(nodes.get('Image Texture').outputs['Alpha'],cmp.inputs[0])
    mat.node_tree.links.new(cmp.outputs[0],nodes.get('Principled BSDF').inputs['Alpha'])
    return Part('K108_Livery',mat)
mark=labels()

def text(i,p,w,h):
    mark.mesh([V(p)+V(w)*(u-.5)+V(h)*(v-.5) for u,v in uv],[(0,1,2,3)],white,
             uv=[(.004+u*.992,1-(i+.018+.964*(1-v))/8) for u,v in uv])

uv=[(0,0),(1,0),(1,1),(0,1)]
def quilt(part,lines,col,smooth=True,flip=False,tone=1):
    n=len(lines[0])
    quads=[(k,k+1,k+n+1,k+n) for i in range(len(lines)-1) for j in range(n-1) for k in [i*n+j]]
    part.mesh([p for row in lines for p in row],
              [tuple(reversed(f)) for f in quads] if flip else quads,col,smooth,tone=tone)

def torus(part,p,axis,R,r,col,n=24,m=7,ratio=1):
    mat=V(axis).to_track_quat('Z','Y').to_matrix()
    part.loft([[V(p)+mat@V(((R+r*cos(t))*ratio*cos(a),(R+r*cos(t))*sin(a),r*sin(t)))
       for k in range(m) for t in [tau*k/m]] for j in range(n) for a in [tau*j/n]],
       col,True,True,False)

def bend(part,pts,r,c,fillet=.066,n=8):
    a=list(map(V,pts))
    path=[a[0]]
    for x,p,y in zip(a,a[1:],a[2:]):
        d=min(fillet,(x-p).length*.45,(y-p).length*.45)
        l=p+(x-p).normalized()*d
        h=p+(y-p).normalized()*d
        path.extend(l*(1-t)**2+2*p*t*(1-t)+h*t*t for t in (0,.251,.5,.749,1))
    part.path([*path,a[-1]],r,c,n)

def bolt(p,d=Z,r=.01):
    fix.cyl(p,V(p)+V(d)*(.79*r),r,bright,6)

def foot(p,r=.05):
    rubber.cyl(V(p)-Z*.011,V(p)+Z*.012,r,black,12)
    metal.cyl(V(p)+Z*.012,V(p)+Z*.029,r*.944,steel,12)
    for t in range(3):
        a=t*tau/3
        bolt(V(p)+V((.695*r*cos(a),.695*r*sin(a),.028)),Z,.14*r)

# x, half-beam, sheer, chine half-beam, chine height, keel. Additional sections
# are calculated using a shape-preserving cubic through the working offsets.
table=np.array([
 [-5.4,1.435,1.06,1.32,.032,-.45],[-4.76,1.495,1.07,1.36,.016,-.52],
 [-3.3,1.54,1.08,1.403,.018,-.594],[-1.58,1.56,1.105,1.414,.042,-.667],
 [.15,1.56,1.16,1.402,.086,-.71],[1.14,1.548,1.263,1.361,.135,-.702],
 [2.05,1.49,1.385,1.28,.183,-.647],[2.87,1.377,1.537,1.149,.255,-.535],
 [3.57,1.289,1.676,1.08,.379,-.362],[4.21,1.117,1.784,.915,.532,-.063],
 [4.73,.86,1.858,.672,.698,.233],[5.07,.568,1.898,.371,.827,.504],
 [5.29,.256,1.925,.094,.975,.856],[5.4,.002,1.935,.001,1.793,1.791]])
slopes=np.diff(table,axis=0)/np.diff(table[:,0,None],axis=0)
grad=np.zeros_like(table)
grad[0]=slopes[0];grad[-1]=slopes[-1]
for i in range(1,len(table)-1):
    a,b=slopes[i-1:i+1]
    grad[i]=np.divide(2*a*b,a+b,out=np.zeros_like(a),where=a*b>0)
def at(x):
    i=max(0,min(len(table)-2,int(np.searchsorted(table[:,0],x))-1))
    dx=table[i+1,0]-table[i,0]
    t=(x-table[i,0])/dx
    return table[i]*(1+2*t)*(1-t)**2+table[i+1]*(3-2*t)*t**2+dx*t*(1-t)*((1-t)*grad[i]-t*grad[i+1])
def side(x,s,t,off=0):
    _,w,h,v,k,b=at(x)
    w1=v+(w-v)*t+sin(pi*t)*(.033-.096*max(0,min(1,(x-1.6)/3.35)))*w
    return V((x,s*(w1+off),k+(h-k)*t))
def sole(x,s,t):
    _,w,h,v,k,b=at(x)
    return V((x,s*v*t,b+(k-b)*t+sin(pi*t)*(.044+.074*max(0,min(1,(x-1.2)/3.4)))*v))
def deckp(x,s,t):
    _,w,h,*_=at(x)
    return V((x,s*t*w*.968,h+.017-.036*t*t))
xx=[x for a,b in zip(table,table[1:]) for x in np.linspace(a[0],b[0],6,endpoint=False)]+[5.4]
for s in [-1,1]:
    def strip(func,m,c,start,end,n=3):
        quilt(m,[[func(x,s,t) for t in np.linspace(start,end,n+1)] for x in xx],c,True,s<0)
    strip(sole,hull,0x24363e,0,1,6)
    for c,a,b in [(0x274457,0,.11),(0xe1dfd1,.11,.138),(blue,.138,.772),
                  (teal,.772,.797),(0xd1d6cf,.797,1)]:
        strip(side,hull,c,a,b)
    strip(deckp,deck,0x667a80,1,0,4)
    # Hollow spray knuckles and two pairs of triangular running strakes.
    for ratio in (.401,.769,1):
        p=[sole(x,s,ratio) for x in xx if x<(5.176 if ratio==1 else 4.71)]
        f=[V((0,s*.024,-.023)),V((0,s*.046,.001))]
        quilt(hull,[[q,q+f[0],q+f[1],q] for q in p],0x47616a,False,s<0)
    for i,prof in enumerate([
        [(-.016,.0),(.018,.015),(.059,-.012),(.067,-.062),(.046,-.115),(.017,-.133),(-.032,-.116)],
        [(-.061,-.011),(-.059,.011),(.003,.016),(.027,.006),(.034,-.005)]]):
        quilt(rubber if not i else metal,[[V((x,s*(w+d),h+z)) for d,z in prof]
              for x,w,h,*_ in map(at,xx)],seal if not i else steel,True,s>0)
    for off,z,r,c in [(.069,-.06,.009,0x475053),(.039,-.129,.009,gunmetal)]:
        metal.path([V((x,s*(w+off),h+z))for x,w,h,*_ in map(at,xx[:-1])],r,c,7)
    # Painted registration follows the flare. The decal remains on the hull
    # even at the sharp changes in tangent just aft of the stem.
    for idx,x0,x1 in [(0,-3.107,-1.01),(1,3.032,4.238)]:
        for i in range(22):
            pts=[];tex=[]
            for u,v in uv:
                k=(i+u)/22
                x=x0+(x1-x0)*(k if s<0 else 1-k)
                pts.append(side(x,s,.374+v*.222,.007))
                tex.append((k,1-(idx+.01+(1-v)*.98)/8))
            mark.mesh(pts,[(0,1,2,3)],white,uv=tex)
    for start,w,c in [(-4.652,.434,orange),(-4.149,.096,ice),(-3.957,.035,foam)]:
        quilt(coat,[[side(x+.547*t,s,t,.008) for t in np.linspace(.138,.777,12)]
              for x in (start,start+w)],c,True,s<0)
    for x in [-5.146,-3.486,-.546,1.627,2.438]:
        p=side(x,s,.614,.006)
        q=side(x+.038,s,.614)
        yaw=atan2(q.y-p.y,.038)
        alloy.box(p,(.301,.048,.128),steel,.014,.02,rot=(0,0,yaw))
        rubber.box(p+Y*s*.026,(.255,.018,.078),black,.007,.012,rot=(0,0,yaw))
        metal.cyl(p-X*.102+Y*s*.035,p+X*.102+Y*s*.035,.013,steel,7)
    back=[sole(-5.4,s,t) for t in np.linspace(0,1,7)]+[side(-5.4,s,t) for t in np.linspace(.08,1,12)]
    hull.mesh([*back,deckp(-5.4,s,0)],[tuple(range(len(back)+1))],blue)

# The K108's forward wheelhouse carries a stepped coachroof. The front pane
# coordinates are shared with the two moving wiper pivots. Leave the centre
# passage clear to the companionway sill and the live wheelhouse door.
def half(x,w,corner,y,aft,z):return [V(p) for p in
    [(x,0,z),(x,w,z),(corner,y,z),(aft,y,z),(aft,0,z)]]
lower=half(2.68,.74,2.12,1.31,-3.39,.96)
sill=half(2.57,.835,1.982,1.306,-3.29,1.97)
lint=half(2.047,.736,1.554,1.172,-3.079,2.89)
eave=half(2.157,.804,1.634,1.264,-3.205,2.94)
def cut(t):
    u=min(1,max(0,(t-.432)/.078))
    return u*u*(3-2*u)

def face(line,j,t,s):
    p=line[j].lerp(line[j+1],t)
    p.y*=s
    if p.z>2.64:
        p.z-=.228*(cut(t) if j==2 else int(j==3))
    return p

def bay(j,s,a,b,z0,z1):
    def p(u,v,offset):
        t=a+(b-a)*u+(.014*v if j==2 else 0)
        l=face(sill,j,t,s)
        h=face(lint,j,t,s)
        d=face(sill,j,1,s)-face(sill,j,0,s)
        n=d.cross(h-l).normalized()*s
        return l.lerp(h,z0+(z1-z0)*v)+offset*n
    dx=(p(1,0,0)-p(0,0,0)).length
    dz=(p(0,1,0)-p(0,0,0)).length
    def frame(d,r,h):
        pts=[]
        for k,(u,v) in enumerate([(1,1),(0,1),(0,0),(1,0)]):
            for m in range(5):
                t=(k+m/4)*pi/2
                pts.append(p(u+((1-2*u)*(r+d)+r*cos(t))/dx,
                         v+((1-2*v)*(r+d)+r*sin(t))/dz,h))
        return pts
    loops=[frame(*v) for v in [(0,.0001,0),(.002,.052,.006),(.014,.046,.025),
              (.037,.035,.027),(.043,.032,.018),(.056,.028,.012)]]
    for n,(part,c) in enumerate([(coat,gun),(rubber,black),(alloy,darksteel),(metal,steel),(rubber,seal)]):
        part.loft(loops[n:n+2],c,False,False,False)
    port.mesh(loops[-1],[tuple(range(len(loops[-1])))],0x6d92a0)
    if j==2:
        for u in (.17,.83):
            bolt(p(u,.015,.025),V((0,s,0)),.006)

for s in (-1,1):
    for j,panels in enumerate([[(.055,.943)],[(.085,.914)],[(.018,.215),(.243,.403),
                        (.535,.654),(.675,.794),(.815,.951)],[(.048,.551)]]):
        end=.641 if j==3 else 1.
        steps=sorted({0.,end,*[t for pair in panels for t in pair],
                      *([.432,.447,.467,.481,.493,.51] if j==2 else [])})
        quilt(coat,[[face(a,j,t,s) for a in (lower,sill)] for t in steps],cold,False,s>0)
        quilt(rubber,[[face(a,j,t,s) for a in (lint,eave)] for t in steps],gun,False,s>0)
        def fill(l,r,b=0,t=1):
            if r-l<.0001:return
            rows=[]
            for u in (l,r):
                row=[]
                for v in (b,t):
                    shift=.014*v if j==2 and .001<u<.999 else 0
                    row.append(face(sill,j,u+shift,s).lerp(face(lint,j,u+shift,s),v))
                rows.append(row)
            quilt(coat,rows,ink if j!=3 else gun,False,s>0)
        last=0
        for a,b in panels:
            v0,v1=(.144,.872) if j==2 and a>.51 else (.107,.909)
            border=[last]+[k for k in steps if last<k<a]+[a]
            for l,r in zip(border,border[1:]):fill(l,r)
            fill(a,b,0,v0);fill(a,b,v1,1)
            bay(j,s,a,b,v0,v1)
            last=b
        fill(last,end)
        if j==3:steps.append(1.)
        brim=[]
        for t in steps:
            p=face(eave,j,t,s)
            v=V((p.x*.028,p.y*.062,0))
            brim.append([p,p+v*.48+Z*.004,p+v*.74+Z*.023,p+v*.78+Z*.049,
                       p+v*.67+Z*.074,p+v*.36+Z*.093,p+Z*.101])
        quilt(coat,brim,ice,True,s>0)
        rubber.path([r[1]+Z*.011 for r in brim],.017,gun,8)
        metal.path([r[-2] for r in brim],.008,steel,6)
        if j<3:
            crown=[]
            for row in brim:
                p=row[-1]
                crown.append([V((p.x,p.y*(1-t),p.z+.024*(1-(1-t)**2))) for t in (0,.32,.63,1)])
            if j>0:quilt(coat,crown,ice,True,s>0)
    # Rain drip strip, vented engine-room air intake, latches and hull-side walkway.
    bend(metal,[(-3.281,s*1.314,1.793),(-1.815,s*1.325,1.804),
           (-.52,s*1.325,1.817),(.965,s*1.325,1.857),(1.97,s*1.319,1.906),
           (2.57,s*.842,1.942)],.022,steel)
    for x in (-2.862,-2.296):
        rubber.box((x,s*1.322,1.483),(.534,.054,.417),gun,.012,.031)
        for j in range(9):
            alloy.box((x,s*1.36,1.302+.042*j),(.486,.073,.014),steel,
                      rot=(s*.38,0,0))
        for k in (-1,1):
            for z in (1.298,1.66):bolt((x+.245*k,s*1.351,z),Y*s,.009)
    for x in (.126,.998):
        rubber.box((x,s*1.313,1.58),(.793,.037,.402),seal,.008,.019)
        coat.box((x,s*1.339,1.58),(.771,.041,.378),ice,.013,.041)
        rubber.box((x,s*1.369,1.583),(.125,.02,.083),gun,.007)
        metal.box((x,s*1.387,1.582),(.101,.013,.019),bright,.004)
        for k in (-1,1):
            metal.cyl((x+.251*k-.037,s*1.372,1.42),(x+.251*k+.037,s*1.372,1.42),.013,steel,8)
    bend(rubber,[(-.445,s*1.318,1.143),(-.452,s*1.325,1.863),
                 (-.61,s*1.29,2.036),(-.756,s*1.189,2.637)],.012,ink)
    for x in (-.717,-1.825):
        bend(metal,[(x,s*1.295,1.382),(x,s*1.391,1.382),
                    (x,s*1.391,1.748),(x,s*1.295,1.748)],.015,bright,.037)
    text(2,(-1.273,s*1.327,1.629),X*(-s*.879),Z*.129)
    for x in (-1.518,-1.317,-1.116):
        rubber.box((x,s*1.347,1.405),(.139,.045,.145),gun,.008)
        for k in range(4):metal.box((x,s*1.376,1.358+k*.032),(.099,.016,.013),steel)
    # Aft jamb: paired handholds, threshold grips and a drip channel.
    bend(metal,[(-3.357,s*.539,1.392),(-3.492,s*.539,1.392),
             (-3.414,s*.539,2.305),(-3.182,s*.539,2.305)],.019,bright,.048)
    for z in (1.472,2.206):
        metal.cyl((-3.39+.15*(z-1.44),s*.541,z),(-3.513+.108*(z-1.44),s*.541,z),.021,steel,10)
    alloy.box((-3.165,s*.776,2.587),(.148,.723,.121),ink,.017)
    coat.box((-3.249,s*.776,2.587),(.041,.605,.082),ice,.011)
    for j in range(6):metal.box((-3.276,s*(.546+.091*j),2.587),(.009,.014,.073),bright)
    # Fixture seats at actual roof elevation, below the external A-frame kit.
    d=1.027*s
    rubber.box((1.273,d,3.063),(.389,.217,.068),seal,.019,.047)
    alloy.cyl((1.273,d,3.081),(1.273,d,3.128),.094,gun,18)
    life.cyl((1.273,d,3.127),(1.273,d,3.239),.075,0xdb291c if s>0 else 0x089459,20)
    coat.cyl((1.273,d,3.237),(1.273,d,3.266),.086,ice,20)
    # Rotating-beacon shaped optics and recessed LED reflectors.
    a=V((1.702,s*.908,3.238))
    alloy.lathe(a,X,[(-.129,.074),(-.105,.113),(.091,.149),
        (.142,.142),(.147,.112),(.119,.112)],gun,24)
    metal.cyl(a+X*.117,a+X*.136,.102,bright,24)
    for k in range(7):
        p=a+V((.135,.063*cos(k*tau/7),.063*sin(k*tau/7)))
        coat.cyl(p,p+.017*X,.018,white,10)
    for k in (-1,1):
        metal.cyl(a+V((0,k*.144,-.21)),a+V((0,k*.144,.018)),.018,steel,8)
        metal.cyl(a+k*.102*Y,a+k*.164*Y,.037,bright,12)
    metal.box((1.702,s*.908,3.053),(.17,.337,.034),steel,.006)
    for j in (0,1):
        x=.677-j*.51
        rubber.box((x,s*.417,3.059),(.421,.441,.062),blue,.018,.047)
        for k in range(5):
            deck.box((x,s*(.26+.078*k),3.096),(.369,.059,.013),darksteel,.003)
# Close the thin underside of the roof above the open passage.
coat.box((-3.055,0,2.683),(.303,1.107,.131),cold,.021)

# TIG-welded bent tube pulpits, two walk-through gates and return rails.
for s in (-1,1):
    for xs in [[-5.306,-4.665,-3.522,-2.613,-1.631],[1.151,2.023,2.869,3.62,4.211,4.741,5.044]]:
        hi=[];lo=[]
        for x in xs:
            p=deckp(x,s,.922)
            q=deckp(x,s,.958)+Z*(.641 if x<0 else .539-.16*max(0,x-3.66)/1.41)
            foot(p,.053)
            metal.cyl(p,q,.019,bright,10)
            alloy.cyl(p+.017*Z,p+Z*.088,.029,darksteel,10,.023)
            for f in (.47,.975):
                m=p.lerp(q,f)
                metal.cyl(m-Z*.022,m+Z*.016,.025,steel,8)
            hi.append(q);lo.append(p.lerp(q,.47))
        if xs[0]<0:
            hi=[V((-5.308,s*.496,1.078)),V((-5.308,s*.496,1.693)),*hi]
            lo=[V((-5.308,s*.496,1.356)),*lo]
            foot(hi[0],.064)
            metal.cyl(hi[0],lo[1],.018,bright,9)
            metal.cyl(V((-5.306,s*1.295,1.065)),lo[0],.017,steel,8)
        else:
            hi.extend([V((5.192,s*.316,2.307)),V((5.239,s*.191,2.251)),V((5.239,s*.191,1.922))])
        bend(metal,hi,.023,bright,.137,10)
        bend(metal,lo,.012,steel,.115,8)
    for x in [-4.944,-1.602,2.615,4.56]:
        p=deckp(x,s,.812)
        rubber.box(p+Z*.021,(.354,.139,.032),seal,.005,.033)
        alloy.box(p+Z*.041,(.338,.123,.018),steel,.004,.026)
        for j in (-1,1):
            q=p+j*X*.082+Z*.048
            metal.lathe(q,Z,[(0,.044),(.016,.044),(.023,.036),(.076,.03),(.093,.039)],bright,10)
            for k in (-1,1):bolt(q+j*X*.052+Y*k*.032)
        metal.lathe(p+Z*.134,X,[(-.219,.016),(-.212,.024),(-.113,.034),(.113,.034),
                (.212,.024),(.219,.016)],bright,12)
    # Two aft hatches, toe rail and a tapered step over each driveline.
    t=V((-4.307,s*.918,1.064))
    rubber.box(t,(1.336,.668,.034),ink,.008,.09)
    for j in range(3):
        p=V((-4.578+j*.418,s*1.285,1.048))
        alloy.box(p,(.333,.081,.044),gun,.009,.017)
    metal.path([deckp(x,s,.971)+Z*.031 for x in xx if x<5.26],.022,steel)
    # Removable stern line, tow eyes and scupper baskets.
    p=V((-5.429,s*1.211,.816))
    alloy.box(p,(.053,.298,.191),darksteel,.011)
    torus(metal,p-X*.062,Y,.051,.017,bright,18)
    for k in (-1,1):bolt(p+Y*.094*k-X*.027,-X,.017)
    for z in [.571,.731]:
        rubber.box((-5.419,.296*s,z),(.048,.283,.096),black,.012)
        metal.box((-5.448,.296*s,z+.024),(.028,.266,.024),steel,.007)
    # Bolted mounting rings meet the existing articulated jet/saddle axes.
    p=V((-5.412,.74*s,.35))
    rubber.lathe(p,-X,[(-.013,.362),(.017,.367),(.027,.333)],ink,32)
    metal.lathe(p,-X,[(.022,.349),(.041,.351),(.054,.321),(.055,.273)],steel,32)
    for k in range(12):
        a=tau*k/12
        bolt(p+V((-.054,.322*cos(a),.322*sin(a))),-X,.017)
    alloy.box((-5.447,.758*s,.884),(.122,.811,.168),gun,.021)
    text(3+int(s>0),(-5.514,.758*s,.873),-Y*.625,Z*.095)
    # A three-sided jet service grab. No bars in the nozzle sweep volume.
    bend(metal,[(-5.404,s*.332,.931),(-5.551,s*.332,.989),
                 (-5.551,s*1.169,.989),(-5.399,s*1.169,.93)],.019,steel,.059,9)
    for k in (-1,1):
        for i in range(4):
            x=-5.073+.334*i
            alloy.box((x,k*.479,1.098),(.13,.031,.019),steel,.004)

# A split central engine hatch with raised margin, recessed pull latches and hinges.
rubber.box((-4.374,0,1.097),(1.593,1.009,.063),black,.014,.082)
for j in (-1,1):
    x=-4.381+j*.388
    alloy.box((x,0,1.13),(.761,.982,.044),steel,.011,.065)
    deck.box((x,0,1.154),(.714,.922,.019),0x555f63,.006,.047)
    for s in (-1,1):
        rubber.box((x+.193*j,s*.296,1.161),(.19,.09,.022),seal,.005,.029)
        metal.cyl((x+.193*j-.069,s*.296,1.177),(x+.193*j+.069,s*.296,1.177),.012,bright,8)
        metal.box((x-.213*j,s*.441,1.167),(.094,.117,.013),steel,.004)
        for t in (-1,1):bolt((x-.213*j+.028*t,s*.442,1.176),Z,.008)
    for k in range(10):
        alloy.box((x+(k-4.5)*.059,0,1.168),(.021,.375,.009),0x747d7f,.002)
text(6,(-4.391,0,1.182),-Y*.612,X*.088)
for j in range(9):
    p=V((-5.362,(j-4)*.107,1.084))
    deck.box(p,(.088,.091,.029),gun,.006)
    life.box(p+.016*Z,(.066,.046,.006),yellow if j%2==0 else orange)
bend(metal,[(-5.319,.492,1.628),(-5.339,.414,1.628)],.021,bright)
# Retractable centre boarding ladder nested between the jet guards.
for s in (-1,1):
    bend(metal,[(-5.403,.112*s,.903),(-5.583,.112*s,.903),
            (-5.583,.112*s,.264),(-5.431,.112*s,.196)],.016,steel,.036)
for z in (.283,.532,.785):
    metal.cyl((-5.586,-.123,z),(-5.586,.123,z),.021,steel,9)
    rubber.box((-5.583,0,z+.016),(.044,.187,.024),gun,.005)
# Roof ladder, flanged brackets and serrated treads.
for y in (.664,1.128):
    bend(metal,[(-3.384,y,1.148),(-3.549,y,1.235),(-3.372,y,2.928),
                 (-3.164,y,2.946),(-3.113,y,2.812)],.022,bright,.066,10)
    for z in (1.36,2.44):
        x=-3.528+(z-1.36)*.103
        metal.cyl((x,y,z),(x+.242,y,z),.021,steel,9)
for j in range(6):
    p=V((-3.508+.027*j,.896,1.624+.231*j))
    metal.cyl(p-.23*Y,p+.23*Y,.019,bright,10)
    rubber.cyl(p-.141*Y,p+.141*Y,.023,gun,10)
    for t in (-1,1):metal.cyl(p+Y*.137*t,p+Y*.149*t,.025,bright,8)

# Moulded rescue buoy with four retroreflective zones and a loose grab line.
p=V((-3.448,-.895,1.994))
for k in (-1,1):
    x=p+k*Y*.219
    bend(alloy,[x+V((.184,0,-.253)),x+V((-.09,0,-.253)),x+V((-.09,0,-.156))],
            .023,darksteel,.027)
for j in range(4):
    a=j*pi/2+.39
    for l,h,c in [(a-.146,a+.146,white),(a+.146,a+pi/2-.146,orange)]:
        life.loft([[p+V((.072*sin(phi),(.282+.074*cos(phi))*cos(t),
             (.282+.074*cos(phi))*sin(t))) for phi in np.arange(12)*tau/12]
             for t in np.linspace(l,h,6 if c==white else 14)],c,True,False,False)
    q=p+V((0,.347*cos(a),.347*sin(a)))
    alloy.cyl(q,q+V((0,.037*cos(a),.037*sin(a))),.019,steel,8)
cord.path([p+V((-.011*sin(a*4),(.373+.027*sin(4*(a-.39))**2)*cos(a),
          (.373+.027*sin(4*(a-.39))**2)*sin(a))) for a in np.linspace(0,tau,97)],.009,0xf7dba6,7)
rubber.box((-3.336,-.89,1.449),(.094,.48,.125),gun,.018)
text(5,(-3.391,-.89,1.448),-Y*.431,Z*.093)

# Flush emergency hatch and raised chain roller on the raked foredeck.
angle=-.181
for z,l,w,h,r,c,m in [(1.631,.946,1.086,.069,.095,gun,rubber),
        (1.665,.907,1.049,.073,.089,darksteel,alloy),(1.701,.833,.989,.046,.079,seal,rubber),
        (1.728,.769,.926,.021,.074,0x284657,port)]:
    m.box((3.301,0,z),(l,w,h),c,.009,r,rot=(0,angle,0))
for s in (-1,1):
    for k in (-1,1):
        p=V((3.301+.291*k,.446*s,1.741+.054*k))
        metal.box(p,(.116,.064,.026),steel,.007,rot=(0,angle,0))
        metal.cyl(p-.063*X,p+.063*X,.018,bright,10)
    p=V((4.197,s*.174,1.826))
    alloy.lathe(p,Z,[(-.055,.127),(.035,.124),(.042,.099),(.104,.076),
                     (.127,.084),(.134,.128),(.167,.124)],steel,22)
    rubber.cyl(p+.161*Z,p+.174*Z,.111,gun,20)
    metal.cyl(p+.174*Z,p+.185*Z,.082,bright,18)
    bolt(p+.185*Z,Z,.022)
    alloy.loft([[(x,.118*s+t,z) for x,z in [(4.716,1.891),(4.864,2.011),
         (5.427,2.083),(5.476,1.948),(5.158,1.876)]]for t in (-.015,.015)],steel)
    for x in (4.809,5.357):bolt((x,.136*s,1.967),s*Y,.041)
    metal.path([(5.371,.192*s,1.941),(5.349,.105*s,1.684),
                (5.452,.164*s,1.563)],.026,bright)
rubber.box((4.492,0,1.864),(.685,.685,.052),gun,.009,.079,rot=(0,-.115,0))
for k in range(22):
    torus(metal,(4.245+k*.052,0,1.947+.005*k),Y if k%2==0 else Z,.024,.006,steel,12,5,1.427)
rubber.cyl((5.387,-.114,1.998),(5.387,.114,1.998),.063,seal,16)
alloy.cyl((5.429,0,1.579),(5.429,0,1.954),.036,bright,12)
metal.cyl((5.429,-.177,1.57),(5.429,.177,1.57),.033,steel)
# Aft shoulder and forward rub strip returns.
rubber.box((-5.411,0,1.001),(.079,2.955,.118),seal,.022,.035)
metal.box((-5.423,0,1.059),(.046,2.911,.027),steel,.006)
for j in range(2):
    p=V((1.127,.397 if j==0 else -.397,3.156))
    metal.lathe(p,X,[(-.254,.04),(-.148,.032),(.094,.041),(.267,.087),(.274,.096)],steel,18)
    rubber.cyl(p+X*.272,p+X*.281,.083,black,16)
    for k in (-1,1):
        metal.cyl(p+X*.141*k-Z*.109,p+X*.141*k,.017,steel,7)

group('Kestrel 108 shell',[hull,coat,deck,metal,rubber,port,alloy,fix,life,cord,mark],occlude=False)
bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',
                  export_yup=False,export_animations=False,export_vertex_color='ACTIVE')
print('Exported',args.out,args.out.stat().st_size)
if args.blend or args.preview:
    bpy.ops.import_scene.gltf(filepath=str(coast/'launch-refit.glb'))
    from mathutils import Matrix
    for obj in bpy.context.selected_objects:
        if obj.parent is None:
            obj.matrix_world=Matrix.Rotation(-pi/2,4,'X') @ obj.matrix_world
    # Keep the exact articulated hardware at the neutral inspection pose in
    # the source scene only. The simulator still drives both real mechanisms.
    source="""
    const T=require('../three.min.js');
    global.window={WaveDynamics:{VesselWaveCoupler:class{}}};
    require('./launch.js');
    const obj=window.createLaunch(T,null,null,null);
    obj.setJets(0,0);
    obj.group.updateMatrixWorld();
    const data=[];
    for(const unit of obj.group.children.filter(o=>o.isGroup&&o.name.includes('Waterjet'))){
      for(const o of unit.children){
        const g=o.geometry.clone().applyMatrix4(o.matrixWorld),a=g.attributes;
        data.push([o.name,[...a.position.array],[...a.color.array],[...g.index.array]]);
      }
    }
    process.stdout.write(JSON.stringify(data));
    """
    units=json.loads(subprocess.check_output(['node','-e',source],cwd=coast))
    jets=[]
    for name,pts,col,idx in units:
        p=Part(name,anodised)
        p.mesh(np.reshape(pts,(-1,3)),np.reshape(idx,(-1,3)),white,True)
        p.colors=np.reshape(col,(-1,3)).tolist()
        jets.append(p)
    group('Waterjet inspection pose',jets,occlude=False)
    save_master((-.16,0,1.591),(-12.56,-15.788,8.692))

