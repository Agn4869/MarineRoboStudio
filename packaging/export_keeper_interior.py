"""Keeper's watch room. Local Z up, writing plane .743 metres above floor.

Run with bpy 4.5, NumPy and Pillow:
    python packaging/export_keeper_interior.py --blend Keeper-Interior.blend
All covers, log entries, illustrations and patterned fabrics are original.
Construction references:
https://springpointledgelight.org/explore/
https://www.nps.gov/places/old-point-loma-lighthouse-primary-bedroom.htm
https://www.nps.gov/places/old-point-loma-lighthouse-children-s-bedroom.htm
https://www.nps.gov/places/old-point-loma-lighthouse-assistant-keeper-s-quarters.htm
"""
from math import exp, atan2, sqrt, hypot
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_pier_refit import (Part, group, save_master, finish, args, scene,
    anodised, chromium, gasket, shell, light, bright, satin, steel, gunmetal, rubber,
    graphite, white, brass, black, coast, pi, tau, sin, cos, Vector, Random, bpy, np,
    Image, ImageDraw, ImageFont, TemporaryDirectory)

if args.out == coast/'pier-refit.glb':
    args.out = coast/'keeper-interior.glb'
rng = Random(1509)
gen = np.random.default_rng(951)
up = (0,0,1)
walnut, cherry, chestnut = 0x865235, 0xb88050, 0x77452b
gold, bronze, ivory, binding = 0xe2bb69, 0xa67c43, 0xf1e8d0, 0x2b4d4e


def picture(name,image,rough=.78,jpeg=True):
    with TemporaryDirectory() as tmp:
        path=str(Path(tmp)/(name+('.jpg' if jpeg else '.png')))
        image.save(path,quality={'Kept log':84,'Foil titles':85,'Oiled oak':79}.get(name,74),optimize=True)
        tex=bpy.data.images.load(path)
        tex.pack()
    m=finish(name,rough,image=tex)
    m['use_uv']=1
    return m


def noise(w,h,n=512):
    src=gen.standard_normal((h,w)).astype(np.float32)
    return np.asarray(Image.fromarray(src).resize((n,n),Image.Resampling.BICUBIC))


def oak():
    y,x=np.mgrid[:512,:512]
    u=x+noise(13,6)*2+np.sin(x*.031+y*.042)*3
    for j in range(8):
        s=x-rng.randint(0,512)
        t=y-rng.randint(0,512)
        u+=s*2*np.exp(-(s*s+t*t*.2)/138)
    grain=9*noise(419,37)+6*noise(138,3)+7*noise(512,512)+7*noise(16,11)
    grain+=np.sin(u*.8)*6+np.sin(u*1.39)*5+np.sin(u*.325)*7
    rgb=grain[:,:,None]+np.array([219,211,200])
    return picture('Oiled oak',Image.fromarray(np.clip(rgb,0,255).astype('uint8')),.46)


def cloth(name,plaid=False):
    n=512
    y,x=np.mgrid[:n,:n]
    tone=noise(n,n)*10+noise(138,135)*4+noise(23,24)*4+16*np.sin(x*.941+y*.955)
    tone+=7*np.cos(x*2.507-y*2.5)
    rgb=tone[:,:,None]+np.array([237,235,230])
    if plaid:
        rgb-=np.array([31,102,159])
        for u in (x,y):
            d=abs((u-92+128)%256-128)
            rgb=np.where((d<37)[:,:,None],rgb*.48+np.array([34,41,43]),rgb)
            rgb+=np.where(((d<4)|((d>46)&(d<51)))[:,:,None],np.array([73,63,54]),0)
            rgb+=np.where(((d>109)&(d<123))[:,:,None],np.array([34,58,57]),0)
    return picture(name,Image.fromarray(np.clip(rgb,0,255).astype('uint8')),.93)


