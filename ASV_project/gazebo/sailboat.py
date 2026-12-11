"""A 15 m cruising sloop. All part coordinates are local, bow along +X."""
from collections import defaultdict
from math import cos, sin, tau, hypot


def build_sailboat(link, assets, mesh_visual, flags):
    groups = defaultdict(list)
    colors = {
        'topsides': (.023, .10, .18), 'bottom': (.32, .07, .038),
        'ivory': (.88, .88, .79), 'oak': (.47, .28, .135),
        'windows': (.018, .073, .103), 'aluminium': (.48, .54, .56),
        'rig': (.065, .085, .10), 'canvas': (.90, .86, .74),
        'jib': (.74, .81, .83), 'reef': (.016, .265, .34),
        'seam': (.565, .585, .54), 'amber': (.91, .27, .042),
    }

    def join(a,b,key,closed=True):
        for i in range(0 if closed else 1,len(a)):
            groups[key].append((a[i-1],a[i],b[i],b[i-1]))

    def spar(a,b,r,key='aluminium',tip=None,n=8):
        dx,dy,dz=(j-i for i,j in zip(a,b))
        h=hypot(dx,dy)
        length=hypot(dx,dy,dz)
        u=(-dy/h,dx/h,0.) if h else (1.,0.,0.)
        v=(-dz*u[1]/length,dz*u[0]/length,(dx*u[1]-dy*u[0])/length)
        def ring(p,width):
            return [tuple(c+width*(m*cos(i*tau/n)+q*sin(i*tau/n))
                          for c,m,q in zip(p,u,v)) for i in range(n)]
        lo,hi=ring(a,r),ring(b,r if tip is None else tip)
        join(lo,hi,key)
        groups[key].extend((lo[::-1],hi))

    def cabin(x1,x2,half_width,z1,z2,key,taper=1):
        def plane(z,r):
            return [(x1,-r,z),(x2,-r,z),(x2,r,z),(x1,r,z)]
        base,top=plane(z1,half_width),plane(z2,half_width*taper)
        join(base,top,key)
        groups[key].append(top)

    # Loft the hull from a broad transom to the raked stem. Alternating
    # narrow bands form the waterline and the cove stripe under the toe rail.
    stations=[(-7.3,1.52,1.35),(-6,1.95,1.28),(-4,2.24,1.23),
              (-1.5,2.36,1.20),(1,2.24,1.22),(3,1.88,1.29),
              (5,1.32,1.39),(6.4,.68,1.49),(7.55,.025,1.62)]
    levels=[(-1.06,.12),(-.73,.58),(-.23,.82),(.05,.90),(.16,.925),
            (.76,.98),(.82,.982),(.95,1.),(1.,1.)]
    strips=['bottom','bottom','bottom','ivory','topsides','reef','topsides','ivory']
    rows=[]
    for x,width,z in stations:
        side=[(x+min(t,0)*x*.095,width*s,t*z if t>0 else t) for t,s in levels]
        rows.append([(x,-y,z) for x,y,z in side[::-1]]+side)
    for a,b in zip(rows,rows[1:]):
        for i,key in enumerate(strips[::-1]+['bottom']+strips):
            groups[key].append((a[i+1],b[i+1],b[i],a[i]))
        groups['oak'].append((a[0],b[0],b[-1],a[-1]))
    groups['topsides'].extend((rows[0][::-1],rows[-1]))
    cabin(-1.6,.35,.14,-3.15,-.81,'bottom')
    spar((-1.9,0,-3.12),(.5,0,-3.12),.24,'bottom',.12)
    cabin(-2.7,3.7,1.45,1.2,1.64,'ivory',.91)
    cabin(-2.58,3.38,1.315,1.64,2.02,'windows',.83)
    cabin(-2.7,3.47,1.19,2.02,2.12,'ivory',.94)
    cabin(-5.9,-3.0,1.16,1.27,1.33,'windows')
    cabin(-5.7,-3.2,.95,1.33,1.37,'oak')
    for x in (-1.75,2.5):
        cabin(x-.44,x+.44,.46,2.12,2.19,'windows')
    for side in (-1,1):
        for x in (-1.15,.17,1.74):
            spar((x,side*1.32,1.63),(x+.15,side*1.095,2.03),.037,'ivory')
        for x in (-5.95,-3.03):
            spar((x,side*1.15,1.25),(x,side*1.15,1.56),.12)
        last=None
        for x,w,z in stations:
            pt=(x,side*w*.99,z+.65)
            spar((x,side*w*.99,z-.05),pt,.029)
            if last:
                spar(last,pt,.017)
                spar((*last[:2],last[2]-.31),(*pt[:2],pt[2]-.31),.012)
            last=pt
        for x in (-4.8,-1.2,3.45):
            spar((x,side*1.82,1.3),(x,side*1.82,1.57),.09,'rig')
    spar((.9,0,1.9),(.9,0,19.25),.112,'aluminium',.072)
    spar((.9,0,2.65),(-5.86,-.54,2.87),.092)
    spar((.9,0,18.95),(-7.16,0,1.45),.018,'rig')
    spar((.9,0,18.55),(7.38,0,1.65),.022,'rig')
    for side in (-1,1):
        last=(.9,0,18.8)
        for z,w in ((13.75,1.16),(8.15,1.73),(1.25,2.19)):
            p=(.9,w*side,z)
            if z>2:spar((.9,0,z),p,.045)
            spar(last,p,.017,'rig')
            last=p
    # Curved sail panels with tapered seams, coloured reef bands and a pennant.
    for jib in (False,True):
        prev=None
        for i in range(33):
            t=i/32
            row=[]
            for j in range(13):
                s=j/12
                if jib:
                    x=.97+(1-t)*(6.28-5.55*s)
                    z=1.78+16.38*t+1.25*s*(1-t)
                    y=-(.62*s+1.13*sin(s*tau/2))*(1-t)
                else:
                    x=.76-(6.28*(1-t)+.32+.45*sin(t*tau/2))*s
                    z=2.81+15.98*t+.27*s*(1-t)
                    y=-(.54*s+1.03*sin(s*tau/2))*(1-t)
                row.append((x,y,z))
            if prev:
                key='jib' if jib else 'canvas'
                if i in (1,24,25,26):key='reef'
                if i in (22,):key='amber'
                join(prev,row,key,False)
                # OGRE back-face culling also applies to "double_sided" OBJ on some
                # drivers. A second skin a few mm away keeps the sails visible abeam.
                outer = [(x,y-.006,z) for x,y,z in row]
                inner = [(x,y-.006,z) for x,y,z in prev]
                join(outer,inner,key,False)
            if i%4==0 and i<32:
                for a,b in zip(row,row[1:]):spar(a,b,.012,'seam',n=4)
            prev=row
    groups['amber'].append(((.9,0,19.18),(-.97,-.32,18.99),(.9,0,18.60)))
    groups['amber'].append(((.9,-.01,18.60),(-.97,-.33,18.99),(.9,-.01,19.18)))
    for key,faces in groups.items():
        mesh_visual(link,assets,'sloop_'+key,faces,colors[key],
                    .26 if key in ('windows','aluminium') else .68,
                    .55 if key=='aluminium' else .025,flags=flags,
                    double_sided=True,smooth=key in ('canvas','jib','topsides','bottom'))
