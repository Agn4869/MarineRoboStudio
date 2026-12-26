"""Render four tree impostors from the same local CC0 scans as the 3D grove.
Run with the Blender 4.5 bpy wheel. See coast/SOURCES.txt for attribution.
"""
import bpy,math,numpy as np
from pathlib import Path
from mathutils import Vector
root=Path(__file__).parent/'web/coast'
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=14
s.cycles.max_bounces=3
s.cycles.transparent_max_bounces=22
s.cycles.use_denoising=True
s.render.resolution_x=s.render.resolution_y=1024
s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGBA'
s.render.film_transparent=True
s.world=bpy.data.worlds.new('Summer sky')
s.world.use_nodes=True
s.world.node_tree.nodes['Background'].inputs[0].default_value=(.9,.967,1,1)
s.world.node_tree.nodes['Background'].inputs[1].default_value=1.05
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
def mat(tex=None):
    material=bpy.data.materials.new('summer')
    material.use_nodes=True
    n=material.node_tree.nodes
    l=material.node_tree.links
    b=n['Principled BSDF']
    b.inputs['Base Color'].default_value=(.128,.084,.052,1)
    b.inputs['Roughness'].default_value=.88
    if tex:
        d=n.new('ShaderNodeTexImage')
        d.image=bpy.data.images.load(str(root/(tex+'_diff_1k.jpg')))
        l.new(d.outputs['Color'],b.inputs['Base Color'])
        if 'leaves' in tex:
            alpha=n.new('ShaderNodeTexImage')
            alpha.image=bpy.data.images.load(str(root/(tex+'_alpha_1k.jpg')))
            alpha.image.colorspace_settings.name='Non-Color'
            l.new(alpha.outputs['Color'],b.inputs['Alpha'])
    return material
mats=[mat('island_tree_01'),mat(),mat('island_tree_01_leaves')]
for i,key in enumerate(('trunk1','twig1','leaf1')):
    data=(root/(key+'.mesh')).read_bytes()
    count=int.from_bytes(data[:4],'little')
    v=np.frombuffer(data,dtype='<f4',count=count*8,offset=4).reshape((-1,8))
    faces=np.frombuffer(data,dtype='<u2',offset=4+count*32).reshape((-1,3))
    mesh=bpy.data.meshes.new(key)
    mesh.from_pydata(v[:,:3].tolist(),[],faces.tolist())
    mesh.update()
    uv=mesh.uv_layers.new()
    uv.data.foreach_set('uv',v[faces.ravel(),6:].ravel())
    mesh.materials.append(mats[i])
    for j,(x,z,angle,w,h,extra) in enumerate([(-3,.3,0,1,1,0),(3,.3,1.8,.82,1.075,0),
        (-3,-5.75,5.9,1.075,.798,0),(3,-5.77,2.4,.45,1.086,0),
        (-3,-5.75,2.83,.95,1.03,0),(3,-5.77,4.5,.68,.65,.43),(3,-5.77,1.19,.33,.78,1.51)]):
        ob=bpy.data.objects.new(key,mesh)
        s.collection.objects.link(ob)
        ob.rotation_euler.z=angle
        ob.scale=(w,w,h)
        ob.location=(x,0,z+extra)
bpy.ops.object.light_add(type='SUN',location=(0,0,10))
sun=bpy.context.object
sun.data.energy=3.98
sun.rotation_euler=(.55,-.55,0)
sun.data.angle=.25
bpy.ops.object.camera_add(location=(0,-30,0))
cam=s.camera=bpy.context.object
cam.rotation_euler=(math.pi/2,0,0)
cam.data.type='ORTHO'
cam.data.ortho_scale=12
s.render.filepath=str(root/'yujiahu-trees.png')
bpy.ops.render.render(write_still=True)

