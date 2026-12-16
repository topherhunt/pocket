# Bakes an adaptive LOD0 again at another texture size, on the same mesh and layout, to compare sizes by eye.
#   blender --background --factory-startup --python tools/mesh/adaptive/retexture.py -- --dense 0.glb --mesh 0-adaptive.glb --px 1024 --out file.glb

import argparse
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
import adaptive_lod as A  # noqa: E402
import error_texels as E  # noqa: E402

p = argparse.ArgumentParser()
for name in ('dense', 'mesh', 'out'):
    p.add_argument(f'--{name}', required=True)
p.add_argument('--px', type=int, required=True)
a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 1
dense = A.import_mesh(a.dense, 'dense')
low = E.plain_smooth(A.import_mesh(a.mesh, 'low', merge=True))
folder, name = os.path.split(a.out)
A.bake_variant(dense, low, argparse.Namespace(tex=a.px * 2, cage=None, ray=None, ray_far=None, ship_tex=a.px, out=folder), name.removesuffix('.glb'), 'angle:70')
sys.stdout.flush()
os._exit(0)
