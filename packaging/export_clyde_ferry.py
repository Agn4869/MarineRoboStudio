"""MV Bute, Firth of Clyde. Metres, +X forward, Z=0 at waterline.
Run with Python containing bpy 4.5 and Pillow, like export_rothesay.py.
Proportions from Remontowa's Ferries catalogue, p.13 and CMAL fleet photos.
https://www.remontowa-rsb.pl/wp-content/uploads/2018/08/katalog_promy-2.pdf#page=15
https://www.cmassets.co.uk/ferry/mv-bute/
https://www.geograph.org.uk/photo/7863040
https://www.shipsofcalmac.co.uk/route/wemyss-bay---rothesay
Original geometry and paint artwork. Exterior for harbour views, ramps stowed.
"""
import sys
from pathlib import Path
from math import atan2, hypot, ceil
sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_pier_refit import (Part, group, save_master, finish, args, coast, bpy,
    shell, anodised, gasket, steel, satin, bright, black, gunmetal, graphite,
    Image, ImageDraw, ImageFont, TemporaryDirectory, Vector, pi, sin, cos)

if args.out == coast/'pier-refit.glb':
    args.out = coast/'clyde-ferry.glb'

white, ice, grey = 0xf2f2e9, 0xe2e5e1, 0xbecacb
coal, red, oxide, ochre = 0x20252b, 0xc41d25, 0x99332b, 0xe4a846
green, deck, amber = 0x406657, 0x67777a, 0xf05b22
hull = Part('Bute | welded shell', finish('Marine enamel', .43, .11))
house = Part('Bute | accommodation', shell)
metal = Part('Bute | deck fittings', anodised)
glass = Part('Bute | smoked glazing', finish('Solar glass', .16, .34))
trim = Part('Bute | strakes and seals', gasket)
sides = (-1, 1)
up = Vector((0,0,1))

# Paint mask with all lettering in one draw. No photographic assets.
img = Image.new('RGBA',(2048,512),(255,255,255,0))
pen = ImageDraw.Draw(img)
uvs = {}


def region(key,x,y,w,h):
    uvs[key] = [(i/2048,1-j/512) for i,j in ((x,y+h),(x+w,y+h),(x+w,y),(x,y))]


def label(key,x,y,w,h,size,face='arialbd.ttf',color='#fffdf1'):
    try:
        font = ImageFont.truetype(face,size)
    except OSError:
        font = ImageFont.load_default(size)
    pen.text((x+w/2,y+h/2),key,anchor='mm',font=font,fill=color)
    region(key,x,y,w,h)


label('Caledonian MacBrayne',0,0,2048,210,156,'georgiab.ttf')
label('BUTE',0,220,528,170,149)
label('GLASGOW',0,400,528,105,87)
label('Eilean Bhòid',550,225,606,114,87,'georgiab.ttf','#963328')
label('www.calmac.co.uk',550,350,855,110,80,'georgiab.ttf','#963328')
label('CLEAR HEADROOM 5.1 M',1160,225,606,84,47,'arial.ttf','#782922')
region('lion',1776,216,270,270)
pen.ellipse((1780,220,2042,482),fill='#ffc122')
# Simplified rampant lion, facing the bow on each funnel.
ink = '#a60e1c'
pen.polygon([(1929,258),(1944,276),(1934,302),(1945,330),(1923,353),
             (1937,386),(1916,421),(1921,447),(1880,447),(1890,432),
             (1902,429),(1894,403),(1863,411),(1859,384),(1835,380),
             (1845,365),(1877,368),(1879,387),(1900,374),(1885,345),
             (1840,352),(1826,329),(1835,316),(1851,333),(1880,322),
             (1844,309),(1836,281),(1852,278),(1862,298),(1901,305),
             (1898,294),(1879,294),(1869,272),(1893,269),(1904,254)],fill=ink)
pen.line([(1928,385),(1961,404),(1988,392),(1990,371),(1962,338),
          (1959,302),(1977,282),(1994,307),(1985,322)],fill=ink,width=13,joint='curve')
with TemporaryDirectory() as temp:
    path = str(Path(temp)/'Bute-markings.png')
    img.save(path)
    texture = bpy.data.images.load(path)
    texture.pack()
paint = finish('Bute painted names',.53,image=texture)
paint['use_uv'] = 1
paint.blend_method = 'CLIP'
tree = paint.node_tree
cut = tree.nodes.new('ShaderNodeMath')
cut.operation = 'GREATER_THAN'
cut.inputs[1].default_value = .42
tree.links.new(tree.nodes.get('Image Texture').outputs['Alpha'],cut.inputs[0])
tree.links.new(cut.outputs[0],tree.nodes.get('Principled BSDF').inputs['Alpha'])
marks = Part('Bute | hull lettering',paint)


