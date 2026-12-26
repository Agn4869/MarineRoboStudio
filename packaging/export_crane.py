"""Pier 02 hydraulic telescoping crane. Metres, Z up. Run with Blender 4.5 bpy.
The pin and sleeve stations follow pier-crane.js linkage(); moving meshes keep
the original normalized coordinates used by the drive.
References for platform, sheaves, hydraulic plant, cylinder and pedestal:
https://palfinger.co.nz/wp-content/uploads/palfinger-nz/brochures/marine-cranes/marine-cranes-product-brochure.pdf#page=5
https://ouco-industry.com/wp-content/uploads/2023/07/OUCO-Profile-Brochure-English.pdf#page=4
"""
import bpy
from pathlib import Path
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from math import sin,cos,pi,sqrt,atan2
from collections import defaultdict
import random,tempfile,sys
from PIL import Image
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
stone=relief('Paint stipple',stipple,.47)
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


paint=mat('Epoxy enamel',.43,.15,stone)
iron=mat('Blackened steel',.48,.48,stone)
nickel=mat('Nickel plate',.24,.82)
yellow=col(0xf4ac18);light=col(0xffc43a);ochre=col(0xd48212)
navy=col(0x263235);black=col(0x151e21);ash=col(0x566267);rubber=col(0x20201f)
metal=col(0xaeb8b5);white=col(0xe9e3ce);red=col(0xe34421)
bins=defaultdict(lambda:[[],[],[],[]])
def mesh(points,faces,material,c,uv=None):
    pp,ff,cc,tt=bins[part,material]
    n=len(pp)
    pp.extend(points)
    ff.extend(tuple(n+i for i in f) for f in faces)
    cc.extend(c if isinstance(c,list) else [c]*len(points))
    if material in (paint,iron):
        tt.extend([((p.x+.68*p.y)*.57,(p.z+.41*p.y-.16*p.x)*.69) for p in points])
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

def box(x,y,z,l,w,h,c=yellow,m=paint,b=.012):
    prism(V((x,y,z)),X,Y,Z,l,w,h,m,c,b)
def axle(x,z,y0,y1,r,c=navy,m=iron,n=24):
    rod((x,y0,z),(x,y1,z),r,m,c,n)
def cable(pts,r=.014,c=rubber,m=iron):
    arc([V(a) for a in pts],r,m,c,8)
def cheek(points,y,w,c=yellow,m=paint):
    # Side plates, with discrete edge normals on the cut surfaces.
    ring=[V((x,y-w/2,z)) for x,z in points]
    if (ring[1]-ring[0]).cross(ring[2]-ring[0]).y>0:ring.reverse()
    d=Y*w
    mesh(ring,[tuple(range(len(ring)))],m,c)
    mesh([p+d for p in reversed(ring)],[tuple(range(len(ring)))],m,c)
    for a,b in zip(ring,ring[1:]+ring[:1]):
        mesh([a,a+d,b+d,b],[(0,1,2,3)],m,c*.86)
def boss(x,z,y,r=.165):
    for s in (-1,1):
        for a,b,k,t,mat0,n in [(0,.028,1,ochre,paint,24),(.028,.051,.86,navy,iron,24),(.051,.073,.69,metal,nickel,24),(.073,.084,.31,ash,iron,6)]:
            axle(x,z,(y+a)*s,(y+b)*s,k*r,t,mat0,n)
        for j in range(6):
            t=j*pi/3
            axle(x+r*.53*cos(t),z+r*.53*sin(t),s*(y+.07),s*(y+.084),.012,black,iron,6)
part='Pedestal'
lathe(O,[(.81,1.817),(.81,1.878),(.78,1.897),(.591,1.897),(.568,2.1),(.503,2.72),(.553,2.829),(.72,2.84),(.72,2.91)],paint,yellow,52)
lathe(O,[(.717,2.91),(.721,2.935),(.64,2.941),(.64,3.039),(.721,3.045),(.721,3.087)],iron,navy,52)
for i in range(28):
    u=e(i*tau/28);v=Z.cross(u)
    for z,r in [(1.89,.716),(2.801,.642),(3.076,.658)]:
        lathe(u*r+Z*z,[(.045,0),(.045,.009),(.034,.009),(.034,.048),(.018,.05),(.018,.063)],nickel,metal,6)
    if i%2==0:
        prism(u*.579+Z*1.997,u,v,Z,.147,.039,.198,paint,ochre,.006)
    prism(u*.644+Z*2.99,u,v,Z,.021,.059,.091,iron,ash)
for h in (1.932,2.736):
    lathe(O,[(.568 if h<2 else .518,h),(.566 if h<2 else .528,h+.021)],paint,ochre,48)
