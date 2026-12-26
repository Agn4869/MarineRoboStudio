"""Zuiwan Pavilion, local study for the HUST campus pond.
Reference for the six post lines, balustrade, ridge and timber colours:
https://www.institutoconfucio.com.br/wp-content/uploads/2022/03/Huazhong-University-of-Science-and-Technology-Wuhan.pdf#page=3
https://www.cnblogs.com/moondark/archive/2012/06/03/2533051.html
https://www.hust.edu.cn/images/22/09/30/1uy8itc7mm/tupian09.jpg
https://dp.pconline.com.cn/dphoto/list_1480328.html
Estimated scale, not measured building documentation. No photographic textures.
Run with Blender 4.5 bpy and Pillow on Windows, passing the blend output folder.
"""
import bpy
from pathlib import Path
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
from math import sin,cos,pi,sqrt,atan2
from collections import defaultdict
import random,tempfile,sys
from PIL import Image, ImageDraw, ImageFont
import numpy as np

out=Path(sys.argv[1]) if len(sys.argv)>1 else Path.cwd()
out.mkdir(parents=True,exist_ok=True)
dest=Path(__file__).parent/'web'/'coast'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
sc=bpy.context.scene
sc.unit_settings.system='METRIC'
rng=random.Random(1789)
tau=2*pi
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
O=V((0,0,0))
def e(a):
    return V((cos(a),sin(a),0))
def col(c):
    return V(tuple(((c>>s&255)/255)**2.2 for s in (16,8,0)))
def blend(a,b,t):
    return a*(1-t)+b*t
tmp=tempfile.TemporaryDirectory()
def image(key,pix):
    path=Path(tmp.name)/(key+'.png')
    (pix if isinstance(pix,Image.Image) else Image.fromarray(np.uint8(np.clip(pix,0,255)))).save(path)
    im=bpy.data.images.load(str(path));im.pack()
    return im
def relief(name,field,scale):
    y,x=np.gradient(field*scale)
    b=np.stack((-x,y,np.ones_like(x)),axis=2)
    return image(name,127.5+127.5*b/np.linalg.norm(b,axis=2,keepdims=True))
g=np.random.default_rng(46)
def noise(w,h):
    src=Image.fromarray(g.standard_normal((h,w)).astype(np.float32))
    return np.asarray(src.resize((512,512),Image.Resampling.BICUBIC))
grain=noise(245,15)+noise(410,70)*.48+noise(512,512)*.45
stipple=noise(32,32)+noise(150,150)+noise(512,512)*1.2
bark=relief('Painted wood grain',grain,.21)
stone=relief('Honed granite',stipple,.47)
# Re-typeset the name rather than copying the calligrapher's original strokes.
im=Image.new('RGB',(1536,474),(16,30,26));pen=ImageDraw.Draw(im)
for i in range(280):
    t=rng.randint(14,27)
    y=rng.randrange(474)
    pen.line((0,y,1536,y+rng.choice((-2,2))),(t-6,t+6,t+1),1)
for b,w,tone in [(9,7,'#dba355'),(22,3,'#996432'),(36,3,'#e4b257')]:
    pen.rectangle((b,b,1535-b,473-b),outline=tone,width=w)
for i in (0,1):
    for j in (0,1):
        coords=[(x if i==0 else 1535-x,y if j==0 else 473-y)
                for x,y in [(38,96),(67,96),(67,63),(96,63),(96,39),(124,39),(124,85),(90,85),(90,115),(39,115)]]
        pen.line(coords,'#efbf63',6)
fonts=[Path('C:/Windows/Fonts/STXINGKA.TTF'),Path('C:/Windows/Fonts/simkai.ttf'),Path('/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc')]
font=ImageFont.truetype(str(next(p for p in fonts if p.exists())),372)
for i,ch in enumerate('醉晚亭'):
    x=350+i*414
    for dx,dy,c in [(4,13,'#703c18'),(1,5,'#c18237'),(0,0,'#ffe899')]:
        pen.text((x+dx,225+dy),ch,font=font,anchor='mm',stroke_width=4,fill=c)