def stamp(key,p,w,h,axis,vertical=up,flip=False):
    uv = uvs[key]
    marks.mesh([Vector(p)+Vector(axis)*i*w/2+Vector(vertical)*j*h/2
                for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))],
               [(0,1,2,3)],0xffffff,uv=[uv[k] for k in (1,0,3,2)] if flip else uv)


def rect(x1,x2,y1,y2,z):
    return [(x1,y1,z),(x2,y1,z),(x2,y2,z),(x1,y2,z)]


def rails(a,b,spacing=1.65,height=1.04):
    a,b = Vector(a),Vector(b)
    count = ceil((b-a).length/spacing)
    for i in range(count+1):
        p = a.lerp(b,i/count)
        metal.cyl(p,p+up*height,.038,ice,5)
    for f in (.44,1):
        metal.cyl(a+up*height*f,b+up*height*f,.039 if f==1 else .023,white,6)


def window(p,w,h,angle=0,tilt=0,tint=0x25414c):
    # Local X runs across the opening, -Y faces the viewer.
    n = Vector((sin(angle),-cos(angle),0))
    for obj,offset,c,shrink in ((trim,.024,0x37444a,0),(glass,.054,tint,.105)):
        obj.box(Vector(p)+n*offset,(w-shrink,h-shrink,.042),c,
                radius=min(.086,w*.16),rot=(pi/2+tilt,0,angle),steps=1)


def shell_ring(z,a,b,w):
    # Elliptical entry with a broad, almost square transom.
    quarter = [(a,w*.68),(a+.32,w*.87),(a+1.7,w*.98),(a+4,w),
               (-16,w),(0,w),(18,w),(22,w)]
    quarter += [(22+(b-22)*sin(i*pi/24),w*cos(i*pi/24)) for i in range(1,12)]
    return [(x,-y,z) for x,y in quarter]+[(b,0,z)]+[(x,y,z) for x,y in reversed(quarter)]


def body():
    sections = [(-3.2,-29,25,4.1),(-2.75,-31,27,5.6),(-1.6,-33,29,6.94),
                (-.55,-34.6,30.35,7.39),(.38,-35.1,31.55,7.5),
                (1.86,-36.0,32.8,7.5)]
    rings = [shell_ring(*s) for s in sections]
    hull.loft(rings[:5],oxide,True)
    hull.loft(rings[4:],coal,True,caps=False)
    hull.mesh(rings[-1],[tuple(range(len(rings[-1])))],green)
    # Open vehicle lane runs end to end between the two casings.
    for s in sides:
        axis = (-s,0,0)
        y = s*7.5
        for x1,x2,w in [(-34,-17,5.02),(-17,22,5.48)]:
            hull.box(((x1+x2)/2,s*6.2,(w+1.85)/2),(x2-x1,2.6,w-1.85),coal)
        hull.box((-34.75,5.87*s,3.44),(1.52,2.27,3.15),coal,radius=.48)
        for z,x1,x2 in [(2.07,-33,22),(5.14,-16.8,22),(4.86,-34,-17.1)]:
            hull.box(((x1+x2)/2,7.66*s,z),(x2-x1,.32,.24),0x303438,.045)
            trim.box(((x1+x2)/2,7.828*s,z),(x2-x1-.16,.046,.11),0x171c20)
        hull.box((.12,s*7.67,3.58),(.3,.35,3.1),graphite)
        stamp('Caledonian MacBrayne',(-8.97,s*7.54,3.9),16.3,1.74,axis)
        stamp('BUTE',(-31.38,s*7.54,3.65),1.77,.56,axis)
        stamp('GLASGOW',(-31.38,s*7.54,2.94),3.1,.61,axis)
        for i in range(9):
            hull.box((-4.21,s*7.515,.55+i*.14),(.14 if i%2 else .24,.016,.035),ice)
        for x in (-32,-28,25):
            metal.box((x,s*6.18,5.09 if x<0 else 6.38),(1.4,.76,.14),graphite)
            for dx in (-.38,.38):
                z = 5.09 if x<0 else 6.38
                metal.cyl((x+dx,6.18*s,z),(x+dx,6.18*s,z+.5),.16,black,10)
                metal.cyl((x+dx,6.18*s,z+.48),(x+dx,6.18*s,z+.58),.22,graphite,10)
        rails((-34,7.11*s,5.02),(-25.2 if s<0 else -17,7.11*s,5.02))
        for y0 in (2.26,4.35):
            house.box((-2.5,y0*s,1.89),(63,.117,.034),0xf2cd72)

    # Raked bow visor with sheer at the stem.
    def visor(z,b):
        return shell_ring(z,-35,b,7.5)[7:-7]
    for z1,z2,x1,x2,c in [(1.86,5.48,32.8,35.09,coal),(5.48,7.03,35.09,36,white)]:
        r1,r2 = visor(z1,x1),visor(z2,x2)
        hull.loft([r1,r2],c,True,caps=False)
    hull.mesh(r2,[tuple(range(len(r2)))],deck)
    for s in sides:
        for x,angle in [(26.05,.178),(28.47,.275),(30.77,.412)]:
            y = 7.5*(1-((x-22)/13.6)**2)**.5
            if x==26.05:
                stamp('BUTE',(x,s*(y+.091),4.87),3.36,.99,(-s,.197,0),(0,s*.055,1))
            else:
                window((x,y*s,6.27),.68,.59,(pi if s>0 else 0)+(-s)*(-angle),tint=black)
        for i in range(3):
            hull.box((24.83,s*7.345,2.35),(.125,.08,.78),white,rot=(0,i*pi/3,0))
    for y in (-3.25,0,3.25):
        metal.box((26.5,y,7.065),(7.8,.11,.07),grey)
    metal.box((28,0,7.19),(1.2,1.18,.32),graphite,.05)


