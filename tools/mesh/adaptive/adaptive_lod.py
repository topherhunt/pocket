# The triangles of a rigged mesh's LOD0: an adaptive collapse that keeps them for the head and the joint seams, at the budget of its
# remesh tier (--current), measured beside that tier. rig_texels.py gives it its texture; still.py imports the collapse and the snap.
#
#   blender --background --factory-startup --python tools/mesh/adaptive/adaptive_lod.py -- \
#     --dense 0.glb --current 0-lod1.glb --tris 2000 --out dir [--rig rigged.glb --head-bone Head --rig-yaw deg]
#
# Writes mesh.glb (no texture) and metrics.json into --out. Design: design/43-remesh.md "Adaptive collapse and weighted texels".

import argparse
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import remesh as R  # noqa: E402


def args():
    p = argparse.ArgumentParser()
    p.add_argument('--dense', required=True)
    p.add_argument('--current', required=True)
    p.add_argument('--tris', type=int, required=True)
    p.add_argument('--out', required=True)
    p.add_argument('--rig')
    p.add_argument('--head-bone')
    p.add_argument('--rig-yaw', type=float, help='frame.yaw from tools/creatures/rigs/<id>.json')
    p.add_argument('--seal-res', default='128,96,64,48')
    p.add_argument('--snap', type=float, default=1.5, help='cells; sealed vertices within this of the dense surface move onto it, 0 = off')
    p.add_argument('--head-strength', type=float, default=4.0, help='collapse importance on the head')
    p.add_argument('--joint-strength', type=float, default=1.0, help='collapse importance where bone weights change')
    p.add_argument('--group-factor', type=float, default=3.0, help='DECIMATE vertex_group_factor')
    p.add_argument('--metric-res', type=int, default=192)
    p.add_argument('--normals', default='angle:70', help="the tier's normals: remesh.py set_normals mode (transfer blotches a faceted source)")
    return p.parse_args(sys.argv[sys.argv.index('--') + 1:])


def log(stage, **kw):
    print('pilot: ' + json.dumps({'stage': stage, **kw}), flush=True)


def import_mesh(path, name, merge=False):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=merge)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f'{path} has no mesh')
    for o in meshes:
        R.activate(o)
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.name = name
    for o in new:
        if o.name in bpy.data.objects and o != obj:
            bpy.data.objects.remove(o)
    return obj


def verts(obj):
    co = np.empty(len(obj.data.vertices) * 3, np.float32)
    obj.data.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def tris_of(obj):
    me = obj.data
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', t)
    return t.reshape(-1, 3)


def kd_of(points):
    kd = KDTree(len(points))
    for i, p in enumerate(points):
        kd.insert(p, i)
    kd.balance()
    return kd


def nearest_index(kd, points):
    return np.array([kd.find(p)[1] for p in points], np.int64)


# --- the rig: head share and joint seams per rig vertex, moved into the source frame ---

def rig_fields(path, head_bone, joint_strength, head_strength):
    # The rig kit re-frames a creature (forward +X, feet on y=0), so its bind
    # pose is a turned, shifted copy of the source tier.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    body = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    M = body.matrix_world
    pts = np.array([tuple(M @ v.co) for v in body.data.vertices], np.float64)
    head = arm.data.bones[head_bone]
    head_names = {head.name} | {b.name for b in head.children_recursive}
    names = [g.name for g in body.vertex_groups]
    W = np.zeros((len(pts), len(names)), np.float32)
    for v in body.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    headw = W[:, [i for i, n in enumerate(names) if n in head_names]].sum(1)
    e = np.empty(len(body.data.edges) * 2, np.int32)
    body.data.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    d = np.abs(W[e[:, 0]] - W[e[:, 1]]).sum(1) / 2
    seam = np.zeros(len(pts), np.float32)
    np.maximum.at(seam, e[:, 0], d)
    np.maximum.at(seam, e[:, 1], d)
    for o in new:
        bpy.data.objects.remove(o)
    importance = 1 + (head_strength - 1) * headw + joint_strength * seam
    return pts, headw, importance


