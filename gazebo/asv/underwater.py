"""Local, render-only dive scenery. All coordinates are ENU metres."""
from math import cos, sin, tau, hypot
from pathlib import Path
from random import Random
from coast import ISLANDS, ISLAND_LAYOUT, HARBOR, SUBMARINE
import shutil
import xml.etree.ElementTree as ET


def populate(world, assets, *, separate_reef=False, island_models=None):
    if world.find("model[@name='dive_habitat']") is not None:
        return
    model = ET.SubElement(world, 'model', name='dive_habitat')
    ET.SubElement(model, 'static').text = 'true'
    link = ET.SubElement(model, 'link', name='seabed')
    rng = Random(416)
    rand = rng.uniform
    cx, cy = SUBMARINE

    def mesh(name, faces, rgb, texture=None, glow=None, two_sided=False, *, parent=link):
        # Per-corner UVs and normals. Keep all schools of kelp in a few batches.
        path = assets / ('dive_' + name + '.obj')
        with path.open('w', encoding='ascii') as stream:
            start = 1
            for polygon in faces:
                a,b,c = polygon[:3]
                x,y,z = (b[j]-a[j] for j in range(3))
                u,v,w = (c[j]-a[j] for j in range(3))
                n = (y*w-z*v, z*u-x*w, x*v-y*u)
                length = hypot(*n)
                if length < 1e-7:
                    continue
                for pt in polygon:
                    stream.write('v %.4f %.4f %.4f\nvt %.5f %.5f\nvn %.5f %.5f %.5f\n' %
                                 (*pt, *(k/length for k in n)))
                for j in range(2,len(polygon)):
                    stream.write('f '+' '.join(f'{k}/{k}/{k}' for k in
                                 (start,start+j-1,start+j))+'\n')
                start += len(polygon)
        visual = ET.SubElement(parent,'visual',name=name)
        ET.SubElement(visual,'visibility_flags').text = str(0x0FFFFFFB)
        ET.SubElement(visual,'cast_shadows').text = 'false'
        geo = ET.SubElement(visual,'geometry')
        ET.SubElement(ET.SubElement(geo,'mesh'),'uri').text = 'assets/'+path.name
        mat = ET.SubElement(visual,'material')
        if two_sided:
            ET.SubElement(mat,'double_sided').text = 'true'
        for key,color in [('diffuse',rgb),('ambient',rgb),('emissive',glow)]:
            if color is not None:
                ET.SubElement(mat,key).text = ' '.join(map(str, (*color,1)))
        metal = ET.SubElement(ET.SubElement(mat,'pbr'),'metal')
        ET.SubElement(metal,'roughness').text = '.95'
        ET.SubElement(metal,'metalness').text = '0'
        if texture:
            for kind,tag in [('Diffuse','albedo_map'),('nor_gl','normal_map')]:
                filename = texture+'_'+kind+'.jpg'
                if not (assets/filename).exists():
                    shutil.copyfile(Path(__file__).with_name('scans')/filename,assets/filename)
                ET.SubElement(metal,tag).text = 'assets/'+filename

    def bed(x,y):
        return (-22.6 + .74*sin(.12*x+.035*y) + .52*cos(.19*y-.037*x)
                + .2*sin(.43*x+.13*y) + .12*sin(.75*y-.3*x))

    def grid(axis, ceiling=False):
        def vertex(dx,dy):
            x,y = cx+dx, cy+dy
            if ceiling:
                return (x,y,-.16+.05*sin(.83*x+.73*y),x/12,y/12)
            return (x,y,bed(x,y),x/8,y/8)
        for a,b in zip(axis,axis[1:]):
            for c,d in zip(axis,axis[1:]):
                quad = (vertex(a,c),vertex(b,c),vertex(b,d),vertex(a,d))
                yield quad[::-1] if ceiling else quad

    axis = [-700,-300,-145,-90,*range(-64,65,3),90,145,300,700]
    mesh('sand', grid(axis), (.28,.64,.71), 'coast_sand_rocks_02', (.006,.05,.08))
    # Reverse winding prevents this plane from occluding the sea from above.
    mesh('surface',grid(axis,True),(.07,.35,.49),'damp_beach_sand',(.045,.30,.42))
    # Inward-facing walls only below water prevent a bright band of sky at z=0.
    corners = [(-560,-560),(560,-560),(560,560),(-560,560)]
    wall=[]
    for i,(x,y) in enumerate(corners):
        u,v=corners[i-1]
        wall.append([(cx+x,cy+y,-32,0,0),(cx+u,cy+v,-32,1,0),
                     (cx+u,cy+v,0,1,1),(cx+x,cy+y,0,0,1)])
    mesh('horizon',wall,(.008,.06,.1),glow=(.006,.10,.15))
    rocks=[]
    leaves=[[],[],[]]
    for j in range(35):
        a=rand(0,tau)
        radius=rand(13,54)
        X,Y=cx+radius*cos(a),cy+radius*sin(a)
        for k in range(4):
            x,y=X+rand(-2,2),Y+rand(-2,2)
            z=bed(x,y)-.35
            r=rand(.45,2.4)
            last=None
            for h,scale in [(-.5,.85),(.15,1),(.6,.68),(.79,.18),(.81,.002)]:
                row=[]
                for i in range(8):
                    t=i*tau/8
                    dx,dy=r*scale*rand(.8,1.1)*cos(t),r*scale*.77*sin(t)
                    row.append((x+dx+.2*h,y+dy,z+r*h,dx*.37,dy*.37))
                if last:
                    rocks.extend((last[i-1],last[i],row[i],row[i-1]) for i in range(8))
                last=row
        for k in range(15):
            x,y=X+rand(-4,4),Y+rand(-4,4)
            h=rand(.6,2.7)
            z=bed(x,y)-.4
            phase=rand(0,tau)
            color=rng.choice(leaves)
            last=None
            for i in range(6):
                t=i/5
                w=.105*(1-t*t)+.008
                dx=.19*sin(t*5+phase)+.3*t
                dy=.18*t*sin(phase)
                pair=[(x+dx+s*w*cos(phase),y+dy+s*w*sin(phase),z+h*t,s,t) for s in (-1,1)]
                if last:color.append((*last,*pair[::-1]))
                last=pair
    mesh('stones',rocks,(.18,.4,.43),'damp_beach_sand',(.002,.028,.04))
    for i,color in enumerate([(.022,.14,.088),(.087,.23,.11),(.044,.19,.16)]):
        mesh('kelp'+str(i),leaves[i],color,two_sided=True)

    # Join the cut edges of the original shallow islands to the ocean bed.
    slopes, reef_faces = [], []
    parts = [*ISLAND_LAYOUT.items(), ("Reef",(-41,-48,7,7)),
             ("Harbor",(HARBOR[0],HARBOR[1]+16,76,37))]
    for label,(X,Y,rx,ry) in parts:
        # Keep the generation order (and random offsets) identical, even when
        # the user removes or duplicates the reef. Only its local origin changes.
        target = slopes
        island_template = island_models is not None and label in ISLAND_LAYOUT
        if island_template:
            X,Y=0,0
            target=[]
        elif separate_reef and label == 'Reef':
            X,Y=0,0
            target=reef_faces
        prev=None
        for radius,depth in [(1.0,-.42),(1.12,-1.75),(1.23,-5),(1.3,-11),(1.48,-17),(1.7,-26)]:
            ring=[]
            if rx==7:
                radius=.48+(-depth*.062)
            for i in range(112):
                a=i*tau/112
                t=radius*(1+.064*sin(5*a)+.036*cos(9*a)+.02*sin(17*a)) if rx>7 else radius*(1+.12*sin(5*a+depth*.18)+.06*cos(8*a))
                x,y=X+rx*t*cos(a),Y+ry*t*sin(a)
                ring.append((x,y,depth+rand(-.07,.07)*abs(depth),i/7,depth*.14))
            if prev:
                target.extend((ring[i-1],ring[i],prev[i],prev[i-1]) for i in range(112))
            prev=ring
            if depth==-.42:
                target.append(ring[::-1])
        if island_template:
            island_link = island_models.find(f"model[@name='{label}']/link")
            mesh(label+'_slope',target,(.068,.28,.32),'coast_sand_rocks_02',
                 (.004,.048,.071),True,parent=island_link)
    mesh('island_slopes',slopes,(.068,.28,.32),'coast_sand_rocks_02',(.004,.048,.071),True)
    for name, fragment in [('surface',FRAGMENT), ('horizon',HORIZON)]:
        _attach(link.find(f"visual[@name='{name}']"), assets, name, fragment)
    if separate_reef:
        mesh('reef_base',reef_faces,(.068,.28,.32),'coast_sand_rocks_02',(.004,.048,.071),True)
        visual = link.find("visual[@name='reef_base']")
        link.remove(visual)
        return visual