def font(face,size):
    for candidate in (face,'DejaVuSerif.ttf'):
        try:
            return ImageFont.truetype(candidate,size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def watchbook():
    # Two aged pages with a tide and weather record, a pen drawing of the
    # station, marginal log marks, and the names on the duty roster.
    W,H=2048,1536
    pages=Image.new('RGB',(W,H),'#eee1bd')
    p=ImageDraw.Draw(pages)
    ink='#263547'
    lead='#44505a'
    ox='#92482e'
    hand=font('segoepr.ttf',48)
    cursive=font('segoesc.ttf',62)
    serif=font('georgiab.ttf',50)
    label=font('georgia.ttf',32)
    for side in (0,1):
        x=side*1024
        p.rectangle((x+54,54,x+970,H-54),outline='#ac956b',width=3)
        p.line((x+123,216,x+123,H-123),fill='#b7715d',width=2)
        p.text((x+85,87),['LIGHT   STATION    01','WATCH   LOG'][side],font=serif,fill=ink)
        p.text((x+82,160),['06.00    —    12.00      /      R. Bell','26   December      /      SW    8 kn'][side],
               font=label,fill=ox)
        for j in range(17):
            y=232+j*72
            p.line((x+55,y,x+968,y),fill='#8d9c96',width=2)
        p.line((x+57,225,x+968,225),fill='#807465',width=3)
        p.text((x+511,H-95),str(114+side),font=label,anchor='mm',fill=ox)
    entries=['06.00   Took over from Cox.','Light clear. Glass dry.','Dawn under low cloud.','',
             '06.45   Low swell in the bay.','Cleaned the lantern glass','and checked the seals.','',
             '08.10   A fishing boat passed','south of the rocks.','Two gulls on the rail.','',
             '09.30   Radio check clear.','Pressure 1012, steady.','Visibility six miles.']
    other=['10.15   A break in the cloud.','A line of sunlight crossed','the outer harbour.','',
             '11.24   High water, 1.37 m.','All quiet at the landing.']
    for k,lines in enumerate((entries,other)):
        for j,words in enumerate(lines):
            if not words: continue
            p.text((k*1024+145+rng.randrange(-4,8),289+j*72+rng.randrange(-4,5)),
                    words,anchor='ls',font=hand,fill=ink)
    # Keeper's small ink sketch.
    def sketch(points,n=2):
        for _ in range(2):
            p.line([(x+rng.randrange(-2,3),y+rng.randrange(-2,3)) for x,y in points],
                   fill=lead,width=n,joint='curve')
    sketch([(1183,1114),(1280,1060),(1397,1018),(1481,1022),(1562,978),(1739,1043),(1917,1111)],3)
    for i in range(43):
        x=rng.randrange(1205,1900)
        y=rng.randrange(1117,1220)
        sketch([(x,y),(x+rng.randrange(13,57),y+1)],1)
    sketch([(1471,1007),(1495,811),(1584,811),(1607,990)],4)
    sketch([(1483,800),(1483,817),(1598,817),(1598,800),(1483,800)],3)
    sketch([(1492,796),(1492,734),(1584,734),(1584,792)],3)
    sketch([(1481,734),(1539,690),(1595,734),(1481,734)],4)
    for x in (1516,1541,1566):
        sketch([(x,735),(x,797)])
    for y in (851,914):
        sketch([(1529,y),(1544,y),(1544,y+21),(1529,y+21),(1529,y)],3)
    for j in range(19):
        sketch([(1499-j,820+j*9),(1513-j,823+j*9)],1)
    sketch([(1611,984),(1611,923),(1673,875),(1738,923),(1738,1024)])
    sketch([(1681,877),(1806,889),(1863,945),(1742,925)],3)
    sketch([(1861,946),(1861,1082)])
    for x in (1766,1803,1841):
        sketch([(x,967),(x+12,968),(x+12,984),(x,983),(x,967)])
    p.text((1182,1257),'12.00   Relieved by J. Smith.',font=hand,fill=ink)
    p.text((1630,1340),'R. Bell',font=cursive,fill=ink)
    p.line((1629,1419,1909,1412),fill=ink,width=3)
    paper=np.asarray(pages,dtype=np.float32)
    u=np.arange(W)
    fold=1-.23*np.exp(-abs(u-1024)/39)-.038*np.exp(-abs(u-1024)/116)
    paper*=fold[None,:,None]
    paper+=gen.normal(0,1.34,(H,W,1))
    v=np.arange(H)[:,None]
    edge=np.minimum(np.minimum(u,W-u-1),np.minimum(v,H-v-1))
    paper*=(1-.154*np.exp(-edge/35))[:,:,None]
    for x0,y0,r in [(192,1349,14),(1840,119,20),(1557,1247,8),(307,113,5),(1771,124,4)]:
        paper-=np.array([22,30,37])*np.exp(-((u-x0)**2+(v-y0)**2)/r**2)[:,:,None]
    return picture('Kept log',Image.fromarray(np.clip(paper,0,255).astype('uint8')),.87)


titles=['TIDE TABLES','PILOT','COASTS','SIGNALS','LIGHTS','BUOYS','WINDS','SEA BIRDS','CHARTS',
        'LOG  12','LOG  13','LOG  14','LOG  15','WEATHER','THE SEA','PORTS']
leathers=[0x674235,0x245354,0x373f4c,0x954b32,0x61623c,0x6c3026,0x344456,0x386251,
          0x82502f,0x3c5454,0x3a4f52,0x433a35,0x5d3b2f,0x674630,0x7d8154,0x2b4553]


def library():
    book=Image.new('RGB',(2048,960),'#554c34')
    for k,(title,color) in enumerate(zip(titles,leathers)):
        x=k*128
        p=ImageDraw.Draw(book)
        bg='#%06x'%color
        p.rectangle((x,0,x+127,959),fill=bg)
        gilt='#dfbf7b'
        for y in (54,94,104,172,656,667,846,899):
            p.line((x+4,y,x+124,y),fill=gilt,width=5 if y in (94,667,899) else 2)
        p.ellipse((x+39,717,x+89,767),outline=gilt,width=3)
        p.line((x+65,702,x+65,784),fill=gilt,width=3)
        p.line((x+28,742,x+101,742),fill=gilt,width=3)
        p.text((x+64,813),f'{k+1:02d}',font=font('georgiab.ttf',31),fill=gilt,anchor='mm')
        panel=Image.new('RGB',(451,112),bg)
        painter=ImageDraw.Draw(panel)
        painter.text((226,54),title,font=font('georgiab.ttf',54),fill='#ecc98b',anchor='mm')
        book.paste(panel.transpose(Image.Transpose.ROTATE_270),(x+8,187))
    paper=np.asarray(book,dtype=np.float32)+gen.normal(0,1.4,(960,2048,1))
    return picture('Foil titles',Image.fromarray(np.clip(paper,0,255).astype('uint8')),.54)


mill=oak()
weave=cloth('Cotton twill')
wool=cloth('Checked wool',True)
paper=watchbook()
spines=library()
alloy=finish('Aged brass',.265,.61)
optics=finish('Bloomed glass',.12,.33)
bookcloth=finish('Bound canvas',.66)
iron=finish('Blackened steel',.38,.38)
leaves=finish('Book edges',.86)
matte=finish('Matte ceramic',.39,.03)


class Wood(Part):
    def __init__(self,name):
        super().__init__(name,mill)

    def mesh(self,points,faces,col,smooth=False,uv=None,tone=1):
        pts=np.asarray(points)
        a,b,c=np.argsort(np.ptp(pts,axis=0))
        u,v=rng.random(),rng.random()
        uv=[(u+(p[a]*.74+p[b])*1.047,v+(p[c]+.167*p[a])*.882) for p in points]
        super().mesh(points,faces,col,smooth,uv,tone)


def grid(part,nu,nv,sample,tint,uv,reverse=False):
    vs,faces,tex=[],[],[]
    for j in range(nv+1):
        for i in range(nu+1):
            u,v=i/nu,j/nv
            vs.append(sample(u,v))
            tex.append(uv(u,v))
            if i and j:
                k=len(vs)-1
                indices=(k-nu-2,k-nu-1,k,k-1)
                faces.append(indices[::-1] if reverse else indices)
    part.mesh(vs,faces,tint,True,tex)


def berth():
    wood=Wood('Berth frame')
    trim=Part('Berth ironmongery',alloy)
    linen=Part('Linen and pillow',weave)
    quilt=Part('Indigo coverlet',weave)
    blanket=Part('Folded wool blanket',wool)
    stitches=Part('Piping and fringe',leaves)
    x=-1.389
    # Oak frame with turned rails, latched drawers and separate head/foot slats.
    wood.box((x,-.327,.049),(.659,1.774,.098),0x65402e,.008)
    wood.box((x,-.327,.183),(.693,1.801,.221),chestnut,.006)
    wood.box((x,-.327,.088),(.712,1.812,.024),cherry,.003)
    wood.box((x,-.327,.289),(.696,1.814,.041),cherry,.005)
    for y in (-.929,-.327,.275):
        wood.box((x+.353,y,.188),(.029,.571,.168),0x5d3825,.004)
        wood.box((x+.371,y,.188),(.015,.551,.149),0xb27951,.003)
        wood.box((x+.379,y,.188),(.013,.503,.112),0x915736,.004)
        for k in (-1,1):
            v=y+.064*k
            trim.cyl((x+.383,v,.195),(x+.394,v,.195),.021,bronze)
            trim.cyl((x+.392,v,.195),(x+.401,v,.195),.011,gold)
        trim.path([(x+.397,y-.064,.195),(x+.413,y-.066,.183),(x+.424,y-.057,.165),
                   (x+.426,y-.031,.161),(x+.426,y+.031,.161),(x+.424,y+.057,.165),
                   (x+.413,y+.066,.183),(x+.397,y+.064,.195)],.006,gold)
        trim.cyl((x+.386,y+.181,.195),(x+.389,y+.181,.195),.009,bronze)
    for y,h in [(.601,.724),(-1.246,.585)]:
        for d in (-1,1):
            u=x+.332*d
            wood.lathe((u,y,0),up,[(0,.029),(.04,.037),(.049,.034),(.06,.024),
                (.185,.031),(.301,.03),(.32,.037),(.34,.03),(h-.065,.032),
                (h-.031,.038),(h,.028)],0x865035,16)
            trim.lathe((u,y,h),up,[(0,.032),(.007,.032),(.011,.019),(.021,.018),
                (.031,.026),(.046,.031),(.063,.024),(.073,.011)],gold,16)
        for j in range(-4,5):
            u=x+.069*j
            wood.box((u,y,(h+.283)/2),(.046,.024,h-.283),0xa56b47,.004,.006)
        rail=[(x+.324*(j/12-1),y,h-.029+.036*sin(pi*j/24)) for j in range(25)]
        wood.path(rail,.033,0xad7049,14)
        wood.box((x,y,.341),(.631,.039,.044),0x9e6643,.005)
    # Upholstered ticking lies above the rail, with a tucked side panel.
    def rounded(x,y,a,b,r,steps=8):
        return [(x+i*(a-r)+r*cos(t),y+j*(b-r)+r*sin(t)) for q,(i,j) in
              enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
              for k in range(steps+1) for t in [(q+k/steps)*pi/2]]
    edge=rounded(x,-.322,.34,.879,.053)
    linen.loft([[(x+(u-x)*s,-.322+(v+.322)*s,z) for u,v in edge]
                for z,s in [(.304,.98),(.314,1),(.398,1),(.414,.995),(.423,.964)]],0xe2dbc8,True)
    for z in (.318,.408):
        stitches.path([(u,v,z) for u,v in edge+[edge[0]]],.0037,0xc1b49b,6)
    # Soft pillow, pressure depression, pinched seam and short inward creases.
    def cushion(u,v,side=1):
        a,b=2*u-1,2*v-1
        pin=(1-a*a)*(1-b*b)
        edge=abs(a)**5+.81*abs(b)**6
        dx=.305*a*(1-.085*abs(b)**9)+.009*sin(6*b)*abs(a)**5
        dy=.192*b*(1-.089*abs(a)**9)+.005*cos(6*a)*abs(b)**5
        rz=.478+.002*cos(a*6+b*4)
        puckers=.0036*edge*sin(21*a-5*b)+.0034*(abs(a)**4)*sin(21*b+5*a)
        dent=.017*exp(-9*(a*a+(b-.063)**2))
        h=.085*max(0,pin)**.42-dent if side==1 else -.063*max(0,pin)**.48
        return (x+dx-.068*dy,.298+dy+.068*dx,rz+h+puckers)
    for s in (-1,1):
        grid(linen,32,21,lambda u,v:cushion(u,v,s),0xfff7e5,
             lambda u,v:(u*1.51,v*.95),s<0)
    for side in (0,1):
        for inv in (0,1):
            stitches.path([cushion(t/30,side) if inv else cushion(side,t/30) for t in range(31)],
                          .0031,0xd5c8ad,6)
    for u in (.117,.141,.158):
        grid(linen,1,24,lambda a,v:(lambda p:(p[0],p[1],p[2]+.0017))(cushion(u+.006*a,v)),
             0x66908f,lambda a,v:(a/99,v))
    # Arc-length parameterization of the cloth over the mattress and its two
    # vertical returns. The overlapping wool and cotton layers have their own
    # radii and hem lines, rather than coincident sheets.
    def drape(u,v,piece):
        a=2*u-1
        d=abs(a)
        s=-1 if a<0 else 1
        start,end,over,bend=[(-1.144,.046,.0,.071),(-.169,.077,.021,.081),(-1.123,-.73,.044,.088)][piece]
        # Slight shear at the free hems. Keep both ends clear of the bedposts.
        y=start+(end-start)*v+.012*sin(5*a+.2+piece)+.009*sin(9*a+piece*.74)
        y+=.021*a*(1 if piece==2 else .34)
        dist=d*(.523 if piece!=1 else .462)
        side=max(0,dist-.293)
        arc=min(pi/2,side/bend)
        fall=max(0,side-pi/2*bend)
        dx=min(.293,dist)+bend*sin(arc)
        undulation=.003*cos(18*y+2*a)+.0017*sin(52*y+5*a)+.004*sin(14*a+8*y)
        undulation+=.007*exp(-((y+.288-.078*a)/.068)**2)-.004*exp(-((y+.335-.078*a)/.036)**2)
        # Diagonal tuck ridges dissipate in the middle of the bunk.
        undulation+=.006*cos(39*y+8*d+2*sin(13*y))*exp(-((d-.734)/.221)**2)
        pull=.006*sin(32*y+4*d)+.0061*sin(17*y+3*a)+.0024*sin(69*y)
        undulation+=.013*exp(-((y+.465-.135*a)/.065)**2)-.006*exp(-((y+.562+.034*a)/.081)**2)
        undulation+=.004*cos(34*a+17*y)*exp(-((y+.23-.067*a)/.2)**2)
        dx+=pull*sin(arc)+.009*fall*sin(6*y)+.011*d**6
        z=.483+over-bend*(1-cos(arc))-fall+undulation
        z-=.011*cos(7*y)*fall/.154
        z+=.0047*(cos(2*pi*(dist/.11)+.39*sin(17*y))+cos(tau*(y/.157)))*cos(arc)
        z-=.018*(abs(v-.5)*2)**12
        if piece==0:
            z-=.019*v**7*cos(arc)
        if piece==1:
            z+=.024*exp(-((v-.837)/.121)**2)
        if piece==2:
            z+=.0059*cos(39*y+5*a)+.0076*exp(-((v-.064)/.07)**2)
        return (x+s*dx,y,z)
    for k,part,col,nv in [(0,quilt,0x476676,55),(1,linen,0xf5ead1,19),(2,blanket,0xffffff,29)]:
        uv=lambda u,v:(u*3.21,v*[3.87,.76,1.212][k])
        grid(part,58,nv,lambda u,v:drape(u,v,k),col,uv)
        for side in (0,1):
            line=[drape(j/58,side,k) for j in range(59)]
            stitches.path(line,[.0045,.005,.0065][k],[0x354954,0xd8c5a8,0xb27e44][k],6)
            stitches.path([drape(side,j/nv,k) for j in range(nv+1)],.004,
                          [0x243947,0xe3d5b5,0xbc853c][k],6)
    # Close the free ends with tucked fabric. End strips follow the corner
    # radius and meet the lower layer without an open seam beneath the fold.
    for k,part,col,nv in [(0,quilt,0x384f5d,55),(1,linen,0xe5d3b3,19),(2,blanket,0xecd7ab,29)]:
        def turn(u,v,t):
            a,b,c=drape(u,v,k)
            delta=[.043,.031,.041][k]
            lateral=([.02,.013,.017][k])*(2*u-1)**5
            return (a-lateral*t,b,c-t*delta*max(.16,1-abs(2*u-1)**3))
        for sgn in (0,1):
            grid(part,58,2,lambda u,a:turn(u,sgn,a),col,
                 lambda u,a:(u*3.21,.053*a),sgn==0)
            grid(part,2,nv,lambda a,v:turn(sgn,v,a),col,
                 lambda a,v:(a*.045,v),sgn==0)
    for v,w in [(.128,.048),(.218,.019)]:
        grid(linen,58,1,lambda u,t:(lambda p:(p[0],p[1],p[2]+.0018))(drape(u,v+w*t,1)),
             0x4f7580,lambda u,t:(3*u,.01*t))
    for i in range(71):
        u=(i+.45)/71
        p=Vector(drape(u,1,2))
        stitches.path([p,p+Vector((0,.013,-.004)),
            p+Vector((rng.uniform(-.006,.006),rng.uniform(.019,.034),-.012))],.0026,
            rng.choice([0xdcb97a,0xc79a60,0x8c7043]),5)
    # Restrained brass guard on the hanging side of the berth.
    trim.path([(-.983,-1.097,.285),(-.983,-1.097,.487),(-.983,-1.081,.512),
               (-.983,-1.052,.524),(-.983,-.514,.524),(-.983,-.487,.513),
               (-.983,-.473,.485),(-.983,-.473,.285)],.009,0xb38b4b)
    for y in (-1.097,-.473):
        trim.cyl((-1.052,y,.285),(-.988,y,.285),.013,bronze)
    return group('Bunk',[wood,trim,linen,quilt,blanket,stitches])


def logbook():
    metal=Part('Desk brass',alloy)
    leather=Part('Book cover and pen barrel',bookcloth)
    pages=Part('Laid paper',leaves)
    entry=Part('Watch log pages',paper)
    mug=Part('Enamel mug',matte)
    angle=.092
    c,s=cos(angle),sin(angle)
    def pt(x,y,z):
        return Vector((.38+c*x-s*y,1.162+s*x+c*y,.744+z))
    def cover(x,y,z,w,d,h,col,b=.001):
        leather.box(pt(x,y,z),(w,d,h),col,b,.004,rot=(0,0,angle))

    # A thin green leather writing pad with inset gold ruling.
    leather.box((.401,1.176,.7443),(.554,.419,.0024),0x254338,.0006,.014,rot=(0,0,angle))
    for d in (-1,1):
        metal.cyl(pt(.022+d*.265,-.181,.002),pt(.022+d*.265,.211,.002),.0008,bronze,5)
        metal.cyl(pt(-.243,.015+d*.196,.002),pt(.287,.015+d*.196,.002),.0008,bronze,5)
    cover(0,0,.005,.466,.346,.008,0x19363b,.002)
    for side in (-1,1):
        cover(.117*side,0,.009,.225,.334,.005,0x5c503c)
        for d in (-1,1):
            metal.box(pt(side*.219,d*.16,.009),(.027,.023,.006),bronze,.001,
                      rot=(0,0,angle))
    # Curved spine and folio edges. Every small signature has its own profile.
    leather.cyl(pt(0,-.172,.011),pt(0,.172,.011),.011,0x243c39,16)
    for side in (-1,1):
        def leaf(u,v,i):
            x=.001+.217*u
            y=.315*(v-.5)
            curl=exp(-55*((u-.989)**2+(v-.986)**2)) if side==1 else 0
            arch=.011*sin(pi*u)**.87+.008*(1-exp(-18*u))-.004*u
            crown=.0019*sin(6*u+2*v)+.0017*sin(14*u+9*v)*u**4
            z=.011+.0026*i+(arch+crown)*(.22+.078*i)
            x+=i*.00028+.00018*cos(2*i+v*3)
            if i==10:
                z+=.013*curl
                x-=.006*curl
            return pt(x*side,y+.001*sin(4*u),z)
        def stack(u,v,i,t):
            top=leaf(u,v,i)
            bottom=leaf(u,v,i-1) if i else pt(.217*u*side,.315*(v-.5),.011)
            return top.lerp(bottom,t)
        for i in range(11):
            tint=[0xe1cda4,0xe8d9b6,0xefe1bf,0xe6d5ae][i%4]
            for flip in (0,1):
                grid(pages,20,1,lambda u,t:stack(u,flip,i,t),tint,lambda u,t:(u,t))
            grid(pages,1,7,lambda t,v:stack(1,v,i,t),tint,lambda t,v:(t,v))
            grid(pages,1,7,lambda t,v:stack(0,v,i,t),tint,lambda t,v:(t,v))
        grid(entry,32,16,lambda u,v:leaf(u,v,10),0xffffff,
             lambda u,v:(.5+side*.499*u,.003+.994*v),side<0)
    # Two thin bookmark tails just clear the lower page edge.
    for j,v in enumerate((-.022,-.006)):
        leather.mesh([pt(v-.006,-.139,.027),pt(v+.005,-.139,.027),
            pt(v-.003,-.168,.022),pt(v-.014,-.168,.022),pt(v-.006,-.193,.004),
            pt(v-.017,-.193,.004),pt(v+.001,-.21,.002),pt(v-.009,-.21,.002)],
            [(0,1,2,3),(3,2,4,5),(5,4,6,7)],0x9f3f2d if j else 0x907436)
    # Post the cap on a resin fountain pen. A spring clip, two cap bands,
    # section, feed, split gold nib and breather hole can be seen at desk level.
    base=Vector((.662,1.053,.753))
    d=Vector((-.069,.998,.019)).normalized()
    t=Vector((d.y,-d.x,0))
    def axial(at,w=0,z=0):
        return base+d*at+t*w+Vector((0,0,z))
    leather.lathe(base,d,[(.013,.003),(.016,.0054),(.024,.0059),(.038,.0048),(.047,.006),
        (.049,.0071),(.109,.0077),(.132,.0063),(.143,.003)],0x702a22,20)
    leather.lathe(base,d,[(.112,.0091),(.115,.0097),(.16,.009),(.17,.0081),(.177,.005),
                         (.178,.002)],0x202a2d,20)
    for u,r,h in [(.02,.006,.0018),(.046,.0061,.0021),(.05,.0075,.001),
                  (.113,.0099,.0027),(.118,.0098,.0015),(.165,.0091,.002)]:
        metal.cyl(axial(u),axial(u+h),r,gold,16)
    metal.path([axial(.169,0,.006),axial(.166,0,.011),axial(.162,0,.012),
                axial(.129,0,.011),axial(.126,0,.009)],.0015,gold,8)
    metal.mesh([axial(0,0,-.003),axial(.011,-.004,0),axial(.017,-.003,.003),
                axial(.017,.003,.003),axial(.011,.004,0),axial(.009,0,.0026)],
               [(0,1,5),(1,2,5),(2,3,5),(3,4,5),(4,0,5)],gold)
    leather.cyl(axial(.001,0,-.0023),axial(.012,0,.0035),.00034,black,5)
    leather.cyl(axial(.012,0,.0032),axial(.012,0,.0039),.00076,black,8)
    # White enamel cup, rolled blue rim and a dark meniscus below the lip.
    pos=(.844,1.017,.744)
    mug.lathe(pos,up,[(0,.037),(.003,.041),(.01,.0435),(.092,.0445),(.096,.046),
                       (.097,.043),(.093,.041),(.011,.04),(.007,.035)],0xeee7d4,36)
    mug.lathe(pos,up,[(.092,.045),(.094,.047),(.097,.047),(.099,.045),
                      (.098,.041),(.093,.041)],0x284866,36,True)
    for z in (.019,.025,.076):
        mug.lathe(pos,up,[(z,.0446),(z+.002,.0449)],0x275574,36,caps=False)
    mug.path([(.844+.041+.034*sin(a),1.017,.795+.032*cos(a))
              for a in [j*pi/18 for j in range(19)]],.006,0xe8dec5,10)
    mug.lathe(pos,up,[(.067,.0417),(.069,.041),(.066,.039),(.065,.002)],0x362017,32)
    return group('Watch table',[metal,leather,pages,entry,mug])


def shelves():
    wood=Wood('Bookcase joinery')
    titlecards=Part('Library titles',spines)
    covers=Part('Sewn bindings',bookcloth)
    pages=Part('Gilt edges',leaves)
    ironwork=Part('Binoculars',iron)
    trim=Part('Latches and hinges',alloy)
    glass=Part('Coated optics',optics)
    x,y=1.733,.823
    # Raised, moulded ends and a recessed back keep the lower bay clear of the
    # damp floor. Retaining rails correspond to the lower edge of each shelf.
    for s in (-1,1):
        v=y+s*.406
        wood.box((x,v,.497),(.45,.047,.911),walnut,.006)
        wood.box((1.507,v,.498),(.053,.055,.928),cherry,.007)
        wood.box((1.72,v+s*.026,.494),(.31,.014,.661),chestnut,.002)
        wood.box((1.72,v+s*.036,.494),(.266,.012,.611),0x965d37,.003)
        for u in (1.524,1.917):
            wood.lathe((u,v,0),up,[(0,.032),(.018,.04),(.077,.03),(.122,.037)],chestnut)
            trim.cyl((u,v,.916),(u,v,.969),.017,bronze)
        trim.path([(1.508,v,.89),(1.508,v,1.053),(1.544,v,1.089),
                   (1.852,v,1.089),(1.936,v,1.141)],.011,bronze,8)
        trim.cyl((1.935,v,.91),(1.935,v,1.206),.013,bronze)
        trim.cyl((1.927,v,1.17),(1.978,v,1.17),.027,bronze)
    for i in range(8):
        wood.box((1.945,.484+.097*i,.514),(.032,.095,.819),0x6b482d,.002)
    for z in (.143,.52,.875):
        wood.box((1.722,y,z),(.493,.856,.04),cherry,.005,.012)
        wood.box((1.479,y,z-.009),(.026,.873,.041),walnut,.006)
        wood.box((1.473,y,z+.013),(.022,.876,.011),0xc08750,.002)
    wood.box((1.731,y,.107),(.455,.842,.052),chestnut,.004)
    # Paired archive boxes with inset panels, bare label cards and brass pulls.
    for v in (.633,1.015):
        covers.box((1.716,v,.298),(.368,.357,.266),0x435755,.006,.011)
        covers.box((1.718,v,.425),(.372,.362,.041),0x293f41,.005,.013)
        trim.box((1.526,v,.317),(.016,.126,.067),bronze,.002)
        pages.box((1.516,v,.317),(.006,.108,.049),0xf2dfba)
        for j in (-1,1):
            covers.box((1.511,v+.007*j,.318+.011*j),(.004,.074-.011*j,.004),0x5c5341)
            trim.cyl((1.535,v+j*.053,.247),(1.509,v+j*.053,.247),.014,bronze)
        trim.path([(1.51,v-.053,.247),(1.498,v-.053,.23),(1.493,v-.04,.217),
                   (1.493,v+.04,.217),(1.498,v+.053,.23),(1.51,v+.053,.247)],.006,gold)
    # Each spine is a bowed section between the two boards of its binding.
    # Some books have toppled sideways onto the short volume at the end.
    v=.454
    for i in range(15):
        w=[.041,.052,.036,.048,.041,.054,.033,.042,.049,.044,.044,.044,.044,.038,.04][i]
        h=[.254,.271,.218,.235,.257,.246,.226,.2,.231,.245,.244,.25,.25,.212,.24][i]
        d=rng.uniform(.151,.21)
        a=0 if i<13 else (-.138 if i==13 else -.215)
        v+=w/2
        u=1.542+rng.uniform(-.017,.028)
        def local(x,y,z):
            return (u+x,v+y*cos(a)-z*sin(a),.543+y*sin(a)+z*cos(a))
        color=leathers[i]
        pages.box(local(d*.516,0,h*.5),(d*.914,w-.008,h-.011),0xdccd9f,.001,rot=(a,0,0))
        for s in (-1,1):
            covers.box(local(d*.5,s*(w*.5-.0014),h/2),(d,.0032,h),color,.001,
                      rot=(a,0,0),steps=1)
        for j in range(4):
            pages.box(local(d*.55,(j-1.5)*w/6,h-.0054),(d*.838,.001,.0013),
                      0x9d895e,rot=(a,0,0))
        def back(t,z):
            return local(-.011*cos(pi*(t-.5)),w*(.5-t),z*h)
        grid(titlecards,10,2,back,0xffffff,lambda t,z:((i+.006+.988*t)/16,.005+.99*z))
        for z in (.065,.875):
            covers.path([(p[0]-.0006,p[1],p[2]) for p in [back(t/9,z) for t in range(10)]],
                        .00172,color,5)
        v+=w*.5+.0026
    trim.cyl((1.492,.413,.587),(1.492,1.229,.587),.0065,bronze)
    # Lidded navigation case with escutcheon, guards and a fine inlay.
    wood.box((1.731,1.015,.975),(.342,.303,.157),0x865438,.009,.019)
    wood.box((1.731,1.015,1.074),(.345,.305,.041),0x986139,.006,.014)
    covers.box((1.731,1.015,1.055),(.345,.306,.007),graphite,.002,.014)
    for j in (-1,1):
        trim.box((1.731,1.015+.123*j,1.097),(.289,.004,.003),bronze)
        trim.box((1.731+.144*j,1.015,1.097),(.004,.247,.003),bronze)
        trim.box((1.56,1.015+.116*j,.932),(.012,.052,.061),bronze,.003)
        trim.box((1.56,1.015+.116*j,1.067),(.012,.052,.041),bronze,.003)
    trim.box((1.551,1.015,1.035),(.021,.047,.082),gold,.003)
    trim.cyl((1.546,1.015,1.023),(1.532,1.015,1.023),.009,gunmetal)
    trim.lathe((1.731,1.015,1.095),up,[(0,.047),(.003,.046),(.005,.04)],bronze,24)
    # Twin porro housings and a long, slack neck strap.
    for v in (.537,.671):
        p=(1.541,v,.962)
        ironwork.lathe(p,(1,0,0),[(0,.058),(.017,.061),(.027,.059),(.086,.055),(.104,.046),
             (.182,.044),(.191,.029),(.224,.023),(.231,.026),(.252,.026)],0x283337,24)
        for r,u,b,c in [(.061,.01,.012,gunmetal),(.059,.026,.006,bronze),(.055,.073,.008,black),
                        (.03,.221,.008,steel),(.031,.241,.019,black)]:
            trim.cyl((1.541+u,v,.962),(1.541+u+b,v,.962),r,c,20)
        for rad,colour in [(.051,0x14363e),(.042,0x22616c),(.033,0x183942),(.022,0x122338)]:
            x=1.54-.005*(1-rad/.051)
            glass.lathe((x,v,.962),(-1,0,0),[(0,rad),(.0012,rad-.002)],colour,24)
        trim.lathe((1.539,v,.962),(-1,0,0),[(0,.056),(.002,.055),(.003,.052),(.002,.05)],gunmetal,24,caps=False)
        glass.path([(1.534,v+.038*cos(i*.14),.962+.038*sin(i*.14)) for i in range(6,12)],.0015,0xa3d8d0,5)
        glass.cyl((1.539,v-.025,.98),(1.535,v-.025,.98),.006,0x76a79a,10)
        ironwork.box((1.683,v,.956),(.116,.102,.119),0x253036,.016,.03)
        for k in range(13):
            t=k*pi/12
            ironwork.cyl((1.579,v+.057*cos(t),.962+.057*sin(t)),
                         (1.614,v+.057*cos(t),.962+.057*sin(t)),.002,0x414946,5)
    ironwork.cyl((1.603,.604,.963),(1.782,.604,.963),.021,gunmetal)
    ironwork.cyl((1.711,.604,.963),(1.753,.604,.963),.029,black)
    ironwork.box((1.663,.604,.955),(.06,.116,.026),gunmetal,.006)
    covers.path([(1.712,.724,.957),(1.653,.776,.921),(1.58,.774,.902),
                 (1.508,.771,.904),(1.457,.737,.883),(1.449,.707,.802),
                 (1.439,.651,.767),(1.444,.57,.784),(1.452,.544,.856),
                 (1.471,.518,.901),(1.627,.463,.903),(1.714,.482,.923)],.008,0x44352d)
    return group('Bookcase',[wood,titlecards,covers,pages,trim,ironwork,glass])


def lights_and_rug():
    lamp=Part('Brass lamp fittings',alloy)
    enamel=Part('Reading shade',matte)
    bulb=Part('Opal shade',light)
    posts=Part('Lamp cable',gasket)
    trim=Part('Carpet selvedge',weave)
    p=(-1.77,.433,.912)
    lamp.lathe(p,(1,0,0),[(0,.092),(.011,.092),(.025,.079),(.036,.061)],bronze,24)
    lamp.lathe(p,(1,0,0),[(.035,.042),(.053,.036),(.069,.016)],gold,24)
    lamp.path([(-1.714,.433,.912),(-1.652,.433,.912),(-1.629,.425,.902),
               (-1.577,.398,.86),(-1.53,.358,.894)],.011,gold)
    a=Vector((-1.537,.364,.902))
    d=Vector((.31,-.249,-.91)).normalized()
    lamp.cyl(a-d*.025,a+d*.024,.027,bronze,18)
    enamel.lathe(a,d,[(.004,.029),(.022,.03),(.029,.046),(.047,.065),
                 (.081,.085),(.097,.096),(.101,.096),(.101,.091),
                 (.08,.081),(.047,.057),(.04,.029)],0x19504b,32)
    lamp.lathe(a,d,[(.096,.096),(.099,.099),(.104,.099),(.105,.091)],
               gold,32,caps=False)
    bulb.lathe(a,d,[(.037,.033),(.069,.047),(.097,.042),(.107,.033),(.115,.016)],white,24)
    posts.path([(-1.748,.437,.914),(-1.749,.479,1.041),(-1.752,.479,1.34),
             (-1.75,.493,1.392),(-1.777,.518,1.425)],.007,graphite)
    enamel.box((-1.762,.496,1.381),(.036,.076,.093),0x435147,.005)
    for z in (1.047,1.269):
        lamp.box((-1.757,.479,z),(.035,.039,.011),bronze,.002)
    # A narrow flat weave beside the bunk. This lies within the room's
    # existing floor tolerance; the original walking boundary is unchanged.
    for j in range(35):
        v=-1.078+(j+.5)*.041
        col=([0xbb9765,0x664735,0x385a5e,0xe8c799,0x335557,0x935333,0xbda572,0x304d51][j%8]
             if j<7 or j>27 else [0x375355,0x425f5c,0x3b5656][j%3])
        trim.mesh([(-.916,v-.02049,.004),(-.395,v-.02049,.004),
                   (-.395,v+.02049,.004),(-.916,v+.02049,.004)],[(0,1,2,3)],col,
                   uv=[(0,j/9),(1.56,j/9),(1.56,(j+1)/9),(0,(j+1)/9)])
    for d in (-1,1):
        x=-.6555+d*.254
        trim.cyl((x,-1.078,.005),(x,.357,.005),.004,0xb98b4e,6)
        for i in range(51):
            x=-.912+i*.0101
            y=.357 if d>0 else -1.078
            trim.cyl((x,y,.0037),(x+rng.uniform(-.006,.006),y+d*rng.uniform(.022,.041),.0036),
                     .0024,0xcdb48b,5)
    return group('Reading light and cabin rug',[lamp,enamel,bulb,posts,trim])


def interior_trim():
    """Face the procedural structure with joinery and internally weathered plaster."""
    y,x=np.mgrid[:384,:384]
    lime=noise(384,384,384)*7+noise(95,108,384)*4+noise(17,18,384)*3
    lime+=noise(6,4,384)*2
    plaster=picture('Limewash',Image.fromarray(np.clip(lime[:,:,None]+np.array([231,229,220]),0,255).astype('uint8')),.94)
    walls=Part('Hand trowelled plaster',plaster)
    deck=Part('Scrubbed planks',mill)
    trim=Wood('Oiled mouldings')
    fittings=Part('Sash hardware and hinges',alloy)
    esc=Part('Keeper door lock',iron)
    curtains=Part('Gathered muslin',weave)
    # Each floorboard is split to the same scarf as the JS subfloor. The
    # lengthwise grain runs along the long axis of the desk and the boards.
    def passboard(x0,x1,y0,y1,z,value,side=False):
        u0,v0=rng.random(),rng.random()
        start=len(deck.points)
        grid(deck,16 if side else 2,2 if side else 12,
             lambda a,b:(x0+a*(x1-x0),y0+b*(y1-y0),z),value,
             lambda a,b:(u0+1.18*(b*(y1-y0) if side else a*(x1-x0)),
                         v0+.84*(a*(x1-x0) if side else b*(y1-y0))))
        for i in range(start,len(deck.points)):
            u,v,_=deck.points[i]
            if side:
                amt=1-.28*exp(-max(0,1.61-v)*16)-.1*exp(-abs(v-.868)*49)
            else:
                amt=1-.43*exp(-max(0,min(u+1.77,1.97-u,1.61-abs(v)))*17)
                for X,Y,W,D in [(-1.389,-.327,.36,.9),(1.734,.826,.24,.44),(1,1.22,.29,.31)]:
                    gap=hypot(max(0,abs(u-X)-W),max(0,abs(v-Y)-D))
                    amt*=1-.39*exp(-gap*24)
            deck.colors[i]=tuple(c*amt for c in deck.colors[i])
    for j in range(25):
        span=3.887/25
        u=-1.844+span*j
        split=.536*(j%5-2)
        for a,b in [(-1.678,split),(split,1.678)]:
            passboard(u+.0016,u+span-.0016,a+.0015,b-.0015,.00067,
                      rng.choice([0xa07650,0x9f6c4c,0x966848,0x9b7755]))
    for j in range(4):
        v=.954+j*.173
        passboard(-1.408,1.434,v-.085,v+.085,.74326,0xad7951 if j%2 else 0xa27149,True)
    trim.path([(-1.41,.85,.736),(1.435,.85,.736)],.0055,cherry,7)
    for x0,y0,az,lo,hi,openings in [(0,1.681,0,-1.844,2.043,[-1.311,.513]),
            (0,-1.681,pi,-2.043,1.844,[-1.254,0,1.311]),
            (2.043,0,-pi/2,-1.68,1.68,[0]),(-1.844,0,pi/2,-1.68,1.68,[])]:
        def at(u,inset,z):
            return (x0+u*cos(az)+inset*sin(az),y0+u*sin(az)-inset*cos(az),z)
        def panel(a,b,bottom=.384):
            if b<=a:return
            start=len(walls.points)
            width=b-a
            grid(walls,max(4,round(width*7)),12,lambda u,v:at(a+u*width,.0694,bottom+(1.587-bottom)*v),
                 0xfff7e2,lambda u,v:(a+u*width,v*(1.587-bottom)))
            for i in range(start,len(walls.points)):
                x,y,z=walls.points[i]
                u=(x-x0)*cos(az)+(y-y0)*sin(az)
                w=max(.002,min(u-lo,hi-u,z-.378,1.523-z))
                ao=.99-.36*exp(-w*10.1)-.16*exp(-min(u-a,b-u)*22)
                if z<.7:ao-=.07*(1+sin(6*u))
                walls.colors[i]=tuple(c*ao for c in walls.colors[i])
        a=lo+.069
        for u in openings:
            door=y0<0 and u==0
            panel(a,u-.299)
            panel(u-.299,u+.299,1.244 if door else 1.126)
            a=u+.299
            if door:continue
            # Recessed bronze fastener with rear keeper, cam and finger loop.
            fittings.box(at(u,.067,.665),(.072,.009,.031),bronze,.002,rot=(0,0,az),steps=1)
            fittings.cyl(at(u,.067,.668),at(u,.088,.668),.012,gold)
            fittings.path([at(u-.014,.086,.669),at(u-.021,.102,.683),
                at(u+.024,.105,.687),at(u+.035,.086,.675)],.0034,gold,6)
            trim.box(at(u,.104,.412),(.688,.117,.018),0x9a623d,.003,rot=(0,0,az),steps=1)
            trim.box(at(u,.125,.382),(.684,.035,.024),0x6c4028,.005,rot=(0,0,az),steps=1)
            # Drawn linen half curtains leave the sea and the chart in view.
            if y0<0 or x0>0:
                fittings.cyl(at(u-.392,.135,1.227),at(u+.392,.135,1.227),.007,bronze,9)
                for s in [-1,1]:
                    fittings.cyl(at(u+s*.361,.069,1.225),at(u+s*.361,.135,1.225),.008,bronze,8)
                    fittings.cyl(at(u+s*.392,.135,1.227),at(u+s*.413,.135,1.227),.013,gold,9)
                    def fold(t,v):
                        pinch=exp(-((v-.31)/.107)**2)
                        w=.126-.056*pinch+.022*(1-v)
                        dr=.007*sin(17*t+4*v)+.008*sin(6*v+u)
                        return at(u+s*(.283+(t-.5)*w+dr),
                             .143+(.022-.011*pinch)*cos(27*t+.8*sin(4*v)),
                             .455+.769*v+.013*(1-v)**9*sin(12*t))
                    grid(curtains,16,10,fold,0xf2eada,lambda t,v:(t*.41,v*1.81),s<0)
                    grid(curtains,16,1,lambda t,v:(lambda p:(p[0]+.002*sin(az),
                         p[1]-.002*cos(az),p[2]))(fold(t,.053+.015*v)),0x537979,
                         lambda t,v:(t,v*.04),s<0)
                    fittings.cyl(at(u+s*.23,.17,.686),at(u+s*.329,.17,.691),.006,bronze,8)
        panel(a,hi-.069)
        for aa,bb in ([(lo+.069,-.33),(.33,hi-.069)] if y0<0 else [(lo+.069,hi-.069)]):
            trim.path([at(aa,.111,.105),at(bb,.111,.105)],.008,0x5a6956,6)
            trim.path([at(aa,.125,.021),at(bb,.125,.021)],.014,0x3d473c,7)
    # Wrought pintles, rivets, reinforced strike, aged brass keyhole rim.
    for z in [.184,.944]:
        esc.cyl((-.289,-1.526,z-.063),(-.289,-1.526,z+.063),.014,gunmetal)
        for s in [-1,1]:
            fittings.cyl((-.289,-1.526,z+.052*s),(-.289,-1.526,z+.061*s),.017,bronze,9)
        for x in (-.251,-.17,-.072):
            fittings.cyl((x,-1.543,z),(x,-1.535,z),.0075,bronze,8)
    esc.box((.316,-1.527,.576),(.039,.013,.143),gunmetal,.003,steps=1)
    fittings.lathe((.205,-1.564,.576),(0,1,0),[(0,.035),(.013,.034),(.017,.028)],gold,20)
    fittings.cyl((.205,-1.565,.528),(.205,-1.56,.528),.012,bronze,12)
    esc.cyl((.205,-1.559,.529),(.205,-1.557,.529),.006,black,8)
    group('Station fittings',[deck,trim,walls,curtains,fittings,esc],occlude=False)


def compact(path):
    """Repack Blender's static primitives without changing room-space transforms.

    Unnormalised signed 16-bit position codes are decoded by one *uniform*
    node scale. CPU picking, normals and bounding volumes use the same matrix.
    Signed normalized byte normals and RGBA8 tints remain GPU attributes.
    """
    import json, struct
    src=path.read_bytes()
    n=struct.unpack_from('<I',src,12)[0]
    doc=json.loads(src[20:20+n])
    buf=memoryview(src)[28+n:]
    views=doc['bufferViews']
    ac=doc['accessors']
    data=bytearray()
    new=[]
    def grab(k):
        a=ac[k]
        v=views[a['bufferView']]
        dim={'VEC4':4,'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']]
        dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']])
        result=np.ndarray((a['count'],dim),dt,buf,offset=v.get('byteOffset',0)+a.get('byteOffset',0),
                          strides=(v.get('byteStride',dim*dt.itemsize),dt.itemsize))
        if a.get('normalized'):return result.astype(np.float32)/np.iinfo(dt).max
        return result
    def add(raw,**fields):
        data.extend(b'\x00'*(-len(data)%4))
        index=len(new)
        new.append(dict(buffer=0,byteOffset=len(data),byteLength=len(raw),**fields))
        data.extend(raw)
        return index
    def replace(k,values,kind,pad=False,normalized=False,indices=False):
        a=ac[k]
        a.pop('byteOffset',None)
        a.pop('normalized',None)
        if normalized:a['normalized']=True
        if 'min' in a or indices:
            a['min']=values.min(0).tolist()
            a['max']=values.max(0).tolist()
        a['count']=len(values)
        a['componentType']=kind
        if pad:values=np.pad(values,((0,0),(0,1)))
        options={'byteStride':values.itemsize*values.shape[1]} if pad else {}
        a['bufferView']=add(values.tobytes(),target=34963 if indices else 34962,**options)
    # Every mesh is already authored in room metres. The largest coordinate
    # remains below 2.8 m, with a half-step error under 44 micrometres.
    scale=11500
    used=['KHR_mesh_quantization']
    for node in doc['nodes']:
        if 'mesh' in node:node['scale']=[1/scale]*3
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            at=p['attributes']
            idx=p['indices']
            ids=grab(idx)
            pos=np.rint(grab(at['POSITION'])*scale)
            assert abs(pos).max()<32767,mesh['name']
            normal=np.rint(np.clip(grab(at['NORMAL']),-1,1)*127).astype('i1')
            pack={'POSITION':(pos.astype('<i2'),5122,True,False),
                  'NORMAL':(normal,5120,True,True)}
            if 'COLOR_0' in at:
                tint=np.rint(np.clip(grab(at['COLOR_0']),0,1)*255).astype('u1')
                if tint.shape[1]==3:
                    tint=np.pad(tint,((0,0),(0,1)),constant_values=255)
                    ac[at['COLOR_0']]['type']='VEC4'
                pack['COLOR_0']=(tint,5121,False,True)
            if 'TEXCOORD_0' in at:
                uv=grab(at['TEXCOORD_0'])
                mat=doc['materials'][p['material']]
                tex=mat['pbrMetallicRoughness'].get('baseColorTexture')
                if mat['name'] in ['Oiled oak','Cotton twill','Checked wool','Limewash']:
                    assert uv.min()>-5 and uv.max()<7
                    uv=(uv+5)/12
                    tex['extensions']={'KHR_texture_transform':{'scale':[12,12],'offset':[-5,-5]}}
                    if 'KHR_texture_transform' not in used:used.append('KHR_texture_transform')
                pack['TEXCOORD_0']=(np.rint(np.clip(uv,0,1)*65535).astype('<u2'),5123,False,True)
            # Keep hard edges and UV seams, merging identical quantized corners.
            key=np.hstack([q[0].view(np.uint8).reshape((len(pos),-1)) for q in pack.values()])
            _,first,remap=np.unique(key.view('V%d'%key.shape[1]).ravel(),return_index=True,return_inverse=True)
            perm=np.argsort(first)
            remap=np.argsort(perm)[remap]
            first=first[perm]
            for name,(v,kind,pad,norm) in pack.items():
                replace(at[name],v[first],kind,pad,norm)
            assert len(first)<65535
            replace(idx,remap[ids].astype('<u2').reshape(-1,1),5123,indices=True)
    for im in doc['images']:
        v=views[im['bufferView']]
        start=v.get('byteOffset',0)
        im['bufferView']=add(buf[start:start+v['byteLength']])
    doc['bufferViews']=new
    doc['extensionsUsed']=list(dict.fromkeys(doc.get('extensionsUsed',[])+used))
    doc['extensionsRequired']=list(dict.fromkeys(doc.get('extensionsRequired',[])+used))
    data.extend(b'\x00'*(-len(data)%4))
    doc['buffers'][0]['byteLength']=len(data)
    body=json.dumps(doc,separators=(',',':')).encode('utf8')
    body+=b' '*(-len(body)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(data)+len(body),len(body),b'JSON')+
                     body+struct.pack('<I4s',len(data),b'BIN\0')+data)