def align(rig_pts, target, rig_yaw):
    # rig-kit turned the source by rig_yaw about glTF +Y (Blender +Z) into its
    # canonical frame; turn back, then match bbox centre and size.
    a = math.radians(-rig_yaw)
    c, s = math.cos(a), math.sin(a)
    p = np.stack([c * rig_pts[:, 0] - s * rig_pts[:, 1], s * rig_pts[:, 0] + c * rig_pts[:, 1], rig_pts[:, 2]], 1)
    T = verts(target).astype(np.float64)
    lo, hi = T.min(0), T.max(0)
    size = float((hi - lo).max())
    plo, phi = p.min(0), p.max(0)
    p = (p - (plo + phi) / 2) * (size / float((phi - plo).max())) + (lo + hi) / 2
    kd = kd_of(T)
    gap = float(np.mean([kd.find(q)[2] for q in p[np.random.default_rng(1).choice(len(p), min(1500, len(p)), replace=False)]])) / size
    # The rig is bound on another tier, so a few percent is normal; far more means the wrong rig.
    if gap > 0.05:
        raise RuntimeError(f'rig does not fit the current tier: mean gap {gap:.3%} of size')
    return p, {'gap': round(gap, 5)}


# --- the adaptive tier ---

def snap(obj, bvh, maxd):
    # Along the vertex normal only: a nearest-point snap slides vertices sideways
    # into folds, and collapse then stalls far above target.
    co = verts(obj)
    no = np.empty(len(co) * 3, np.float32)
    obj.data.vertices.foreach_get('normal', no)
    no = no.reshape(-1, 3)
    moved = 0
    for i, (p, n) in enumerate(zip(co, no)):
        p, n = Vector(p), Vector(n)
        hits = [h for h in (bvh.ray_cast(p, n, maxd), bvh.ray_cast(p, -n, maxd)) if h[0] is not None]
        if hits:
            co[i] = min(hits, key=lambda h: h[3])[0]
            moved += 1
    obj.data.vertices.foreach_set('co', co.ravel())
    obj.data.update()
    return moved / len(co)


def adaptive_tier(base, tris, importance, factor):
    low = R.copy_of(base, f'adaptive{tris}')
    mod = low.modifiers.new('collapse', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, tris / len(low.data.polygons))
    if importance is not None:
        # Collapse charges an edge more the lower its ends' weights, so weight is 1/importance.
        group = low.vertex_groups.new(name='importance')
        w = 1.0 / importance(verts(low))
        for v in range(len(w)):
            group.add([v], float(w[v]), 'REPLACE')
        mod.vertex_group = group.name
        mod.vertex_group_factor = factor
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in low.data.polygons:
        p.use_smooth = True
    return low


# --- face classes: the region the weighted layout enlarges ---

def face_centres(obj):
    c = np.empty(len(obj.data.polygons) * 3, np.float32)
    obj.data.polygons.foreach_get('center', c)
    return c.reshape(-1, 3)


def face_areas(obj):
    a = np.empty(len(obj.data.polygons), np.float32)
    obj.data.polygons.foreach_get('area', a)
    return a


def image_of(obj):
    for slot in obj.material_slots:
        for n in slot.material.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image is not None:
                return n.image
    raise RuntimeError(f'{obj.name} has no image texture')


def loop_uvs(obj):
    me = obj.data
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    starts = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('loop_start', starts)
    if any(p.loop_total != 3 for p in me.polygons):
        raise RuntimeError(f'{obj.name} is not all triangles')
    return uv.reshape(-1, 2)[starts[:, None] + np.arange(3)]


def classify_by_head(obj, rig_kd, headw):
    return headw[nearest_index(rig_kd, face_centres(obj))] > 0.5


# --- metrics ---