sign=image('Zuiwan inscription',im)
def mat(name,r,m=0,bump=None,tex=None):
    mt=bpy.data.materials.new(name);mt.use_nodes=True
    nt=mt.node_tree
    bs=nt.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=r
    bs.inputs['Metallic'].default_value=m
    if tex:
        n=nt.nodes.new('ShaderNodeTexImage');n.image=tex
    else:
        n=nt.nodes.new('ShaderNodeVertexColor');n.layer_name='Pigment'
    n.location=(-390,350)
    nt.links.new(n.outputs['Color'],bs.inputs['Base Color'])
    if bump:
        n=nt.nodes.new('ShaderNodeTexImage');n.image=bump;n.location=(-730,-175)
        bump.colorspace_settings.name='Non-Color'
        b=nt.nodes.new('ShaderNodeNormalMap');b.location=(-390,-180)
        b.inputs['Strength'].default_value=.38
        nt.links.new(n.outputs['Color'],b.inputs['Color'])
        nt.links.new(b.outputs['Normal'],bs.inputs['Normal'])
    return mt

glaze=mat('Glazed ceramic',.32,.06)
paint=mat('Lacquered cedar',.46,.03,bark)
rock=mat('Carved white granite',.77,0,stone)
metal=mat('Brass',.33,.56)
label=mat('Carved nameplate',.52,0,None,sign)
red=col(0xa73128);rich=col(0x711a14);umber=col(0x571911);black=col(0x321f19)
gold=col(0xba802d);leaf=col(0xd19b3e);tile=col(0x9d4915); ochre=col(0xc56b1f)
slate=col(0x564439);jade=col(0x116045);green=col(0x31925c);blue=col(0x174541)
ivory=col(0xb5b5b1);sand=col(0x918579);ash=col(0x736d60)
z0=1.66
postR=2.46
eaveR=4.69
apothem=eaveR*cos(pi/6)
bins=defaultdict(lambda:[[],[],[],[]])
part='Foundation'
origin=O
rot=Matrix.Rotation(43.5*pi/180,3,'Z')
scale=1.19
floor=z0
prefix='East - '
def mesh(points,faces,material,c,uv=None):
    pp,ff,cc,tt=bins[prefix+part,material]
    n=len(pp)
    for p in points:
        t=rot@p*scale+origin
        t.z=p.z*(floor/z0) if p.z<z0 else floor+(p.z-z0)*min(scale,1.16)
        pp.append(t)
    ff.extend(tuple(n+i for i in f) for f in faces)
    cc.extend(c if isinstance(c,list) else [c]*len(points))
    if material in [rock,paint,label]:
        tt.extend(uv if uv else [((p.x+.62*p.y)*.75,(p.z+.28*p.y-.16*p.x)*.75) for p in points])
def loft(rows,m,c,caps=True,close=True):
    n=len(rows[0]);ps=sum(rows,[]);fs=[]
    for k in range(1,len(rows)):
        j=k*n
        for i in range(n if close else n-1):
            a=j+i;b=j+(i+1)%n
            fs.append((a-n,b-n,b,a))
    if caps:
        i=len(ps);ps.extend(rows[0]);ps.extend(rows[-1])
        fs.extend((tuple(range(i+n-1,i-1,-1)),tuple(range(i+n,i+2*n))))
    mesh(ps,fs,m,c)
def lathe(pos,profile,m,c,n=24,axis=Z):
    u=axis.orthogonal().normalized();v=axis.cross(u)
    units=[u*cos(i*tau/n)+v*sin(i*tau/n) for i in range(n)]
    loft([[pos+axis*z+a*r for a in units] for r,z in profile],m,c)
def rod(a,b,r,m,c,n=10,r2=None):
    a,b=V(a),V(b)
    lathe(a,[(r,0),(r if r2 is None else r2,(b-a).length)],m,c,n,(b-a).normalized())
def arc(points,r,m,c,n=8):
    rows=[]
    right=None
    for i,p in enumerate(points):
        a=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        u=right or a.orthogonal().normalized()
        v=a.cross(u).normalized();right=v.cross(a)
        rows.append([p+(right*cos(j*tau/n)+v*sin(j*tau/n))*(r[i] if isinstance(r,list) else r) for j in range(n)])
    loft(rows,m,c)
def prism(p,u,v,w,a,b,c,m,tint,bevel=0):
    a/=2;b/=2;c/=2
    s=min(bevel,a*.8,b*.8,c*.74)
    levels=[(-c,0),(c,0)] if not s else [(-c,s),(-c+s,0),(c-s,0),(c,s)]
    rows=[]
    for z,t in levels:
        x,y=a-t,b-t
        k=s*.68
        rect=[(-x,-y),(x,-y),(x,y),(-x,y)] if not k else [(-x+k,-y),(x-k,-y),(x,-y+k),(x,y-k),(x-k,y),(-x+k,y),(-x,y-k),(-x,-y+k)]
        rows.append([p+u*i+v*j+w*z for i,j in rect])
    if s: loft(rows,m,tint)
    else:
        for j in range(4):
            h=(j+1)%4
            mesh([rows[0][j],rows[0][h],rows[1][h],rows[1][j]],[(0,1,2,3)],m,tint)
        mesh(rows[0]+rows[1],[(3,2,1,0),(4,5,6,7)],m,tint)
