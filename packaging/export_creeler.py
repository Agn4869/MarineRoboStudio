"""Firth Rose, original 12 m Scottish inshore creel boat. ENU +X bow, Z0 waterline.

python packaging/export_creeler.py --blend Creeler.blend
Arrangement reference https://kilchoan.blogspot.com/2009/11/creel-boat.html
The hull identifier, markings and livery are illustrative.
"""
from math import atan2,hypot,sqrt
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_pier_refit import (Part, group, save_master, finish, args, scene,
    anodised, chromium, gasket, shell, light, bright, satin, steel, gunmetal, rubber,
    graphite, white, brass, black, coast, pi, tau, sin, cos, Vector, Random, bpy,
    Image, ImageDraw, ImageFont, TemporaryDirectory)

if args.out==coast/'pier-refit.glb':
    args.out=coast/'creeler.glb'

rng=Random(408)
up=(0,0,1)
cream,frost,red,navy=0xe9e2cd,0xf2f3ea,0xbb3e29,0x14334b
teal,ink,tan,rust=0x195249,0x17242b,0xad8a5b,0x803929
orange,lemon=0xff5725,0xebae31
hull_material=finish('HullPaint',.35,.14)
glazing=finish('PilothouseGlass',.13,.42)
lettering=Image.new('RGB',(1024,512),(0,0,0))
p=ImageDraw.Draw(lettering)
for j,(s,h) in enumerate([('RO  417',239),('FIRTH  ROSE',148)]):
    try:
        font=ImageFont.truetype('arialbd.ttf',h)
    except OSError:
        font=ImageFont.load_default(h)
    p.text((512,124+256*j),s,font=font,anchor='mm',fill='#fff9dd')
with TemporaryDirectory() as tmp:
    path=str(Path(tmp)/'Firth-Rose.png')
    lettering.putalpha(lettering.getchannel('R'))
    lettering.save(path)
    image=bpy.data.images.load(path)
    image.pack()
sign=finish('Vessel lettering',.54,image=image)
sign['use_uv']=1
sign.blend_method='CLIP'
nodes=sign.node_tree.nodes
cutoff=nodes.new('ShaderNodeMath')
cutoff.operation='GREATER_THAN'
cutoff.inputs[1].default_value=.4
sign.node_tree.links.new(nodes.get('Image Texture').outputs['Alpha'],cutoff.inputs[0])
sign.node_tree.links.new(cutoff.outputs[0],nodes.get('Principled BSDF').inputs['Alpha'])

hull=Part('Firth hull',hull_material)
enamel=Part('Rubbing strakes',shell)
join=Part('Wheelhouse',shell)
pane=Part('Wheelhouse windows',glazing)
trim=Part('Stainless rails',chromium)
mark=Part('Registration',sign)
gear=Part('Hauling gear',anodised)
rope=Part('Running rigging',gasket)
lights=Part('Working lamps',light)
floats=Part('Markers',shell)
wire=Part('Creels',gasket)

# Fair the main offsets through 48 stations. Square quarters run into a hollow
# entrance and a high raking stem. At the transom the bottom lifts to the screw.
offsets=[(-6,1.387,1.227,-.586),(-5.7,1.593,1.196,-.722),(-5.1,1.738,1.155,-.964),
    (-4.1,1.863,1.1,-1.095),(-2.4,1.963,1.087,-1.218),(-.3,1.988,1.166,-1.279),
    (1.8,1.918,1.31,-1.266),(3.1,1.687,1.499,-1.212),(4.4,1.211,1.766,-1.077),
    (5.4,.578,1.953,-.863),(6.1,.012,2.067,-.548)]


def station(t):
    j=min(len(offsets)-2,int(t))
    u=t-j
    a,b,c,d=[offsets[min(len(offsets)-1,max(0,k))] for k in (j-1,j,j+1,j+2)]
    return tuple(.5*(2*B+(C-A)*u+(2*A-5*B+4*C-D)*u**2+(3*(B-C)+D-A)*u**3)
                 for A,B,C,D in zip(a,b,c,d))


