"""Rothesay, Isle of Bute. Blender 4.5 / Z up, metric.

python packaging/export_rothesay.py --blend Rothesay.blend
The pontoon uses Appendix B, Bute and Cowal Area Committee, December 2020.
https://www.argyll-bute.gov.uk/moderngov/documents/s169164/Planned%20works%20at%20Rothesay%20Harbour%20-%20December%202020%20-%20Revised.pdf
Reference photos: https://buteberthing.com/new-outer-harbour-works.html
https://www.argyll-bute.gov.uk/roads-and-travel/marine-services/rothesay-harbour
The waterfront, surroundings, fittings and tidal level are illustrative.
"""
from math import atan2, exp, hypot
from pathlib import Path
import sys
sys.modules.setdefault("export_rothesay",sys.modules[__name__])
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_pier_refit import (Part, group, place_copy, save_master, finish, args, scene,
    anodised, chromium, gasket, shell, light, bright, navy, satin, steel, gunmetal, rubber,
    graphite, white, brass, black, coast, pi, tau, sin, cos, Vector, Random, bpy, np,
    Image, ImageDraw, ImageFont, TemporaryDirectory)

if args.out == coast/'pier-refit.glb':
    args.out = coast/'rothesay.glb'

rng = Random(5084)
np_rng = np.random.default_rng(320)
up = (0,0,1)
indigo, sea, oxide, lightstone = 0x243b53, 0x2f5555, 0x924535, 0xe7dbbf


def texture(name,image,rough=.78,jpg=True):
    with TemporaryDirectory() as tmp:
        path=str(Path(tmp)/(name+('.jpg' if jpg else '.png')))
        image.save(path,quality=90)
        tex=bpy.data.images.load(path)
        tex.pack()
    m=finish(name,rough,image=tex)
    m['use_uv']=1
    return m


def noise(w,h,n=1024):
    # Independent salts, silica grains, saw marks and broad weathering.
    src=np_rng.standard_normal((h,w)).astype(np.float32)
    return np.asarray(Image.fromarray(src).resize((n,n),Image.Resampling.BICUBIC))


def grain():
    y,x=np.mgrid[:1024,:1024]
    u=x+noise(33,5)*2.5+6*np.sin(y*.008+x*.034)
    for j in range(13):
        s=x-rng.randint(0,1024)
        t=y-rng.randint(0,1024)
        u+=s*1.8*np.exp(-(s*s+t*t*.11)/530)
    wood=6*noise(822,48)+5*noise(240,4)+7*noise(1024,1024)+7*noise(18,14)
    wood+=np.sin(u*.57)*4+np.sin(u*1.39)*4
    wood+=np.where(x%16<2,-25,np.where(x%16==2,15,0))
    rgb=wood[:,:,None]+np.array([151,122,94])
    return texture('Seasoned larch',Image.fromarray(np.clip(rgb,0,255).astype('uint8')),.72)


def stonework():
    im=Image.new('RGB',(1024,1024),(82,80,71))
    draw=ImageDraw.Draw(im)
    for j in range(12):
        y=int(j*1024/12)
        a=-rng.randint(10,155)
        while a<1024:
            b=a+rng.randint(114,242)
            c=rng.randint(132,175)
            draw.rounded_rectangle((a+3,y+3,b-2,y+83),radius=5,
                fill=(c+5,c,c-9),outline=(c-21,c-20,c-17),width=2)
            draw.line((a+6,y+6,b-6,y+6),fill=(c+19,c+18,c+8),width=2)
            a=b
    tone=noise(1024,1024)*15+noise(334,320)*11+noise(48,30)*9+noise(91,5)*8+noise(10,8)*13
    v=np.asarray(im)+tone[:,:,None]
    return texture('Salt-stained granite',Image.fromarray(np.clip(v,0,255).astype('uint8')))


def slate():
    im=Image.new('RGB',(512,512),(35,43,47))
    p=ImageDraw.Draw(im)
    for j in range(16):
        for i in range(-1,12):
            a,b=i*44+(j%2)*22,j*32
            v=rng.randint(72,106)
            p.rectangle((a+1,b+2,a+43,b+31),fill=(v-6,v,v+8))
            p.line((a+1,b+3,a+43,b+3),fill=(v+11,v+17,v+24))
    return texture('Hebridean slate',im)


plates={}
def lettering():
    im=Image.new('RGB',(1024,1024),'#193248')
    p=ImageDraw.Draw(im)
    def title(name,x,y,w,h,word,sz,bg='#143450',fg='#faf1da',serif=False):
        p.rectangle((x,y,x+w-1,y+h-1),fill=bg)
        p.rectangle((x+6,y+6,x+w-7,y+h-7),outline=fg,width=2)
        try:
            font=ImageFont.truetype('georgiab.ttf' if serif else 'arialbd.ttf',sz)
        except OSError:
            font=ImageFont.load_default(sz)
        p.text((x+w/2,y+h/2),word,font=font,anchor='mm',fill=fg)
        plates[name]=[(i/1024,1-j/1024) for i,j in [(x+2,y+h-2),(x+w-2,y+h-2),(x+w-2,y+2),(x+2,y+2)]]
    title('pier',0,0,1024,177,'R O T H E S A Y',108,serif=True)
    title('outer',0,177,1024,120,'O U T E R    H A R B O U R',62,serif=True)
    title('service',0,297,512,111,'SHORE SUPPLY   230 V',38)
    title('life',512,297,512,111,'LIFEBUOY',73,'#ab3624')
    title('shop1',0,408,512,103,'BUTESHORE',55,'#31534b',serif=True)
    title('shop2',512,408,512,103,'HARBOUR INN',46,'#7f3428',serif=True)
    title('shop3',0,511,512,104,'CAFÉ',60,'#322c28',serif=True)
    title('shop4',512,511,512,104,'THE  CHANDLERY',42,'#334058',serif=True)
    title('terminal',0,615,1024,140,'R O T H E S A Y    P I E R',67,'#e8e5d1','#272f31',True)
    for j in range(6):
        title(f'berth{j}',j*166,763,166,125,f'{j+1:02d}',83)
    title('warning',0,892,1024,132,'CAUTION    •    SLIPPERY WHEN WET',49,'#ece4b7','#232924')
    return texture('Enamel signs',im,.42,False)