def beam(a,b,d,h,m,c,bev=0):
    a,b=V(a),V(b)
    along=(b-a).normalized()
    side=Z.cross(along)
    if side.length<.001: side=Y.copy()
    side.normalize()
    prism((a+b)*.5,along,side,along.cross(side),(b-a).length,d,h,m,c,bev)
def base(r,z,h,m,c,bevel=.025):
    loft([[e(i*pi/3)*a+b*Z for i in range(6)]
          for a,b in [(r-bevel,z),(r,z+bevel),(r,z+h-bevel),(r-bevel,z+h)]],m,c)
def pillar(p):
    lathe(p,[(.14,-.64),(.139,.09),(.131,.17),(.129,z0-.57),(.26,z0-.42),(.267,z0-.344)],rock,sand*.76,14)
    lathe(p,[(.142,-.1),(.142,.04),(.141,.084)],rock,slate,14)
for i in range(6):pillar(e(i*pi/3)*2.29)
pillar(O)
base(2.72,z0-.475,.19,rock,ash)
base(2.89,z0-.336,.26,rock,sand)
base(2.94,z0-.084,.079,rock,ivory,.012)
for j in range(6):
    a,b=e(j*pi/3),e((j+1)*pi/3)
    for k in range(1,7):
        for i in range(k):
            r1=(k-1)*.487;r2=k*.487
            x0=i/k;x1=(i+1)/k
            v=[a.lerp(b,x0)*r1,a.lerp(b,x0)*r2,a.lerp(b,x1)*r2,a.lerp(b,x1)*r1]
            mid=sum(v,O)/4
            mesh([p.lerp(mid,.021)+Z*z0 for p in v],[(0,1,2,3)],rock,sand*rng.uniform(.73,.96))
# Slab bridge, segmented copings and the distinctive low twin white rails.
# The platform abuts the pavilion's northwestern opening. The only bridge
# leaves this terrace and bends along the actual dogleg to the east bank.
part='Square landing'
scale=1.345
xmin,xmax,ymin,ymax=-6.84,-.964,-.607,5.35
center=V(((xmin+xmax)/2,(ymin+ymax)/2,0))
prism(center+Z*(z0-.274),X,Y,Z,xmax-xmin-.06,ymax-ymin-.06,.27,rock,ash,.024)
prism(center+Z*(z0-.106),X,Y,Z,xmax-xmin,ymax-ymin,.175,rock,ivory*.8,.015)
for j in range(9):
    for i in range(9):
        dx=(xmax-xmin)/9;dy=(ymax-ymin)/9
        c=V((xmin+(j+.5)*dx,ymin+(i+.5)*dy,z0-.026))
        prism(c,X,Y,Z,dx-.004,dy-.004,.038,rock,sand*rng.uniform(.9,1.11))
for x in (-6.42,-4.08,-1.39):
    for y in (-.2,2.32,4.93):
        if (x*x+y*y)>5:pillar(V((x,y,0)))
def rails(a,b,skip=False):
    a=V((*a,z0));b=V((*b,z0))
    u=(b-a).normalized();v=Z.cross(u)
    n=max(1,round((b-a).length/2.26))
    beam(a+Z*.035,b+Z*.035,.158,.075,rock,ivory*.8,.007)
    for t in range(n+1-int(skip)):
        c=a.lerp(b,t/n)
        for z,h,r in [(.099,.16,.182),(.268,.375,.127),(.486,.08,.159),(.543,.061,.127)]:
            prism(c+Z*z,u,v,Z,r,r,h,rock,ivory*.973,.009)
    for z,r in [(.16,.067),(.404,.085)]:
        beam(a+Z*z,b+Z*z,.083,r,rock,ivory,.009)
rails((-6.722,-.5),(-5.04,-.5))
rails((-6.722,5.24),(-6.722,-.5),True)
rails((-1.063,5.24),(-6.722,5.24),True)
rails((-1.063,2.34),(-1.063,5.24),True)
rails((-3.159,-.5),(-2.53,-.5))
part='Stone causeway'
walks=[[V((x,y,0)) for x,y in [(-4.10,ymin),(-4.10,-9.8),(5.76,-9.71),(7.54,-14.45),
                               (12.04,-12.28),(16.17,-14.75),(18.96,-11.32)]]]
