"""Blender 4.5 bpy | Rebuild the K108 deck package and shore watch desk.
python packaging/export_equipment.py all --source <folder for editable .blend masters>
The web meshes keep the vessels' native metric Z-up frame, grouped by finish.
"""
import argparse, math, sys, random
from pathlib import Path
import bpy, bmesh
from mathutils import Vector as V, Euler, Matrix
from mathutils.bvhtree import BVHTree
from math import sin,cos,pi
args=argparse.ArgumentParser()
args.add_argument('asset',choices=['all','watch','launch','wiper'])
args.add_argument('--source',type=Path)
opt=args.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:])
out=Path(__file__).parent/'web'/'coast'
tau=2*pi
Z=V((0,0,1));X=V((1,0,0));Y=V((0,1,0))
steel=0xa5aeb0; satin=0xc1c7c5; slate=0x34434b; white=0xe6e8e1
seal=0x1a2329; zinc=0x7b8586; orange=0xe75a21; grey=0xbac1c1; ash=0x555e60
dark=0x15191c; nickel=0xbac2cb; led=0x3cddbd
spec={'Ceramic':(.07,.34),'Inox':(.78,.245),'EPDM':(.03,.79),'Optic':(.49,.115),'Textile':(.07,.71)}
def linear(c):
    return tuple(((c>>k&255)/255)**2.2 for k in (16,8,0))
def begin():
    global batches,base,rot
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system='METRIC'
    batches={}; base=V((0,0,0)); rot=Matrix.Identity(3)
def frame(origin=(0,0,0),angles=(0,0,0)):
    global base,rot
    base=V(origin);rot=Euler(angles).to_matrix()
def profile(a,b,r,n=4):
    r=max(.0001,min(r,a*.499,b*.499))
    return [(i*(a/2-r)+r*cos(.5*pi*(j+k/n)),l*(b/2-r)+r*sin(.5*pi*(j+k/n))) for j,(i,l) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))) for k in range(n+1)]
def skin(rings,c,mat,closed=False):
    pts,faces,clrs=batches.setdefault(mat,([],[],[]))
    st=len(pts);n=len(rings[0])
    color=linear(c)
    for ring in rings:
        for p in ring:
            pts.append(base+rot@V(p));clrs.append(color)
    for i in range(len(rings)-(0 if closed else 1)):
        a,b=st+i*n,st+((i+1)%len(rings))*n
        for j in range(n):
            k=(j+1)%n;faces.append((a+j,a+k,b+k,b+j))
    if not closed:
        faces.extend((tuple(reversed(range(st,st+n))),tuple(range(len(pts)-n,len(pts)))))
def axes(d):
    w=V(d).normalized();u=(X if abs(w.x)<.9 else Y)
    v=w.cross(u).normalized()
    return v.cross(w),v,w
def loft(p,levels,c,r=.03,mat='Ceramic',d=Z,n=4):
    u,v,w=axes(d)
    skin([[V(p)+w*z+u*x+v*y for x,y in profile(a,b,min(a,b)*.5 if r==0 else r,n)] for z,a,b in levels],c,mat)
def case(p,sz,c,r=.012,mat='Ceramic',n=3,d=Z):
    a,b,h=sz;t=min(r*.46,h*.29,a*.12,b*.12);k=h*.5
    loft(p,[(-k,a-2*t,b-2*t),(-k+t,a,b),(k-t,a,b),(k,a-2*t,b-2*t)],c,r,mat,d,n)
def lathe(p,lv,c,mat='Inox',d=Z,n=24):
    u,v,w=axes(d)
    ring=[u*cos(j*tau/n)+v*sin(j*tau/n) for j in range(n)]
    skin([[V(p)+w*z+xy*r for xy in ring] for z,r in lv],c,mat)
def bar(p,q,r,c=steel,mat='Inox',r2=None,n=10):
    v=V(q)-V(p);lathe(p,[(0,r),(v.length,r2 or r)],c,mat,v,n)
def bolt(p,d=Z,r=.012):
    lathe(p,[(0,r*1.32),(.2*r,r*1.32),(.24*r,r),(.89*r,r),(r,r*.8)],satin,'Inox',d,6)