def superstructure():
    # Sloping accommodation ends. The lower sides enclose a dark car deck.
    for s in sides:
        a,b = sorted((s*4.9,s*7.5))
        house.loft([rect(-17,23.79,a,b,5.48),rect(-16.6,23.54,a,b,7.51)],ice)
        house.loft([rect(-16.6,23.54,a,b,7.51),rect(-15.84,23,a,b,11.52)],white)
        rot = pi if s>0 else 0
        for x in (9.3,12.12,14.84,17.83):
            window((x,7.5*s,6.98),.48,.77,rot)
            house.box((x,7.59*s,7.09),(.52,.05,.068),white)
        for x in (-2.25,-1.1):
            window((x,7.5*s,7.1),.92,1.12,rot)
        for x in (-14.55,-4.5):
            house.box((x,s*7.53,7.05),(1.08,.09,1.24),grey)
            for j in range(8):
                metal.box((x,s*7.6,6.54+j*.145),(1.02,.06,.053),steel)
        for x in (-9.63,-7.32,-5.01,-2.7,7.94,9.46,11.55,13.64,15.73,17.82):
            if s<0 and x==-9.63:
                continue
            window((x,7.5*s,9.87),1.15 if x in (7.94,9.46) else 1.44,1.18,rot,
                   tint=0x273842 if x<0 or x==11.55 else 0x314953)
        for key,x,w in [('Eilean Bhòid',16.6,4.38),('www.calmac.co.uk',10.6,5.83)]:
            stamp(key,(x,7.526*s,8.89),w,.72,(-s,0,0))
        rails((-10.25,7.37*s,11.53),(7.15,7.37*s,11.53),1.1)
        rails((7.18,7.38*s,12.54),(22.87,7.38*s,12.54))
        window((14.62,s*7.5,11.84),.97,.58,rot)
        for x in (6.1,9.1,12.1,15.1,18.1):
            window((x,s*5.13,13.17),.63,.83,rot)
        house.box((4.7,s*5.18,12.66),(1,.14,1.97),red)
        metal.box((4.7,s*5.28,13.08),(.62,.09,.51),gunmetal)
        for x in (6,9,12,15,18):
            house.box((x,s*6.03,11.84),(1.94,.44,.5),0x8d9a9b)
    house.loft([rect(-16.61,23.54,-4.91,4.91,7.5),rect(-15.85,23,-4.91,4.91,11.53)],white)
    house.box((3.55,0,11.54),(38.8,14.94,.1),deck)
    house.loft([rect(7,23,-7.5,7.5,11.51),rect(7,22.86,-7.5,7.5,12.54)],white)
    house.box((11.58,0,12.87),(16.53,10.26,2.63),ice,radius=.31)
    house.box((11.58,0,14.22),(16.8,10.5,.14),white)
    for y in (-5.82,-3.76,-1.7,1.7,3.76,5.82):
        window((23.23,y,9.87),1.55,1.19,pi/2,.134)
        window((-16.18,y,9.9),1.28,1.05,-pi/2,.19)
    for i in range(-3,4):
        window((19.85,i*1.27,13.17),.54,.87,pi/2)
    stamp('CLEAR HEADROOM 5.1 M',(23.55,0,7.91),5.82,.64,(0,1,0),(-.134,0,1))
    rails((22.79,-7.38,12.54),(22.79,7.38,12.54))
    # Ventilation trunks and benches at the aft end of the passenger deck.
    house.box((-8.2,0,12.68),(5.6,6.54,2.26),ice,radius=.45)
    house.box((-8.2,0,13.86),(5.78,6.7,.14),white)
    for s in sides:
        rails((-15.65,5*s,11.57),(-15.65,0,11.57))
        for i in range(3):
            x = -14.8+i*1.32
            metal.box((x,2.63*s,11.91),(.41,3.54,.62),grey)
            metal.box((x,2.63*s,12.26),(.49,3.65,.11),0xb88d61)
            metal.box((x-.2,2.63*s,12.51),(.1,3.65,.42),0xa67d56)
        for x in (-1,1):
            metal.lathe((x,6.45*s,12.22),(1,0,0),
                        [(-.92,.24),(-.77,.43),(.77,.43),(.92,.24)],white,10)
            for d in (-.52,.52):
                metal.box((x+d,6.45*s,11.78),(.11,.9,.37),steel)
                metal.cyl((x+d,6.45*s,12.22),(x+d+.08,6.45*s,12.22),.445,grey,10)