for path in walks:
    for k,(p,q) in enumerate(zip(path,path[1:])):
        length=(q-p).length
        u=(q-p).normalized();v=Z.cross(u)
        left=Z.cross((p-path[k-1]).normalized()) if k else v
        right=Z.cross((path[k+2]-q).normalized()) if k+2<len(path) else v
        start=(left+v)/(1+left.dot(v))
        end=(right+v)/(1+right.dot(v))
        m=max(2,round(length/2.37))
        def pt(t,d=0,h=0):
            return p.lerp(q,t)+start.lerp(end,t)*d+Z*(z0+h)
        def course(t0,t1,d0,d1,h0,h1,tint):
            a,b,c,d=pt(t0,d0,h0),pt(t1,d0,h0),pt(t1,d1,h0),pt(t0,d1,h0)
            ring=[a,b,c,d]
            if (b-a).cross(d-a).z<0:ring.reverse()
            dz=Z*(h1-h0)
            for i in range(4):
                e0,e1=ring[i],ring[(i+1)%4]
                mesh([e0,e1,e1+dz,e0+dz],[(0,1,2,3)],rock,tint)
            mesh(ring+[e0+dz for e0 in ring],[(3,2,1,0),(4,5,6,7)],rock,tint)
        course(0,1,-1.02,1.02,-.389,-.162,ash)
        course(0,1,-1.059,1.059,-.175,-.034,ivory*.8)
        for j in range(3*m):
            course((j+.003)/(3*m),(j+.997)/(3*m),-1.055,1.055,-.037,0,sand*rng.uniform(.91,1.09))
        for s in (-1,1):
            for t in range(m):pillar(pt(t/m,.693*s,-z0))
            d=.937*s
            course(0,1,d-.079,d+.079,0,.078,ivory*.82)
            for j in range(m if k+2<len(path) else m+1):
                pos=pt(j/m,d)
                for z,h,r in [(.099,.16,.182),(.268,.375,.127),(.486,.08,.159),(.543,.061,.127)]:
                    prism(pos+Z*z,u,v,Z,r,r,h,rock,ivory*.973,.009)
            for z,r in [(.16,.067),(.404,.085)]:
                beam(pt(0,d,z),pt(1,d,z),.083,r,rock,ivory,.009)