def point(t,s,h,k=1,extra=0):
    x,w,z,floor=station(t)
    stem=min(1,max(0,(x-3.3)/2.8))**2
    aft=max(0,(-x-4.61)/1.39)**2
    return (x+(h-z)*(.448*stem-.169*aft),s*(w*k+extra),h)


def band(obj,sections,color,rounding=True):
    n=len(sections[0])
    faces=[(j*n+i,(j+1)*n+i,(j+1)*n+i+1,j*n+i+1)
           for j in range(len(sections)-1) for i in range(n-1)]
    obj.mesh([p for r in sections for p in r],faces,color,rounding)


def take_t(x):
    lo,hi=0,10
    for _ in range(15):
        mid=(lo+hi)/2
        if station(mid)[0]<x:lo=mid
        else:hi=mid
    return (lo+hi)/2


ts=[i/5 for i in range(51)]
for s in (-1,1):
    tops=[]
    bottom=[]
    throat=[]
    cap=[]
    stripe=[]
    for t in ts:
        x,w,z,floor=station(t)
        tops.append([point(t,s,z),point(t,s,.56*z,.995),point(t,s,.13,.969)])
        bottom.append([point(t,s,h,k) for k,h in [(.969,.13),(.95,.021),(.91,floor*.204),
             (.827,floor*.504),(.734,floor*.675),(.588,floor*.807),(.332,floor*.951),
             (.141,floor*.99),(0,floor)]])
        throat.append([point(t,s,z,1,-.048),point(t,s,.735,1,-.061)])
        cap.append([point(t,s,z+.052,1,.047),point(t,s,z+.052,1,-.079),
                    point(t,s,z-.046,1,-.079)])
        stripe.append([point(t,s,z-.124,1,.006),point(t,s,z-.183,1,.008)])
    band(hull,tops,0xffffff)
    band(enamel,bottom,0x6c322b)
    band(enamel,throat,0xabb9b7)
    band(enamel,cap,0x484a42,False)
    band(enamel,stripe,cream)
    for h,r,c in [(0,.056,0x2b3433),(-.089,.018,0x827767)]:
        enamel.path([point(t,s,station(t)[2]+h,1,.017) for t in ts],r,c,8)
    for h,k,r,c in [(.177,.973,.044,white),(.214,.978,.009,navy)]:
        enamel.path([point(t,s,h,k) for t in ts],r,c,7)
    for x in (-5.227,-4.743,-3.331,-2.871,-.606,-.119):
        t=take_t(x)
        _,w,z,_=station(t)
        enamel.box((x,w*s,.872),(.292,.047,.095),ink,.017,.022,rot=(0,0,.057*s))
        enamel.box((x,(w+.013)*s,.928),(.333,.056,.021),gunmetal,.005)
    # Discrete rubbing chocks and mooring bitts.
    for x in (-5.37,-3.72,-.27,2.807,4.827):
        t=take_t(x)
        _,w,z,_=station(t)
        a=(w-.136)*s
        enamel.box((x,a,z+.026),(.406,.229,.07),gunmetal,.011)
        for d in (-.086,.086):
            trim.cyl((x+d,a,z+.052),(x+d,a,z+.182),.04,satin)
        trim.cyl((x-.217,a,z+.186),(x+.217,a,z+.186),.04,bright)
    # Curved painted registration lettering and two raised bow hawse pipes.
    ids=[]
    for i in range(14):
        t=take_t(3.289+1.308*(i/13 if s<0 else 1-i/13))
        side=[]
        for h in (.887,1.374):
            k=.995+.005*(h/station(t)[2]-.56)/.44
            side.append(point(t,s,h,k,.014))
        ids.extend(side)
    mark.mesh(ids,[(j,j+2,j+3,j+1) for j in range(0,26,2)],0xffffff,True,
              [(i/13,v) for i in range(14) for v in (.501,.997)])
    x=5.065
    t=take_t(x)
    _,w,z,_=station(t)
    a,b=Vector(point(t,s,1.432)),Vector((.093,s*.104,0))
    trim.cyl(a-b*.3,a+b*.623,.142,satin,18)
    trim.cyl(a+b*.622,a+b*.689,.104,graphite,18)
    for x in (.606,1.454,2.287):
        t=take_t(x)
        _,w,z,_=station(t)
        trim.cyl((x,(w-.036)*s,.761),(x,(w+.029)*s,.761),.144,bright,20)
        pane.cyl((x,(w+.028)*s,.761),(x,(w+.039)*s,.761),.108,0x102b31,18)
    railing=[]
    for x in (2.951,3.554,4.294,5.103,5.726,6.025):
        t=take_t(x)
        _,w,z,_=station(t)
        a=max(.026,w-.056)*s
        trim.cyl((x,a,z+.005),(x,a,z+.524),.022,bright)
        railing.append((x,a,z+.535))
    trim.path(railing,.027,bright,10)
    trim.path([(x,y,z-.272) for x,y,z in railing],.014,satin,7)
    # Raised forecastle closes at the front of the wheelhouse.
    for start,end,dh in [(0,6.9,None),(6.9,10,.248)]:
        strips=[]
        for i in range(26):
            t=start+(end-start)*i/25
            x,w,z,_=station(t)
            h=z-dh if dh else .794
            strips.append([point(t,s,h,1,-.033),point(t,s,h,0)])
        band(enamel,strips,0x687f7f if dh else 0x627c78)