timber=grain()
masonry=stonework()
shingles=slate()
sign=lettering()


def label(part,key,pos,w,h,normal=(0,1,0)):
    r=Vector(up).cross(Vector(normal))
    part.mesh([Vector(pos)+r*(w*i)+Vector((0,0,h*j)) for i,j in
              [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]],[(0,1,2,3)],0xffffff,
              uv=plates[key])


def boardwalk(part,y0,length,width,n):
    dt=length/n
    for j in range(n):
        y=y0+(j+.5)*dt
        u,v=rng.randrange(8)/8,rng.uniform(.03,.21)
        w=dt*.5-.0025
        # 145 mm hardwood with soft arrises and a continuous anti-slip route.
        section=[(-w,-.038),(w,-.038),(w,-.003),(w-.003,0),(-w+.003,0),(-w,-.003)]
        points=[(x,y+a,z) for x in (-width*.5,width*.5) for a,z in section]
        uv=[(u+.0625+a*.12/dt,v+(.5+x/width)*.75)
            for x in (-width*.5,width*.5) for a,z in section]
        faces=[(k,(k+1)%6,(k+1)%6+6,k+6) for k in range(6)]
        part.mesh(points,faces+[tuple(reversed(range(6))),tuple(range(6,12))],
                  rng.choice([0xffffff,0xf3f2f1,0xfff7ed,0xf1ece6,0xeae8e5]),uv=uv)


def cleat(p,x,y,size):
    p.box((x,y,.013),(.105*size,.255*size,.026),steel,.004,.022,steps=1)
    for s in (-1,1):
        p.lathe((x,y+s*.064*size,.016),up,
          [(0,.041*size),(.014,.03*size),(.067*size,.023*size),(.089*size,.03*size)],satin,8)
        p.cyl((x,y+.105*size*s,.022),(x,y+.105*size*s,.032),.011*size,gunmetal,6)
    sections=[]
    for dy,r,h in [(-.18,.009,.029),(-.171,.017,.026),(-.13,.024,.014),
                   (-.061,.03,0),(0,.024,-.003),(.061,.03,0),
                   (.13,.024,.014),(.171,.017,.026),(.18,.009,.029)]:
        sections.append([(x+size*r*cos(j*tau/9),y+dy*size,
                        .016+size*(.084+h-r*.68*sin(j*tau/9))) for j in range(9)])
    p.loft(sections,0xdce0db,True)


def module(name,length,half,narrow):
    deck=Part(name+'_larch',timber)
    frame=Part(name+'_alloy',anodised)
    rubber_part=Part(name+'_pads',gasket)
    fix=Part(name+'_ironmongery',chromium)
    clear=half-.089
    count=round(length/.149)
    boardwalk(deck,.068,length-.136,clear*2,count)
    rubber_part.box((0,length*.5,-.083),(2*clear,length-.08,.078),graphite)
    # Extruded cleat channel, rubber spline and separate floating cells.
    for s in (-1,1):
        x=s*(half-.046)
        frame.box((x,length*.5,-.116),(.092,length-.014,.235),satin,.004)
        frame.box((x,length*.5,-.001),(.029,length-.019,.009),gunmetal)
        frame.box((x+.024*s,length*.5,.006),(.018,length-.019,.014),bright,.002)
        frame.box((s*half,length*.5,-.062),(.025,length-.02,.023),steel,.003)
        rubber_part.box((s*(half+.009),length*.5,-.158),(.074,length-.114,.128),
                        0x333a3a,.024,.031,steps=2)
        for y in ([.73,length-.64] if narrow else [length*.27,length*.76]):
            cleat(fix,x,y,.82 if narrow else 1.07)
        for i in range(1,count,2):
            y=.068+(i+.5)*(length-.136)/count
            vs=[(x-.078*s+.008*cos(tau*j/6),y+.008*sin(tau*j/6),.0013) for j in range(6)]
            fix.mesh(vs,[tuple(range(6))],0x8c8575)
    for y in (.033,length-.033):
        frame.box((0,y,-.098),(2*half-.006,.061,.215),steel,.005)
    if narrow:
        rubber_part.box((0,length-.031,-.149),(.813,.127,.151),rubber,.028,.056)
        frame.box((0,length-.077,.006),(.705,.078,.014),satin,.003,.019)
        for s in (-1,1):
            # Splayed hinge plates help turn onto the narrow finger.
            a,b,c=(half*s,0,.001),(half*s,.54,.001),((half+.49)*s,0,.001)
            frame.mesh([a,b,c,*[(x,y,z-.093) for x,y,z in (a,b,c)]],
                       [(0,1,2),(5,4,3),(1,0,3,4),(2,1,4,5),(0,2,5,3)],steel)
            for j in range(6):
                d=.06+.058*j
                frame.cyl(((half+d)*s,.039,.004),((half+d)*s,.47-d,.004),.009,satin,6)
    cells=3 if narrow else 4
    for k in range(cells):
        y=length*(k+.5)/cells
        wid=half*1.80
        lng=(1.16 if narrow else length/cells-.206)
        rubber_part.box((0,y,-.498),(wid,lng,.618),0x293133,.045,.077)
        rubber_part.box((0,y,-.268),(wid+.025,lng+.03,.062),0x383f40,.019,.072)
        for s in (-1,1):
            yy=y+s*lng*.291
            rubber_part.box((0,yy,-.517),(wid+.033,.112,.563),rubber,.013)
    return group(name,[deck,frame,rubber_part,fix])