part='Table'
lathe(O,[(.714,3.08),(.714,3.168),(.688,3.188)],paint,ochre,48)
box(-.249,0,3.216,1.81,1.263,.134)
box(-.275,0,3.482,1.224,1.046,.515,ochre)
for s in [-1,1]:
    cheek([(-.812,3.274),(.651,3.274),(.729,3.718),(.624,3.873),(.32,3.873),(-.036,4.128),(-.23,4.128),(-.56,3.846)],s*.481,.102)
    box(-.229,s*.527,3.45,.68,.043,.241,navy,iron)
    for j in range(6):
        box(-.229,s*.558,3.364+j*.037,.598,.026,.018,ash,iron,.004)
boss(-.144,3.932,.532,.184);boss(.545,3.741,.532,.143)
# Rear power pack with access doors, vents, filter bowls and radiator cap.
box(-1.032,0,3.716,.628,1.385,.946,navy,iron,.074)
box(-1.067,0,4.202,.744,1.429,.088,yellow,paint,.036)
for s in (-1,1):
    box(-1.349,s*.311,3.726,.049,.571,.768,ochre,paint,.023)
    for i in range(12):
        box(-1.38,s*.311,3.648+i*.036,.028,.459,.019,black,iron,.006)
    for z in (3.429,3.93):box(-1.385,s*.551,z,.026,.048,.108,metal,nickel)
    for i in range(6):box(-1.069,s*.691,3.384+i*.07,.385,.042,.042,ash,iron)
for i in range(3):
    lathe(V((-.993,.446-.197*i,4.211)),[(.068,0),(.068,.09),(.083,.09),(.083,.13)],iron,ash,12)
# Grating, toe plate, tubular rails and rear access ladder.
box(-.285,-.955,3.192,1.732,.829,.067,navy,iron)
for j in range(45):box(-1.136+j*.038,-.964,3.232,.018,.755,.018,metal,nickel,0)
for y in (-1.348,-.573):
    box(-.29,y,3.249,1.73,.025,.119,ochre)
    beam((-1.104,y,1.889),(-1.104,y,3.254),.055,.064,iron,ash,.006)
for i in range(5):axle(-1.104,1.978+i*.261,-1.348,-.573,.024,metal,nickel,10)
for x in (-1.107,-.308,.533):rod((x,-1.338,3.243),(x,-1.338,4.237),.022,paint,yellow)
for h in (3.737,4.24):
    cable([(-1.113,-1.289,h-.061),(-1.089,-1.333,h),(-.966,-1.338,h),(.479,-1.338,h),(.541,-1.3,h),(.55,-1.236,h),(.55,-.591,h)],.023,light,paint)
rod((.55,-.591,3.243),(.55,-.591,4.24),.023,paint,yellow)
box(.218,-.946,3.523,.399,.489,.572,ochre)
box(.21,-.946,3.815,.398,.512,.106,black,iron)
for i in range(5):
    y=-.755-.092*i
    lathe(V((.131,y,3.849)),[(.041,0),(.036,.064),(.022,.087)],iron,black,10)
    rod((.131,y,3.92),(.055,y,4.111),.012,nickel,metal)
    lathe(V((.055,y,4.089)),[(.027,0),(.035,.02),(.032,.06),(.027,.068)],paint,red if i==4 else black,10)

part='Derrick'
def section(a,b,w,h,w2,h2,c=yellow,m=paint):
    a,b=V(a),V(b);u=(b-a).normalized();n=u.cross(Y)
    def row(p,w,h):
        return [p+Y*(w*y*.5)+n*(h*z*.5) for y,z in [(-.76,-1),(.76,-1),(1,-.74),(1,.74),(.76,1),(-.76,1),(-1,.74),(-1,-.74)]]
    rows=[row(a,w,h),row(a.lerp(b,.016),w,h),row(a.lerp(b,.984),w2,h2),row(b,w2,h2)]
    for i in range(8):
        j=(i+1)%8
        mesh([rows[0][i],rows[0][j],rows[-1][j],rows[-1][i]],[(0,1,2,3)],m,c)
    mesh(rows[0],[tuple(range(7,-1,-1))],m,c)
    mesh(rows[-1],[tuple(range(8))],m,c)