# Close the transom and raked stem, including the exposed aft deck coaming.
for t in (0,10):
    x,w,z,h=station(t)
    band(hull,[[point(t,s,z),point(t,s,.56*z,.995),point(t,s,.13,.969)] for s in (-1,1)],0xffffff)
    band(enamel,[[point(t,s,.13,.969),point(t,s,h*.554,.793),point(t,s,h,.1)] for s in (-1,1)],rust)
    enamel.path([point(t,s,z) for s in (-1,1)],.055,rubber)
enamel.box((-5.917,0,1.009),(.062,2.771,.454),0xa1b2af)
enamel.box((2.981,0,.999),(.055,3.201,.421),0x708580)
enamel.box((-1.17,0,-1.125),(8.49,.175,.442),0x6a3e31,.058)
enamel.box((-5.473,0,-1.025),(.658,.085,.785),0x774333,.03)
trim.cyl((-5.201,0,-1.032),(-4.247,0,-1.032),.057,brass)
for i in range(3):
    t=i*tau/3
    trim.box((-4.911,.165*cos(t),-1.032+.165*sin(t)),(.061,.366,.153),brass,.023,rot=(t,.18,.13))
# Open timber working deck and a rebated hatch cover.
for i in range(17):
    enamel.box((-2.926,(i-8)*.18,.801),(5.357,.174,.022),rng.choice([0x83705b,0x857663,0x776957]))
enamel.box((-1.475,0,.842),(1.198,1.331,.071),gunmetal,.011)
enamel.box((-1.475,0,.889),(1.116,1.253,.034),0x788589,.009)
for x in (-1.913,-1.025):
    for y in (-.489,.489):
        trim.box((x,y,.919),(.133,.041,.022),bright,.005)


