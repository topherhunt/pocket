# Texel density by measured downscale loss, on an asset's shipped adaptive mesh.
# It rescales each chart of the even layout of tmp/lod-pilot/assets/<id>/mesh.glb
# by what the shipping resolution would blur away there, repacks, and scores
# every layout against a high-resolution bake of the same mesh.
#
#   blender --background --factory-startup --python tools/mesh/texel-pilot/error_texels.py -- \
#     --dense 0.glb --current 0-lod1.glb --pilot tmp/lod-pilot/assets/<id> --out dir [--rig rigged.glb --head-bone Head --rig-yaw deg]
#
# Writes shipped.glb and even.glb (the adaptive build's layouts, baked alike), packed.glb, error.glb, distinct.glb, face.glb (rigs) and metrics.json into --out. Design: design/43-remesh.md "Pilot: texels by downscale loss".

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

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'adaptive'))
import adaptive_lod as A  # noqa: E402

R = A.R


def args():
    p = argparse.ArgumentParser()
    p.add_argument('--dense', required=True)
    p.add_argument('--current', required=True)
    p.add_argument('--pilot', required=True, help='tmp/lod-pilot/assets/<id>: mesh.glb and both.glb')
    p.add_argument('--out', required=True)
    p.add_argument('--rig')
    p.add_argument('--head-bone')
    p.add_argument('--rig-yaw', type=float)
    p.add_argument('--tex', type=int, default=512)
    p.add_argument('--ship-tex', type=int, default=256)
    p.add_argument('--ref-tex', type=int, default=2048)
    p.add_argument('--padding', type=int, default=4)
    p.add_argument('--surround', type=float, default=0.15, help='distinct variant: neighbourhood radius, share of the longest side')
    p.add_argument('--detail-area', type=float, default=0.15)
    p.add_argument('--normals', default='angle:70')
    p.add_argument('--points', type=int, default=80000)
    return p.parse_args(sys.argv[sys.argv.index('--') + 1:])


def log(stage, **kw):
    print('pilot: ' + json.dumps({'stage': stage, **kw}), flush=True)


def tri_verts(obj):
    t = np.empty(len(obj.data.polygons) * 3, np.int32)
    obj.data.polygons.foreach_get('vertices', t)
    return t.reshape(-1, 3)


def plain_smooth(obj):
    # The normals the adaptive build bakes with, before it splits them at 70
    # degrees for export. Bake rays leave along the normals, so baking with the
    # imported split normals changes the colour at every fold and skews the scores.
    R.activate(obj)
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    for name in ('sharp_edge', 'sharp_face'):
        if name in obj.data.attributes:
            obj.data.attributes.remove(obj.data.attributes[name])
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def image_array(img):
    w, h = img.size
    return R.pixels(img)[:, :3].reshape(h, w, 3)


# --- what each face loses at each density ---

def face_ids(uv_px, w, h):
    # Rasterise every face's UV triangle at texel centres; -1 is padding.
    F = np.full((h, w), -1, np.int32)
    for f, (a, b, c) in enumerate(uv_px):
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-12:
            continue
        u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        F[y0:y1 + 1, x0:x1 + 1][inside] = f
    return F


def bilinear_up(L, f, size):
    # Texel centres of the full grid in the coarse grid's coordinates, clamped at the border.
    x = (np.arange(size) + 0.5) / f - 0.5
    i0 = np.clip(np.floor(x).astype(int), 0, L.shape[1] - 1)
    i1 = np.clip(i0 + 1, 0, L.shape[1] - 1)
    t = np.clip(x - np.floor(x), 0, 1)
    rows = L[:, i0] * (1 - t)[None, :, None] + L[:, i1] * t[None, :, None]
    return rows[i0] * (1 - t)[:, None, None] + rows[i1] * t[:, None, None]