def pt(x,y=0,dz=0):return V((x,y,7.155-.245*(x-1.73)+dz))
for sign in (-1,1):
    y=.305*sign
    section((-.144,y,3.932),(.555,y,5.209),.247,.504,.228,.424)
    section((.54,y,5.178),(1.73,y,7.183),.228,.434,.169,.358)
    cheek([(-.28,3.81),(.043,3.84),(.416,4.71),(.152,4.811),(-.36,4.063)],y,.234,ochre)
    cheek([(1.342,6.914),(1.614,6.822),(2.163,6.847),(2.284,7.219),(1.873,7.427),(1.569,7.455),(1.39,7.338)],y,.164)
    for j in range(4):
        o=sign*(.455+j*.034)
        cable([(-.547,o,3.806),(-.567,o,4.06),(-.537,o,4.314),(-.43,o,4.46),(-.24,o,4.49),(.058,o,4.692),(.279,o,5.091),(1.369,o,6.993),(1.546,o,7.226),(1.684,o,7.348),(1.873,o,7.376),(2.481,o,7.173),(2.54,o,7.117),(2.542,sign*.302,7.076)],.014,black if j<3 else ash)
        rod((-.547,o,3.822),(-.547,o,3.944),.022,nickel,metal)
    for i in range(4):
        x=.289+i*.315;z=5.116+i*.547
        beam((x,.337*sign,z),(x,.581*sign,z),.056,.066,paint,ochre,.004)
    for x in (2.267,2.557,2.91,3.29):
        axle(x,pt(x).z+.192,sign*.295,sign*.348,.031,ash,iron,8)
    for j in range(3):
        y=(.16+j*.047)*sign
        rod(pt(1.922,y,.302),pt(3.774,y,.29),.018,nickel,metal)
        for x in (2.09,2.9,3.634):rod(pt(x,y,.296),pt(x+.063,y,.296),.031,iron,navy)
    for i in range(5):
        x=3.056+i*.13
        beam(pt(x,sign*.314,.152),pt(x-.09,sign*.314,-.151),.017,.071,iron,black)
    for k in range(3):
        x=3.11+.132*k
        beam((x,.303*sign,6.583),(x+.148,.303*sign,6.875),.067,.092,paint,ochre,.007)
# Winch, cheek drums and motor. Separate wire runs meet the drive line.
axle(.097,4.388,-.31,.31,.215)
for i in range(17):
    y=-.236+i*.028
    axle(.097,4.388,y,y+.022,.224,metal,iron)
for s in (-1,1):
    axle(.097,4.388,.221*s,.255*s,.282,black)
    axle(.097,4.388,.255*s,.421*s,.198,ochre,paint)
    axle(.097,4.388,.421*s,.463*s,.131,ash,iron)
    y=.082*s
    cable([(-.093,y,4.492),(1.485,y,7.365),(1.565,y,7.448),(1.644,y,7.504),(1.748,y,7.521)],.016,ash)
    axle(1.73,7.183,y-.056,y+.056,.315,navy)
    axle(1.73,7.183,y-.03,y+.03,.33,ash)
boss(1.73,7.183,.391,.173)
boss(3.26,6.807,.374,.153)
section(pt(1.788),pt(3.884),.613,.573,.593,.535)
section(pt(3.684),pt(3.91),.648,.596,.63,.586,navy,iron)
section(pt(3.75),pt(3.853),.658,.607,.658,.607,ochre)
for y in (-.297,.297):
    for j in range(4):axle(3.809,6.496+j*.084,y,y*1.154,.018,metal,nickel,6)
part='Sleeve'
section(pt(3.57),pt(5.088),.461,.417,.444,.408,light)
section(pt(4.917),pt(5.102),.508,.49,.501,.48,navy,iron)
section(pt(4.968),pt(5.047),.524,.508,.518,.496,ochre)
for y in (-.221,.221):
    beam(pt(3.61,y,.024),pt(4.98,y,.024),.031,.063,nickel,metal,.003)
part='Pulley'
section(pt(4.86),pt(6.294),.342,.327,.333,.313,ash,iron)
section(pt(5.86),pt(6.236),.395,.383,.392,.393)
for s in (-1,1):
    cheek([(6.104,5.88),(6.331,5.879),(6.509,6.002),(6.547,6.224),(6.423,6.347),(6.248,6.346),(6.061,6.201)],.175*s,.052)
    axle(6.342,6.155,.013*s,.14*s,.198,ash)
    axle(6.342,6.155,.028*s,.046*s,.218,black)
    axle(6.342,6.155,.112*s,.135*s,.218,black)