def pontoons():
    nose = module('Main_short',5.55,1.25,False)
    nose.location=(0,0,.64)
    spine=module('Main_long',8,1.25,False)
    spine.location=(0,5.55,.64)
    branch=module('Branch',7.5,.375,True)
    branch.location=(-1.25,9.5,.64)
    branch.rotation_euler.z=pi/2
    guide=Part('Pile sleeves',anodised)
    collar=Part('Rollers',gasket)
    tower=Part('Supplies',shell)
    badges=Part('Shore outlets',sign)
    glow=Part('Courtesy lights',light)
    for k in range(6):
        y=9.5+8*k
        if k:
            place_copy(spine,'Main_'+str(k),(0,5.55+8*k,.64))
        for s in (-1,1):
            if s==1 or k:
                place_copy(branch,f'Berth_{s}_{k}',(s*1.25,y,.64),-s*pi/2)
            x=s*.99
            t=y-1.03
            tower.box((x,t,.692),(.362,.32,.106),gunmetal,.012,.031)
            tower.box((x,t,1.098),(.316,.237,.749),0xe4dbbf,.013,.033)
            tower.box((x,t,1.455),(.361,.272,.073),indigo,.009,.039)
            glow.box((x,t,1.50),(.343,.261,.052),white,.009,.034)
            tower.box((x,t,1.545),(.371,.29,.056),indigo,.009,.043)
            tower.box((x,t-.123,1.213),(.257,.036,.305),indigo,.004)
            label(badges,'service',(x,t-.145,1.304),.231,.054,(0,-1,0))
            label(badges,f'berth{k}',(x,t+.12,1.22),.18,.142)
            for d in (-1,1):
                tower.cyl((x+.064*d,t-.129,1.169),(x+.064*d,t-.182,1.169),.051,0x2866a3,12)
                tower.cyl((x+.064*d,t-.18,1.169),(x+.064*d,t-.194,1.169),.039,0x3d8db1,12)
                tower.box((x+.064*d,t-.174,1.222),(.071,.046,.013),steel)
                tower.box((x+d*.146,t,1.08),(.027,.068,.676),0x285372)
            if k%2==0:
                v=y+.961
                x=s*1.504
                guide.cyl((x,v,-6),(x,v,3.776),.159,0x34434b,20)
                guide.cyl((x,v,-.63),(x,v,.507),.16,0x4a4b38,20)
                guide.cyl((x,v,3.735),(x,v,3.818),.177,graphite,20)
                guide.cyl((x,v,3.814),(x,v,4.038),.174,white,20,.015)
                for z in (3.233,3.354):
                    guide.cyl((x,v,z),(x,v,z+.053),.163,0xd8d3bd,20)
                for d in (-1,1):
                    guide.box((x,v+.27*d,.642),(.688,.06,.173),satin,.009)
                    guide.box((x+.271*d,v,.642),(.068,.548,.175),steel,.005)
                    collar.cyl((x+.206*d,v-.14,.656),(x+.206*d,v+.14,.656),.046,rubber)
                    collar.cyl((x-.144,v+.206*d,.656),(x+.144,v+.206*d,.656),.046,rubber)
                    for q in (-1,1):
                        guide.cyl((x+.27*q,v+.265*d,.728),(x+.27*q,v+.265*d,.748),.024,gunmetal,6)
    for x,y in [(-1.02,3.81),(1.041,31.33),(-1.02,52.91)]:
        guide.cyl((x,y,.63),(x,y,1.891),.038,steel)
        guide.box((x,y,1.382),(.313,.067,.19),gunmetal,.01)
        guide.box((x,y,1.845),(.622,.085,.158),oxide,.011)
        for d in (-1,1):
            label(badges,'life',(x,y+.044*d,1.845),.597,.134,(0,d,0))
        for j in range(16):
            sections=[]
            for q in range(5):
                a=(j+q/4)*tau/16
                sections.append([(x+(.27+.066*cos(b))*cos(a),y-.095+.065*sin(b),
                                 1.395+(.27+.066*cos(b))*sin(a)) for b in [i*tau/9 for i in range(9)]])
            tower.loft(sections,0xf55023 if j%4 else white,True,caps=False)
        tower.lathe((x,y-.084,1.395),(0,1,0),[(.008*cos(a),.352-.008*sin(a))
                    for a in [i*tau/6 for i in range(6)]],white,32,True)
    group('Pontoon utilities',[tower,guide,collar,glow,badges],occlude=False)


def ramp():
    frame=Part('Truss',anodised)
    trim=Part('Side plates',chromium)
    tread=Part('Ramp deck',timber)
    signboards=Part('Bridge data',sign)
    length=hypot(18.9,1.91)
    boardwalk(tread,0,length,1.494,129)
    for s in (-1,1):
        x=.75*s
        frame.box((x,length*.5,-.104),(.094,length,.232),satin,.006)
        frame.box((x,length*.5,.061),(.04,length,.104),steel,.004)
        frame.box((x,length*.5,1.064),(.092,length,.081),satin,.007)
        frame.cyl((x-.087*s,.021,1.014),(x-.087*s,length-.021,1.014),.028,bright)
        frame.cyl((x-.038*s,0,.475),(x-.038*s,length,.475),.011,steel,8)
        for j in range(17):
            y=j*length/16
            frame.box((x,y,.543),(.082,.076,1.087),satin,.004)
            trim.box((x-.057*s,y,1.012),(.097,.027,.032),steel)
            trim.box((x+.041*s,y,.074),(.02,.176,.183),steel,.003)
            for z in (.014,.118,.985):
                trim.cyl((x+.05*s,y,z),(x+.068*s,y,z),.012,bright,6)
            if j==16: continue
            bays=length/16
            frame.box((x,y+.5*bays,.535),(.055,hypot(bays,.98),.059),0x97a8a9,
                      .004,rot=((1 if j%2==0 else -1)*atan2(.98,bays),0,0))
            if s>0:
                frame.box((0,y,-.161),(1.534,.072,.106),gunmetal)
            if j in (1,12):
                frame.box((x+.069*s,y+.933,.588),(.042,2.197,.481),indigo,.007)
                label(signboards,'pier',(x+.093*s,y+.933,.588),2.17,.418,(s,0,0))
        for y in (.052,length-.054):
            trim.cyl((x-.05,y,-.102),(x+.05,y,-.102),.107,gunmetal,16)
            trim.cyl((x-.064,y,-.102),(x+.064,y,-.102),.043,bright,16)
        for j in range(21):
            trim.box((x*.61,(j+.5)*length/21,.0035),(.079,length/21-.035,.008),0x485355)
    node=group('Alloy gangway',[frame,trim,tread,signboards],(0,-18.9,2.55),False)
    node.rotation_euler.x=-atan2(1.91,18.9)