def pavilion(sides):
    global part
    postR=2.46/(2*sin(pi/sides))
    eaveR=4.69 if sides==6 else 4.22
    apothem=eaveR*cos(pi/sides)
    # Slender taper, stone collars, facing benches, red lattice and jade frieze.
    part='Crimson colonnade'
    for j in range(sides):
        ang=j*tau/sides
        n=e(ang);p=n*postR+Z*z0
        lathe(p,[(.227,0),(.23,.066),(.2,.089),(.172,.12),(.171,.19),(.186,.222),(.182,.247)],rock,ash,32)
        rad=.162 if sides==6 else .106
        lathe(p,[(rad,.22),(rad+.002,.284),(rad-.009,2.5),(rad-.008,3.16)],paint,red,32)
        for r,z,t,m,c in [(.168,.257,.052,paint,rich),(.158,.31,.01,metal,gold),
                          (.155,2.396,.032,paint,rich),(.156,2.438,.01,metal,gold)]:
            if sides==4:r*=.72
            lathe(p,[(r-.004,z),(r,z+.003),(r,z+t-.003),(r-.004,z+t)],m,c,24)
        prism(p+Z*2.95,n,Z.cross(n),Z,.345,.345,.49,paint,rich,.018)
        for i in range(3):
            prism(p+Z*(2.84+i*.101),n,Z.cross(n),Z,.42+i*.11,.387+i*.11,.09,paint,red if i!=1 else jade,.015)
        a=ang+pi/sides
        normal=e(a);side=Z.cross(normal)
        mid=normal*(postR*cos(pi/sides))+Z*z0
        def loc(x=0,y=0,z=0):
            return mid+side*x+normal*y+Z*z
        def board(z,width,depth,height,tint,offset=0,x=0,bev=.008):
            prism(loc(x,offset,z),side,-normal,Z,width,depth,height,paint,tint,bev)
        if (sides==6 and j!=2) or (sides==4 and j!=3):
            for i in range(4):board(.467,2.37,.096,.057,red,.02-.102*i)
            board(.388,2.36,.088,.133,rich,-.274)
            board(.81,2.3,.082,.054,rich,.09)
            board(.934,2.33,.091,.069,red,.123)
            for s in (-1,1):
                for x in (.42,.93):
                    beam(loc(s*x,-.058,.069),loc(s*x,-.058,.437),.117,.105,paint,rich,.008)
                    beam(loc(s*x,-.305,.395),loc(s*x,.014,.395),.071,.089,paint,rich)
                    beam(loc(s*x,-.056,.15),loc(s*x,.128,.948),.069,.073,paint,red,.005)
            if sides==6:
                for i in range(-8,9):
                    beam(loc(i*.121,.034,.47),loc(i*.121,.091,.807),.026,.026,paint,rich)
            else:
                board(.163,2.29,.058,.043,rich,.098)
                for i in range(-10,11):board(.295,.041,.038,.27,rich,.095,i*.107)
        if sides==4:
            board(2.65,2.276,.031,.327,black,.108)
            board(2.65,2.17,.03,.189,ivory*.58,.128)
            for signum in (-1,1):
                if j==3:
                    x=signum*.849
                    for z in (.075,.482): board(z,.66,.112,.084,red,0,x)
                    for i in range(5): board(.279,.039,.081,.397,rich,0,x+.143*(i-2))
                    for z in (.211,.355):board(z,.595,.078,.027,red,.013,x)
                for x in (.23,.47,.71,.95):
                    board(2.65,.18,.024,.157,rich,.143,signum*x,.003)
                    board(2.65,.129,.018,.112,ivory*.43,.152,signum*x,.002)
                    for h in (-1,1):
                        x0=signum*x
                        beam(loc(x0-.09,.169,2.65+h*.087),loc(x0+.09,.169,2.65-h*.087),.017,.017,paint,black)
                for k in range(7):
                    x=signum*(.19+k*.135)
                    board(2.246,.061,.03,.119,rich,0,x)
                    board(2.205,.13,.036,.04,red,0,x)
        # The green band sits recessed between two lacquered purlins.
        board(2.38,2.43,.218,.171,red)
        board(2.494,2.29,.194,.076,rich)
        board(2.9,2.48,.24,.169,red)
        board(2.982,2.52,.268,.034,gold)
        board(2.658,2.3,.113,.331,blue)
        for s in (-1,1):
            for z in (2.535,2.796):
                board(z,2.25,.028,.048,jade,.071*s)
            for x in [i*.132 for i in range(-8,9)]:
                board(2.664,.034,.027,.242,green,.071*s,x,.002)
            for z in [2.603,2.721]:board(z,2.203,.027,.024,jade,.079*s)
            # Carved corner brackets joining the lintel to the column.
            pts=[loc(s*(.53+.573*t),0,2.318-.403*t**2) for t in [i/12 for i in range(13)]]
            arc(pts,.052,paint,rich,10)
            for i in range(5):
                t=(i+1)/5.4
                beam(loc(s*(.53+.575*t),0,2.28),loc(s*(.53+.575*t),0,2.313-.396*t*t),.07,.072,paint,red)
        if sides==6 and j in (4,1):
            board(2.65,1.879,.11,.594,rich,.141,bev=.025)
            board(2.65,1.828,.046,.552,gold,.207,bev=.011)
            mesh([loc(.891*s,.232,2.65+.263*t) for s,t in [(-1,-1),(1,-1),(1,1),(-1,1)]],
                 [(0,1,2,3)],label,ivory,[(0,0),(1,0),(1,1),(0,1)])
            for s in (-1,1):
                rod(loc(.921*s,.203,2.41),loc(.921*s,.203,2.89),.022,metal,gold,10)
    # Continuous curved underside. The hip shape rises along each outer corner,
    # with a stronger kick at the last third of each wing.
    part='Eaves and rafters'
    def roof(x,t):
        return 4.961+1.656*max(0,1-t)**2.19+.047*t**4+.48*(abs(x)/(eaveR*sin(pi/sides)))**3.84*(.3+.7*t*t)
    for j in range(sides):
        a=pi/sides+j*tau/sides
        n=e(a);s=Z.cross(n)
        def roofp(x,t,z=0):
            return n*(t*apothem)+s*x+Z*(roof(x,t)+z)
        L=eaveR*sin(pi/sides)
        def rafters(z,c,limit=1.):
            rows=[]
            for k in range(17):
                t=.018+(limit-.018)*k/16
                rows.append([roofp(L*t*(2*i/22-1),t,z) for i in range(23)])
            loft(rows,paint,c,False,False)
        rafters(-.157,rich)
        rafters(-.032,tile)
        # Interior roof is supported by radially splayed timbers, not a flat lid.
        for i in range(-10,11):
            pts=[roofp(L*i*t/11,t,-.182) for t in [.073+.895*k/14 for k in range(15)]]
            arc(pts,.047,paint,red,8)
        for t in (.285,.507,.708,.904):
            pts=[roofp(L*t*(2*i/20-1),t,-.233) for i in range(21)]
            arc(pts,.05,paint,rich,9)
        for t,h1,h2,r in [(1,-.183,-.101,rich),(.999,-.111,-.038,red),(1.002,-.046,.007,gold)]:
            loft([[roofp(L*(i/18-1),t,h) for i in range(37)] for h in (h1,h2)],paint,r,False,False)
        # Each trough and barrel follows the curved substrate, cut diagonally at
        # the hip. Rows overlap at intervals, leaving a raised dark leading edge.
        count=27
        spacing=2*L/count
        for i in range(count):
            x=(i-count*.5+.5)*spacing
            start=max(.052,(abs(x)+spacing*.44)/L)
            rings=[]
            steps=max(1,round((1-start)*17))
            for k in range(steps+1):
                t=start+(1-start)*k/steps
                for offset,h in ((-.003,.013),(0,-.002)):
                    rings.append([roofp(x+d*spacing,t+offset,h+d*d*.128) for d in (-.5,-.27,0,.27,.5)])
            loft(rings,glaze,tile*rng.uniform(.79,1.04),False,False)
            # Round tile ends, small pendant tips and eaves plugs.
            pos=roofp(x,1.002,.008)
            tip=[pos+s*dx+Z*dz for dx,dz in [(-.075,.031),(-.06,-.024),(0,-.069),(.06,-.024),(.075,.031)]]
            mesh(tip,[tuple(range(5))],glaze,ochre)
        for i in range(1,count):
            x=(i-count*.5)*spacing
            start=max(.026,abs(x)/L)
            pts=[];radii=[]
            steps=max(2,round((1-start)*16))
            for k in range(steps+1):
                t=start+(1-start)*k/steps
                pts.extend([roofp(x,t-.004,.025),roofp(x,t,.024)])
                radii.extend([.051,.046])
            arc(pts,radii,glaze,ochre*rng.uniform(.85,1.06),8)
            pos=roofp(x,1.001,.025)
            lathe(pos,[(.057,-.017),(.057,.019),(.042,.022),(.038,.026)],glaze,gold,12,n)
            rod(pos+n*.026,pos+n*.035,.022,glaze,leaf,8)
        # Hip ribs, rolled finials and sculpted anti-sparrow tips.
        n0=e(j*tau/sides)
        def hip(t,dh):return n0*(t*eaveR)+Z*(roof(L*t,t)+dh)
        for h,r,c,m in [(-.153,.104,red,paint),(.015,.102,tile,glaze),(.119,.074,ochre,glaze)]:
            arc([hip(k/30,h) for k in range(31)],r,m,c,12)
        # Lifted ridge end with twin scrolls either side.
        point=hip(.944,.086)
        pts=[point+n0*(.324*t+.079*sin(pi*t))+Z*(.503*t**1.37) for t in [k/12 for k in range(13)]]
        arc(pts,[.129-.103*k/12 for k in range(13)],glaze,ochre,14)
        lathe(pts[-1],[(.033,0),(.048,.028),(.041,.066),(.017,.088)],glaze,leaf,12)
        for v in (-1,1):
            u=Z.cross(n0)*v
            ps=[]
            for k in range(17):
                t=k/16;phi=t*5.4-1.89
                r=(1-.72*t)*.128
                ps.append(point+u*.093+n0*(.142+r*cos(phi))+Z*(.185+r*sin(phi)))
            arc(ps,.023,glaze,gold,7)
    # Central roof boss and stacked ceramic finial.
    part='Crown'
    lathe(O,[(.341,6.45),(.268,6.62),(.255,6.704),(.285,6.737),(.247,6.79),(.211,6.827),
             (.256,6.878),(.229,6.918),(.134,6.933),(.131,7.001),(.177,7.024),(.187,7.092),
             (.139,7.15),(.082,7.188),(.088,7.25),(.032,7.399),(.009,7.51)],glaze,ochre,42)
    for h,r in [(6.8,.246),(6.99,.153),(7.202,.096)]:
        lathe(O,[(r,h),(r+.014,h+.016),(r,h+.039)],glaze,leaf,36)
    lathe(O,[(.211,6.294),(.37,6.343),(.34,6.416),(.21,6.459)],paint,rich)
    lathe(O,[(.076,6.177),(.134,6.244),(.112,6.311)],paint,gold)

