"""Small world-space rescue point for the south stair, Blender 4.5.
Run python packaging/export_beach_rescue.py --blend Beach-Rescue.blend
The sand datum is local z=0. The enamel plate faces -Y.
"""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_pier_refit import (Part,group,save_master,finish,args,coast,bpy,
    Image,ImageFont,ImageDraw,TemporaryDirectory,anodised,gasket,steel,satin,
    white,bright,gunmetal,pi,tau,sin,cos)

if args.out==coast/'pier-refit.glb':
    args.out=coast/'beach-rescue.glb'

paint=Part('Keeper post and throw line',gasket)
metal=Part('Hot dipped fittings',anodised)
orange=0xef4920
chalk=0xeeeedd
pine=0x31504a
dark=0x293534
# Tapered timber picket captured in a bolted, galvanised socket.
paint.box((0,0,-.034),(.281,.284,.234),0x8c8577,.011)
paint.box((0,0,.916),(.116,.117,1.722),pine,.006)
metal.box((0,0,.082),(.217,.212,.018),steel,.003)
metal.box((0,0,.198),(.127,.128,.226),gunmetal,.004)
for x in (-.081,.081):
    for y in (-.081,.081):
        metal.cyl((x,y,.088),(x,y,.10),.011,satin,6)
for z in (.141,.274):
    metal.cyl((0,-.067,z),(0,.067,z),.016,steel,10)
    metal.cyl((0,-.074,z),(0,.074,z),.01,bright,6)
paint.box((0,0,1.741),(.119,.12,.104),chalk,.003)
metal.box((0,0,1.794),(.131,.132,.018),gunmetal,.003)
# Separate saddle arms and upturned toes grip the ring at two points.
for sign in (-1,1):
    x=.204*sign
    metal.box((x*.5,-.075,.629),(.249,.029,.045),gunmetal,.004)
    metal.path([(x,-.07,.733),(x,-.077,.627),(x,-.089,.609),(x,-.117,.601),
                (x,-.24,.601),(x,-.263,.615),(x,-.268,.631),(x,-.268,.688)],.012,steel,8)
    metal.cyl((x,-.268,.655),(x,-.268,.704),.014,dark,8)
    metal.cyl((sign*.032,-.102,.629),(sign*.032,-.083,.629),.009,satin,6)
# Moulded float, four retroreflective tapes and four slightly raised seams.
Z=.944
def section(a,pad):
    return [((.303+(.076+pad)*cos(t))*cos(a),-.18+(.069+pad)*sin(t),
             Z+(.303+(.076+pad)*cos(t))*sin(a)) for t in [tau*j/14 for j in range(14)]]
for i in range(4):
    angle=pi*.25+i*pi*.5
    paint.loft([section(angle-.157+(pi*.5)*j/18,0) for j in range(19)],orange,True,caps=False)
    paint.loft([section(angle+d,r) for d,r in [(-.167,-.001),(-.16,.003),(-.084,.003),
               (.0,.003),(.084,.003),(.16,.003),(.167,-.001)]],chalk,True,caps=False)
    # The line runs under the orange staples, hanging a little further below.
    u=cos(angle)
    v=sin(angle)
    paint.path([((.376+.035*sin(t))*u,-.186-.025*cos(t),Z+(.376+.035*sin(t))*v)
                for t in [pi*j/9 for j in range(10)]],.012,orange,7)
    def strand(f):
        a=angle+pi*.5*f
        r=.393+(.046-.018*sin(a))*sin(pi*f)**1.4
        return r*cos(a),-.179+.007*sin(2*pi*f),Z+r*sin(a)-.009*sin(pi*f)
    paint.path([strand(j/18) for j in range(19)],.0073,0xd2c6a2,7)
# Coiled heaving line on the back of the post, with a retaining band.
metal.path([(0,.048,1.29),(0,.153,1.29),(0,.166,1.309),(0,.166,1.331)],.011,steel)
coil=[]
for i in range(8*26+1):
    a=i*tau/26
    coil.append((.117*sin(a)+.008*sin(.94*a),.083+.066*i/(8*26),
        1.046+(.233+.009*cos(1.19*a))*cos(a)+.02*sin(a)**2))
paint.path(coil,.0065,0xd89a41,6)
paint.box((0,.112,1.278),(.063,.094,.049),dark,.005)
paint.path([(0,.146,1.267),(-.046,.17,1.297),(-.087,.11,1.301),(-.115,.008,1.284),
    (-.173,-.09,1.255),(-.214,-.177,1.241)],.007,0xd89a41,7)
# Original screen-printed plaque, packed into both the BLEND and GLB.
img=Image.new('RGB',(768,272),'#f2edda')
p=ImageDraw.Draw(img)
p.rounded_rectangle((6,6,761,265),radius=16,outline='#ad3025',width=8)
p.rounded_rectangle((17,17,750,254),radius=8,fill='#ad3025')
# The white belt and four red bindings remain visible at walking distance.
p.ellipse((72,44,256,228),outline='#fffbed',width=6)
p.ellipse((83,55,245,217),outline='#fffbed',width=35)
for a in (45,135,225,315):
    p.arc((82,54,246,218),a-10,a+10,fill='#ad3025',width=37)
try:
    eng=ImageFont.truetype('arialbd.ttf',81)
except OSError:
    eng=ImageFont.load_default(78)
p.text((495,134),'LIFEBUOY',anchor='mm',fill='#fffbed',font=eng)
with TemporaryDirectory() as tmp:
    file=Path(tmp)/'Rescue plaque.png'
    img.save(file)
    image=bpy.data.images.load(str(file))
    image.pack()
enamel=finish('Enamel lettering',.48,image=image)
enamel['use_uv']=1
sign=Part('Enamel plaque',enamel)
metal.box((0,-.078,1.55),(.665,.028,.244),chalk,.005,.019)
metal.box((0,-.061,1.55),(.644,.012,.228),steel,.002)
sign.mesh([(-.321,-.0927,1.436),(.321,-.0927,1.436),(.321,-.0927,1.664),(-.321,-.0927,1.664)],
          [(0,1,2,3)],0xffffff,uv=[(0,0),(1,0),(1,1),(0,1)])
for x in (-.283,.283):
    metal.cyl((x,-.096,1.55),(x,-.089,1.55),.0075,satin,10)
group('South cove lifebuoy',[paint,metal,sign])
bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',
    export_yup=False,export_vertex_color='ACTIVE',export_animations=False)
print('Exported',args.out,args.out.stat().st_size)
if args.blend or args.preview:
    save_master((0,0,.92),(1.3,-3.63,1.71))

