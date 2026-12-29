"""Run with blender -b --factory-startup --python tools/aircraft_export.py -- source.glb target.glb"""
import bpy
import sys
from pathlib import Path
source, target = [Path(s).resolve() for s in sys.argv[sys.argv.index('--')+1:]]
assert source != target and source.is_file()
target.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
plane, = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.context.view_layer.objects.active=plane
plane.name='ANGEL F3A'
for image in bpy.data.images:
    if image.size[0] > 2048:
        image.scale(2048,2048)
mod=plane.modifiers.new(name='Web LOD',type='DECIMATE')
mod.ratio=0.055
mod.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_image_format='JPEG',export_image_quality=89,export_animations=False)
print('Result',len(plane.data.polygons),target.stat().st_size)
