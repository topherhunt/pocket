# The canyon pots' source mesh, from Trellis's: drawn in a row so that Trellis closes every jar, then moved together into a group.
# Then build it: node tools/mesh/adaptive/build.mjs canyon-pots
#
#   blender --background --factory-startup --python-exit-code 1 --python tools/props/gen/pots.py
#
# Reads work/canyon-pots/meshes/0.glb and writes 1.glb.
import os

import bpy
import numpy as np

MESHES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work/canyon-pots/meshes')
# Left to right in the row: where each jar's middle goes (x right, z to the front) and how much larger it gets, the row being 1.4 long.
JARS = [((0.17, 0.30), 1.0), ((-0.33, 0.12), 1.1), ((0.10, -0.20), 1.35)]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(MESHES, '0.glb'))
obj, = [o for o in bpy.data.objects if o.type == 'MESH']
obj.data.transform(obj.matrix_world)
obj.matrix_world.identity()
co = np.array([v.co for v in obj.data.vertices])
co *= 1.4 / np.ptp(co[:, 0])
order = np.argsort(co[:, 0])
gaps = np.argsort(np.diff(co[order, 0]))[-(len(JARS) - 1):]
if np.diff(co[order, 0])[gaps].min() < 0.01:
    raise RuntimeError('the jars touch: they cannot be told apart')
for jar, (at, grow) in zip(np.split(order, np.sort(gaps) + 1), JARS):
    c = co[jar]
    foot = np.array([*(c.min(0) + c.max(0))[:2] / 2, c[:, 2].min()])
    co[jar] = (c - foot) * grow + [at[0], -at[1], 0]
obj.data.vertices.foreach_set('co', co.astype(np.float32).ravel())
obj.data.update()
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(MESHES, '1.glb'), export_format='GLB', use_selection=True)