def downscale_loss(H, F, factors):
    # Per face, the mean squared colour error of an area-average downscale by f
    # then a bilinear upscale: what a texture f times coarser cannot show. The
    # average skips padding, so one chart's colour does not bleed into another's.
    h, w = F.shape
    M = (F >= 0).astype(np.float32)
    n_faces = F.max() + 1
    inside = F >= 0
    count = np.bincount(F[inside], minlength=n_faces)
    out = []
    for f in factors:
        n = h // f
        S = (H * M[..., None]).reshape(n, f, n, f, 3).sum((1, 3))
        C = M.reshape(n, f, n, f).sum((1, 3))
        V = (C > 0).astype(np.float32)
        L = S / np.maximum(C, 1e-9)[..., None]
        num = bilinear_up(L * V[..., None], f, h)
        den = bilinear_up(V[..., None], f, h)
        U = num / np.maximum(den, 1e-9)
        e = ((H - U) ** 2).sum(-1)
        out.append(np.bincount(F[inside], weights=e[inside], minlength=n_faces) / np.maximum(count, 1))
    return np.stack(out, 1), count


# --- allocation ---

def adjacency(tri):
    edges = {}
    for f, t in enumerate(tri):
        for k in range(3):
            e = tuple(sorted((t[k], t[(k + 1) % 3])))
            edges.setdefault(e, []).append(f)
    pairs = [fs for fs in edges.values() if len(fs) == 2]
    nb = [[] for _ in range(len(tri))]
    for a, b in pairs:
        nb[a].append(b)
        nb[b].append(a)
    return nb


def distinctness(E1, area, centres, size, radius):
    # How far a face's fine detail stands out from its neighbourhood's: an eye in
    # a plain face scores high, one patch of an even coat of feathers about 1.
    kd = KDTree(len(centres))
    for i, c in enumerate(centres):
        kd.insert(c, i)
    kd.balance()
    eps = 0.05 * np.average(E1, weights=area)
    sal = np.empty(len(E1))
    for f, c in enumerate(centres):
        idx = [i for _, i, _ in kd.find_range(c, radius * size)]
        sal[f] = (E1[f] + eps) / (np.average(E1[idx], weights=area[idx]) + eps)
    return np.clip(sal, 0.25, 4.0)


def even_charts(obj, px, padding, split):
    # Even-density charts in texels, the faces where split is True charted apart
    # (a rig's head, as the shipped layout does) so a chart never spans both.
    co = A.verts(obj)
    tri = tri_verts(obj).astype(np.uint32)
    atlas = R.xatlas.Atlas()
    groups = [np.flatnonzero(split == g) for g in (False, True) if (split == g).any()]
    for faces in groups:
        used, local = np.unique(tri[faces], return_inverse=True)
        atlas.add_mesh(co[used], local.reshape(-1, 3).astype(np.uint32))
    atlas.generate(R.xatlas.ChartOptions(), pack_options(px, padding))
    ix, uvs, offset = np.empty_like(tri), [], 0
    for m, faces in enumerate(groups):
        vmap, ixm, uvm = atlas[m]
        used = np.unique(tri[faces])
        if not np.array_equal(used[vmap[ixm]], tri[faces]):
            raise RuntimeError('xatlas reordered faces or corners')
        ix[faces] = ixm + offset
        uvs.append(uvm)
        offset += len(uvm)
    uv = np.concatenate(uvs) * np.array([atlas.width, atlas.height], np.float32)
    parent = np.arange(len(uv))

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for t in ix:
        for v in t[1:]:
            parent[root(v)] = root(t[0])
    _, vc = np.unique([root(v) for v in range(len(uv))], return_inverse=True)
    return uv, ix, vc[ix[:, 0]], vc


def chart_costs(uv, ix, fc, n):
    # UV area and boundary length per chart, in texels of the even layout.
    p, q, r = (uv[ix[:, k]] for k in range(3))
    d1, d2 = q - p, r - p
    uva = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / 2
    count = {}
    for t in ix:
        for k in range(3):
            e = tuple(sorted((int(t[k]), int(t[(k + 1) % 3]))))
            count[e] = count.get(e, 0) + 1
    edges = np.array([e for e, c in count.items() if c == 1])
    vchart = np.empty(len(uv), np.int64)
    vchart[ix] = fc[:, None]
    blen = np.linalg.norm(uv[edges[:, 0]] - uv[edges[:, 1]], axis=1)
    return np.bincount(fc, uva, n), np.bincount(vchart[edges[:, 0]], blen, n)


