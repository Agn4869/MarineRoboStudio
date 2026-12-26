"""Illustrative street life around Rothesay. Call enhance() after town().

All lettering and shops are invented for the scene. Distances in metres.
"""
import sys

# When the parent is run as a script, reuse its texture pool and random state.
if getattr(sys.modules['__main__'], '__file__', '').endswith('export_rothesay.py'):
    sys.modules.setdefault('export_rothesay', sys.modules['__main__'])
from export_rothesay import (Part, group, texture, shell, chromium, gasket,
    white, rubber, up, pi, cos, sin, Random,
    bpy, np, Image, ImageDraw, ImageFont, sash, panes)

PAVING = 2.551
TAR = 2.541
QUAD = [(0,1,2,3)]
UV = [(0,0),(1,0),(1,1),(0,1)]
SHOPS = [
    'THE FIRTH PRESS', 'Clyde House', 'THE QUAY INN', 'FISH & CHIPS', 'Bute Pantry',
    'ISLAND WOOLLENS', 'RARE BOOKS', 'Loch Fyne', 'ANCHOR BAR', 'Argyll Antiques',
    'GLENBURN GIFTS', 'Sail & Rig', 'HIGHLAND TEAS', 'WEST BAY', 'Harbour Hotel',
    'THE WEE BAKERY', 'Clyde Fish Co.', 'STATIONERS', 'THE BUTE ARMS', 'Murray & Sons',
    'ISLAND STORES', 'Sea Glass', 'MACKAY', 'The Kettle', 'BUTCHER', 'PIPER INN',
    'KYLE BOOKS', 'Tweed & Thistle', 'THE OYSTER', 'Quay Gallery', 'FERRY NEWS', 'Barista'
]
ENAMEL = [0x223e39,0x802c2e,0x1a3245,0x334c56,0x6d4b2b,0x473843,0x244945]

def fascia():
    im=Image.new('RGB',(2048,2048))
    d=ImageDraw.Draw(im)
    for i,title in enumerate(SHOPS):
        x,y=i%2*1024,i//2*128
        bg=f'#{ENAMEL[i%7]:06x}'
        d.rectangle((x,y,x+1023,y+127),fill=bg)
        d.rectangle((x+13,y+7,x+1010,y+120),outline='#cba967',width=3)
        face=['georgiab.ttf','georgia.ttf','arialbd.ttf','timesbd.ttf'][i%4]
        try: font=ImageFont.truetype(face,79)
        except OSError: font=ImageFont.load_default(size=78)
        if d.textlength(title,font=font)>884:
            font=font.font_variant(size=int(79*884/d.textlength(title,font=font)))
        d.text((x+512,y+60),title,fill='#fff5da',font=font,anchor='mm')
        for a in (x+49,x+975):
            d.polygon([(a,y+47),(a-10,y+64),(a,y+81),(a+10,y+64)],fill='#debe81')
    im=im.resize((2048,1024))
    atlas=Image.new('RGB',(2048,2048))
    atlas.paste(im)
    d=ImageDraw.Draw(atlas)
    rn=Random(402)
    for i in range(16):
        x=i%4*512
        y=i//4*256+1024
        d.rectangle((x,y,x+511,y+255),fill='#292729')
        for j in range(4):
            u=x+69+j*124
            d.line((u,y,u,y+57),fill='#aea385',width=2)
            d.ellipse((u-11,y+48,u+11,y+67),fill='#edc888')
        for j in range(2+i%2):
            h=y+220-j*56
            for k in range(19):
                u=x+22+k*24
                if rn.random()<.29: continue
                z=rn.randint(10,39)
                d.rectangle((u,h-z,u+rn.randrange(8,20),h),rn.choice(
                    ['#7e6348','#4c5c57','#cda36a','#774337','#716449','#a39c83']))
            d.rectangle((x+15,h,x+496,h+5),fill='#594434')
        d.polygon([(x+5,y+7),(x+323,y+7),(x+503,y+93),(x+503,y+136),(x+5,y+63)],fill='#465155')
        d.rectangle((x+7,y+5,x+505,y+249),outline='#c3ad8b',width=6)
        for j in (130,256,382):
            d.line((x+j,y+7,x+j,y+250),fill='#817f6c',width=5)
    return texture('Guildford shop lettering',atlas,.61)


