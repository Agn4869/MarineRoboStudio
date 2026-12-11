"""Convert Agn4869 UVDMS (CC BY-NC 4.0) to indexed WebGL geometry."""
from pathlib import Path
import sys,json,shutil,xml.etree.ElementTree as ET
import numpy as np
import mujoco
root=Path(__file__).resolve().parents[1]

src=root/'dist/source/assets/uvdms'
out=root/'ASV_project/gazebo/web/uvdms'
out.mkdir(exist_ok=True)
urdf=ET.parse(src/'urdf/uvdms.urdf')
model=mujoco.MjModel.from_xml_path(str(src/'mujoco/floating.xml'))
def vec(s):return list(map(float,s.split()))
def origin(e):
    o=e.find('origin')
    return [vec(o.get(k,'0 0 0')) if o is not None else [0]*3 for k in ('xyz','rpy')]
meshes={};links={};joints=[]
with (out/'parts.bin').open('wb') as stream:
    for link in urdf.findall('link'):
        name=link.get('name');v=link.find('visual')
        links[name]=None
        if v is None:continue
        file=Path(v.find('geometry/mesh').get('filename')).name
        links[name]=[file,*origin(v)]
        if file in meshes:continue
        stl=np.fromfile(src/'meshes'/file,dtype='3f4,(3,3)f4,u2',offset=84)
        points=stl['f1'].reshape(-1,3)
        if len(stl)>120000:
            cell=np.floor((points.astype('float64')+2)/.0025).astype('int64')
            key=cell[:,0]*2**32+cell[:,1]*65536+cell[:,2]
            _,idx,n=np.unique(key,return_inverse=True,return_counts=True)
            xyz=np.stack([np.bincount(idx,weights=a)/n for a in points.T],axis=1)
        else:
            xyz,idx=np.unique(points,axis=0,return_inverse=True)
        tri=idx.reshape(-1,3).astype('int32')
        a,b,c=tri.T
        tri=tri[(a!=b)&(a!=c)&(b!=c)]
        meshes[file]=[stream.tell(),len(xyz),len(tri)]
        print(file,len(tri),xyz.min(0),xyz.max(0),flush=True)
        xyz.astype('<f4').tofile(stream);tri.astype('<u4').tofile(stream)
for j in urdf.findall('joint'):
    a=j.find('axis');m=j.find('mimic')
    joints.append(dict(name=j.get('name'),parent=j.find('parent').get('link'),child=j.find('child').get('link'),
        origin=origin(j),axis=vec(a.get('xyz')) if a is not None else None,
        mimic=[m.get('joint'),float(m.get('multiplier','1')),float(m.get('offset','0'))] if m is not None else None))
limits={model.actuator(i).name:model.actuator_ctrlrange[i].tolist() for i in range(model.nu)}
(out/'rig.json').write_text(json.dumps(dict(meshes=meshes,links=links,joints=joints,limits=limits)),encoding='utf8')
for f in ['LICENSE','NOTICE.md']:shutil.copy(src.parents[1]/f,out/f)