def bridge():
    # Faceted flying wings and reverse-raked panoramic windscreens.
    def outline(d,z):
        return [(x+d*u,y+d*v,z) for x,y,u,v in [
            (10.1,-5.5,-1,-.25),(11.1,-7.18,-.5,-1),(15.2,-7.18,.45,-1),
            (18.51,-4.2,1,-.45),(18.51,4.2,1,.45),(15.2,7.18,.45,1),
            (11.1,7.18,-.5,1),(10.1,5.5,-1,.25)]]
    for z1,z2,d1,d2,c in [(13.81,14.36,-.5,0,ice),(14.36,15.42,0,.27,white),
                           (16.86,17.12,.65,.71,white),(17.12,17.27,.71,.45,grey)]:
        house.loft([outline(d1,z1),outline(d2,z2)],c)
    lo,hi = outline(.27,15.42),outline(.65,16.87)
    glass.loft([lo,hi],0x203744,caps=False)
    for i,n in enumerate((2,3,4,6,4,3,2,7)):
        j = (i+1)%8
        for k in range(n):
            a,b = [Vector(r[i]).lerp(Vector(r[j]),k/n) for r in (lo,hi)]
            house.cyl(a,b,.108 if k==0 else .071,ice,6)
        rails(outline(.32,17.27)[i],outline(.32,17.27)[j])
    for s in sides:
        window((13.16,s*7.38,15.04),1.7,.48,pi if s>0 else 0,-.25)
        for x in (10.9,16.22):
            metal.cyl((x,s*5.58,17.23),(x,s*5.58,19.74),.043,steel,6)
            metal.box((x,s*5.58,18.51),(.33,.32,.32),red if s>0 else green)
        metal.lathe((11.8,3.7*s,17.28),up,[(0,.23),(.39,.25),(.47,.52),
                    (1.07,.52),(1.3,.38),(1.42,.12)],white,12)
        for x,y,z in ((15.2,s*7.53,17.82),(-1.52,s*7.42,12.1)):
            metal.lathe((x,y,z),(0,1,0),[(.081*cos(i*pi/3),.376+.081*sin(i*pi/3))
                        for i in range(6)],amber,14,True)