def master():
    # Room context to frame the exported furniture in the authoring file.
    boards=Wood('Existing floor and writing plane')
    for j in range(25):
        boards.box((-1.844+(j+.5)*.155,0,-.026),(.153,3.4,.052),rng.choice([walnut,cherry,0x966443]))
    for j in range(4):
        boards.box((.013,.954+j*.173,.716),(2.846,.172,.054),cherry,.002)
    for dx in (-1.315,1.34):
        for dy in (.961,1.46):
            boards.box((dx,dy,.351),(.085,.087,.686),chestnut)
    boards.box((1.002,1.216,.342),(.569,.586,.671),walnut)
    # The viewer retains its procedural structure, which drives the dynamic
    # instruments and environmental lighting. Reconstruct its bearing members
    # in the editable scene only. Keep clear panes so daylight reaches the floor.
    paint=Part('Sashes and dados',matte)
    hardware=Part('Architectural iron',iron)
    for x0,y0,az,lo,hi,openings in [(0,1.681,0,-1.844,2.043,[-1.311,.513]),
            (0,-1.681,pi,-2.043,1.844,[-1.254,0,1.311]),
            (2.043,0,-pi/2,-1.68,1.68,[0]),(-1.844,0,pi/2,-1.68,1.68,[])]:
        def at(u,v,z):
            return (x0+u*cos(az)+v*sin(az),y0+u*sin(az)-v*cos(az),z)
        def member(part,u,v,z,w,d,h,c):
            part.box(at(u,v,z),(w,d,h),c,rot=(0,0,az))
        a=lo
        for u in openings+[hi+.299]:
            b=u-.299
            member(paint,(a+b)/2,0,.8,b-a,.134,1.6,0xe5dfcd)
            if u>hi:break
            a=u+.299
            if u==0 and y0<0:
                member(paint,u,0,.8,.598,.134,1.6,0x23443f)
                for j in range(7):member(paint,(j-3)*.082,.066,.612,.079,.026,1.216,0x315957)
                for z in (.184,.944):member(paint,0,.098,z,.56,.042,.09,0x447063)
                continue
            member(paint,u,0,1.36,.599,.134,.475,0xe5dfcd)
            member(paint,u,0,.21,.599,.134,.42,0xe5dfcd)
            for s in (-1,1):member(paint,u+s*.296,.025,.775,.053,.147,.815,0xf8f2df)
            member(paint,u,.018,.77,.019,.034,.681,0xfff7e4)
            for j in range(4):member(paint,u,.015,.442+j*.221,.565,.034,.023,0xf5ead6)
        for a,b in ([(lo,-.3),(.3,hi)] if y0<0 else [(lo,hi)]):
            n=round((b-a)/.089)
            for j in range(n):
                member(paint,a+(j+.5)*(b-a)/n,.076,.185,(b-a)/n-.002,.019,.37,0x335953)
            member(boards,(a+b)/2,.112,.37,b-a,.062,.029,walnut)
            member(paint,(a+b)/2,.093,.053,b-a,.038,.106,0x1c3e39)
    for side in (-1,1):
        for j in range(16):
            u=(j+.5)*.128
            boards.box((.099,side*u*cos(.628),2.742-u*sin(.628)),(3.86,.126,.095),
                       0xc4a27e,rot=(-side*.628,0,0))
        for x in [-1.643,-1.064,-.483,.097,.677,1.257,1.838]:
            boards.box((x,side*.836,2.009),(.077,2.054,.108),walnut,.003,rot=(-side*.628,0,0))
        paint.box((.099+side*1.942,0,2.112),(.131,3.35,1.025),0xe6dbc7)
    boards.box((.1,0,2.615),(3.87,.126,.159),chestnut)
    for x in (-.064,-.493,.674):
        boards.box((x,0,1.809),(.071,2.312,.106),chestnut,.004)
    boards.box((-.398,1.584,1.065),(1.074,.069,.614),walnut,.006)
    paint.box((-.398,1.547,1.065),(.995,.007,.54),0x8fb6b5)
    for z in (.238,.384,.53):
        boards.box((1.002,.922,z),(.473,.06,.135),0x865337,.005)
        hardware.cyl((.933,.858,z),(1.07,.858,z),.012,brass)
    hardware.lathe((.925,1.322,.744),up,[(0,.117),(.017,.121),(.027,.105),(.043,.052)],brass)
    hardware.path([(.925,1.322,.774),(.993,1.348,1.228),(.735,1.236,1.302),(.735,1.236,1.19)],.012,brass)
    paint.lathe((.735,1.236,1.135),up,[(.002,.145),(.036,.113),(.099,.046),(.127,.029)],0x104a40,32,caps=False)
    group('Context',[boards,paint,hardware],occlude=False)
    for p,w,c in [((.736,1.235,1.12),7,(1,.73,.4)),((-1.497,.337,.779),3,(1,.7,.39)),
                  ((.269,-.52,1.923),15,(.84,.91,1))]:
        source=bpy.data.lights.new('Room fill','POINT')
        source.energy=w
        source.color=c
        source.shadow_soft_size=.156
        obj=bpy.data.objects.new(source.name,source)
        scene.collection.objects.link(obj)
        obj.location=p
    for material in (mill,weave,wool,bpy.data.materials['Limewash']):
        nodes=material.node_tree.nodes
        c=nodes.new('ShaderNodeVertexColor')
        c.layer_name='Tint'
        mix=nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1
        links=material.node_tree.links
        links.new(c.outputs['Color'],mix.inputs[1])
        links.new(nodes.get('Image Texture').outputs['Color'],mix.inputs[2])
        links.new(mix.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    target=args.blend
    preview=args.preview
    args.blend=args.preview=None
    save_master((-.297,.73,.72),(.297,-1.427,1.145))
    scene.camera.data.lens=18.8
    scene.camera.data.clip_start=.015
    scene.cycles.samples=6
    scene.render.resolution_percentage=80
    scene.render.threads_mode='FIXED'
    scene.render.threads=5
    if target:bpy.ops.wm.save_as_mainfile(filepath=str(target.resolve()),compress=True)
    if preview:
        preview.mkdir(parents=True,exist_ok=True)
        scene.render.filepath=str((preview/'keeper-interior.png').resolve())
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    berth()
    logbook()
    shelves()
    lights_and_rug()
    interior_trim()
    bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',
        export_yup=False,export_vertex_color='ACTIVE',export_animations=False)
    compact(args.out)
    print('Exported',args.out,args.out.stat().st_size)
    if args.blend or args.preview:
        master()

