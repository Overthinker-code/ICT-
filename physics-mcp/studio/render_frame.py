"""Render a single solver-selected state of our own .blend file in background mode."""
from math import sin, cos, pi
from pathlib import Path
import sys, json
import bpy
from mathutils import Vector

spec_file, output_file = sys.argv[sys.argv.index('--')+1:]
s=json.loads(Path(spec_file).read_text())
sc=bpy.context.scene
obj=bpy.data.objects
height,compression=s['height'],s['compression']
longitudinal=max(1,(compression+.24)/1.4875)
obj['Instrument'].location.z=height
obj['Deck'].scale.x=longitudinal
support=obj['Support'];support.location.z=-.18;support.scale.x=longitudinal;support.scale.z=max(.01,height-.18)
for child in support.children: child.hide_render=height<=.185
coil=obj['Coil'];coil.location.x=-1.62*longitudinal
coil.scale.x=max(.025,(1.62*longitudinal-.1325+min(0,s['x']))/1.4875)
slider=obj['Slider'];slider.location=(s['x'],0,s['y']-height)
if s['ball']:
    for child in slider.children:child.hide_render=True
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=20,radius=.105,location=(s['x'],0,s['y']+.105))
    sphere=bpy.context.object;sphere.data.materials.append(bpy.data.materials['Champagne brass'])
    for poly in sphere.data.polygons:poly.use_smooth=True

def line(points,matname,color,radius=.01):
    if len(points)<2:return
    mat=bpy.data.materials.new(matname);mat.diffuse_color=(*color,1);mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=.35
    curve=bpy.data.curves.new(matname,'CURVE');curve.dimensions='3D';curve.bevel_depth=radius;curve.bevel_resolution=2
    spline=curve.splines.new('POLY');spline.points.add(len(points)-1)
    for p,(x,y) in zip(spline.points,points):p.co=(x,.016,y+.105,1)
    o=bpy.data.objects.new(matname,curve);sc.collection.objects.link(o);o.data.materials.append(mat)
camera=sc.camera
if s['overview']:
    span=max(2.75,2.4*longitudinal+s['extent'],1.78*height+1)
    target=Vector(((s['extent']-2*longitudinal)*.46,0,.48*height))
    direction=Vector((.24,-1.3,.52)).normalized()
    camera.data.ortho_scale=span*1.16;camera.data.clip_end=span*12+25
    camera.location=target+direction*(span*2+5);camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    line(s['trail'],'Elapsed trajectory',(.69,.27,.06),max(.007,span*.0016))
else:
    target=Vector((-.96*longitudinal,-.04,height-.15))
    camera.data.ortho_scale=2.78*longitudinal
    camera.location=target+Vector((2.20,-3.44,1.66))*longitudinal
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
for lamp in (o for o in sc.objects if o.type=='LIGHT'):
    lamp.location.z+=height-.8
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=18;sc.cycles.use_denoising=True
sc.render.threads_mode='FIXED';sc.render.threads=4
sc.render.resolution_x=960;sc.render.resolution_y=600;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=87;sc.render.filepath=output_file
bpy.ops.render.render(write_still=True)