def sycamore():
    """Single cutout for pruned roadside crowns with soft, broken edges."""
    rn=Random(5721)
    im=Image.new('RGBA',(768,768),(67,83,51,0))
    d=ImageDraw.Draw(im)
    sprays=[]
    def branch(x,y,r,angle,k):
        x1=x+r*cos(angle)
        y1=y+r*sin(angle)
        d.line((x,y,x1,y1),fill=(65,50,36),width=max(1,round(.098*r)))
        if k<=2:
            sprays.append((x1,y1))
        if k:
            for a in (-.66,-.097,.499):
                branch(x1,y1,r*rn.uniform(.53,.78),angle+a+rn.uniform(-.25,.25),k-1)
    for j in range(7):
        branch(384,553-j*4,123,-pi/2+(j-3)*.343,4)
    for x,y in sorted(sprays,key=lambda p:p[1],reverse=True):
        if ((x-384)/305)**2+((y-302)/237)**2>1.21: continue
        base=rn.uniform(43,89)+(543-y)/12
        for j in range(76):
            u,v=rn.gauss(x,16),rn.gauss(y,12)
            if not 9<u<759 or not 9<v<751: continue
            r=rn.uniform(2.75,7.7)
            value=base+rn.uniform(-20,18)+.97*(y-v)
            d.ellipse((u-r,v-r*.72,u+r,v+r*.72),fill=(int(value*.88),int(value),int(value*.52),255))
    m=texture('Pruned sycamore',im,.988,False)
    m.blend_method='CLIP'
    nodes=m.node_tree.nodes
    test=nodes.new('ShaderNodeMath')
    test.operation='GREATER_THAN'
    test.inputs[1].default_value=.388
    m.node_tree.links.new(nodes.get('Image Texture').outputs['Alpha'],test.inputs[0])
    m.node_tree.links.new(test.outputs['Value'],nodes.get('Principled BSDF').inputs['Alpha'])
    return m


def shade_map():
    y,x=np.mgrid[-1:1:96j,-1:1:96j]
    rgba=np.full((96,96,4),[30,24,21,0],dtype='uint8')
    rgba[:,:,3]=np.clip(190*(1-(x*x+y*y))**2*(x*x+y*y<1),0,180)
    mat=texture('Pavement contact shade',Image.fromarray(rgba),1,False)
    mat.blend_method='BLEND'
    nodes=mat.node_tree.nodes
    mat.node_tree.links.new(nodes.get('Image Texture').outputs['Alpha'],
                            nodes.get('Principled BSDF').inputs['Alpha'])
    return mat


def buildings():
    """Read the actual frontage extents, including irregular gaps between terraces."""
    mesh=bpy.data.meshes['Victorian tenements']
    # The lower row of a wall's box has the only 9.42 m footprint on this street.
    v=np.empty((len(mesh.vertices),3),np.float32)
    mesh.vertices.foreach_get('co',v.ravel())
    for n in np.where(abs(v[:,2]-2.554)<.002)[0]:
        box=v[n:n+8]
        if len(box)!=8 or abs(box[2,1]-box[0,1]-9.42)>.002: continue
        if not (box[4,2]-box[0,2]>6 and box[1,0]>box[0,0]+4): continue
        x,y=(box[0,0]+box[1,0])/2,box[2,1]
        if -50<y<-42:
            yield tuple(map(float,(x,y,box[1,0]-box[0,0],box[4,2])))


