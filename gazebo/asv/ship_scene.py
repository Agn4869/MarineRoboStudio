"""Web world ship prototypes and launch positions. No changes to scored runs."""
from pathlib import Path
from copy import deepcopy
import json,os,re,sys,xml.etree.ElementTree as ET

VESSELS={'asv':'asv','sailboat':'sail','surfaced_submarine':'sub','uvdms':'uvdms'}
STARTS={'asv':[-80,-70],'sailboat':[118,55],'surfaced_submarine':[-47,-92],'uvdms':[-76,-84]}
CLONES={'ShipYacht':'moored_ship','ShipAsv':'asv','ShipSail':'sailboat','ShipSub':'surfaced_submarine','ShipRobot':'uvdms'}
DEPTH={'ShipSub':-.55,'surfaced_submarine':-.55,'ShipRobot':-6,'uvdms':-6}
def initial():
    path=Path(os.environ['ASV_STATION_DIR'])/'ships.json'
    if path.exists():return json.loads(path.read_text())
    return {'starts':STARTS.copy(),'ships':{'ShipYacht1':[-170,-34]}}

def place(model,p):
    pose=model.find('pose')
    coords=pose.text.split()
    coords[:2]=map(str,p)
    pose.text=' '.join(coords)

def prepare(path):
    tree=ET.parse(path)
    world=tree.find('world')
    config=initial()
    templates=Path(os.environ['ASV_STATION_DIR'])/'templates'
    def source(name):return world.find(f"model[@name='{name}']")
    models={}
    for kind,name in {**CLONES,**{n:n for n in VESSELS if n!='asv'}}.items():
        model=deepcopy(source(name))
        model.set('name',kind)
        for parent in model.iter():
            for child in list(parent):
                if child.tag in ('plugin','sensor','kinematic','static'):parent.remove(child)
        ET.SubElement(model,'static').text='true'
        for element in model.iter('uri'):
            if element.text.startswith('assets/'):element.text=(path.parent/element.text).resolve().as_posix()
        model.find('pose').text='0 0 0 0 0 0'
        if kind.startswith('Ship'):
            for v in model.iter('visual'):
                f=v.find('visibility_flags')
                if f is None:f=ET.SubElement(v,'visibility_flags')
                f.text=str(0x0fffffff)
        models[kind]=model
        sdf=ET.Element('sdf',version='1.10');sdf.append(model)
        ET.ElementTree(sdf).write(templates/(kind+'.sdf'),encoding='utf-8')
    world.remove(source('moored_ship'))
    for name in VESSELS:
        obj=source(name)
        if name in config['starts']:place(obj,config['starts'][name])
        else:world.remove(obj)
    for e in world.iter('initial_surge'):e.text='0'
    for name,xy in config['ships'].items():
        kind=re.sub(r'\d+$','',name)
        model=deepcopy(models[kind]);model.set('name',name)
        model.find('pose').text=f'{xy[0]} {xy[1]} {DEPTH.get(kind,0)} 0 0 0'
        world.append(model)
    ET.indent(tree)
    tree.write(path,encoding='utf-8',xml_declaration=True)

if __name__=='__main__':prepare(Path(sys.argv[1]))

