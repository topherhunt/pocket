# Repairs to a building's generated mesh before its adaptive build, from its concept manifest entry, in game metres (still.py game_frame):
#   patches: [{cut: box}]                     removes what the generator drew there
#            [{from: box, to: box, turn?: 180, facing?: '+x', eaves?: true}]  copies that part of the house, or only its faces that look that way,
#                                              texture and all, over a hole or onto a bare wall; `eaves` pulls
#                                              what would rise past the roof down to just inside it
#   panes: [{at: [x, y, z], to: [x, y, z], r: [across, up]}]   a window whose thin glass and bars the collapse would shred: what fills its hole goes,
#                                              and a solid plug wearing a drawn pane takes its place; `at` is the middle of the rim's ridge, `to` faces out
#   openings: [{at, to, r, deep, perch?, curtain?}]     a doorway or other way in, measured as a pane is: a plug across it makes the seal fill the house solid, so what the generator
#                                              modelled inside goes, and no built face stays on the plug; insides.mjs then hangs a dark box `deep` metres deep behind the hole.
#                                              A red curtain in the hole is built apart, as its own closed cloth (curtain()), `curtain` metres deep if not CURTAIN's; the rest of what hangs there goes, unless
#                                              the opening is a `perch`, whose beam stays
#   skirt: {depth, like: [x, y, z]}           carries the footprint's edge down and out below the ground, in the colour at `like`
# Every box reads the mesh as generated, so patches do not depend on their order.
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import warp_texels as W

A, E, R = W.A, W.E, W.R

CELL = 0.05                                # the footprint's grid, metres
SKIRT = [(0, 0), (0.35, 0.25), (1.1, 1)]   # the skirt's rings: metres out from the edge, share of its depth down
EAVES = 0.12                               # metres below the roof's outer surface that an `eaves` copy stops
LAP = 0.04                                 # metres the skirt starts above the ground, inside the bank's thin edge
BAY = 1.8                                  # a dip in the edge up to twice this wide, such as at a door, is bridged, so the rings never cross

PANE = {'sunk': 0.1, 'deep': 0.35, 'lap': 1.2, 'px': 96}   # a pane's face behind the rim's ridge and its thickness, metres; its size against the hole's; its picture
PLUG = {'sunk': 0.12, 'deep': 0.3, 'rim': 0.12, 'back': 0.6}   # an opening's plug: its face behind the rim's front, its thickness, and how far it runs into the rim, metres; its back's size against its face's
CURTAIN = {'share': 1.12, 'back': 0.9, 'fore': 0.1, 'least': 0.1}   # where a door's curtain hangs: within this share of its ellipse, from behind its plane to before it, metres; a loose piece's least share of the cloth
GLASS, BAR = ((0.80, 0.45, 0.13), (0.96, 0.70, 0.26)), (0.27, 0.27, 0.28)   # the glass at its top and foot, and its cross, sRGB


def in_box(g, b):
    return np.all([(g[:, k] >= b[a][0]) & (g[:, k] <= b[a][1]) for k, a in enumerate('xyz')], 0)


def keep_faces(obj, keep):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~keep)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()