scale=1.19
pavilion(6)
origin=V((-140.3,47.0,0))
prefix='West - '
rot=Matrix.Rotation(-.117,3,'Z')
scale=1.355
floor=.93
part='Island landing'
for a in (-1,1):
    for b in (-1,1):pillar(V((a*1.245,b*1.245,0)))
pillar(O)
for h,r,ht,tint in [(-.452,3.03,.318,ash),(-.159,3.29,.268,ivory*.74)]:
    prism(Z*(z0+h),X,Y,Z,r,r,ht,rock,tint,.031)
for j in range(6):
    for i in range(6):
        d=3.29/6
        prism(V(((j-2.5)*d,(i-2.5)*d,z0-.028)),X,Y,Z,d-.004,d-.004,.056,rock,sand*rng.uniform(.87,1.103))
rot=Matrix.Rotation(pi/4-.117,3,'Z')
pavilion(4)
rot=Matrix.Identity(3)
origin=O;scale=1;floor=z0
part='Carved lotus stones'
# Projected centres from the west garden photograph, with small gaps kept
# between adjacent stones. Estimates include two partly hidden caps.
positions=[
    (-137.532,46.432,0.63),
    (-135.363,47.581,0.672),
    (-134.401,48.478,0.571),
    (-133.848,49.481,0.503),
    (-133.294,50.334,0.442),
    (-131.79,49.861,0.572),
    (-132.151,51.002,0.379),
    (-130.345,50.069,0.603),
    (-129.471,51.014,0.612),
    (-130.268,52.033,0.609),
    (-129.975,53.188,0.511),
    (-128.435,52.161,0.324),
    (-128.865,52.972,0.444),
    (-127.724,52.97,0.599),
    (-126.866,52.142,0.277),
    (-126.061,52.847,0.401),
    (-126.731,54.273,0.666),
    (-125.184,53.387,0.557),
    (-125.498,54.569,0.53),
    (-123.971,53.86,0.673),
    (-124.49,54.976,0.485),
    (-122.775,53.775,0.454),
    (-123.337,54.92,0.338),
    (-136.484,47.03,0.505),
    (-132.814,49.448,0.46)
]
for i,(x,y,r) in enumerate(positions):
    z=.908+rng.uniform(-.016,.016)
    c=V((x,y,z))
    edge=col(0x736f62)*rng.uniform(.8,1.13)
    blade=col(0x948d7b)*rng.uniform(.8,1.12)
    lathe(c,[(.115,-1.33),(.115,-.82),(.105,-.71),(.102,-.2),(.19,-.138),(.19,-.126)],rock,edge*.72,14)
    lathe(c,[(.116,-1.1),(.116,-.77)],rock,slate,14)
    lathe(c,[(r*.52,-.147),(r-.024,-.124),(r-.002,-.105),(r,-.022),(r-.017,-.005)],rock,edge,48)
    # The incised spokes are open grooves between eight stone facets.
    lathe(c,[(r-.017,-.007),(r-.017,.001)],rock,slate*.5,48)
    lathe(c,[(.049,.001),(.043,.0055)],rock,blade*.76,20)
    phase=rng.random()*2
    for j in range(8):
        a=phase+tau*j/8
        b=phase+tau*(j+1)/8
        def seg(radius,t):
            return c+Z*.0065+e((a+.0035/radius)*(1-t)+(b-.0035/radius)*t)*radius
        pts=[seg(.055,0)]+[seg(r-.016,k/6) for k in range(7)]+[seg(.055,1)]
        mesh(pts,[tuple(range(len(pts)))],rock,blade*rng.uniform(.948,1.028))
