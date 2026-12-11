"""Lightweight coastal foliage and terrain for the scanned preset."""
import math
import random
import xml.etree.ElementTree as ET
from collections import defaultdict

def dress(link, assets, flags, faces):
    rng=random.Random(917)
    cards=defaultdict(list)
    def surface(name,quads,texture,normal=None,cutout=False):
        path=assets/(name+'.obj')
        with path.open('w',encoding='ascii') as f:
            for i,(pts,uv) in enumerate(quads):
                for p in pts: print('v %.4f %.4f %.4f'%p,file=f)
                for t in uv: print('vt %.5f %.5f'%t,file=f)
                print('vn 0 0 1',file=f)
                for face in ((0,1,2),(0,2,3)):
                    print('f',*(f'{j}/{j}/{i+1}' for j in (4*i+k+1 for k in face)),file=f)
        v=ET.SubElement(link,'visual',name=name)
        ET.SubElement(v,'visibility_flags').text=str(flags)
        ET.SubElement(v,'cast_shadows').text='false' if cutout else 'true'
        mesh=ET.SubElement(ET.SubElement(v,'geometry'),'mesh')
        ET.SubElement(mesh,'uri').text='assets/'+path.name
        mat=ET.SubElement(v,'material')
        for k in ('ambient','diffuse'): ET.SubElement(mat,k).text='1 1 1 1'
        if cutout: ET.SubElement(mat,'double_sided').text='true'
        m=ET.SubElement(ET.SubElement(mat,'pbr'),'metal')
        tex=ET.SubElement(m,'albedo_map')
        tex.text='assets/'+texture
        if normal: ET.SubElement(m,'normal_map').text='assets/'+normal
        ET.SubElement(m,'metalness').text='0'
        ET.SubElement(m,'roughness').text='.52' if name=='wet' else '.93'
    for key,tex,scale in [('wet','damp_beach_sand',6),('sand','coast_sand_01',7),('dune','coast_sand_rocks_02',6),('grass','sparse_grass',9)]:
        polys=faces.pop(key)
        surface(key,[(p,[(x/scale,y/scale) for x,y,z in p]) for p in polys],tex+'_Diffuse.jpg',tex+'_nor_gl.jpg')
    for cx,cy,rx,ry in [(-87,5,47,31),(114,-53,45,56),(-62,100,76,32)]:
        for i in range(175):
            tree=i<46
            a=rng.uniform(0,math.tau)
            r=rng.uniform(.09,.65) if tree else rng.uniform(.56,.82)
            w=r*(1+.064*math.sin(5*a)+.036*math.cos(9*a)+.02*math.sin(17*a))
            x,y=cx+rx*w*math.cos(a),cy+ry*w*math.sin(a)
            z=4.3-1.1*r if r<.3 else 5.55-5.15*r
            z-=.42 if tree else .08
            width=rng.uniform(4.5,10) if tree else rng.uniform(3,6)
            bush=not tree and i%3==0
            if bush:
                width=rng.uniform(2.2,4.4)
                z-=width*.26
            angle=rng.uniform(0,math.pi)
            for j in range(2):
                key=('island_tree_01','crown')[j] if tree or bush else ('shrub_01','shrub_02')[i%2]
                h=width*(1.05 if tree else .73 if bush else (.32 if i%2==0 else .40))
                dx=width*.5*math.cos(angle+j*math.pi/2)
                dy=width*.5*math.sin(angle+j*math.pi/2)
                pts=[(x-dx,y-dy,z),(x+dx,y+dy,z),(x+dx,y+dy,z+h),(x-dx,y-dy,z+h)]
                uv=[(0,0),(1,0),(1,1),(0,1)]
                cards[key].append((pts,uv))
    for k,quads in cards.items():surface(k,quads,k+'.png',cutout=True)