def _attach(underside,assets,key,fragment):
    plugin=ET.SubElement(underside,'plugin',filename='gz-sim-shader-param-system',name='gz::sim::systems::ShaderParam')
    shaders=ET.SubElement(plugin,'shader',language='glsl')
    for stage,body in [('vertex',VERTEX),('fragment',fragment)]:
        path=assets/('undersea_'+key+stage+'.glsl')
        path.write_text(body,encoding='ascii')
        ET.SubElement(shaders,stage).text='assets/'+path.name
    for name in ('worldviewproj_matrix','camera_position_object_space','t'):
        p=ET.SubElement(plugin,'param')
        ET.SubElement(p,'shader').text='vertex'
        ET.SubElement(p,'name').text=name
        if name=='t':
            ET.SubElement(p,'type').text='float'
            ET.SubElement(p,'value').text='TIME'


VERTEX="""#version 330
in vec4 vertex;
uniform mat4 worldviewproj_matrix;
uniform vec3 camera_position_object_space;
uniform float t;
out vec3 pos;
out vec3 ray;
out float time;
void main(){
    pos=vertex.xyz;
    ray=pos-camera_position_object_space;
    time=t;
    gl_Position=worldviewproj_matrix*vertex;
}
"""
FRAGMENT="""#version 330
in vec3 pos;
in vec3 ray;
in float time;
out vec4 fragColor;
void main(){
    if(ray.z<=0.)discard;
    vec2 p=pos.xy;
    float t=time*.46;
    float v=sin(dot(p,vec2(.55,1.34))+sin(p.x*1.36+t)+t)
           +.6*sin(dot(p,vec2(2.38,-1.14))+sin(p.y*1.81-t)-t)
           +.38*sin(dot(p,vec2(-3.1,3.21))+sin(p.x*2.74)+t)
           +.21*sin(dot(p,vec2(8.16,7.44))-t);
    float a=max(normalize(ray).z,0.);
    float r=exp(-length(ray)*.019);
    float glow=pow(max(0.,1.-abs(v)*.67),4.)*.36;
    vec3 deep=vec3(.018,.166,.219);
    vec3 light=vec3(.19,.69,.73)+vec3(.71,.78,.77)*(v*.068+glow);
    fragColor=vec4(mix(deep,light,r*sqrt(a)),1.);
}
"""

HORIZON="""#version 330
in vec3 pos;
in vec3 ray;
in float time;
out vec4 fragColor;
void main(){
    if(pos.z - ray.z > 0.)discard;
    vec3 upper=vec3(.018,.166,.219);
    vec3 lower=vec3(.023,.083,.092);
    fragColor=vec4(mix(upper,lower,smoothstep(-1.,22.,-pos.z)),1.);
}
"""