part='Twin cranes'
pos=V((-147.04,29.23,0))
prism(pos+Z*.115,X,Y,Z,1.29,1.21,.55,rock,ash,.068)
prism(pos+Z*.406,X,Y,Z,1.225,1.134,.14,rock,ivory,.042)
white=col(0xeae9d9)
towards=V((.773,.634,0));across=V((.634,-.773,0))
def at(x,y,h):
    return pos+across*x+towards*y+Z*h
# Narrow supporting tails merge at the stone plinth.
for s in [-1,1]:
    # Two interlaced necks and broad chiseled wing fans.
    pts=[at(.094*s,.04, .46),at(.071*s,.045,1.1),at(.123*s,.125*s,1.53),at(.153*s,.096*s,1.71),at(.155*s,.106*s,1.84)]
    arc(pts,[.183,.154,.184,.164,.102],rock,white,18)
    pts=[]
    for j in range(17):
        t=j/16
        pts.append(at(s*(.157-.21*sin(1.59*t)+.088*sin(6.28*t)),s*(.123-.056*t),1.72+.967*t-.052*s))
    arc(pts,[.114-.042*sin(k*pi/16)-.014*k/16 for k in range(17)],rock,white,18)
    rod(pts[-1],pts[-1]+across*(.171*s)+Z*.109,.097,rock,white,14,.018)
    for k in range(9):
        u=k/8
        pts=[]
        for j in range(13):
            t=j/12
            x=.145+.655*t+.28*t*u
            z=1.63+.29*u+(s*.373+.184+.507*u)*t+.11*sin(t*pi)
            pts.append(at(s*x,.134*sin(t*3.3)+.061*u,z))
        arc(pts,[.096-.038*k/12-.046*(k/12)**3 for k in range(13)],rock,white,10)
