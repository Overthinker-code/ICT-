"""Produce the editable studio file and the same named subassemblies for the interactive instrument."""
from pathlib import Path
from math import sin, cos, pi
from time import monotonic
import bpy, sys
from mathutils import Vector
# blender -b --factory-startup -P build_apparatus.py -- OUTPUT_DIRECTORY
out = Path(sys.argv[sys.argv.index("--")+1]) if "--" in sys.argv else Path.cwd()
out.mkdir(exist_ok=True, parents=True)
started = monotonic()
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def mat(name,rgb,metal=0,rough=.35):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=(*rgb,1)
    bs=m.node_tree.nodes.get('Principled BSDF')
    for k,v in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough)]:bs.inputs[k].default_value=v
    return m
petrol=mat('Anodized deep jade',(.026,.148,.119),.5,.29)
dark=mat('Carbon rails',(.033,.052,.054),.69,.29)
edge=mat('Machined edge',(.38,.48,.46),.82,.22)
steel=mat('Spring steel',(.64,.74,.73),.86,.20)
copper=mat('Amber ceramic slider',(.98,.29,.023),.46,.25)
amberEdge=mat('Champagne brass',(.84,.52,.18),.64,.27)
ink=mat('Inlaid ivory',(.82,.86,.74),.12,.36)
rubber=mat('Black elastomer',(.015,.022,.023),.04,.5)
floorMat=mat('Studio graphite',(.031,.052,.046),.11,.46)
def empty(name,loc=(0,0,0),parent=None):
    ob=bpy.data.objects.new(name,None);sc.collection.objects.link(ob);ob.parent=parent;ob.location=loc;return ob
def finish(ob,name,m,parent,local):
    ob.name=name;ob.data.materials.append(m);ob.parent=parent;ob.location=local;return ob
def box(name,loc,dims,m,parent=None,r=.01):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob=bpy.context.object
    ob.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if r:
        md=ob.modifiers.new('Tool-radius bevel','BEVEL');md.width=min(r,min(dims)*.47);md.segments=3
        md=ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL');md.keep_sharp=True
    return finish(ob,name,m,parent,loc)
def cyl(name,loc,r,depth,m,parent,axis='z',v=28):
    bpy.ops.mesh.primitive_cylinder_add(vertices=v,radius=r,depth=depth)
    ob=bpy.context.object
    if axis=='x': ob.rotation_euler[1]=pi/2
    if axis=='y': ob.rotation_euler[0]=pi/2
    for f in ob.data.polygons:
        if len(f.vertices)==4:f.use_smooth=True
    bevel=ob.modifiers.new('Edge fillet','BEVEL');bevel.width=min(r*.13,.005);bevel.segments=2
    md=ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL');md.keep_sharp=True
    return finish(ob,name,m,parent,loc)
def legend(s,loc,size,m,parent,front=False):
    curve=bpy.data.curves.new('Engraving','FONT');curve.body=s;curve.size=size;curve.align_x='CENTER';curve.space_character=1.2;curve.resolution_u=3
    ob=bpy.data.objects.new(s,curve);sc.collection.objects.link(ob);ob.parent=parent;ob.location=loc
    if front:ob.rotation_euler[0]=pi/2
    curve.materials.append(m);return ob
def merge_group(group,final_name):
    group_items=[ob for ob in group.children if ob.type in ('MESH','CURVE','FONT')]
    bpy.ops.object.select_all(action='DESELECT')
    for ob in group_items:
        ob.select_set(True);bpy.context.view_layer.objects.active=ob
        bpy.ops.object.convert(target='MESH')
        ob.select_set(False)
    if len(group_items)>1:
        for ob in group_items: ob.select_set(True)
        bpy.context.view_layer.objects.active=group_items[0];bpy.ops.object.join()
        group_items[0].name=final_name
    bpy.ops.object.select_all(action='DESELECT')
asset=empty('Instrument')
deck=empty('Deck',parent=asset)
coil=empty('Coil',(-1.62,0,.106),asset)
block=empty('Slider',parent=asset)
post=empty('Support',parent=asset)
box('Extruded platform',(-.99,0,-.09),(2.02,.67,.18),petrol,deck,.045)
box('Lower mounting lip',(-1.02,0,-.186),(1.87,.60,.028),dark,deck,.012)
box('Lapped bed',(-.98,0,-.005),(1.97,.43,.018),edge,deck,.008)
box('Guide channel',(-.98,0,.006),(1.98,.135,.012),dark,deck,.006)
for s in (-1,1):
    box('Rail strip',(-.97,s*.151,.01),(1.94,.040,.015),steel,deck,.007)
    box('Side reveal',(-.98,s*.334,-.114),(1.86,.006,.008),amberEdge,deck,.002)
box('Anchor',(-1.68,0,.12),(.127,.405,.245),petrol,deck,.023)
box('Anchor heel',(-1.70,0,.023),(.29,.49,.038),dark,deck,.009)
cyl('Spring collar',(-1.612,0,.106),.096,.039,edge,deck,'x',42)
cyl('Spring seat',(-1.582,0,.106),.079,.035,amberEdge,deck,'x',42)
# The fine centre rod keeps the mechanism legible in a close camera.
cyl('Guide pin',(-1.17,0,.106),.016,.84,edge,deck,'x')
for x in (-1.82,-1.47,-.97,-.48,-.07):
    for y in (-.26,.26):
        cyl('Countersink',(x,y,.006),.019,.008,dark,deck,v=20)
        box('Tool slot',(x,y,.011),(.021,.004,.002),edge,deck,.0004)
