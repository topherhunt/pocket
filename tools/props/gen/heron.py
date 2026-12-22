# The swamp heron's source mesh, from Trellis's: the lantern she was drawn holding is cut away, leaving the statue.
# Then build it: node tools/mesh/adaptive/build.mjs swamp-heron-statue
#
#   blender --background --factory-startup --python-exit-code 1 --python tools/props/gen/heron.py
#
# Reads work/swamp-heron-statue/meshes/0.glb and writes 1.glb.
import os

import bmesh
import bpy
import numpy as np

MESHES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work/swamp-heron-statue/meshes')
# The lantern and the ring it hung by from the beak, in fractions of the height: x right, y up from the base, z to the front, from the middle of the footprint.
CUTS = [{'x': (-1, -0.075), 'y': (0.40, 0.745), 'z': (-1, 1)}, {'x': (-1, -0.165), 'y': (0.72, 0.87), 'z': (-1, 1)}, {'x': (-1, -0.1), 'y': (0.72, 0.79), 'z': (-1, 1)}]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(MESHES, '0.glb'))
obj, = [o for o in bpy.data.objects if o.type == 'MESH']
obj.data.transform(obj.matrix_world)
obj.matrix_world.identity()
bm = bmesh.new()
bm.from_mesh(obj.data)
co = np.array([v.co for v in bm.verts])
game = np.c_[co[:, 0], co[:, 2], -co[:, 1]]
lo, hi = game.min(0), game.max(0)
game = (game - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) / (hi[1] - lo[1])
bm.verts.ensure_lookup_table()
inside = lambda c: any(all(b[k][0] < c[i] < b[k][1] for i, k in enumerate('xyz')) for b in CUTS)
gone = [f for f in bm.faces if inside(game[[v.index for v in f.verts]].mean(0))]
if not 0.02 < len(gone) / len(bm.faces) < 0.3:
    raise RuntimeError(f'the cut takes {len(gone)} of {len(bm.faces)} faces: the box has missed the lantern')
bmesh.ops.delete(bm, geom=gone, context='FACES')
bm.to_mesh(obj.data)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(MESHES, '1.glb'), export_format='GLB', use_selection=True)