# Wheelhouse with raked, gasketed windows, a projecting sun shield and sliding door.
join.box((1.281,.073,1.508),(3.064,2.436,1.439),cream,.039,.133,steps=4)
join.box((1.275,.073,1.094),(3.093,2.458,.396),navy,.026,.133,steps=4)
join.box((1.281,.073,2.102),(3.152,2.514,.134),frost,.023,.135,steps=4)
join.box((1.301,.073,2.633),(2.993,2.423,1.028),cream,.067,.139,steps=4)
join.box((1.415,.073,3.147),(3.582,2.79,.164),navy,.034,.139,steps=4)
join.box((1.404,.073,3.219),(3.557,2.784,.106),frost,.025,.131,steps=4)
join.box((1.487,.073,3.296),(3.249,2.508,.089),0xaebfbb,.018,.107)
for s in (-1,1):
    y=.073+1.213*s
    # Rounded-corner side windows built in the local glass plane.
    for x,w in [(.261,.628),(1.189,1.017),(2.263,.93)]:
        for d,shrink,t,part,col in [(.007,.0,.042,join,ink),(.027,.055,.018,trim,steel),
                                  (.038,.083,.013,pane,0x122c38)]:
            part.box((x,y+s*d,2.632),(w-shrink,.808-shrink,t),col,.003,.052,
                     rot=(pi/2,0,0),steps=3)
        if x==1.189:
            trim.cyl((x,y+s*.059,2.273),(x,y+s*.059,2.988),.016,satin)
    join.box((1.27,y+s*.004,1.693),(2.912,.045,.107),navy,.012)
    trim.path([(.097,y+.04*s,1.974),(.097,y+.127*s,1.974),(.239,y+.142*s,1.974),
               (2.353,y+.142*s,1.974),(2.479,y+.06*s,1.974)],.023,satin)
    for x in (.939,1.875):
        trim.cyl((x,y+s*.017,1.974),(x,y+s*.138,1.974),.016,steel)
    join.box((2.479,y+s*.098,3.307),(.447,.232,.157),navy,.015)
    join.cyl((2.479,y+s*.113,3.318),(2.479,y+s*.113,3.516),.103,
             0x087349 if s==1 else 0xe53322,16)
    trim.cyl((2.479,y+s*.113,3.51),(2.479,y+s*.113,3.546),.121,steel)
    # Rails along the exposed aft working area and edge of the cabin roof.
    for h in (.241,.493):
        rail=[(-5.83,1.432*s,1.185+h),(-5.544,1.589*s,1.15+h),
              (-4.998,1.695*s,1.133+h),(-3.649,1.789*s,1.10+h),(-2.898,1.855*s,1.09+h)]
        trim.path(rail,.026,satin,8)
        if h>.3:
            for x,v,z in rail:
                trim.cyl((x,v,z-h),(x,v,z),.021,satin)
    trim.path([(-.034,1.087*s,3.279),(-.034,1.087*s,3.467),(.056,1.087*s,3.506),
              (2.031,1.087*s,3.506),(2.178,1.087*s,3.465),(2.178,1.087*s,3.272)],.017,bright)
    trim.cyl((1.077,1.087*s,3.279),(1.077,1.087*s,3.506),.015,satin)
    # Nameplate, inset aft-facing window and accent band.
    y=.073+1.243*s
    join.box((1.261,y,1.813),(1.326,.041,.246),navy,.003)
    mark.mesh([(1.261-u*s,y+.026*s,h) for u,h in [(-.633,1.707),(.633,1.707),(.633,1.923),(-.633,1.923)]],
            [(0,1,2,3)],0xffffff,uv=[(0,.001),(1,.001),(1,.494),(0,.494)])
    join.box((-.197,.073+s*.788,2.62),(.067,.643,.762),ink,.021)
    pane.box((-.234,.073+s*.788,2.62),(.019,.569,.684),0x183543,.007)
    # Forward steel stays, rail eyes, lifering lashings and mooring line.
    rope.cyl((.158,s*.844,3.439),(1.415,0,4.921),.009,graphite,6)
for j in range(4):
    y=.073+(j-1.5)*.549
    for d,w,h,c,part in [(0,.559,.927,cream,join),(.037,.53,.824,ink,join),
                          (.056,.493,.79,steel,trim),(.065,.461,.756,0x132e3a,pane)]:
        part.box((2.874+d,y,2.617),(h,w,.033),c,.004,.038,rot=(0,-1.34,0),steps=3)
    trim.cyl((3.072,y,3.008),(2.943,y-.114,2.515),.009,graphite,6)
    trim.cyl((2.939,y-.117,2.485),(2.863,y-.108,2.215),.012,ink,6)
join.box((-.254,.087,1.866),(.068,.897,2.084),navy,.012)
join.box((-.295,.087,1.866),(.053,.814,1.992),cream,.014)
join.box((-.33,.087,2.287),(.021,.598,.727),ink,.004)
pane.box((-.344,.087,2.287),(.015,.516,.644),0x0f2732,.004)
trim.cyl((-.365,.304,1.806),(-.365,.467,1.806),.021,steel,8)
for z in (1.15,2.497):
    trim.box((-.333,-.299,z),(.023,.122,.074),steel,.003)
for i in range(5):
    trim.box((-.331,.079,1.156+i*.05),(.029,.472,.021),steel,rot=(0,.427,0))