def cable(points,r,c,mat='EPDM',n=8,close=False):
    points=[V(p) for p in points];rings=[];u=None
    for i,p in enumerate(points):
        w=(points[(i+1)%len(points) if close else min(i+1,len(points)-1)]-points[i-1 if close else max(0,i-1)]).normalized()
        if u is None:u=axes(w)[0]
        v=w.cross(u).normalized();u=v.cross(w)
        rings.append([p+r*(u*cos(tau*j/n)+v*sin(tau*j/n)) for j in range(n)])
    skin(rings,c,mat,close)
def fillet(pts,r,c,mat='Inox',bend=.065):
    a=[V(p) for p in pts];s=[a[0]]
    for k in range(1,len(a)-1):
        l,p,t=a[k-1:k+2];d=min((l-p).length*.44,(t-p).length*.44,bend)
        u=p+(l-p).normalized()*d;v=p+(t-p).normalized()*d
        for i in range(6):
            f=i/5;s.append(u*(1-f)**2+p*(2*f*(1-f))+v*f*f)
    cable(s+[a[-1]],r,c,mat)
def build(name):
    # Ambient visibility comes from rays cast against the actual assembled equipment.
    verts=[];polys=[];items=[]
    for m,(pts,faces,clrs) in batches.items():
        n=len(verts);verts+=pts
        polys.extend([tuple(n+i for i in f) for f in faces])
    bvh=BVHTree.FromPolygons(verts,polys)
    directions=[V((cos(i*2.4)*math.sqrt(1-((i+.5)/11-1)**2),sin(i*2.4)*math.sqrt(1-((i+.5)/11-1)**2),(i+.5)/11-1)) for i in range(22)]
    for m,(pts,faces,clrs) in batches.items():
        mesh=bpy.data.meshes.new(m)
        mesh.from_pydata(pts,[],faces)
        bm=bmesh.new();bm.from_mesh(mesh);bm.normal_update()
        for f in bm.faces:f.smooth=True
        for e in bm.edges:
            if e.calc_face_angle(0)>1.04:e.smooth=False
        bm.to_mesh(mesh);bm.free();mesh.update()
        obj=bpy.data.objects.new(m,mesh);bpy.context.scene.collection.objects.link(obj)
        attr=mesh.color_attributes.new('Surface','BYTE_COLOR','POINT')
        for v in mesh.vertices:
            p=v.co;u=v.normal;occ=0
            for d in directions:
                if d.dot(u)<.19:continue
                dist=bvh.ray_cast(p+u*.0015,d,.32)[3]
                if dist is not None:occ+=1/(1+dist*14)
            mul=max(.28,1-.086*occ)
            attr.data[v.index].color=(*(k*mul for k in clrs[v.index]),1)
        mat=bpy.data.materials.new(m);mat.use_nodes=True
        nodes=mat.node_tree.nodes;pv=nodes.get('Principled BSDF')
        pv.inputs['Metallic'].default_value=spec[m.split('_')[-1]][0];pv.inputs['Roughness'].default_value=spec[m.split('_')[-1]][1]
        color=nodes.new('ShaderNodeVertexColor');color.layer_name='Surface'
        mat.node_tree.links.new(color.outputs[0],pv.inputs['Base Color'])
        mesh.materials.append(mat);items.append(obj)
        print(m,len(pts),'verts',flush=True)
    if opt.source:
        opt.source.mkdir(exist_ok=True,parents=True)
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str((opt.source/(name+'.blend')).resolve()),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_format='GLB',export_yup=False,export_animations=False,export_texcoords=False,export_vertex_color='ACTIVE')