def face(part,points,width,height,color=0xffffff):
    part.mesh(points,[(0,1,2,3)],color,uv=[(0,0),(width,0),(width,height),(0,height)])


def masonry_wall(rock,a,b,h=2.55):
    x,y=a
    u,v=b
    dist=hypot(x-u,y-v)
    for lo,hi,tint in [(-4,.25,0x505338),(.25,.728,0x8e866a),(.728,h,0xddd6cd)]:
        face(rock,[(x,y,lo),(u,v,lo),(u,v,hi),(x,y,hi)],dist/4,(hi-lo)/4,tint)


def landings():
    walkway=Part('Quay fittings',anodised)
    trim=Part('Port rails',shell)
    em=Part('Street lanterns',light)
    labels=Part('Ferry signage',sign)
    granite=Part('Bonded ashlar',masonry)
    # 3.85 m landing with cast iron handrails in harbour blue.
    walkway.box((0,-20.392,2.439),(3.85,2.987,.214),satin,.015)
    walkway.box((0,-18.886,2.557),(1.516,.183,.023),gunmetal,.004)
    for s in (-1,1):
        x=s*1.787
        for y in (-19.09,-21.293):
            trim.cyl((x,y,-3),(x,y,2.426),.158,graphite,16)
            trim.cyl((x,y,.225),(x,y,.671),.168,0x514f3e,16)
            trim.cyl((x,y,2.516),(x,y,3.721),.058,indigo,12)
        for h in (2.798,3.132,3.659):
            trim.cyl((x,-21.616,h),(x,-19.06,h),.038,indigo)
            trim.cyl((x,-19.06,h),(s*.81,-19.06,h),.038,indigo)
        trim.cyl((s*.81,-19.06,2.55),(s*.81,-19.06,4.56),.055,indigo)
        em.cyl((s*.81,-19.06,4.553),(s*.81,-19.06,4.692),.083,white)
        trim.cyl((s*.81,-19.06,4.687),(s*.81,-19.06,4.777),.101,indigo,12,.022)
    trim.box((0,-19.06,4.408),(1.876,.09,.294),indigo,.007)
    label(labels,'outer',(0,-19.11,4.408),1.84,.233,(0,-1,0))
    label(labels,'outer',(0,-19.01,4.408),1.84,.233)
    # Main shore, abutment, the side quay, breakwater and ferry head.
    walkway.box((0,-63.09,.047),(457,83,4.96),0x989383)
    masonry_wall(granite,(228,-21.577),(-228,-21.577))
    walkway.box((0,-34.33,2.531),(445,9.293,.02),0x595d5c)
    for i in range(-44,45):
        walkway.box((5*i,-34.33,2.546),(2.71,.094,.012),0xe4dbbf)
    for x in range(-125,126,2):
        if abs(x)<2: continue
        walkway.box((x,-21.483,2.466),(1.987,.567,.222),0xbcb6a7)
        trim.cyl((x,-21.552,2.538),(x,-21.552,3.569),.04,indigo,8)
        if x!=-2:
            for z in (2.872,3.154,3.529):
                trim.cyl((x,-21.552,z),(x+2,-21.552,z),.03,indigo,8)
        if (x+2)%14==0:
            trim.lathe((x,-24.389,2.498),up,[(0,.233),(.183,.245),(.262,.169),(.951,.157),
                      (1.141,.105),(1.267,.072),(4.239,.062),(4.416,.237)],indigo,10)
            em.cyl((x,-24.389,6.893),(x,-24.389,7.403),.199,white,8,.296)
            trim.cyl((x,-24.389,7.4),(x,-24.389,7.71),.349,indigo,8,.039)
    # The head shelters the parallel northern basin and leaves the eastern
    # approach fully open. Dark fender timbers frame the masonry between slots.
    for lo,hi in ((-21.58,36),(48,61)):
        walkway.box((-42.5,(lo+hi)/2,-1.02),(11,hi-lo,7.06),0x817e73)
        masonry_wall(granite,(-36.982,lo),(-36.982,hi))
    walkway.box((-11,72,-1.02),(104,22,7.06),0x837e73)
    masonry_wall(granite,(-37,60.982),(41,60.982))
    masonry_wall(granite,(41.022,61),(41.022,83))
    masonry_wall(granite,(41,83.024),(-63,83.024))
    for i in range(26):
        y=-19.6+i*3.178
        if 35<y<49: continue
        walkway.box((-36.97,y,2.426),(.602,3.132,.291),0xbab1a2)
        trim.box((-36.744,y,-.544),(.361,.381,5.953),0x413d32)
        for z in (.63,1.85):
            trim.box((-36.622,y,z),(.423,.45,.148),graphite)
        if i%3==0:
            walkway.lathe((-35.962-2.35,y,2.491),up,[(0,.228),(.089,.217),(.12,.141),
                         (.278,.132),(.329,.209),(.417,.205)],0x513c2c,10)
    for i in range(26):
        x=39.61-i*2.938
        trim.box((x,60.82,.37),(.743,.499,4.425),0x514434)
        trim.box((x,60.48,.627),(.526,.248,3.482),rubber)
        if i%4==0:
            trim.cyl((x,61.72,2.51),(x,61.72,7.31),.071,steel)
            em.cyl((x,61.72,7.31),(x,61.72,7.62),.177,white)
    trim.lathe((39.12,62.33,2.499),up,[(0,.629),(.285,.618),(.406,.402),(3.313,.259),
               (3.52,.511),(3.723,.521)],0x526250,12)
    trim.cyl((39.12,62.33,6.21),(39.12,62.33,6.738),.251,0x58a287)
    trim.cyl((39.12,62.33,6.728),(39.12,62.33,6.973),.314,indigo,12,.03)
    # Expansion-cut concrete pavement, traffic lanes and propped jetty rails.
    apron=Part('Pier paving',paver)
    for x1,y1,x2,y2,z in [(-228,-29,228,-21.59,2.551),(-228,-51,228,-39,2.551),
                (-48,-21.551,-37,36,2.538),(-48,48,-37,61,2.538),(-63,61,41,82.89,2.534)]:
        face(apron,[(x1,y1,z),(x2,y1,z),(x2,y2,z),(x1,y2,z)],(x2-x1)/7.6,(y2-y1)/7.6)
    for j in range(1,19):
        y=-17.5+j*4.225
        if 35<y<53: continue
        for z in (3.153,3.53):
            trim.cyl((-37.523,y-4.225,z),(-37.523,y,z),.036,indigo,7)
        trim.cyl((-37.523,y,2.537),(-37.523,y,3.55),.051,indigo,8)
        if j%3==0:
            trim.cyl((-41.409,y,2.529),(-41.409,y,6.28),.054,indigo,8)
            em.cyl((-41.409,y,6.28),(-41.409,y,6.731),.154,white)
            trim.cyl((-41.409,y,6.728),(-41.409,y,6.882),.211,indigo,8,.056)
    for j in range(18):
        y=-21+j*5.499
        if j in (10,11,12):continue
        walkway.box((-44.307,y,2.558),(4.375,.121,.015),white)
        if j%4==0:
            for k in range(3):
                walkway.box((-47.283,y+1.117*k,2.559),(.912,.46,.019),0xdfc98a)
    for x in range(-94,107,14):
        trim.box((x,-25,2.962),(2.268,.606,.128),0x77462c,.025)
        for s in (-1,1):
            trim.box((x+s*.88,-25,2.744),(.091,.466,.418),indigo)
            trim.box((x+s*.88,-24.76,3.11),(.088,.09,.687),indigo)
        for k in range(3):
            trim.box((x,-24.74,3.104+k*.151),(2.256,.078,.12),0x855435)
    return group('Masonry harbour',[walkway,trim,em,labels,granite,apron],occlude=False)