# Whip aerials, radar scanner, running lights, exhaust and rigging.
for y in (-.773,.773):
    trim.cyl((.589,y,3.31),(.589,y,3.635),.071,satin)
    trim.cyl((.589,y,3.621),(.471,y,5.841),.016,white,7,.007)
    trim.box((-.179,y,3.372),(.183,.322,.154),gunmetal,.017)
    lights.box((-.269,y,3.365),(.023,.279,.115),white)
trim.cyl((1.412,0,3.289),(1.412,0,5.873),.074,white,12,.041)
trim.cyl((1.412,0,5.79),(1.412,0,6.302),.014,gunmetal)
for h,w in [(4.587,1.674),(5.32,1.03)]:
    trim.box((1.412,0,h),(.078,w,.067),satin,.008)
    for s in (-1,1):
        trim.cyl((1.412,0,h-.243),(1.412,s*w*.381,h),.019,satin)
        rope.cyl((1.412,s*w*.471,h),(1.412,0,5.796),.006,graphite,5)
for h in (4.325,5.078,5.812):
    trim.cyl((1.412,0,h),(1.412,0,h+.082),.089,graphite)
    lights.cyl((1.412,0,h+.08),(1.412,0,h+.166),.083,white)
join.cyl((2.478,0,3.284),(2.478,0,3.581),.113,steel)
join.lathe((2.478,0,3.523),up,[(0,.295),(.057,.341),(.137,.351),
             (.227,.32),(.275,.203),(.293,.032)],frost,28)
join.cyl((2.478,0,3.618),(2.478,0,3.641),.353,navy,28)
trim.cyl((.245,.63,3.221),(.245,.63,4.237),.107,gunmetal,14)
trim.path([(.245,.63,4.19),(.245,.63,4.31),(.19,.63,4.366),(.007,.63,4.41)],.091,ink)
# A wind-filled saltire on its halyard.
def flag(u,v):
    return (1.393-u*.758,.063+.058*sin(u*9)*u,5.782-.481*v-.046*u+.033*sin(11*u+v))
for j in range(10):
    join.mesh([flag(j/10,0),flag((j+1)/10,0),flag((j+1)/10,1),flag(j/10,1)],[(0,1,2,3)],0x1c5794)
for s in (-1,1):
    points=[flag(j/14,j/14 if s==1 else 1-j/14) for j in range(15)]
    join.path(points,.022,white,5)
# A hydraulic davit beside the working rail; the pot line passes over
# a sheave down to a horizontal-axis power block.
gear.lathe((-1.025,-1.401,.795),up,[(0,.236),(.084,.241),(.118,.187),(.272,.163),
          (.329,.127),(1.241,.139),(1.309,.189),(1.517,.177)],lemon,14)
gear.cyl((-1.025,-1.401,2.289),(-1.025,-1.401,3.467),.083,0xd28824,12)
gear.path([(-1.025,-1.401,3.428),(-1.025,-1.401,3.55),(-1.201,-1.511,3.721),
          (-1.386,-1.629,3.801),(-1.918,-2.086,3.811)],.083,lemon)
gear.cyl((-1.025,-1.401,2.861),(-1.712,-1.897,3.798),.049,steel)
gear.cyl((-1.025,-1.401,2.861),(-1.567,-1.791,3.585),.075,lemon)
gear.cyl((-2.014,-2.11,3.754),(-1.808,-2.11,3.754),.109,gunmetal)
for s in (-1,1):
    rope.path([(-.982+s*.046,-1.403,1.044),(-1.09+s*.038,-1.442,1.498),
               (-1.161+s*.038,-1.388,2.231),(-1.18+s*.038,-1.469,2.788),
               (-1.237+s*.038,-1.731,2.931),(-1.34,-1.881,2.781)],.019,ink,6)
gear.cyl((-1.039,-1.403,2.11),(-1.33,-1.806,2.654),.069,gunmetal)
gear.lathe((-1.328,-1.806,2.656),(1,0,0),[(-.174,.267),(-.139,.259),(-.061,.177),
          (.059,.177),(.136,.266),(.17,.267)],0x494540,20)