def machinery():
    for s in sides:
        y = s*6.29
        def stack(z,w):
            return rect(-12.94-w,-12.94+w,y-1.21,y+1.21,z)
        house.loft([stack(11.51,2.67),stack(15.14,1.86)],red)
        stamp('lion',(-12.94,s*7.53,13.37),2.21,2.21,(-s,0,0),flip=s<0)
        for i in range(7):
            z = 15.15+i*.236
            metal.box((-12.94,y,z),(3.71-.105*i,2.4,.105),coal,radius=.32)
        for x in (-13.61,-12.27):
            metal.cyl((x,y,15.07),(x-.44,y,17.31),.41,graphite,12)
            metal.cyl((x-.44,y,17.31),(x-.49,y,17.52),.43,black,12)
            for d in (-1,1):
                metal.cyl((x,y+d,15.09),(x,y+d,16.6),.058,black,5)
        # Companionways leading down to the open stern.
        for j in range(18):
            metal.box((-16.26-j*.36,s*5.93,11.33-j*.356),(.4,1.57,.16),grey)
        for offset in (-.75,.75):
            q = s*5.93+offset
            metal.cyl((-16,q,11.31),(-22.7,q,4.91),.136,ice,6)
            rails((-16,q,11.44),(-22.7,q,5.02))
    for x,z,dx,h in [(14.55,17.22,-.23,8.35),(-9,13.9,-1.96,10.35)]:
        metal.cyl((x,0,z),(x+dx,0,z+h),.61,ochre,8,.144)
        for i in range(4):
            a = x+dx*(1-i*.125)
            b = z+h*(1-i*.125)
            metal.cyl((a,-1.44,b-.24),(a,1.44,b-.24),.053,ochre,6)
            for s in sides:
                metal.cyl((a,1.41*s,b-.26),(a,1.41*s,b+.12),.075,graphite,6)
        metal.cyl((x+dx,0,z+h),(x+dx,0,z+h+.38),.112,white)
        for d in (-1,1):
            metal.cyl((x+dx*.79,0,z+h*.79),(x+2,d*4,z+.1),.018,steel,4)
    metal.box((15.43,0,19.7),(3.08,2.56,.18),ochre,.04)
    metal.cyl((16.35,0,19.75),(16.35,0,21.13),.15,ice)
    metal.box((16.35,0,21.19),(.28,3.52,.17),white,.04)
    # Rescue tender and davit.
    metal.cyl((-8.71,4.6,11.58),(-8.71,4.6,15.86),.14,ice)
    metal.box((-7.15,4.6,15.86),(3.45,.28,.32),white)
    metal.cyl((-5.65,4.6,15.76),(-5.65,4.6,12.3),.036,graphite,5)
    metal.box((-5.65,4.6,12.05),(3.68,1.48,.89),graphite,radius=.66)
    metal.box((-5.65,4.6,12.63),(4.38,1.88,.54),red,.14,.89)
    metal.box((-5.65,4.6,12.87),(3.32,1.1,.16),black,radius=.5)


def ramps():
    # Inclined folding leaves with transverse hinges and longitudinal stiffeners.
    for sign,x,z,dx,dz in [(-1,-35.67,1.93,1.93,5.52),(1,31.8,1.91,-2.25,5.59)]:
        length = hypot(dx,dz)
        angle = atan2(dx,dz)
        for y,w,offset,thick,c in [(0,5.49,0,.29,green)]+[
                (j*.625,.099,.21,.18,graphite) for j in range(-4,5)]:
            metal.box((x+dx*.5+sign*offset,y,z+dz*.5),(thick,w,length),c,rot=(0,angle,0))
        for t in (.14,.68,.99):
            metal.cyl((x+dx*t,-2.85,z+dz*t),(x+dx*t,2.85,z+dz*t),.155,steel,8)
        for s in sides:
            metal.cyl((x-sign*4.8,s*3.21,z+.17),(x+dx*.78,s*2.71,z+dz*.78),.105,steel,8)
            metal.box((x-sign*.37,s*3.88,3.52),(1.23,1.9,3.29),coal)
    # Starboard side-loading gate, folded in three panels.
    for z1,z2,w1,w2 in [(1.93,5.19,3.4,3.4),(5.19,7.41,3.4,2.27),(7.41,8.71,2.27,2.27)]:
        hull.loft([rect(-21.45-w1,-21.45+w1,-7.69,-7.41,z1),
                   rect(-21.45-w2,-21.45+w2,-7.69,-7.41,z2)],black)
        for i in range(-5,6):
            metal.cyl((-21.45+i*w1/5,-7.74,z1),(-21.45+i*w2/5,-7.74,z2),.076,coal,5)
        metal.box((-21.45,-7.76,z1),(2*w1,.28,.15),graphite)


if __name__=='__main__':
    body()
    superstructure()
    bridge()
    machinery()
    ramps()
    group('MV Bute',[hull,house,metal,glass,trim,marks])
    bpy.ops.export_scene.gltf(filepath=str(args.out.resolve()),export_format='GLB',
        export_yup=False,export_vertex_color='ACTIVE',export_animations=False)
    print('Exported',args.out,args.out.stat().st_size)
    if args.preview or args.blend:
        save_master((0,0,9),(54,-93,34))