def glazing():
    im=Image.new('RGB',(640,512),'#343c40')
    p=ImageDraw.Draw(im)
    for i in range(4):
        x=i*160
        p.rectangle((x+1,1,x+158,508),fill=(160,155,142))
        p.rectangle((x+6,6,x+154,505),fill='#303638')
        for k in range(2):
            t=12+k*243
            p.rectangle((x+12,t,x+148,t+237),outline='#dddcd1',width=7)
            p.rectangle((x+20,t+7,x+140,t+229),fill=[
                ['#334144','#566873'],['#21303a','#41525b'],['#302b25','#59574a'],
                ['#435157','#627076']][i][k])
            if i==2:
                for j in range(3):
                    p.rectangle((x+31+j*31,t+36,x+35+j*31,t+104),fill='#e5cd87')
            if i==1:
                p.polygon([(x+20,t+9),(x+115,t+9),(x+34,t+87),(x+20,t+219)],fill='#8b8a81')
            if i!=3:
                p.line((x+80,t,x+80,t+224),fill='#c3c9bd',width=4)
                p.line((x+12,t+103,x+148,t+103),fill='#e7e3d9',width=4)
    return texture('Sash windows',im,.28)


panes=glazing()


def roof(part,x,y,z,w,d,rise,tint):
    for s in (-1,1):
        face(part,[(x-w*.5,y+s*d*.5,z),(x+w*.5,y+s*d*.5,z),
                   (x+w*.5,y,z+rise),(x-w*.5,y,z+rise)],w/4,d/6,tint)


def sash(wins,x,y,z,w,h,variant=None):
    i=variant if variant!=None else rng.randrange(4)
    wins.mesh([(x-w/2,y,z-h/2),(x+w/2,y,z-h/2),(x+w/2,y,z+h/2),(x-w/2,y,z+h/2)],
            [(0,1,2,3)],0xffffff,uv=[((i+.01)/4,0),((i+.99)/4,0),((i+.99)/4,1),((i+.01)/4,1)])


def town():
    wall=Part('Victorian tenements',shell)
    metal=Part('Cornices',anodised)
    roofs=Part('Dormers',shingles)
    wins=Part('Georgian frames',panes)
    signs=Part('Fascia signs',sign)
    palette=[0xc09a7e,0xd2b795,0xebe2ca,0xce9c78,0xaf7a62,0xb1b9b5,0xcfc9b5,
             0xcebd9b,0xd4cdbf,0xdab993,0xded8cc,0xbcb599,0xe7dcbb]
    x=-180
    for block in range(38):
        y=-43.77-rng.random()*.774
        floors=rng.choice([2,3,3,3,4])
        bays=rng.choice([3,4,4,5])
        w=bays*rng.uniform(2.1,2.73)
        x+=w/2
        z=2.554
        h=3.26*floors+.331
        tint=rng.choice(palette)
        wall.box((x,y-4.71,z+h*.5),(w-.021,9.42,h),tint)
        wall.box((x,y+.073,z+h-.131),(w,.331,.289),lightstone)
        wall.box((x,y+.017,z+3.223),(w,.271,.182),0xb8ab91)
        wall.box((x-w*.5+.11,y+.034,z+h*.5),(.26,.221,h),0xc6bda6)
        roof(roofs,x,y-4.71,z+h,w,10.176,2.94,0xffffff)
        for side in (-1,1):
            wall.mesh([(x+side*w*.5,y,z+h),(x+side*w*.5,y-9.42,z+h),
                       (x+side*w*.5,y-4.71,z+h+2.94)],[(0,1,2)],tint)
        for i in range(bays):
            xx=x+w*((i+.5)/bays-.5)
            for j in range(1,floors):
                zz=z+3.26*j+1.697
                wall.box((xx,y+.053,zz),(1.388,.126,2.161),lightstone)
                sash(wins,xx,y+.154,zz,1.127,1.963)
                wall.box((xx,y+.162,zz-1.006),(1.432,.182,.115),0xc2b8a7)
            if i%2==0 and floors>2:
                wall.box((xx,y-1.241,z+h+.801),(1.544,1.603,1.448),0x52616b)
                sash(wins,xx,y-.392,z+h+.837,1.173,1.117,0)
                wall.box((xx,y-1.235,z+h+1.549),(1.752,1.726,.161),0x454e56)
        # Recessed shopfront, recessed entrance and painted shop sign.
        colour=rng.choice([indigo,0x27463c,oxide,0x594d3c,0x484039])
        wall.box((x,y+.092,z+1.49),(w-.477,.29,2.98),colour)
        for s in (-1,1):
            sash(wins,x+.279*w*s,y+.273,z+1.275,w*.312,1.794,3)
            wall.box((x+.279*w*s,y+.303,z+.311),(w*.339,.21,.127),steel)
        sash(wins,x,y+.279,z+1.18,1.179,2.321,1)
        label(signs,f'shop{1+block%4}',(x,y+.242,z+2.677),min(w-.917,4.26),.631)
        # Shared chimney stacks and paired terracotta pots at the party wall.
        xx=x+w*.5-.44
        wall.box((xx,y-4.519,z+h+2.979),(.81,1.488,2.143),tint)
        wall.box((xx,y-4.519,z+h+4.042),(.95,1.619,.24),0x82756a)
        for d in (-.445,0,.445):
            metal.cyl((xx,y-4.519+d,z+h+4.132),(xx,y-4.519+d,z+h+4.675),.156,0x85452e,7,.117)
        x+=w/2+(rng.uniform(5.3,11) if block%6==0 else 0)
    # Narrow spire behind the roofs. The harbour bell tower belongs to the pier.
    for x,y in [(-66,-77),(92,-85)]:
        wall.box((x,y,11.61),(7.751,8.11,21.8),0x999181)
        wall.box((x,y,22.17),(8.41,8.841,.94),0xc2bbae)
        wall.lathe((x,y,22.493),up,[(0,4.906),(2,3.753),(17,.305),(19,.017)],0x48575f,8,smooth=False)
        for j in (-1,1):
            sash(wins,x+j*1.46,y+4.065,18.4,1.549,4.456)
    group('Seafront',[wall,metal,roofs,wins,signs],occlude=False)