def join(dense, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [dense, *parts]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = dense
    bpy.ops.object.join()


def copied(dense, centres, p, to_dense, to_game):
    src, dst = (np.array([p[k][a] for a in 'xyz'], float) for k in ('from', 'to'))
    if p.get('turn', 0) not in (0, 180):
        raise RuntimeError(f"a patch turns by 0 or 180, not {p['turn']}")
    faces = in_box(centres, p['from'])
    if 'facing' in p:
        k, sign = 'xyz'.index(p['facing'][1]), 1 if p['facing'][0] == '+' else -1
        way = to_dense(np.eye(3)[k] * sign) - to_dense(np.zeros(3))
        normals = np.empty(len(dense.data.polygons) * 3, np.float32)
        dense.data.polygons.foreach_get('normal', normals)
        faces &= normals.reshape(-1, 3) @ (way / np.linalg.norm(way)) > 0.5
    if not faces.any():
        raise RuntimeError(f"no face lies in the patch box {p['from']}")
    obj = R.copy_of(dense, 'patch')
    keep_faces(obj, faces)
    t = (to_game(A.verts(obj)) - src[:, 0]) / (src[:, 1] - src[:, 0])
    if p.get('turn'):
        t[:, [0, 2]] = 1 - t[:, [0, 2]]
    g = dst[:, 0] + t * (dst[:, 1] - dst[:, 0])
    if p.get('eaves'):
        bvh = BVHTree.FromObject(dense, bpy.context.evaluated_depsgraph_get())
        sky = Vector(to_dense(np.array([0.0, 100, 0])))
        for v in g:
            top = bvh.ray_cast(Vector((*to_dense(v)[:2], sky.z)), Vector((0, 0, -1)))[0]
            if top is None:
                raise RuntimeError(f'no roof over {v.round(2).tolist()}')
            v[1] = min(v[1], to_game(np.array(top))[1] - EAVES)
    obj.data.vertices.foreach_set('co', to_dense(g).astype(np.float32).ravel())
    obj.data.update()
    return obj


def spread(mask, cells):
    out = mask.copy()
    for i in range(-cells, cells + 1):
        for j in range(-cells, cells + 1):
            if i * i + j * j <= cells * cells:
                out |= np.roll(mask, (i, j), (0, 1))
    return out


def smoothed(q, times):
    for _ in range(times):
        q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4
    return q


def footprint(g):
    # The outline of what stands within 0.3 m of the ground, its bays bridged, counterclockwise in x and -z, a point every CELL.
    g = g[g[:, 1] < 0.3]
    p = np.stack([g[:, 0], -g[:, 2]], 1)
    bay = round(BAY / CELL)
    lo = p.min(0) - (bay + 3) * CELL
    ij = np.floor((p - lo) / CELL).astype(int)
    solid = np.zeros(ij.max(0) + bay + 4, bool)
    solid[ij[:, 0], ij[:, 1]] = True
    solid = ~spread(~spread(solid, bay), bay)
    free = np.zeros((*solid.shape, 3), bool)
    free[:, :, 1] = ~solid
    solid = ~R.flood_outside(free)[:, :, 1]
    nxt = {}
    for i, j in np.argwhere(solid):
        for (di, dj), a, b in (((0, -1), (i, j), (i + 1, j)), ((1, 0), (i + 1, j), (i + 1, j + 1)), ((0, 1), (i + 1, j + 1), (i, j + 1)), ((-1, 0), (i, j + 1), (i, j))):
            if not solid[i + di, j + dj]:
                nxt.setdefault(a, []).append(b)
    loops = []
    while nxt:
        start = at = next(iter(nxt))
        loop = []
        while True:
            loop.append(at)
            to = nxt[at].pop()
            if not nxt[at]:
                del nxt[at]
            at = to
            if at == start:
                break
        loops.append(loop)
    return smoothed(np.array(max(loops, key=len), float) * CELL + lo, 20)


def skirted(dense, skirt, to_dense, to_game):
    s = float(np.linalg.norm(to_dense(np.array([1.0, 0, 0])) - to_dense(np.zeros(3))))
    edge = footprint(to_game(R.surface_samples(dense.data, CELL * s / 2)))
    along = np.roll(edge, -3, 0) - np.roll(edge, 3, 0)
    out = smoothed(np.stack([along[:, 1], -along[:, 0]], 1) / np.linalg.norm(along, axis=1, keepdims=True), 200)
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    step = lambda q: np.roll(q, -1, 0) - q
    if (step(edge) * step(edge + out * SKIRT[-1][0])).sum(1).min() <= 0:
        raise RuntimeError("the skirt's rings cross, which folds it")
    rings = []
    for far, down in SKIRT:
        q = edge + out * far
        rings.append(np.stack([q[:, 0], np.full(len(q), LAP - down * (LAP + skirt['depth'])), -q[:, 1]], 1))
    n, k = len(edge), len(SKIRT)
    quads = [(r * n + i, (r + 1) * n + i, (r + 1) * n + (i + 1) % n, r * n + (i + 1) % n) for r in range(k - 1) for i in range(n)]
    me = bpy.data.meshes.new('skirt')
    me.from_pydata(to_dense(np.concatenate(rings)).tolist(), [], [list(range(n)), *quads, [(k - 1) * n + i for i in reversed(range(n))]])   # closed top and bottom, or the seal's own floor folds onto the rim
    # One texel of the mesh's own map colours it all.
    like = Vector(to_dense(np.array(skirt['like'], float)))
    _, _, face, _ = BVHTree.FromObject(dense, bpy.context.evaluated_depsgraph_get()).find_nearest(like)
    poly = dense.data.polygons[face]
    uv = np.mean([dense.data.uv_layers.active.data[i].uv[:] for i in poly.loop_indices], 0)
    me.uv_layers.new(name=dense.data.uv_layers.active.name).data.foreach_set('uv', np.tile(uv, len(me.loops)).astype(np.float32))
    me.materials.append(dense.material_slots[poly.material_index].material)
    obj = bpy.data.objects.new('skirt', me)
    bpy.context.collection.objects.link(obj)
    R.triangulate(obj)
    return obj


def settled(base, dense, to_game):
    # The sealed skirt, evened out and laid on the surface. The seal's snap leaves about 1% of so smooth a slope a cell off, and the
    # collapse keeps each one as a dark sliver.
    co = A.verts(base)
    below = np.flatnonzero(to_game(co)[:, 1] < 0)
    ends = np.empty(len(base.data.edges) * 2, np.int32)
    base.data.edges.foreach_get('vertices', ends)
    a, b = ends.reshape(-1, 2).T
    to, by = np.r_[a, b], np.r_[b, a]
    count = np.bincount(to, minlength=len(co))[:, None]
    bvh = BVHTree.FromObject(dense, bpy.context.evaluated_depsgraph_get())
    for _ in range(3):
        for _ in range(5):
            mean = np.stack([np.bincount(to, co[by, k], len(co)) for k in range(3)], 1) / count
            co[below] = mean[below]
        for i in below:
            co[i] = bvh.find_nearest(Vector(co[i]))[0]
    base.data.vertices.foreach_set('co', co.astype(np.float32).ravel())
    base.data.update()


def pane_material():
    # The hole's edge falls at 1 / lap of the way to the picture's, so the cross meets the rim.
    n = PANE['px']
    v, u = np.meshgrid((np.arange(n) + 0.5) / n * 2 - 1, (np.arange(n) + 0.5) / n * 2 - 1, indexing='ij')
    rgb = np.array(GLASS[1]) + (np.array(GLASS[0]) - GLASS[1]) * np.clip(v[..., None] / 2 + 0.5, 0, 1)
    rgb[(np.abs(u) < 0.09) | (np.abs(v) < 0.09)] = BAR
    image = bpy.data.images.new('pane', n, n)
    image.pixels.foreach_set(np.dstack([rgb, np.ones((n, n))]).astype(np.float32).ravel())
    image.pack()
    mat = bpy.data.materials.new('pane')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    mat.node_tree.links.new(node.outputs['Color'], R.principled(mat).inputs['Base Color'])
    return mat


def pane_frame(p):
    to = np.array(p['to'], float) / np.linalg.norm(p['to'])
    across = np.cross([0, 1, 0], to)
    across /= np.linalg.norm(across)
    return np.array(p['at'], float), across, np.cross(to, across), to


def plug(dense, p, r, sunk, deep, mat, to_dense, back=1, lie=None):
    # A closed elliptical plug of radii `r`, both faces and its wall wearing `mat`; `lie`: metres its edge stands proud of the ridge's plane, by angle.
    at, across, up, to = pane_frame(p)
    n, rings = 32, (0.5, 1)
    turn = np.arange(n) / n * 2 * np.pi
    flat = np.concatenate([[[0, 0]], *[np.stack([np.cos(turn), np.sin(turn)], 1) * k for k in rings]])
    m = len(flat)
    out = at + flat[:, :1] * r[0] * across + flat[:, 1:] * r[1] * up
    if lie is not None:
        out = out + to * np.concatenate([[lie.mean()], *[lie.mean() + (lie - lie.mean()) * k for k in rings]])[:, None]
    verts = np.concatenate([out - to * sunk, at + (out - at) * back - to * (sunk + deep)])
    ring = lambda k, i: 1 + k * n + i % n
    front = [(0, ring(0, i), ring(0, i + 1)) for i in range(n)] + [(ring(0, i), ring(1, i), ring(1, i + 1), ring(0, i + 1)) for i in range(n)]
    wall = [(ring(1, i), m + ring(1, i), m + ring(1, i + 1), ring(1, i + 1)) for i in range(n)]
    faces = front + [tuple(m + v for v in reversed(f)) for f in front] + wall
    me = bpy.data.meshes.new('plug')
    me.from_pydata(to_dense(verts).tolist(), [], faces)
    uv = np.tile(flat / 2 + 0.5, (2, 1))
    loops = np.concatenate([np.array(f) for f in faces])
    me.uv_layers.new(name=dense.data.uv_layers.active.name).data.foreach_set('uv', uv[loops].astype(np.float32).ravel())
    me.materials.append(mat)
    obj = bpy.data.objects.new('plug', me)
    bpy.context.collection.objects.link(obj)
    R.triangulate(obj)
    return obj


def in_hole(g, p, share=1, back=0.7):
    at, across, up, to = pane_frame(p)
    d = g - at
    return (np.hypot(d @ across / p['r'][0], d @ up / p['r'][1]) < share) & (d @ to < 0.1) & (d @ to > -back)


def curtain(dense, openings, to_dense, to_game):
    # Takes the curtains in the doorways out of `dense` and returns them as one object, or None. A curtain is the red cloth near a doorway's plane.
    co, tri = to_game(A.verts(dense)), A.tris_of(dense)
    pix = E.image_array(A.image_of(dense))
    h, w = pix.shape[:2]
    uv = A.loop_uvs(dense).reshape(-1, 2) % 1
    c = pix[np.minimum((uv[:, 1] * h).astype(int), h - 1), np.minimum((uv[:, 0] * w).astype(int), w - 1), :3].reshape(-1, 3, 3).mean(1)
    red = (c[:, 0] > 1.75 * c[:, 1]) & (c[:, 0] > 1.75 * c[:, 2])
    near = np.zeros(len(tri), bool)
    for p in openings:
        if not p.get('perch'):
            at, across, up, to = pane_frame(p)
            d = co[tri].mean(1) - at
            near |= (np.hypot(d @ across / p['r'][0], d @ up / p['r'][1]) < CURTAIN['share']) & (d @ to < CURTAIN['fore']) & (d @ to > -p.get('curtain', CURTAIN['back']))
    # Speckle in the paint: a face goes with most of its neighbourhood.
    share = red.astype(float)
    for _ in range(4):
        at_vert = np.bincount(tri.ravel(), np.repeat(share, 3), len(co)) / np.maximum(np.bincount(tri.ravel(), minlength=len(co)), 1)
        share = at_vert[tri].mean(1)
    cloth = near & (share > 0.5)
    if not cloth.any():
        return None
    out = R.copy_of(dense, 'curtain')
    keep_faces(out, cloth)
    R.drop_small_parts(out, CURTAIN['least'])
    keep_faces(dense, ~cloth)
    return out


def dark_material():
    mat = bpy.data.materials.new('opening')
    mat.use_nodes = True
    R.principled(mat).inputs['Base Color'].default_value = (0.03, 0.025, 0.02, 1)
    return mat


def rim_lie(bvh, p, to_dense):
    # How far the front of an opening's rim stands proud of the ridge's plane, at the plug's 32 angles: a rim bends round the wall it is set in.
    at, across, up, to = pane_frame(p)
    turn = np.arange(32) / 32 * 2 * np.pi
    r = np.array(p['r']) + PLUG['rim'] / 2
    start = at + np.cos(turn)[:, None] * r[0] * across + np.sin(turn)[:, None] * r[1] * up + to * 0.5
    way = Vector(to_dense(-to) - to_dense(np.zeros(3)))
    lie = []
    for q in to_dense(start):
        far = bvh.ray_cast(Vector(q), way)[3]
        lie.append(np.nan if far is None else np.clip(0.5 - far / way.length, -0.5, 0.05))
    lie = np.array(lie)
    if np.isnan(lie).any():
        raise RuntimeError(f"no rim round the opening at {p['at']}")
    return smoothed(np.median([np.roll(lie, k) for k in range(-2, 3)], 0), 4)


def plug_finder(dense):
    # Finds the faces of a built mesh that lie on an opening's plug: those the plug is the nearest part of `dense` to.
    bvh = BVHTree.FromObject(dense, bpy.context.evaluated_depsgraph_get())
    slot = [s.material.name for s in dense.material_slots].index('opening')
    ours = np.empty(len(dense.data.polygons), np.int32)
    dense.data.polygons.foreach_get('material_index', ours)
    return lambda obj: np.array([ours[bvh.find_nearest(Vector(c))[2]] == slot for c in A.face_centres(obj)])


def apply(dense, patches, skirt, panes, openings, to_dense, to_game):
    centres = to_game(A.face_centres(dense))
    parts = [copied(dense, centres, p, to_dense, to_game) for p in patches if 'from' in p]
    if skirt:
        parts.append(skirted(dense, skirt, to_dense, to_game))
    if panes:
        mat = pane_material()
        parts += [plug(dense, p, np.array(p['r']) * PANE['lap'], PANE['sunk'], PANE['deep'], mat, to_dense) for p in panes]
    if openings:
        dark = dark_material()
        bvh = BVHTree.FromObject(dense, bpy.context.evaluated_depsgraph_get())
        parts += [plug(dense, p, np.array(p['r']) + PLUG['rim'], PLUG['sunk'], PLUG['deep'], dark, to_dense, PLUG['back'], rim_lie(bvh, p, to_dense)) for p in openings]
    gone = np.any([in_box(centres, p['cut']) for p in patches if 'cut' in p] + [in_hole(centres, p) for p in panes] + [in_hole(centres, p, 0.94, p['deep']) for p in openings if not p.get('perch')] or [np.zeros(len(centres), bool)], 0)
    if gone.any():
        keep_faces(dense, ~gone)
    if parts:
        join(dense, parts)