def enhance():
    rn=Random(6425)
    trim=Part('Shop joinery',shell)
    sign=Part('Hand painted fascia',fascia())
    glass=Part('Oriel glazing',panes)
    paint=Part('Coachwork',chromium)
    street=Part('Marine Place',gasket)
    trees=Part('Promenade trees',sycamore())
    shade=Part('Soft ground shade',shade_map())

    def ao(x,y,a,b,z=PAVING):
        shade.mesh([(x-a,y-b,z+.009),(x+a,y-b,z+.009),(x+a,y+b,z+.009),
                    (x-a,y+b,z+.009)],QUAD,0xffffff,uv=UV)

    def nameplate(x,y,z,w,h,i):
        uv=[((i%2+.002+.996*u)/2,1-(i//2+.025+.95*(1-v))/32) for u,v in UV]
        sign.mesh([(x+w/2,y,z-h/2),(x-w/2,y,z-h/2),(x-w/2,y,z+h/2),
                   (x+w/2,y,z+h/2)],QUAD,0xffffff,uv=uv)

    def oriel(x,y,base,top):
        # Three tall sash lights sit between splayed stone cheeks.
        cream=rn.choice([0xdacbb3,0xc69979,0xebe0cc,0xd5ba9c])
        outline=[(-1.04,0),(1.04,0),(1.04,.41),(.65,.845),(-.65,.845),(-1.04,.41)]
        def shell_at(z,h,tint,s=1):
            trim.loft([[(x+dx*s,y+dy*s,zz) for dx,dy in outline]
                      for zz in (z,z+h)],tint)
        shell_at(base,top-base,cream)
        shell_at(base,.19,0xb5a692,1.085)
        shell_at(top,.177,0x41484d,1.091)
        z=base+1.7
        while z<top:
            sash(glass,x,y+.851,z,1.107,2.01,1)
            for s in (-1,1):
                glass.mesh([(x+s*dx,y+dy,z+dz) for dx,dy,dz in
                    [(1.014,.456,-1),(.699,.814,-1),(.699,.814,1),(1.014,.456,1)]],
                    QUAD,0xffffff,uv=[((2+.013+u*.974)/4,v) for u,v in UV])
            shell_at(z-1.183,.163,0xe0d3bc,1.04)
            z+=3.26

    front=list(buildings())
    for i,(x,y,w,top) in enumerate(front):
        if abs(x)>120: continue
        k=i%32
        ink=ENAMEL[k%7]
        stone=rn.choice([0xe6d6ba,0xb98669,0xe6dfd3,0x9e9188])
        mid=5.231
        trim.box((x,y+.304,mid),(w-.46,.201,.66),ink)
        trim.box((x,y+.349,mid+.34),(w-.311,.399,.103),stone)
        nameplate(x,y+.422,mid,min(5.21,w-.677),.626,k)
        ao(x,y+.245,w*.91,2.388)
        for s in (-1,1):
            trim.box((x+s*(w*.5-.37),y+.319,3.754),(.214,.218,2.44),ink)
            a=x+s*w*.279
            t=(i*2+int(s>0))%16
            sign.mesh([(a+w*.156*(1-2*u),y+.292,2.943+1.764*v) for u,v in UV],QUAD,
                      0xffffff,uv=[((t%4+.003+.994*u)/4,.5-(t//4+.014+.972*(1-v))/8) for u,v in UV])
            trim.box((x+s*.689,y+.295,3.706),(.093,.193,2.293),stone)
            trim.box((x+s*w*.28,y+.284,4.414),(w*.308,.073,.048),0xdccda9)
        # Downpipe and projecting roof course interrupt the repeated window grid.
        trim.box((x-w/2+.179,y+.227,1.355+top/2),(.099,.115,top-2.51),0x4b4840)
        trim.box((x,y+.18,top-.301),(w,.225,.083),0x59574d)
        if i%5 in (1,2,4):
            # Use an existing window centre for each projecting bay.
            lights=bpy.data.meshes['Georgian frames'].vertices
            candidates=[p.co.x for p in lights if abs(p.co.y-y-.154)<.003 and
                        abs(p.co.z-6.53)<.02 and abs(p.co.x-x)<w/2]
            if candidates:
                a=min(candidates)+.5635
                oriel(a,y,5.814,top-.34)
                if w>9.1 and i%5==2: oriel(max(candidates)-.5635,y,5.814,top-.34)
        if i%7 in (0,2,3):
            # Canvas awning, with narrow woven stripes and a falling valance.
            for s in (-1,1):
                centre=x+.279*w*s
                span=w*.362
                for j in range(11):
                    dx=centre+span*(j/11-.5)
                    col=ink if j%2==0 else 0xe5cd9f
                    pts=[(t,y+yy,h) for t in (dx,dx+span/11) for yy,h in
                         ((.295,4.898),(1.471,4.475),(1.474,4.276))]
                    trim.mesh(pts,[(0,3,4,1),(1,4,5,2)],col)
                ao(centre,y+1.02,span*.85,1.64)
        if i%3==1:
            # Menu boards on the footway.
            a=x+1.666
            trim.box((a,y+1.792,3.04),(.643,.135,.958),0x855432,rot=(.123,0,0))
            trim.box((a,y+1.877,3.044),(.542,.022,.871),0x242b25,rot=(.123,0,0))
            for j in range(5):
                trim.box((a,y+1.873+.013*j,3.331-.109*j),(.31+.06*sin(j),.013,.026),0xe5d9bf)
            ao(a,y+1.82,.845,.542)


    def car(x,y,heading,length,kind,col):
        # Tapered sections along X from rear bumper to bonnet.
        van=kind=='van'
        suv=kind=='estate'
        h=2.14 if van else (1.685 if suv else 1.454)
        half=.985 if van else .896 if suv else .836
        def p(u,v,z): return (x+u*heading*length,y+v*heading*half,TAR+z)
        shoulder=.98 if van else .89 if suv else .826
        paint.loft([[p(u,v*b,z) for v,z in [(-.814,.179),(.814,.179),(1,.42),
            (.963,t),(.803,t+.075),(-.803,t+.075),(-.963,t),(-1,.42)]]
            for u,b,t in [(-.5,.87,shoulder-.114),(-.447,1,shoulder),
            (.324,1,shoulder),(.463,.958,shoulder-.047),(.5,.78,shoulder-.236)]],col)
        top=[(-.491 if van else -.424,.918,shoulder),(-.467 if van else -.372 if suv else -.287,.811,h-.079),
             (.145 if van else .133,.805,h-.079),(.322,.926,shoulder)]
        def roofline(u,b,t):
            return [p(u,v*b,z) for v,z in [(-1,t-.07),(1,t-.07),(1,t),(.86,t+.077),(-.86,t+.077),(-1,t)]]
        a,b,c,d=top
        paint.loft([roofline(*n) for n in (b,c)],col)
        for lo,hi in [(a,b),(c,d)]:
            paint.mesh([p(u,b*v,t) for (u,b,t),v in [(lo,-1),(lo,1),(hi,1),(hi,-1)]],QUAD,0x293a43)
        for s in (-1,1):
            paint.mesh([p(u,b*s,t) for u,b,t in top],QUAD,col if van else 0x293842)
            paint.cyl(p(.001,s*.934,shoulder),p(.001,s*.812,h-.054),.041,0x23272a,5)
            if van:
                paint.mesh([p(u,(b+.018)*s,t) for u,b,t in ((0,a[1],a[2]),(0,b[1],b[2]),c,d)],QUAD,0x26343d)
            paint.box(p(-.052,.992*s,shoulder-.166),(.21,.037,.048),0xced1c8)
            paint.box(p(0,.995*s,.471),(length*.57,.046,.079),0x353535)
            for lo,hi in [(a,b),(c,d)]:
                paint.cyl(p(lo[0],s*lo[1],lo[2]),p(hi[0],s*hi[1],hi[2]),.036,col,5)
            for u in (-.32,.322):
                r=.359 if van else .321
                street.cyl(p(u,s*.774,r),p(u,s*1.021,r),r,rubber,12)
                paint.cyl(p(u,s*1.024,r),p(u,s*1.038,r),r*.619,0xa0a2a0,9)
                ao(*p(u,s*.94,0)[:2],.636,.53,TAR)
            paint.box(p(.21,1.074*s,shoulder+.051),(.183,.196,.13),col)
            paint.box(p(.474,.72*s,shoulder-.179),(.152,.366,.111),0xe1ded0)
            paint.box(p(-.479,.709*s,shoulder-.14),(.217,.327,.146),0xab2019)
        for s in (-1,1):
            paint.box(p(.5*s,0,.446),(.039,.53,.123),white if s==1 else 0xeead28)
        paint.box(p(.503,0,.605),(.053,.766,.134),0x282726)
        ao(x,y,length*.769,half*1.857,TAR)
    for x,kind,col in [(-91,'van',0xe8e6d5),(-74,'estate',0x3e5261),(-65,'hatch',0xb4b7ac),
               (-39,'estate',0x862e24),(-31,'hatch',0xc0b7a4),(-16,'van',0xdcded6),
               (-8,'estate',0x264247),(11,'hatch',0x304965),(19,'hatch',0x832019),
               (34,'estate',0xb3afac),(52,'van',0x4f6862),(68,'hatch',0x344165),
               (75,'estate',0xeae9d9),(88,'hatch',0x872c25)]:
        s=rn.choice([-1,1])
        car(x,(-30.93 if s==1 else -37.76)+rn.uniform(-.168,.168),s,
            5.15 if kind=='van' else 4.51 if kind=='estate' else 3.747,kind,col)
    for y in (-38.68,-29.891):
        for x in (-72,0,72):
            street.box((x,y,2.548),(27,.096,.006),0xc8a846)
    street.box((0,-29.34,2.531),(365,.668,.031),0xbdb3a1)
    for x in range(-94,107,14):
        ao(x,-25,2.4,1.12)
    for x in (-85,-62,-45,-27,-14,7,27,49,74,82,99):
        y=rn.uniform(-27.83,-26.53)
        r=rn.uniform(2.11,3.781)
        h=r*rn.uniform(1.73,2.51)
        col=rn.choice([0xcddb92,0xd8d7ae,0xb8c894,0xf5dd96])
        trim.cyl((x,y,PAVING),(x,y,PAVING+.39*h),r*.049,0x554533,8,r*.026)
        for k in range(3):
            a=rn.uniform(-.22,.22)+k*pi/3
            dx,dy=r*cos(a),r*sin(a)
            trees.mesh([(x-dx,y-dy,PAVING),(x+dx,y+dy,PAVING),
                       (x+dx,y+dy,PAVING+h),(x-dx,y-dy,PAVING+h)],QUAD,col,uv=UV)
        trim.cyl((x,y,PAVING),(x,y,PAVING+.062),.714,0x534f3e,10)
        ao(x,y,r*1.13,r*1.02)

    def walker(x,y,theta,scale):
        def q(u,v,h):
            return (x+scale*(u*cos(theta)-v*sin(theta)),y+scale*(v*cos(theta)+u*sin(theta)),PAVING+h*scale)
        tweed=rn.choice([0x4e4f45,0xa17443,0x345467,0xa04527,0x45513f,0x262d37,0x772932])
        trouser=rn.choice([0x414346,0x3e4348,0x2d3030,0x242c38])
        skin=rn.choice([0x9e6444,0xc98e6c,0xe6af88])
        stride=rn.random()*.24
        for s in (-1,1):
            street.cyl(q(0,s*.095,.871),q(stride*s,s*.112,.095),.102*scale,trouser,6,.062*scale)
            street.cyl(q(stride*s-.085,s*.112,.077),q(stride*s+.164,s*.112,.069),.075*scale,0x352c28,5)
            street.cyl(q(0,s*.192,1.368),q(-stride*s,s*.253,.855),.086*scale,tweed,5,.054*scale)
            street.cyl(q(-stride*s,s*.253,.855),q(-stride*s,s*.256,.776),.05*scale,skin,5)
        street.loft([[q(a*cos(j*pi/4),b*sin(j*pi/4),z) for j in range(8)]
               for z,a,b in [(.796,.169,.212),(1.267,.164,.229),(1.406,.124,.214),(1.468,.105,.091)]],tweed)
        street.lathe(q(.018,0,1.426),up,[(0,.052*scale),(.105*scale,.103*scale),
                     (.221*scale,.115*scale),(.266*scale,.072*scale)],skin,7)
        street.lathe(q(.015,0,1.607),up,[(0,.124*scale),(.087*scale,.111*scale),
                     (.129*scale,.04*scale)],rn.choice([0x342c23,0x9a8464,0x52473c,0x9a351f]),7)
        ao(x,y,.89,.61)
    for x,y in [(-61,-23),(-41,-27),(-30,-40),(-27,-23),(-23,-26),(-21.84,-26),
                (-13,-40),(-6,-23),(-5,-23),(3.25,-25),(6,-40),(16,-26),(17,-26.5),
                (32,-40),(44,-24),(47,-40),(62,-24),(63,-24)]:
        walker(x,y,rn.random()*2*pi,rn.uniform(.914,1.101))
    # Short coils on the quay, a pair of creels and coloured marker floats.
    for x in (-33,-9,13,34):
        y=-22.83
        for k in range(2):
            a=x+k*.947
            trim.box((a,y,2.629),(.858,.599,.121),0x694a2d)
            for t in range(5):
                b=a-.392+t*.196
                trim.path([(b,y+.29*cos(j*pi/5),2.673+.32*sin(j*pi/5)) for j in range(6)],.021,0x343832,5)
            for j in range(3):
                trim.box((a,y+(j-1)*.216,2.942-.066*abs(j-1)),(.881,.045,.053),0x79563c)
        for k in range(2):
            trim.lathe((x-.676+k*.318,y,2.552),up,[(0,.074),(.113,.144),
                      (.259,.106),(.321,.046)],0xd85728 if k==0 else 0xe9a13d,7)
        ao(x+.239,y,2.075,.969)
    return group('Rothesay Promenade',[trim,sign,glass,paint,street,trees,shade],occlude=False)