def terminal():
    building=Part('Booking office',shell)
    windows=Part('Glazed shed',panes)
    sheet=Part('Pantiles',shingles)
    clock=Part('Clock',anodised)
    names=Part('Ferry terminal',sign)
    building.box((0,0,2.25),(29,8.46,4.5),0xe3d9bc)
    building.box((0,0,4.383),(29.874,9.206,.381),indigo)
    # Red tiles, alternating light and dark battens and both vent cowls.
    for s in (-1,1):
        q=[(-14.86,s*4.658,4.516),(14.86,s*4.658,4.516),(14.86,0,7.67),(-14.86,0,7.67)]
        building.mesh(q,[(0,1,2,3)],0xb25a40)
        for k in range(121):
            x=-14.794+k*.246
            building.cyl((x,s*4.625,4.513),(x,0,7.69),.056,0xcb7552,5)
        for k in range(13):
            x=-13.081+k*2.18
            sash(windows,x,s*4.248,2.274,1.228,2.114,0)
            building.box((x-.851,s*4.277,2.167),(.111,.089,4.27),indigo)
        building.box((14.51*s,0,4.512),(.291,8.71,.513),0xbcb19b)
        building.mesh([(14.5*s,0,7.662),(14.5*s,4.341,4.512),(14.5*s,-4.341,4.512)],
                      [(0,1,2)],0xd7caae)
        building.lathe((s*9.697,0,7.499),up,[(0,.628),(.473,.526),(.653,.723),(.961,.071)],gunmetal,8)
    # Ticket windows and sheltered passenger entries break up the long frontage.
    for x in (-10.88,-2.18,2.18,10.88):
        building.box((x,4.312,1.427),(1.62,.126,2.854),indigo)
        building.box((x,4.394,1.409),(1.346,.105,2.618),0x45656d)
        sash(windows,x,4.476,1.903,.958,1.193,0)
        building.box((x,4.459,.571),(1.152,.032,.736),indigo)
        clock.box((x+.539,4.52,1.173),(.056,.104,.311),brass)
        building.box((x,4.796,3.043),(1.92,1.301,.127),gunmetal,rot=(-.116,0,0))
    for s in (-1,1):
        for d in (-1,1):
            x=14.528*s
            building.box((x,1.898*d,2.429),(.127,1.416,2.019),lightstone)
            building.box((14.607*s,1.898*d,2.431),(.072,1.32,1.812),indigo)
            for v in (-1,1):
                building.box((14.652*s,1.898*d+.315*v,2.427),(.027,.582,1.677),0x677b83)
        building.cyl((14.438*s,4.363,.038),(14.438*s,4.363,4.397),.072,indigo)
    building.box((0,4.371,.391),(28.85,.157,.671),0x756960)
    building.box((0,4.367,3.377),(28.81,.096,.104),0xad9c79)
    building.box((0,4.361,3.804),(11,.102,.82),lightstone)
    label(names,'terminal',(0,4.424,3.805),8.853,.812)
    # The four-faced clock sits on a flared slate skirt.
    building.box((0,0,5.652),(5.91,6.17,3.981),0xddd5c3)
    building.box((0,0,7.596),(6.605,6.613,.374),indigo)
    roof_points=[[(a*r,b*r,z) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                   for r,z in [(3.371,7.665),(3.188,7.947),(1.73,9.87)]]
    building.loft(roof_points,0x526067)
    building.box((0,0,11.284),(3.472,3.472,2.858),0xd5cfbc)
    for x,y in [(1,0),(-1,0),(0,1),(0,-1)]:
        d=Vector((x,y,0))
        t=Vector((-y,x,0))
        p=d*1.741+Vector((0,0,11.296))
        clock.cyl(p,p+d*.069,1.265,indigo,36)
        clock.cyl(p+d*.068,p+d*.101,1.119,0xddd5b9,36)
        p+=d*.114
        for k in range(12):
            a=k*tau/12
            u=t*sin(a)+Vector((0,0,cos(a)))
            clock.cyl(p+.825*u,p+1.037*u,.045,graphite,6)
        for a,r in [(1.165,.783),(-.954,.597)]:
            clock.cyl(p,p+r*(t*sin(a)+Vector((0,0,cos(a)))),.067,graphite,7)
    building.box((0,0,12.772),(4.055,4.055,.273),indigo)
    building.lathe((0,0,12.883),up,[(0,2.237),(.363,1.749),(1.602,.216),(2.602,.031)],
                   0x657177,8,smooth=False)
    building.cyl((0,0,15.39),(0,0,16.96),.057,brass)
    # A weather-covered passenger walk towards the forecourt.
    building.box((-25,0,3.224),(20.6,3.17,.189),indigo)
    roof(sheet,-25,0,3.311,20.57,3.425,1.037,0xffffff)
    for i in range(10):
        for s in (-1,1):
            x=-15.3-i*2.153
            building.cyl((x,s*1.428,0),(x,s*1.428,3.244),.077,indigo,8)
            building.cyl((x,s*1.427,2.236),(x,s*.873,3.241),.044,indigo,6)
    node=group('Rothesay Pier',[building,windows,sheet,clock,names],(-15.76,70.028,2.506),False)
    node.rotation_euler.z=pi



def grove():
    # Several intersecting branch planes make a fine silhouette from all
    # bearings. The bark and leaf clusters are drawn from a deterministic seed.
    im=Image.new('RGBA',(768,768),(61,79,40,0))
    p=ImageDraw.Draw(im)
    rn=Random(1325)
    crowns=[]
    def branch(x,y,length,angle,depth):
        dx,dy=cos(angle)*length,sin(angle)*length
        p.line((x,y,x+dx,y+dy),fill=(77,65,47,255),width=max(1,round(depth**1.7)))
        x+=dx
        y+=dy
        if depth<3:
            crowns.append((x,y))
        if depth:
            for s in (-1,0,1):
                branch(x,y,length*rn.uniform(.572,.804),angle+s*rn.uniform(.34,.814)+rn.uniform(-.16,.16),depth-1)
    p.line((384,770,387,518),fill=(68,53,36,255),width=21)
    for i in range(5):
        branch(384,617-8*i,146,-pi/2+(i-2)*.51,4)
    for x,y in crowns:
        level=rn.randint(29,67)+(1-y/768)*40
        for i in range(92):
            a,b=rn.gauss(x,21),rn.gauss(y,21)
            if min(a,b)<4 or max(a,b)>762:continue
            shade=level+rn.uniform(-21,26)+.68*(y-b)
            r=rn.randint(2,7)
            p.ellipse((a-r,b-r*.83,a+r,b+r*.83),fill=(int(shade*.95),int(shade*1.16),int(shade*.636),255))
    mat=texture('Birch and sycamore',im,.968,False)
    mat.blend_method='CLIP'
    nodes=mat.node_tree.nodes
    alpha=nodes.new('ShaderNodeMath')
    alpha.operation='GREATER_THAN'
    alpha.inputs[1].default_value=.39
    mat.node_tree.links.new(nodes.get('Image Texture').outputs['Alpha'],alpha.inputs[0])
    mat.node_tree.links.new(alpha.outputs['Value'],nodes.get('Principled BSDF').inputs['Alpha'])
    return mat


foliage=grove()
def paving():
    n=1024
    y,x=np.mgrid[:n,:n]
    tile=noise(1024,1024)*13+noise(90,125)*7+noise(24,18)*9+noise(10,10)*6
    tile+=np.where((x%512<4)|(y%512<4),-29,0)
    tile+=np.where((x%512==6)|(y%512==6),20,0)
    return texture('Concrete pavement',Image.fromarray(np.clip(np.array([156,151,141])+tile[:,:,None],0,255).astype('uint8')))


paver=paving()
hill=texture('Heather',Image.fromarray(np.clip(np.array([192,195,192])+
    (noise(1024,1024)*19+noise(343,187)*13+noise(112,64)*15+noise(46,17)*11+
    noise(17,12)*13+noise(9,5)*8)[:,:,None],0,255).astype('uint8')))

def terrain():
    base=Part('Loch hills',hill)
    green=Part('Woodland',foliage)
    village=Part('Town uplands',shell)
    def tree(x,y,z,r):
        col=rng.choice([0xc6d2ab,0x9aa982,0xcabe86,0x789378,0xa9b585,0x97ae8c])
        h=r*rng.uniform(1.85,2.86)
        off=rng.random()*pi
        r*=1.267
        for j in range(3):
            a=off+j*pi/3
            u,v=r*cos(a),r*sin(a)
            green.mesh([(x-u,y-v,z),(x+u,y+v,z),(x+u,y+v,z+h),(x-u,y-v,z+h)],
                   [(0,1,2,3)],col,uv=[(0,0),(1,0),(1,1),(0,1)])
    def level(x,y):
        d=max(0,-y-65)
        return 1.72 + d*(.132+.027*sin(x*.027)+.018*cos(y*.033)+.011*cos(x*.046+y*.028))
    points=[]
    for i in range(46):
        for k in range(93):
            x=(k-46)*7
            y=-59-6.43*i
            points.append((x,y,level(x,y)))
    for i in range(45):
        for k in range(92):
            ix=i*93+k
            base.mesh([points[ix+j] for j in (0,93,94,1)],[(0,1,2,3)],0x596b42,tone=rng.uniform(.85,1.13))
    for j in range(760):
        x,y=rng.uniform(-285,285),rng.uniform(-308,-66)
        z=level(x,y)
        tree(x,y,z-1.3,rng.uniform(2.65,5.91))
        if j%5==0:
            w=rng.uniform(6.11,12.62)
            village.box((x,y,z+1.756),(w,7.771,8.41),rng.choice([0xd5cdc2,0xcabe9d,0xb48369]))
            for s in (-1,1):
                village.box((x,y+s*2,z+6.887),(w+.787,4.81,.318),gunmetal,rot=(-s*.483,0,0))
            for a in range(4):
                village.box((x+(a-1.5)*w/4,y+3.908,z+4.231),(1.049,.093,1.649),navy)
    # Two forested promontories recede into the opposite side of the bay.
    for s in (-1,1):
        for i in range(81):
            x=s*(133+i*3.5)
            y=-34+max(0,i-33)*1.79+8*sin(i*.11)
            z=4.1+abs(sin(i*.177))*4.17
            for _ in range(4):
                tree(x+rng.uniform(-2,2),y-rng.uniform(0,12),1.2,3.411)
            if i>36:
                village.box((x,y-91,-4),(3.62,182,12),0x606b49)
                for _ in range(5):
                    tree(x,y-rng.uniform(0,18),1.413,rng.uniform(3.1,8.9))
    for ring in (0,1):
        previous=None
        for j in range(521):
            a=j*tau/520
            r=298+ring*109+cos(11*a)*24
            crest=19+ring*23+sin(8*a)*12+sin(17*a)*6+rng.uniform(-2,2)
            path=[(cos(a)*(r+d),sin(a)*(r+d),h) for d,h in [(0,-2),(16,crest*.27),(50,crest*.87),(89,crest)]]
            if previous:
                for i in range(3):
                    base.mesh([previous[i],previous[i+1],path[i+1],path[i]],[(0,1,2,3)],
                              [0x68775c,0x525e64][ring],tone=rng.uniform(.93,1.01))
            previous=path
    base.uv=[((x+.51*z)/59,(y+.35*z)/59) for x,y,z in base.points]
    group('Bute hills',[base,green,village],occlude=False)


def inner_dock():
    # Two basins share the landing head. The inner tidal harbour opens below
    # the bascule. Lifting leaf modelled after the photos of the raised bridge.
    stone=Part('Granite quay',masonry)
    core=Part('Inner basin',shell)
    rail=Part('Quayside rail',anodised)
    iron=Part('Bridge and moorings',anodised)
    lightbox=Part('Harbour control lamps',light)
    def rim(a,b):
        masonry_wall(stone,a,b)
        v=Vector((*a,2.5));w=Vector((*b,2.5));d=(w-v).normalized()
        n=round((w-v).length/2.5)
        for i in range(n):
            p=v.lerp(w,i/n)
            q=v.lerp(w,(i+1)/n)
            core.cyl(p,q,.114,0xb3ab99,7)
            rail.cyl(p,p+Vector((0,0,1.05)),.042,indigo,6)
            for z in (.48,.97):
                rail.cyl(p+Vector((0,0,z)),q+Vector((0,0,z)),.031,indigo,6)
            if i%2==0:
                iron.cyl(p-Vector((0,0,4)),p,.136,0x433a2f,7)
    core.box((-123,42,-.45),(22,127,5.9),0x7c7870)
    core.box((-85.8,80,-.46),(56.6,27,5.92),0x8c8780)
    rim((-112,-21.5),(-112,66.44))
    rim((-112,66.44),(-42,66.44))
    rim((-48,24),(-48,-21.5))
    rim((-72,36),(-48,36))
    rim((-72,48),(-48,48))
    rim((-48,58),(-48,61))
    core.box((-60,30,-.46),(24,12,5.92),0x837e73)
    core.box((-60,53,-.46),(24,10,5.92),0x807b71)
    rim((-72,24),(-48,24));rim((-72,24),(-72,36));rim((-72,48),(-72,58));rim((-72,58),(-48,58))
    # 12 m lifting span with navy balusters, exposed transverse webs and counterbalance.
    tilt=.856
    def span(x,l,h):
        return (-58+x,48-l*cos(tilt)-h*sin(tilt),2.66+l*sin(tilt)-h*cos(tilt))
    for x in (-2.21,-1.15,0,1.15,2.21):
        iron.box(span(x,6,.255),(.126,12,.42),0xa09c92,rot=(-tilt,0,0))
        iron.box(span(x,6,.476),(.28,12,.05),0xbdb7ae,rot=(-tilt,0,0))
    for i in range(7):
        iron.box(span(0,2*i,.219),(4.45,.153,.4),0xb6afa6,rot=(-tilt,0,0))
    iron.box(span(0,6,0),(4.58,12,.156),0x929393,rot=(-tilt,0,0))
    for s in (-1,1):
        x=s*2.2
        for k in range(73):
            iron.cyl(span(x,k/6,-.08),span(x,k/6,-1.21),.019 if k%12 else .049,indigo,6)
        iron.cyl(span(x,0,-1.21),span(x,12,-1.21),.054,indigo)
        iron.cyl((-58+x,48,2.66),(-58+x+s*.55,48,2.66),.38,gunmetal,16)
        for y in (34,50):
            iron.box((-58+x,y,3.12),(.52,.4,1.31),0x8a2f26)
            iron.cyl((-58+x,y,3.714),(-58+x,y,4.88),.079,graphite)
            iron.box((-58+x,y,4.65),(.4,.21,.81),black)
            for j in (-1,1):
                lightbox.cyl((-58+x,y-.122,4.81),(-58+x,y+.122,4.81),.131,0xf24415)
        for j in range(16):
            iron.box((-60.07+j*.265,34,3.44),(.267,.108,.126),white if j%2 else 0xc93a29)
    for y in (26,52):
        for x in (-110,-99,-91,-82):
            iron.box((x,y,.42),(8.8,1.27,.44),0x8c7763)
            iron.box((x+4.3,y,.27),(.35,1.33,.542),graphite)
            iron.cyl((x+4.2,y,-1),(x+4.2,y,2.81),.122,0x47515a,10)
            iron.cyl((x+4.2,y,2.8),(x+4.2,y,3),.14,white,10,.024)
    group('West basin lifting bridge',[core,stone,rail,iron,lightbox],occlude=False)


if __name__=='__main__':
    pontoons()
    ramp()
    landings()
    town()
    from rothesay_seafront import enhance
    enhance()
    inner_dock()
    terminal()
    terrain()
    bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()), export_format='GLB',
        export_yup=False,export_vertex_color='ACTIVE',export_animations=False)
    print('Exported',args.out,args.out.stat().st_size)
    save_master((0,18,0),(27,-34,32))