for j in range(39):
    x=-j*.05
    box('Metric tick',(x,-.282,.005),(.003,.035 if j%2 else .066,.003),ink,deck,.0003)
    if j%5==0 and j:legend(f'{j*.05:.2f}',(x,-.235,.007),.029,ink,deck)
legend('HUIYU     /     DYNAMICS',(-.92,-.335,-.087),.048,ink,deck,True)
legend('0',(-.028,-.237,.008),.028,ink,deck)
# Two semicircular wear strips, a small marker and the weighted brass slider.
box('Slider shell',(0,0,.105),(.265,.31,.204),copper,block,.038)
box('Slider shoe',(0,0,.02),(.275,.32,.034),dark,block,.014)
box('Top insert',(0,0,.207),(.177,.179,.009),amberEdge,block,.006)
box('Reference index',(.026,0,.213),(.010,.155,.004),ink,block,.001)
for x in (-.082,.082):
    for y in (-.105,.105):cyl('Cap screw',(x,y,.207),.013,.008,dark,block,v=18)
# The coil starts at the wall, ends at the trailing face of the resting slider.
L=1.4875; turns=10.5; samples=300; sides=9; R=.075; wire=.012
verts=[];faces=[]
for i in range(samples+1):
    f=i/samples; phi=turns*2*pi*f
    center=Vector((L*f,R*cos(phi),R*sin(phi)))
    tangent=Vector((L,-R*turns*2*pi*sin(phi),R*turns*2*pi*cos(phi))).normalized()
    radial=Vector((0,cos(phi),sin(phi)));binorm=tangent.cross(radial).normalized()
    for j in range(sides):
        a=2*pi*j/sides;verts.append(tuple(center+wire*(cos(a)*radial+sin(a)*binorm)))
for i in range(samples):
    for j in range(sides):
        k=(j+1)%sides;faces.append((i*sides+j,i*sides+k,(i+1)*sides+k,(i+1)*sides+j))
mesh=bpy.data.meshes.new('Wound steel mesh');mesh.from_pydata(verts,[],faces);mesh.update()
ob=bpy.data.objects.new('Helix',mesh);sc.collection.objects.link(ob);finish(ob,'Helix',steel,coil,(0,0,0))
for face in mesh.polygons:face.use_smooth=True
for x in (-1.66,-.31):
    for y in (-.19,.19):
        box('Column',(x,y,-.5),(.071,.071,1),dark,post,.012)
        box('Corner rib',(x-.038,y,-.5),(.012,.049,.92),petrol,post,.004)
# Merge static meshes for a modest number of WebGL draw calls.
merge_group(deck,'Platform assembly');merge_group(block,'Weight assembly');merge_group(post,'Stand assembly')
# Export the neutral pose; dynamic pivots live in metres.
bpy.ops.object.select_all(action='DESELECT')
def descendants(o):
    yield o
    for child in o.children: yield from descendants(child)
for o in descendants(asset):o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'bench.glb'),export_format='GLB',use_selection=True,export_cameras=False,export_lights=False,export_animations=False,export_apply=True)
# Studio portrait of the same asset, compressed on an 0.80 m bench.
H=.8;compression=.20
asset.location.z=H;post.scale.z=H-.18;post.location.z=-.18
block.location.x=-compression;coil.scale.x=(L-compression)/L
ground=box('Studio floor',(-.4,0,-.07),(200,200,.13),floorMat,r=0)
def area(name,xyz,energy,color,size,target,shape='DISK',other=0):
    ld=bpy.data.lights.new(name,'AREA');ld.energy=energy;ld.color=color;ld.shape=shape;ld.size=size
    if shape=='RECTANGLE':ld.size_y=other
    o=bpy.data.objects.new(name,ld);sc.collection.objects.link(o);o.location=xyz
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
area('Large softbox',(-2.0,-3.0,5.6),630,(1,.87,.70),4,(-.6,0,.55))
area('Rim strip',(-1.0,2.5,3.4),500,(.64,.92,1),3.0,(-.8,0,.8),'RECTANGLE',.60)
area('Front bounce',(3.2,-.8,2.25),310,(1,.9,.73),3,(-.6,0,.70))
world=bpy.data.worlds.new('Studio world');sc.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.24,.32,.29,1);world.node_tree.nodes['Background'].inputs[1].default_value=.45
camera=bpy.data.cameras.new('Instrument portrait');co=bpy.data.objects.new('Camera',camera);sc.collection.objects.link(co);sc.camera=co
co.location=(1.24,-3.48,2.31);point=Vector((-.96,-.04,.65));co.rotation_euler=(point-co.location).to_track_quat('-Z','Y').to_euler()
camera.type='ORTHO';camera.ortho_scale=2.78
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=28;sc.cycles.use_denoising=True
sc.render.resolution_x=1200;sc.render.resolution_y=760;sc.render.resolution_percentage=100
sc.render.threads_mode='FIXED';sc.render.threads=5
sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG';sc.render.filepath=str(out/'spring-cycles.png')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'bench.blend'),compress=True)
print('BUILD_SECONDS',monotonic()-started,flush=True)
render_start=monotonic();bpy.ops.render.render(write_still=True);print('RENDER_SECONDS',monotonic()-render_start,flush=True)