# Short-range contact occlusion for the eaves, tile joints and balustrades.
# Dynamic directional shadows are provided by the viewer separately.
pts=[];faces=[]
for (p,m),(pp,ff,cc,tt) in bins.items():
    offset=len(pts)
    pts.extend(pp)
    faces.extend(tuple(i+offset for i in f) for f in ff)
tree=BVHTree.FromPolygons(pts,faces)
rays=[V((cos(k*2.4)*sqrt(1-t*t),sin(k*2.4)*sqrt(1-t*t),t))
      for k in range(6) for t in [sqrt((k+.7)/6)]]
for (part,m),(pp,ff,cc,tt) in bins.items():
    mesh=bpy.data.meshes.new(part+' / '+m.name)
    mesh.from_pydata(pp,[],ff);mesh.update();mesh.materials.append(m)
    for face in mesh.polygons: face.use_smooth=True
    if tt:
        uv=mesh.uv_layers.new(name='UVMap')
        idx=np.empty(len(mesh.loops),np.int32);mesh.loops.foreach_get('vertex_index',idx)
        uv.data.foreach_set('uv',np.asarray(tt,np.float32)[idx].ravel())
    if m!=label:
        col=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        mesh.color_attributes.active_color=col
        values=np.ones((len(pp),4),np.float32);values[:,:3]=np.asarray(cc)
        for i,p in enumerate(pp):
            x,y,z=p;r=sqrt(x*x+y*y)
            shadow=1.
            if z<1.3: shadow=.64+max(0,z)*.087
            elif z<1.66: shadow=.72
            elif r<3.6 and z<4.65: shadow=min(1,.62+.13*(r-1)+.11*sin((z-z0)*pi/2.9))
            elif m==paint: shadow=.64
            n=mesh.vertices[i].normal
            q=Z.rotation_difference(n)
            sample=p+n*.002
            ao=0
            for ray in rays:
                dist=tree.ray_cast(sample,q@ray,.28)[3]
                if dist is not None:ao+=1-dist/.28
            values[i,:3]*=shadow*max(.25,1-.108*ao)
        col.data.foreach_set('color',values.ravel())
    obj=bpy.data.objects.new(part+' - '+m.name,mesh)
    sc.collection.objects.link(obj)
bpy.ops.object.camera_add(location=(-4,-18.5,3.13))
sc.camera=bpy.context.object
sc.camera.rotation_euler=(V((.2,0,3.45))-sc.camera.location).to_track_quat('-Z','Y').to_euler()
sc.camera.data.lens=41
bpy.ops.object.light_add(type='SUN',location=(-48,-52,73))
sun=bpy.context.object;sun.data.energy=3.8;sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
sc.world=bpy.data.worlds.new('Overcast garden')
sc.world.color=(.49,.59,.63)
bpy.ops.wm.save_as_mainfile(filepath=str((out/'Zuiwan.blend').resolve()))
bpy.ops.export_scene.gltf(filepath=str(dest/'zuiwan.glb'),export_format='GLB',export_yup=False,
                          export_vertex_color='ACTIVE',export_lights=False,export_cameras=False)
tmp.cleanup()