def allocate(E, measured, area, weight, fc, uv_area, perimeter, padding, floor=None):
    # One density s per chart, minimising sum(area * weight * loss(s)) with the
    # texture spent held at the even layout's. A chart spends area * s^2 plus its
    # padding band, perimeter * padding * s: the band does not shrink with the
    # chart, so making a small chart coarser frees less than its area suggests.
    n = len(uv_area)
    grid = np.linspace(-1.0, 2.0, 49)
    loss = np.stack([np.interp(grid, measured, row) for row in E]) * (area * weight)[:, None]
    chart_loss = np.zeros((n, len(grid)))
    np.add.at(chart_loss, fc, loss)
    if floor is not None:
        chart_loss[floor[:, None] & (grid < 0)[None, :]] = np.inf
    s = 2.0 ** grid
    tex = uv_area[:, None] * s[None, :] ** 2 + (perimeter * padding)[:, None] * s[None, :]
    budget = (uv_area + perimeter * padding).sum()
    lo, hi = -12.0, 12.0
    for _ in range(60):
        lam = 10 ** ((lo + hi) / 2)
        pick = np.argmin(chart_loss + lam * tex, 1)
        used = tex[np.arange(n), pick].sum()
        lo, hi = ((lo + hi) / 2, hi) if used > budget else (lo, (lo + hi) / 2)
    return s[pick]


def repack(obj, uv, ix, vc, scale, px, padding):
    # Each even chart scaled about its centre, then packed again as UV charts.
    centre = np.stack([np.bincount(vc, uv[:, k]) / np.bincount(vc) for k in range(2)], 1)
    U = ((uv - centre[vc]) * scale[vc][:, None]).astype(np.float32)
    atlas = R.xatlas.Atlas()
    atlas.add_uv_mesh(U, ix.astype(np.uint32))
    atlas.generate(R.xatlas.ChartOptions(), pack_options(px, padding))
    if atlas.atlas_count != 1:
        raise RuntimeError(f'xatlas split {obj.name} over {atlas.atlas_count} atlases')
    vmap, ix2, uv2 = atlas[0]
    if not np.array_equal(vmap[ix2], ix):
        raise RuntimeError('xatlas reordered faces or corners')
    me = obj.data
    starts = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('loop_start', starts)
    loop_uv = np.empty((len(me.loops), 2), np.float32)
    loop_uv[starts[:, None] + np.arange(3)] = uv2[ix2]
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', loop_uv.ravel())
    return atlas.chart_count


def pack_options(px, padding):
    pack = R.xatlas.PackOptions()
    pack.resolution = px
    pack.padding = padding
    pack.bruteForce = True
    return pack


# --- scoring ---

def sample_points(obj, n, rng):
    co = A.verts(obj).astype(np.float64)
    tri = tri_verts(obj)
    area = A.face_areas(obj).astype(np.float64)
    face = rng.choice(len(tri), n, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(n)), rng.random(n)
    bary = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    return face, bary, np.einsum('nk,nkd->nd', bary, co[tri[face]])


def bary_of(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
    d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
    den = np.where(np.abs(d00 * d11 - d01 * d01) < 1e-30, 1e-30, d00 * d11 - d01 * d01)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)


def sample_image(I, uv):
    h, w, _ = I.shape
    x, y = uv[:, 0] * w - 0.5, uv[:, 1] * h - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    tx, ty = (x - x0)[:, None], (y - y0)[:, None]
    g = lambda yy, xx: I[np.clip(yy, 0, h - 1), np.clip(xx, 0, w - 1)]
    return (g(y0, x0) * (1 - tx) + g(y0, x0 + 1) * tx) * (1 - ty) + (g(y0 + 1, x0) * (1 - tx) + g(y0 + 1, x0 + 1) * tx) * ty