def wiper():
    begin()
    # Parallel pantograph links. All parts in the blade's local plane in metres.
    for x in [-.022,.022]:
        lathe((x,0,-.013),[(0,.022),(.021,.022),(.024,.019),(.031,.017),(.048,.012)],slate,'Mount_Inox',Z,18)
    case((0,0,.009),(.094,.047,.012),seal,.021,'Mount_EPDM')
    loft((0,0,.036),[(-.015,.02,.026),(.012,.024,.023),(.055,.016,.018),(.145,.013,.014),(.16,.012,.01),(.407,.011,.008),(.416,.012,.009),(.445,.018,.013),(.458,.012,.009)],slate,.003,'Link_Inox',Y,2)
    lathe((0,0,.045),[(0,.014),(.007,.014),(.01,.011)],seal,'Link_Inox',Z,14)
    lathe((0,0,.055),[(0,.008),(.004,.007)],zinc,'Link_Inox',Z,6)
    case((0,.069,.047),(.012,.031,.004),seal,.002,'Link_Inox')
    case((0,.136,.043),(.018,.015,.009),zinc,.003,'Link_Inox')
    for x in [-.022,.022]:
        lathe((x,0,.035),[(0,.008),(.011,.008),(.012,.006)],zinc,'Blade_Inox',Z,12)
    case((0,0,.027),(.068,.022,.013),ash,.01,'Blade_Inox')
    case((0,0,.021),(.019,.042,.022),slate,.006,'Blade_Inox')
    # Stainless vertebrae, spring bridges, secondary claws and a tapered squeegee.
    for i in [-1,1]:
        cable([(0,i*y,z) for y,z in [(0,.022),(.074,.021),(.114,.018),(.142,.014)]],.0045,slate,'Blade_Inox')
        for j in [-1,1]:
            cable([(0,i*.142,.015),(0,i*(.142+.046*j),.014),(0,i*(.142+.096*j),.009)],.003,slate,'Blade_Inox')
            case((0,i*(.142+.096*j),.008),(.016,.014,.01),seal,.003,'Blade_Inox')
        lathe((-.007,.142*i,.014),[(0,.005),(.014,.005)],zinc,'Blade_Inox',X,8)
    case((0,0,.006),(.011,.54,.006),dark,.004,'Blade_Inox')
    case((0,0,.001),(.004,.535,.007),seal,.001,'Blade_Inox')
    build('wiper-refit')

if opt.asset in ('wiper','all'):wiper()