def parity_solid(obj, origin, cell, dims):
    # Scanline voxelization of a closed mesh: each crossing toggles every voxel
    # centre above it in its column; a running XOR up the column is inside.
    co = verts(obj).astype(np.float64)
    t = tris_of(obj)
    nx, ny, nz = dims
    toggle = np.zeros((nx, ny, nz + 1), np.int32)
    jitter = np.array([1.3e-4, 2.9e-4]) * cell
    for a, b, c in co[t]:
        lo = np.minimum(np.minimum(a, b), c)
        hi = np.maximum(np.maximum(a, b), c)
        i0, j0 = np.ceil((lo[:2] - origin[:2] - jitter) / cell - 0.5).astype(int)
        i1, j1 = np.floor((hi[:2] - origin[:2] - jitter) / cell - 0.5).astype(int)
        i0, j0 = max(i0, 0), max(j0, 0)
        i1, j1 = min(i1, nx - 1), min(j1, ny - 1)
        if i1 < i0 or j1 < j0:
            continue
        I, J = np.meshgrid(np.arange(i0, i1 + 1), np.arange(j0, j1 + 1), indexing='ij')
        X = origin[0] + (I + 0.5) * cell + jitter[0]
        Y = origin[1] + (J + 0.5) * cell + jitter[1]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-18:
            continue
        u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        if not inside.any():
            continue
        Z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
        K = np.clip(np.ceil((Z - origin[2]) / cell - 0.5).astype(int), 0, nz)
        np.add.at(toggle, (I[inside], J[inside], K[inside]), 1)
    return (np.cumsum(toggle, 2) % 2)[:, :, :nz].astype(bool)


def reference_solid(dense, dense_bvh, res):
    # solid_grid marks every voxel the surface touches, so it stands half a
    # voxel proud; keep a boundary voxel only if its centre is behind the
    # nearest dense face, so the reference and parity_solid both sample centres.
    ref, origin, cell, _, _ = R.solid_grid(dense, res, 3)
    rim = np.argwhere(ref & R.dilate(~ref))
    centres = origin + (rim + 0.5) * cell
    for (i, j, k), c in zip(rim, centres):
        loc, normal, _, _ = dense_bvh.find_nearest(Vector(c))
        if normal.dot(Vector(c) - loc) > 0:
            ref[i, j, k] = False
    return ref, origin, cell


def surface_error(dense_pts, dense_bvh, low, size, rng, head=None):
    bvh = BVHTree.FromObject(low, bpy.context.evaluated_depsgraph_get())
    d1 = np.array([(Vector(p) - bvh.find_nearest(Vector(p))[0]).length for p in dense_pts])
    lp = R.surface_samples(low.data, size / 200)
    lp = lp[rng.choice(len(lp), min(40000, len(lp)), replace=False)]
    d2 = np.array([dense_bvh.find_nearest(Vector(p))[3] for p in lp])
    out = {'mean': round(float((d1.mean() + d2.mean()) / 2 / size * 100), 4),
           'toLod': round(float(d1.mean() / size * 100), 4), 'toDense': round(float(d2.mean() / size * 100), 4),
           'p95': round(float(np.percentile(np.concatenate([d1, d2]), 95) / size * 100), 4)}
    if head is not None and head.any():
        out['headMean'] = round(float(d1[head].mean() / size * 100), 4)
    return out