gear.cyl((-1.552,-1.806,2.656),(-1.099,-1.806,2.656),.092,lemon,16)
rope.path([(-1.328,-1.97,2.613),(-1.36,-1.988,2.841),(-1.92,-2.118,3.867),
           (-1.92,-2.19,3.811),(-1.92,-2.19,2.032)],.013,tan,6)
gear.path([(-1.92,-2.19,2.042),(-1.92,-2.19,1.961),(-1.867,-2.19,1.932),
           (-1.823,-2.19,1.951),(-1.823,-2.19,2.002)],.022,steel,7)


# Ten stacked lobster creels. Bent wire follows the curved shoulders and
# inward-tapering trap opening. The bottom row has fewer hidden strands.
def pot(x,y,z,exposed):
    def hoop(t):
        v,h=t
        return (v*.341,h*.479)
    cross=[(-1,0),(-1,.55),(-.849,.839),(-.544,.961),(0,1),(.544,.961),(.849,.839),(1,.55),(1,0)]
    shape=[hoop(q) for q in cross]
    c=0x23483f if exposed else 0x203a35
    for i in range(7 if exposed else 4):
        x0=x-.46+.92*i/(6 if exposed else 3)
        wire.path([(x0,y+v,z+h) for v,h in shape],.012 if i%3==0 else .006,c,4)
    for k,(v,h) in enumerate(shape):
        wire.cyl((x-.46,y+v,z+h),(x+.46,y+v,z+h),.008 if k%2 else .011,
                 0x26604f if k%2 else ink,4)
    for s in (-1,1):
        u=x+s*.46
        wire.cyl((u,y-.341,z),(u,y+.341,z),.017,tan,5)
        wire.lathe((u,y,z+.194),(1,0,0),[(.011*cos(t),.109-.011*sin(t))
                    for t in [k*tau/4 for k in range(4)]],tan,12,True)
        for v,h in shape:
            t=atan2(h-.194,v)
            wire.cyl((u,y+v,z+h),(u,y+.109*cos(t),z+.194+.109*sin(t)),.006,c,4)
        if exposed:
            for i in range(8):
                x0=x-.454+.112*i
                wire.cyl((x0,y+s*.342,z+.019),(x0+.109,y+s*.342,z+.27),.004,c,3)
                wire.cyl((x0+.109,y+s*.342,z+.019),(x0,y+s*.342,z+.27),.004,c,3)
for j in range(2):
    for k in range(3):
        x,y=-4.995+j*.974,-.745+k*.741
        pot(x,y,.854,False)
        if j==0 or k!=0:pot(x,y,1.339,True)
for j in range(3):
    gear.box((-4.49,-.873+j*.883,.831),(2.294,.139,.09),0x8a6339)
for x in (-5.377,-4.783):
    rope.path([(x,-1.19,.843),(x,-1.148,1.604),(x,-1.001,1.772),(x,-.811,1.824),
               (x,.774,1.826),(x,1.069,1.737),(x,1.171,1.593),(x,1.213,.879)],.019,0xbb843e,6)

# Rope tub, flaked back rope, spare warp drums and varnished coamings.
gear.lathe((-1.096,.983,.823),up,[(0,.304),(.428,.386),(.478,.389),(.486,.357),(.397,.346)],0x307188,20)
for j in range(8):
    rope.lathe((-1.096,.983,1.225+.012*j),up,
        [(.016*cos(t),.304-.023*(j%3)-.016*sin(t)) for t in [i*tau/5 for i in range(5)]],
        tan,21,True)
gear.box((-2.891,.54,1.067),(.815,1.201,.49),0x255d6f,.025,.057)
gear.box((-2.891,.54,1.312),(.894,1.31,.061),0x2c7886,.013,.054)
gear.box((-2.891,.54,1.351),(.809,1.228,.016),0x18393e)
for k in range(9):
    r=.062+k*.027
    rope.lathe((-2.81,-.787,.838),up,[(.015*cos(t),r-.015*sin(t))
               for t in [i*tau/5 for i in range(5)]],0xbb9a62,22,True)