boss(6.342,6.155,.201,.102)
part='Cylinder'
for s in [-1,1]:
    c=Y*.314*s
    def tube(x1,x2,r,m,t):
        rod(c+X*x1,c+X*x2,r,m,t,20)
    tube(0,.562,.113,paint,yellow)
    tube(.546,.991,.063,nickel,metal)
    for a in (.044,.081,.453,.526):
        tube(a,a+.011,.122,iron,navy)
        tube(a+.011,a+.024,.125,paint,ochre)
    tube(.551,.579,.102,nickel,metal)
    tube(.564,.58,.079,iron,black)
    tube(.952,.976,.09,iron,navy)
    tube(.976,1,.115,paint,ochre)
    for z in (-.04,.04):
        cable([(x,.314*s+s*delta,z) for x,delta in [(.039,.085),(.052,.152),(.084,.16),(.454,.16),(.48,.129),(.482,.104)]],.014,black)
part='Sheave'
for side in (-1,1):
    cheek([(-.106,.257),(.106,.257),(.142,.467),(.104,.572),(.066,.598),(-.066,.598),(-.104,.572),(-.142,.467)],.123*side,.058,light)
    for j in range(2):
        beam((-.099,side*.155,.283+j*.08),(.093,side*.155,.362+j*.08),.01,.043,iron,black)
axle(0,.465,-.113,.113,.112,navy)
boss(0,.465,.151,.085)
lathe(O,[(.05,.117),(.061,.147),(.061,.214),(.09,.23),(.09,.29)],nickel,metal)
lathe(O,[(.065,.191),(.072,.194),(.068,.222)],iron,black)
pts=[V((0,0,.143)),V((-.061,0,.093))]+[V((.12*cos(pi*.83+i*.228),0,.12*sin(pi*.83+i*.228))) for i in range(18)]
arc(pts,[.048,.053]+[.047-.036*(i/17)**3 for i in range(18)],nickel,metal,12)
rod((.012,0,.117),(.119,0,.025),.012,paint,red)
part='Span'
for s in (-1,1):rod((0,.082*s,0),(1,.082*s,0),.016,iron,ash,10)
part='Fall'
for s in (-1,1):rod((0,.082*s,0),(0,.082*s,1),.018,iron,ash,10)
# Short-range occlusion at fasteners, fittings and hinge pins.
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
    if cc:
        col=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        mesh.color_attributes.active_color=col
        values=np.ones((len(pp),4),np.float32);values[:,:3]=np.asarray(cc)
        for i,p in enumerate(pp):
            x,y,z=p;r=sqrt(x*x+y*y)
            shadow=1.
            if part=='Pedestal' and z<2.2:shadow=.69+(z-1.8)*.75
            shadow*=.945+.055*rng.random()
            n=mesh.vertices[i].normal
            q=Z.rotation_difference(n)
            sample=p+n*.002
            ao=0
            for ray in rays:
                dist=tree.ray_cast(sample,q@ray,.136)[3]
                if dist is not None:ao+=1-dist/.136
            values[i,:3]*=shadow*max(.25,1-.108*ao)
        col.data.foreach_set('color',values.ravel())
    obj=bpy.data.objects.new(part+' - '+m.name,mesh)
    sc.collection.objects.link(obj)
bpy.ops.object.camera_add(location=(-4.7,-11.9,7.22))
sc.camera=bpy.context.object
sc.camera.rotation_euler=(V((2.55,0,4.54))-sc.camera.location).to_track_quat('-Z','Y').to_euler()
sc.camera.data.lens=41
bpy.ops.object.light_add(type='SUN',location=(-48,-52,73))
sun=bpy.context.object;sun.data.energy=3.8;sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
sc.world=bpy.data.worlds.new('Pier light')
sc.world.color=(.49,.59,.63)
if '--blend-only' not in sys.argv:
    bpy.ops.export_scene.gltf(filepath=str(dest/'pier-crane.glb'),export_format='GLB',export_yup=False,
                              export_vertex_color='ACTIVE',export_lights=False,export_cameras=False)
# The browser drives normalized hardware. Pose the editable file at full
# extension so the cable runs, hook and cylinders meet their anchor pins.
for obj in sc.objects:
    if obj.type!='MESH':continue
    key=obj.name.split(' - ')[0]
    if key in ('Cylinder','Span'):
        start,end=((.545,0,3.741),(3.26,0,6.807)) if key=='Cylinder' else ((1.748,0,7.521),(6.321,0,6.357))
        direction=V(end)-V(start)
        obj.location=start
        obj.scale.x=direction.length
        obj.rotation_euler.y=-atan2(direction.z,direction.x)
    if key=='Sheave':obj.location=(6.342,0,4.48)
    if key=='Fall':
        obj.location=(6.342,0,4.97)
        obj.scale.z=6.155-4.97
bpy.ops.wm.save_as_mainfile(filepath=str((out/'Pier-Crane.blend').resolve()))
tmp.cleanup()