def spread(obj):
    a = np.sort(face_areas(obj))
    q = lambda f: a[int(f * (len(a) - 1))]
    return round(float(q(0.9) / q(0.1)), 2)


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    t0 = time.time()
    rng = np.random.default_rng(7)

    dense = import_mesh(a.dense, 'dense')
    current = import_mesh(a.current, 'current', merge=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    dense_bvh = BVHTree.FromObject(dense, depsgraph)
    D = verts(dense)
    size = float((D.max(0) - D.min(0)).max())
    m = {'denseTris': len(tris_of(dense)), 'currentTris': len(current.data.polygons), 'size': size}

    rig = None
    if a.rig:
        rig_pts, headw, imp = rig_fields(a.rig, a.head_bone, a.joint_strength, a.head_strength)
        rig_pts, m['align'] = align(rig_pts, current, a.rig_yaw)
        rig_kd = kd_of(rig_pts)
        rig = (rig_kd, headw, imp)
        importance = lambda p: imp[nearest_index(rig_kd, p)]
        log('rig', **m['align'], headShare=round(float((headw > 0.5).mean()), 3))
    else:
        importance = None
    # A body that is all head (mawgarden) gives the Head bone no vertex outright.
    head = rig is not None and bool((rig[1] > 0.5).any())

    # Adaptive tier: seal ladder as remesh.py, each seal snapped back onto the dense
    # surface; if every snapped seal self-intersects, the ladder again unsnapped.
    tried, low = [], None
    ladder = [(int(r), s) for s in ([a.snap, 0.0] if a.snap else [0.0]) for r in a.seal_res.split(',')]
    for res, snap_cells in ladder:
        t = time.time()
        sealed, info = R.seal(dense, res, 0.002, 2)
        cell = size / res
        moved = snap(sealed, dense_bvh, snap_cells * cell) if snap_cells else 0.0
        cand = adaptive_tier(sealed, a.tris, importance, a.group_factor)
        o, n = R.topology(cand)
        got, crossings = len(cand.data.polygons), R.self_intersections(cand)
        tried.append({'res': res, 'tris': got, 'crossings': crossings, 'open': o, 'nonmanifold': n, 'snapped': round(moved, 3), 'seconds': round(time.time() - t, 1)})
        log('tier', **tried[-1])
        bpy.data.meshes.remove(sealed.data)
        if not o and not n and abs(got - a.tris) <= 0.02 * a.tris and crossings <= 0.02 * a.tris:
            low = cand
            break
        bpy.data.meshes.remove(cand.data)
    if low is None:
        raise RuntimeError(f'no seal gives a clean adaptive {a.tris}-tri tier: {tried}')
    m['adaptive'] = tried[-1]

    t = time.time()
    ref, origin, cell = reference_solid(dense, dense_bvh, a.metric_res)
    near_out = R.repeat(R.dilate, ~ref, 2)
    pick = D[rng.choice(len(D), min(60000, len(D)), replace=False)]
    ijk = np.clip(np.floor((pick - origin) / cell).astype(int), 0, np.array(ref.shape) - 1)
    pick = pick[near_out[ijk[:, 0], ijk[:, 1], ijk[:, 2]]]
    head_pts = (rig[1][nearest_index(rig[0], pick)] > 0.5) if head else None
    geo = {}
    for name, obj in (('current', current), ('optimized', low)):
        solid = parity_solid(obj, origin, cell, ref.shape)
        geo[name] = {'tris': len(obj.data.polygons), 'volumeError': round(float((solid ^ ref).sum() / ref.sum() * 100), 3),
                     'volumeRatio': round(float(solid.sum() / ref.sum()), 3),
                     'surface': surface_error(pick, dense_bvh, obj, size, rng, head_pts), 'areaSpread': spread(obj)}
        if head:
            cls, area = classify_by_head(obj, rig[0], rig[1]), face_areas(obj)
            geo[name].update(headTriShare=round(float(cls.mean()), 3), headAreaShare=round(float(area[cls].sum() / area.sum()), 3))
    m['geometry'] = geo
    log('metrics', seconds=round(time.time() - t, 1), **geo)
    R.set_normals(low, dense, a.normals)
    R.export(low, os.path.join(a.out, 'mesh.glb'))
    m['seconds'] = round(time.time() - t0, 1)
    json.dump(m, open(os.path.join(a.out, 'metrics.json'), 'w'), indent=1)
    log('done', seconds=m['seconds'])


if __name__ == '__main__':
    main()
    # Blender 5.2 can crash while freeing its data at quit, after every output is written.
    sys.stdout.flush()
    os._exit(0)