for j in range(6):
    x=-3.065+(j%2)*.389
    y=.121+j//2*.414
    floats.lathe((x,y,1.347),up,[(0,.073),(.049,.151),(.137,.185),(.229,.181),
                 (.292,.146),(.363,.059),(.417,.054)],orange if j%3 else lemon,12)
    floats.cyl((x,y,1.698),(x,y,1.788),.049,navy,8)
    rope.path([(x,y,1.773),(x-.05,y+.046,1.866),(x-.144,y+.088,1.887),
               (x-.238,y,1.716)],.012,tan,5)
# Outboard fender floats hang on short weathered lanyards, clear of the hauler.
for s in (-1,1):
    for j,x in enumerate((-.41,-2.385,-4.123,-5.401)):
        t=take_t(x)
        _,w,z,_=station(t)
        y=s*(w+.148)
        base=.235+.077*cos(j*3+s)
        floats.lathe((x,y,base),up,[(0,.071),(.038,.136),(.128,.179),(.23,.184),(.317,.157),
                   (.421,.068),(.449,.056)],0xe94721 if j%3 else 0xea8425,14)
        floats.cyl((x,y,base+.391),(x,y,base+.473),.065,navy,12)
        rope.path([(x,y,base+.464),(x+.021,y-s*.051,z-.095),(x+.036,s*w,z+.074),
                   (x+.043,s*(w-.145),z+.041)],.013,0xbc9a61,6)
        for h in (z-.019,z+.039):
            rope.cyl((x-.004,w*s,h),(x+.064,s*w,h),.019,tan,6)
# Strap a lifering to the wheelhouse side opposite the hauler.
for j in range(16):
    sections=[]
    for i in range(4):
        a=(j+i/3)*tau/16
        sections.append([(1.047+(.275+.068*cos(t))*cos(a),1.474+.063*sin(t),
                     1.509+(.275+.068*cos(t))*sin(a)) for t in [k*tau/9 for k in range(9)]])
    floats.loft(sections,orange if j%4 else white,True,caps=False)
for x in (.827,1.267):
    gear.cyl((x,1.234,1.41),(x,1.488,1.41),.029,steel)

# Anchor windlass, pawls and a chain over the stemhead roller.
gear.box((4.072,0,1.529),(.817,1.101,.191),navy,.026,rot=(0,-.2,0))
for y in (-.37,.37):
    gear.box((4.087,y,1.683),(.339,.089,.425),steel,.028)
    gear.cyl((4.071,y-.059,1.854),(4.071,y+.059,1.854),.142,satin,16)
gear.cyl((4.071,-.526,1.854),(4.071,.526,1.854),.069,gunmetal,14)
gear.lathe((4.071,0,1.854),(0,1,0),[(-.234,.178),(-.203,.183),(-.158,.121),
    (.158,.121),(.203,.183),(.234,.178)],0x4c4c47,18)
for j in range(20):
    x=4.107+j*.09
    z=1.98-.286*sin(j*pi/19)+.148*j/19
    gear.lathe((x,0,z),[(0,0,1),(0,1,0)][j%2],
              [(.009*cos(t),.043-.009*sin(t)) for t in [q*tau/4 for q in range(4)]],
              0x674f36,8,True)
for y in (-.112,.112):
    gear.box((5.876,y,2.103),(.372,.047,.221),gunmetal,.011,rot=(0,-.17,0))
gear.cyl((5.932,-.101,2.076),(5.932,.101,2.076),.079,steel)
boat=group('Firth Rose',[hull,enamel,join,pane,trim,mark,gear,rope,lights,floats,wire],occlude=False)
# HullPaint intentionally has no vertex tint. Change material.color directly.
mat=hull_material.node_tree
for link in list(mat.links):
    if link.to_socket.name=='Base Color':
        mat.links.remove(link)
mat.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.312,.026,.024,1)
mesh=bpy.data.objects['Firth hull'].data
mesh.color_attributes.remove(mesh.color_attributes['Tint'])
bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',
    export_yup=False,export_vertex_color='ACTIVE',export_animations=False)
print('Exported',args.out,args.out.stat().st_size)
if args.blend or args.preview:
    save_master((0,0,1.9),(11.38,-18.82,7.88))

