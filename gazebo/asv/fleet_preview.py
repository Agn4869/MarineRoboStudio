from pathlib import Path
import json,xml.etree.ElementTree as E
import make_world as mw
base=Path(__file__).resolve().parent
out=base.parents[1]/'dist'/'gallery'
path=mw.generate(json.loads((base/'harbor_course.json').read_text()),out,True)
tree=E.parse(path)
w=tree.find('world')
w.set('name','marine_gallery')
for m in w.findall('model'):
    if m.get('name')!='water': w.remove(m)
    else: m.find('pose').text='0 0 0 0 0 0'
w.find('.//camera_pose').text='-20 -32 17 0 0.44 0.97'
def display(name,pose,scale):
    m=E.SubElement(w,'model',name=name)
    E.SubElement(m,'static').text='true'
    E.SubElement(m,'pose').text=pose
    v=E.SubElement(E.SubElement(m,'link',name='base'),'visual',name='body')
    mesh=E.SubElement(E.SubElement(v,'geometry'),'mesh')
    E.SubElement(mesh,'uri').text='assets/'+name+'.obj'
    E.SubElement(mesh,'scale').text=' '.join([str(scale)]*3)
display('asv_175_hull','-0.4 -3 0.36 0 0 0',0.064)
display('ship','-7 4 0.15 0 0 0',0.164)
for part in ('body','blade'): display('submarine_'+part,'0 -10 -0.55 0 0 0',1)
link=w.find("model[@name='asv_175_hull']/link")
collision=E.SubElement(link,'collision',name='hull')
hull=E.SubElement(E.SubElement(collision,'geometry'),'mesh')
E.SubElement(hull,'uri').text='assets/asv_175_hull_collision.obj'
E.SubElement(hull,'scale').text='0.064 0.064 0.064'
E.indent(tree)
tree.write(path,encoding='utf-8',xml_declaration=True)
