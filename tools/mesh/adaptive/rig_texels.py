# The texels of a rigged mesh's LOD0 (design/43-remesh.md "Rigs"): --mesh keeps its triangles and normals, so its binding and clips
# stand, and takes the layout and map of warp_texels.py, its head never coarser than the head floor. Run by build.mjs.
#
#   blender --background --factory-startup --python tools/mesh/adaptive/rig_texels.py -- --dense 0.glb --mesh mesh.glb --px 248 --out dir \
#     [--rig rigged.glb --head-bone Head --rig-yaw deg]
#
# Writes mesh.glb and metrics.json into --out.
import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import still as S  # noqa: E402

W, E, A, R = S.W, S.E, S.A, S.R
UNSEEN = 0.35   # an armpit shows in some clip: what the bind pose hides still counts for this
HEAD_K = 2.0    # a small head's density over the body's


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--dense', required=True)
    p.add_argument('--mesh', required=True)
    p.add_argument('--out', required=True)
    p.add_argument('--px', type=int, required=True)
    p.add_argument('--rig')
    p.add_argument('--head-bone')
    p.add_argument('--rig-yaw', type=float)
    a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cycles = bpy.context.scene
    cycles.render.engine, cycles.cycles.device, cycles.cycles.samples = 'CYCLES', 'CPU', 1
    t0 = time.time()

    dense = A.import_mesh(a.dense, 'dense', merge=True)
    low = A.import_mesh(a.mesh, 'low', merge=True)
    size = float(np.ptp(A.verts(dense), axis=0).max())
    # Bake rays leave along the normals, and split ones change the colour at every fold.
    base = E.plain_smooth(R.copy_of(low, 'base'))
    r = W.reference(dense, base, S.all_round(base, size, 96), size, UNSEEN)

    head, least = None, None
    if a.rig:
        points, headw, _ = A.rig_fields(a.rig, a.head_bone, 1.0, 4.0)
        points, _ = A.align(points, low, a.rig_yaw)
        head = A.classify_by_head(base, A.kd_of(points), headw)
        if head.any() and not head.all():
            area = A.face_areas(base)
            least = head, HEAD_K / math.sqrt(1 + (HEAD_K ** 2 - 1) * float(area[head].sum() / area.sum()))
        else:
            head = None

    def scores(T, uv):
        out = W.score(r, T, uv)
        if head is not None:
            out.update(headRms=W.score(r, T, uv, head)['rms'], headDensity=round(W.density(uv, A.face_areas(base), head), 2))
        return out

    metrics = {'tris': len(low.data.polygons), 'reached': r['reached']}
    if low.data.materials and low.data.uv_layers:
        before = E.image_array(A.image_of(low))
        metrics['before'] = {'px': len(before), **scores(before, A.loop_uvs(low) * len(before))}
        E.log('before', **metrics['before'])
    uv, info = W.layout(base, r, a.px, least)
    obj = R.copy_of(low, 'mesh')
    W.apply(obj, uv, W.solve(r, uv, a.px), 'mesh')
    if not np.allclose(S.corner_normals(obj), S.corner_normals(low), atol=1e-3):
        raise RuntimeError('the mesh lost its normals')
    path = os.path.join(a.out, 'mesh.glb')
    R.export(obj, path, quality=100)
    shipped = A.import_mesh(path, 'shipped')
    metrics['textures'] = {'mesh': {'px': a.px, **info, **({'headFloor': round(least[1], 2)} if least else {}), **scores(E.image_array(A.image_of(shipped)), uv)}}
    metrics['seconds'] = round(time.time() - t0, 1)
    E.log('texture', seconds=metrics['seconds'], **metrics['textures']['mesh'])
    json.dump(metrics, open(os.path.join(a.out, 'metrics.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
    sys.stdout.flush()
    os._exit(0)