def colours_at(obj, pts):
    # Each point's colour in obj's own texture, through the face it lies on.
    bvh = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())
    face = np.array([bvh.find_nearest(Vector(p))[2] for p in pts])
    co = A.verts(obj).astype(np.float64)
    tri = tri_verts(obj)[face]
    bary = bary_of(pts, co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]])
    uv = np.einsum('nk,nkd->nd', bary, A.loop_uvs(obj)[face].astype(np.float64))
    return sample_image(image_array(A.image_of(obj)), uv)


def score(obj, pts, ref_col, region):
    # RMS colour error in 8-bit sRGB steps against the reference bake.
    d = np.sqrt(((colours_at(obj, pts) - ref_col) ** 2).mean(1)) * 255
    rms = lambda s: round(float(np.sqrt((d[s] ** 2).mean())), 2) if s.any() else None
    return {'rms': rms(np.ones(len(d), bool)), 'regionRms': rms(region), 'restRms': rms(~region), 'p95': round(float(np.percentile(d, 95)), 2)}


def density_vs(obj, cls, px, even_density):
    d = A.texel_density(obj, cls, px)
    uv = A.loop_uvs(obj) * px
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    fill = float((np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / 2).sum() / px ** 2)
    rel = lambda v: None if v is None else round(v / even_density, 3)
    return {'region': rel(d['region']), 'rest': rel(d['rest']), 'regionUv': d['regionUv'], 'fill': round(fill, 3)}


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    t0 = time.time()
    rng = np.random.default_rng(11)

    dense = A.import_mesh(a.dense, 'dense')
    current = A.import_mesh(a.current, 'current', merge=True)
    base = plain_smooth(A.import_mesh(os.path.join(a.pilot, 'mesh.glb'), 'base', merge=True))
    size = float((A.verts(dense).max(0) - A.verts(dense).min(0)).max())
    m = {'tris': len(base.data.polygons), 'size': size}

    # The region the shipped layout weights (head, or the detail share for props), kept as a yardstick.
    if a.rig:
        rig_pts, headw, _ = A.rig_fields(a.rig, a.head_bone, 1.0, 4.0)
        rig_pts, _ = A.align(rig_pts, current, a.rig_yaw)
        rig_kd = A.kd_of(rig_pts)
    head = bool(a.rig) and bool((headw > 0.5).any())
    if head:
        classes = lambda obj: A.classify_by_head(obj, rig_kd, headw)
    else:
        current_bvh = BVHTree.FromObject(current, bpy.context.evaluated_depsgraph_get())
        scores = A.detail_scores(current)
        classes = lambda obj: A.classify_by_detail(obj, current_bvh, scores, a.detail_area)
    m['region'] = 'head' if head else 'detail'

    # Reference: the same mesh, laid out evenly and baked 8x finer than it ships.
    t = time.time()
    ref = R.copy_of(base, 'ref')
    R.unwrap(ref, a.ref_tex, a.padding * a.ref_tex // a.tex)
    R.bake_tier(dense, ref, a.ref_tex, None, None, None)
    H = image_array(A.image_of(ref)).astype(np.float32)
    uvr = A.loop_uvs(ref) * a.ref_tex
    F = face_ids(uvr, a.ref_tex, a.ref_tex)
    log('reference', seconds=round(time.time() - t, 1))

    # Loss at 0.5x, 1x, 2x and 4x the even density the asset ships at; the reference itself loses nothing.
    ratio = a.ref_tex // a.ship_tex
    if ratio < 8 or ratio & (ratio - 1):
        raise RuntimeError(f'--ref-tex must be a power-of-two multiple of --ship-tex, at least 8x: {a.ref_tex} / {a.ship_tex}')
    measured = np.array([-1.0, 0.0, 1.0, 2.0, math.log2(ratio)])
    factors = [2 * ratio, ratio, ratio // 2, ratio // 4]
    t = time.time()
    loss, count = downscale_loss(H, F, factors)
    E = np.concatenate([loss, np.zeros((len(loss), 1))], 1)
    area = A.face_areas(ref).astype(np.float64)
    if (count == 0).any():
        # A face too small to own a texel centre at the reference takes its neighbours' loss.
        nb0 = adjacency(tri_verts(ref))
        for f in np.flatnonzero(count == 0):
            got = [g for g in nb0[f] if count[g] > 0]
            E[f] = E[got].mean(0) if got else 0
    log('loss', seconds=round(time.time() - t, 1), emptyFaces=int((count == 0).sum()))

    sal = distinctness(E[:, 1], area, A.face_centres(ref), size, a.surround)
    uv, ix, fc, vc = even_charts(base, a.tex, a.padding, classes(base) if head else np.zeros(len(area), bool))
    uv_area, perimeter = chart_costs(uv, ix, fc, fc.max() + 1)
    # 'packed' is the control: the even charts repacked at scale 1, so packing
    # gains are not credited to the weighting. 'face' is error weighting that
    # counts a rig's head 4x and never draws it coarser than even: colour error
    # does not know a face is looked at more.
    weights = {'packed': None, 'error': np.ones(len(area)), 'distinct': sal}
    if head:
        weights['face'] = 1 + 3 * classes(ref)
    # The adaptive build's own layouts, baked again here: bake rays start along
    # the normals, so at folds two bakes of one layout can pick different dense
    # surfaces, and only bakes made alike compare on their layouts alone.
    bake = argparse.Namespace(tex=a.tex, cage=None, ray=None, ray_far=None, ship_tex=a.ship_tex, out=a.out)
    for name, src in (('shipped', 'both.glb'), ('even', 'mesh.glb')):
        obj = plain_smooth(A.import_mesh(os.path.join(a.pilot, src), name, merge=True))
        A.bake_variant(dense, obj, bake, name, a.normals)
    m['variants'] = {}
    for name, weight in weights.items():
        t = time.time()
        floor = np.bincount(fc, classes(ref), len(uv_area)) > 0 if name == 'face' else None
        scale = np.ones(len(uv_area)) if weight is None else allocate(E, measured, area, weight, fc, uv_area, perimeter, a.padding, floor)
        obj = R.copy_of(base, name)
        charts = repack(obj, uv, ix, vc, scale, a.tex, a.padding)
        A.bake_variant(dense, obj, bake, name, a.normals)
        sf = scale[fc]
        spread = {'coarser': round(float(area[sf < 0.84].sum() / area.sum()), 3), 'finer': round(float(area[sf > 1.19].sum() / area.sum()), 3),
                  'max': round(float(scale.max()), 2), 'min': round(float(scale.min()), 2)}
        m['variants'][name] = {'charts': charts, 'scale': spread}
        log('variant', name=name, seconds=round(time.time() - t, 1), charts=charts, **spread)

    # Score every layout, read back from its GLB as it ships (WebP included).
    t = time.time()
    _, _, pts = sample_points(ref, a.points, rng)
    ref_col = colours_at(ref, pts)
    objs = {k: A.import_mesh(os.path.join(a.out, f'{k}.glb'), f'score-{k}') for k in ('shipped', 'even', *weights)}
    even_d = A.texel_density(objs['even'], np.ones(len(objs['even'].data.polygons), bool), a.ship_tex)['region']
    region_pts = classes_at_points(ref, classes(ref), pts)
    m['evenDensity'] = even_d
    m['layouts'] = {k: {**score(o, pts, ref_col, region_pts), **density_vs(o, classes(o), a.ship_tex, even_d)} for k, o in objs.items()}
    for k in weights:
        m['layouts'][k].update(m['variants'][k])
    m['regionArea'] = round(float(area[classes(ref)].sum() / area.sum()), 3)
    log('scores', seconds=round(time.time() - t, 1), **{k: v['rms'] for k, v in m['layouts'].items()})
    m['seconds'] = round(time.time() - t0, 1)
    json.dump(m, open(os.path.join(a.out, 'metrics.json'), 'w'), indent=1)
    log('done', seconds=m['seconds'])


def classes_at_points(obj, cls, pts):
    bvh = BVHTree.FromObject(obj, bpy.context.evaluated_depsgraph_get())
    return cls[np.array([bvh.find_nearest(Vector(p))[2] for p in pts])]


if __name__ == '__main__':
    main()
    sys.stdout.flush()
    os._exit(0)