def kestrel():
    begin()
    # Tapered bonded composite pedestals. The roof crown drops 228 mm at the aft step.
    for s in [-1,1]:
        for x,z,cap in [(.394,3.048,-.206),(-1.24,2.815,-.69)]:
            p=V((x,s*.767,z));q=V((cap,s*.54,4.235))
            d=q-p
            loft(p,[(-.041,.327,.27),(.004,.326,.27),(.026,.304,.259),(.035,.288,.233)],slate,.078,'EPDM')
            loft(p,[(.024,.30,.24),(.048,.30,.24),(.067,.269,.215),(.083,.169,.14),(.102,.147,.13)],grey,.05)
            for k in [-1,1]:
                for j in [-1,1]:bolt(p+V((.104*j,.075*k,.064)),Z,.012)
            bar(p+d*.048,q,.057,satin,'Inox',.045,22)
            for k in [.086,.756,.923]:
                a=p+d*k
                lathe(a,[(0,.061),(.004,.066),(.026,.066),(.03,.057)],slate,'EPDM',d,18)
                bar(a+d*.005,a+d*.012,.067,steel,n=18)
            # Conduit follows the inboard side of each leg, terminating at a compression gland.
            q0=p+V((-.015,-s*.104,0))
            lathe(q0,[(0,.028),(.061,.028),(.072,.023),(.083,.023)],zinc,'Inox',Z,8)
            fillet([q0+Z*.062,q0+Z*.117,p+d*.17-Y*s*.068,p+d*.89-Y*s*.055,q-Y*s*.083],.0105,seal,'EPDM',.08)
        bar((-.69,.54*s,4.22),(-.206,.54*s,4.22),.044,satin)
        p=(-.44,.815*s,4.313)
        lathe(p,[(-.069,.063),(.022,.062),(.031,.05),(.095,.048),(.112,.031)],slate)
        lathe(p,[(.11,.036),(.158,.038),(.216,.024),(.238,.016)],zinc)
        for j in range(4):lathe(p,[(.119+j*.018,.041),(.128+j*.018,.041)],seal,'EPDM',Z,14)
        bar((-.44,.815*s,4.54),(-.704,.815*s,5.81),.013,slate,'Ceramic',.004,10)
        # Curved grab rails clear the step, with rosettes at every weld.
        for x,z,h in [(-2.87,2.82,3.023),(-1.5,2.82,3.023),(-.399,3.046,3.26),(.76,3.046,3.26)]:
            p=V((x,1.067*s,z))
            lathe(p,[(-.027,.045),(.012,.046),(.018,.037),(.028,.019)],zinc)
            bar(p,p+Z*(h-z),.016)
        fillet([(-3.01,1.067*s,2.802),(-2.994,1.067*s,3.023),(-1.158,1.067*s,3.023),(-.439,1.067*s,3.26),(1.036,1.067*s,3.26),(1.036,1.067*s,3.016)],.018,steel,bend=.094)
        bar((-2.938,.932*s,2.808),(-2.967,.932*s,3.39),.037,grey)
        lathe((-2.96,.932*s,3.314),[(0,.054),(.05,.054),(.086,.024)],slate)
        bar((-2.966,.932*s,3.38),(-3.435,.932*s,4.96),.012,white,'Ceramic',.005)
    # Fully enclosed mast service trunk and forward electro-optical pod.
    loft((-.346,0,3.033),[(-.084,.704,.785),(.037,.721,.807),(.073,.679,.763),(.095,.606,.737),(.278,.437,.526),(.324,.41,.51)],grey,.103)
    for s in [-1,1]:
        for j in range(6):
            x=-.496+.056*j
            bar((x,s*.348,3.156),(x,s*.29,3.26),.016,slate,'EPDM',.012)
    lathe((-.34,0,3.345),[(0,.209),(.049,.214),(.059,.19),(.119,.178),(.167,.105),(.177,.03)],white,'Ceramic',Z,32)
    case((-.45,0,4.249),(.742,1.746,.096),slate,.107)
    case((-.45,0,4.297),(.734,1.724,.035),satin,.107,'Inox')
    lathe((-.446,0,4.312),[(0,.261),(.039,.257),(.055,.334),(.074,.351),(.086,.353)],slate,'EPDM',Z,48)
    lathe((-.446,0,4.392),[(0,.357),(.013,.362),(.033,.362),(.046,.355),(.099,.354),(.128,.347),(.16,.32),(.188,.271),(.21,.18),(.217,.071),(.217,.009)],white,'Ceramic',Z,56)
    for z in [4.392,4.431]:lathe((-.446,0,z),[(0,.363),(.009,.363)],zinc,'Inox',Z,56)
    for j in range(16):bolt((-.446+.309*cos(tau*j/16),.309*sin(tau*j/16),4.387),Z,.009)
    # Optical gimbal and fixed mount.
    lathe((1.56,0,3.062),[(-.041,.215),(.027,.221),(.048,.212),(.055,.19),(.109,.19),(.12,.177)],slate,'Inox',Z,32)
    lathe((1.56,0,3.343),[(.21*sin(i*pi/28),.205*cos(i*pi/28)) for i in range(-12,14)],grey,'Ceramic',Z,36)
    for i,(r,col) in enumerate([(.136,seal),(.125,zinc),(.107,0x123245),(.079,0x172534),(.062,0x285875)]):
        bar((1.708+i*.012,0,3.351),(1.734+i*.012,0,3.351),r,col,'Optic',n=32)
    # Moulded raft canister, complete cradle, gasket, lashings and release pins.
    center=V((-2.30,0,3.168))
    loft(center,[(-.274,.489,1.156),(-.252,.607,1.318),(-.194,.639,1.38),(-.108,.649,1.422),(-.018,.65,1.435)],grey,.195,n=6)
    loft(center,[(-.025,.662,1.447),(-.015,.677,1.463),(.014,.677,1.463),(.021,.653,1.44)],slate,.214,'EPDM',n=6)
    loft(center,[(.012,.658,1.441),(.04,.662,1.447),(.123,.646,1.42),(.177,.606,1.38),(.211,.545,1.303),(.226,.476,1.207),(.234,.289,1.021)],white,.194,n=6)
    case(center+Z*.237,(.276,.416,.012),orange,.012)
    for j in range(7):case(center+V((.087-.026*j,0,.245)),(.012,.319 if j%3 else .233,.004),white,.002)
    for s in [-1,1]:
        p=center+Y*.389*s
        for k in [-1,1]:
            q=p+X*.299*k-Z*.351
            case(q,(.137,.217,.048),slate,.032)
            bolt(q+Z*.025)
        fillet([p+V((-.362,0,-.016)),p+V((-.336,0,-.294)),p+V((.336,0,-.294)),p+V((.362,0,-.016))],.027,satin)
        pts=[(-.35,-.204),(-.351,.013),(-.324,.149),(-.281,.217),(-.207,.238),(0,.247),(.207,.238),(.281,.217),(.324,.149),(.351,.013),(.35,-.204)]
        for j in range(-2,3):cable([p+V((x,j*.011,z)) for x,z in pts],.007,slate,'Textile',6)
        case(p+V((-.36,0,-.091)),(.035,.098,.141),zinc,.014,'Inox')
        case(p+V((-.384,0,-.091)),(.016,.04,.087),orange,.008)
        bolt(p+V((-.378,0,-.044)),-X)
    for s in [-1,1]:
        # Hinged marine locker with a crowned lid, recessed latches and lid gasket.
        p=V((-4.141,.92*s,1.076))
        loft(p,[(-.012,1.088,.5),(.027,1.139,.555),(.05,1.151,.557),(.367,1.18,.599),(.41,1.181,.599)],grey,.063)
        case(p+Z*.413,(1.186,.61,.031),slate,.065,'EPDM')
        loft(p,[(.428,1.20,.629),(.44,1.212,.638),(.481,1.211,.638),(.495,1.18,.604),(.502,1.09,.523)],white,.06)
        for a in [-1,1]:
            q=p+X*.374*a+Z*.399-Y*.302*s
            case(q,(.077,.016,.152),slate,.006)
            case(q-Y*.014*s,(.059,.022,.132),satin,.008,'Inox')
            case(q-Y*.029*s,(.032,.018,.069),ash,.006,'Inox')
            bar(q-X*.04-Y*.024*s+Z*.025,q+X*.04-Y*.024*s+Z*.025,.01,satin)
        # A continuous line, laid in a spiral with three twisted strands and a bitter end.
        coil=[]
        for i in range(410):
            a=tau*i/80
            u=.149+i*.00035;v=.071+i*.00033
            coil.append(p+V((u*cos(a)*1.34+.015*sin(3*a),v*sin(a),.523+.003*sin(2*a))))
        coil+= [p+V((.186,.222,.53)),p+V((.029,.212,.545)),p+V((-.161,.124,.554)),p+V((-.409,.071,.549)),p+V((-.517,.11,.524))]
        col=0xc5a164 if s>0 else 0x414b55
        for j in range(3):
            strand=[]
            for i,q in enumerate(coil):
                a=tau*i/80;b=j*tau/3+i*1.93
                strand.append(q+.0069*V((cos(a)*cos(b),sin(a)*cos(b),sin(b))))
            cable(strand,.0092,col if j<2 else (0xb39767 if s>0 else 0x596475),'Textile',6)
        bar(coil[-1],coil[-1]-X*.041,.017,seal,'EPDM')
    build('launch-refit')
if opt.asset in ('all','launch'):kestrel()

def watch():
    begin()
    # Angled modular operator bays, split bezels, milled thumb wheels.
    for a in [-1,1]:
        frame((2.075*a,-.129,1.823),(pi/2,0,0))
        for side in [-1,1]:
            case((side*.343,0,.003),(.035,.676,.036),0x152326,.014,'EPDM')
            case((0,side*.339,.005),(.702,.034,.036),0x141c22,.008,'EPDM')
            case((0,side*.325,.011),(.644,.004,.012),0x879292,.002,'Inox')
            for k in [-1,1]:bolt((side*.343,k*.337,.02),Z,.0065)
        for j in range(6):
            xx=-.234+j*.079
            case((xx,-.354,.019),(.062,.026,.021),0x344454,.007)
            case((xx,-.354,.031),(.031,.005,.006),led if j==0 else grey,.001)
        for side in [-1,1]:
            x=side*.293
            lathe((x,-.354,.014),[(0,.03),(.014,.031),(.021,.023),(.034,.023),(.039,.019),(.041,.016)],steel,'Inox',Z,26)
            case((x,-.341,.056),(.003,.013,.002),seal,.001)
        # Upper rack has recessed acoustic screens and brushed mounting ears.
        frame((2.075*a,-.049,2.36),(pi/2,0,0))
        for x in [-.139,.139]:
            lathe((x,0,0),[(0,.093),(.012,.099),(.027,.091),(.029,.081),(.025,.078),(.024,.015)],seal,'EPDM',Z,36)
            for i in range(1,10):
                rr=.008*i
                cable([(x+rr*cos(i*tau/40),rr*sin(i*tau/40),.027) for i in range(40)],.00135,zinc,'Inox',5,True)
            for j in range(-7,8):
                xx=.01*j;dy=math.sqrt(.078**2-xx**2)
                bar((x+xx,-dy,.029),(x+xx,dy,.029),.0015,slate,'Inox',n=5)
        for j in range(4):
            case((0,.038-j*.021,.019),(.028,.006,.012),zinc,.002)
    frame((.45,-.627,.998),(.85,0,0))
    for s in [-1,1]:
        case((0,.145*s,.003),(1.787,.031,.036),0x242f37,.012,'Inox')
        case((0,.134*s,.018),(1.746,.004,.004),zinc,.001,'Inox')
        case((s*.874,0,.002),(.036,.289,.039),seal,.011)
        case((s*.289,0,.006),(.021,.259,.024),seal,.008)
        for i in [-1,1]:
            bolt((s*.876,i*.129,.019),Z,.006)
            bolt((s*.289,i*.142,.021),Z,.005)
    # Wrist support, fore-aft bellows and thumb-operated tracking head.
    frame((1.831,-.568,.946),(.25,0,0))
    lathe((0,-.029,.03),[(0,.104),(.013,.111),(.026,.109),(.029,.096),(.032,.081)],ash,'Inox',Z,48)
    lv=[(.059,.091)]
    for i in range(5):
        r=.084-i*.012;z=.062+i*.014
        lv.extend([(z,r-.014),(z+.006,r),(z+.011,r-.002)])
    lathe((0,-.029,0),lv,seal,'EPDM',Z,36)
    lathe((0,-.029,.119),[(0,.024),(.077,.018)],satin,'Inox')
    loft((0,-.029,.162),[(-.019,.052,.045),(.003,.057,.06),(.049,.056,.067),(.077,.073,.079),(.091,.068,.073),(.096,.054,.055)],slate,.026,'EPDM')
    for i in range(3):case((0,-.059,.175+.011*i),(.044,.009,.007),dark,.003)
    lathe((0,-.034,.254),[(0,.021),(.004,.02),(.012,.016),(.013,.01)],orange,'Ceramic',Z,18)
    for i in range(8):
        a=i*tau/8;bolt((.098*cos(a),-.029+.098*sin(a),.05),r=.005)
    for x in [-.29,.29]:
        case((x,-.21,.044),(.165,.043,.027),slate,.009)
        for j in range(6):
            case((x-.06+.024*j,-.209,.06),(.014,.009,.006),led if j<4 else orange,.003)
    frame()
    # A sheaf of folded coastal sheets with a stitched leather binding.
    p=V((.63,-1.17,.864))
    frame(p,(0,0,-.114))
    case((0,0,.008),(.272,.338,.014),0x47372e,.012,'Textile')
    for i in range(9):
        case((sin(i*4)*.003,cos(i*4)*.005,.016+i*.0023),(.25,.324,.002),[0xcab691,0xe3dac2,0xc8c1a8][i%3],.002,'Textile',2)
    case((-.017,0,.039),(.284,.343,.009),0x204754,.012,'Textile')
    for i in range(8):
        case((-.066,.029+i*.013,.044),(.141 if i<5 else .09,.002,.002),0xd9ac67,.0005,'Inox',1)
    for i in range(9):
        y=-.141+i*.034
        cable([(-.15+.015*cos(tau*j/14),y,.028+.023*sin(tau*j/14)) for j in range(14)],.0024,steel,'Inox',6,True)
    frame()
    # Reusable stainless vacuum flask and a non-slip coaster.
    p=V((1.96,-1.267,.863))
    lathe(p,[(0,.065),(.006,.066),(.011,.06)],seal,'EPDM')
    lathe(p,[(.009,.036),(.012,.044),(.016,.045),(.172,.047),(.18,.042)],0x476775,'Ceramic',Z,32)
    lathe(p,[(.175,.044),(.18,.049),(.2,.049),(.202,.044)],satin,'Inox',Z,32)
    lathe(p,[(.201,.045),(.214,.043),(.219,.034)],seal,'EPDM')
    case(p+V((0,-.018,.22)),(.032,.026,.01),slate,.005)
    build('watch-refit')
if opt.asset in ('all','watch'):watch()
