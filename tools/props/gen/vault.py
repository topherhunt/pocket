# The Vault's source mesh, from Trellis's (design/pocket/architecture/old-ones.md "The Vault"): the body stretched back behind the door, the
# doorway Trellis drew on the back walled up, and the runes and cracks painted violet. Then build it: node tools/mesh/adaptive/build.mjs vault-gem-door
#
#   blender --background --factory-startup --python-exit-code 1 --python tools/props/gen/vault.py
#
# Reads work/vault-gem-door/meshes/0.glb and writes 1.glb. Metres, in still.py's game_frame: x right, y up, z to the front.
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..'))
sys.path.insert(0, os.path.join(ROOT, 'tools/mesh/adaptive'))
import still as S  # noqa: E402

A, E, R = S.A, S.E, S.R
MESHES = os.path.join(ROOT, 'tools/props/gen/work/vault-gem-door/meshes')
HEIGHT = 90
DEPTH = 62               # its width is 56
DOOR_Z = 10              # the doorway lies wholly in front of this, so only what is behind it stretches
BACK_DOOR = (12, 18)     # half its width and its height, with a margin
GROOVE = 1.5             # half the widest groove in Trellis's carving, and the grid it is filled on
CELL = 0.3
FEATHER = 1.2            # the soft edge of a patch of cloned stone

# Each side by the way it faces. A place on one is metres toward the viewer's right and up, from the middle of the foot.
SIDES = {'front': (0, 0, 1), 'back': (0, 0, -1), 'right': (1, 0, 0), 'left': (-1, 0, 0), 'roof': (0.75, 0.66, 0),
         'front right': (0.4, 0, 0.917), 'front left': (-0.4, 0, 0.917), 'back right': (0.4, 0, -0.917)}
# Trellis's own marks, filled in and covered with stone from beside them (one by a corner is seen from the corner, so that no wall lies
# hidden behind it): the side, the mark's middle and half size, and which way the stone comes from.
ERASE = [
    ('front', (1.8, 62.7), (6.5, 8), (0, -17)), ('front', (0.2, 31), (7, 7.5), (0, 16)), ('front left', (-10.3, 49), (7, 7), (0, -13)),
    ('front right', (13.3, 44), (5, 11), (-12, 0)), ('front right', (17, 25.5), (4, 5), (-12, 0)),
    ('back', (0, 7), BACK_DOOR, (0, 20)), ('back right', (-12.9, 50.5), (2.5, 5), (7, 0)),
    ('left', (-2.8, 46), (8, 11), (0, 21)), ('right', (0, 71), (8, 7), (0, -20)),
]

VIOLET, PALE = np.array([0.27, 0.07, 0.50]), np.array([0.43, 0.24, 0.62])
STROKE = 0.9             # half a rune stroke's width; the finished map has about 0.3 m to a texel
CHIP = 1.3               # the size of the flakes a carved edge breaks along


def spiral(turns, w, h):
    # A square spiral inward from the lower left, its lines evenly spaced.
    x0, x1, y0, y1, step = -w / 2, w / 2, -h / 2, h / 2, min(w, h) / (2 * turns + 0.6)
    pts = [(x1, y0)]
    for _ in range(turns):
        pts += [(x0, y0), (x0, y1), (x1, y1), (x1, y0 + step)]
        x0, x1, y0, y1 = x0 + step, x1 - step, y0 + step, y1 - step
    return [pts[:-1] + [(pts[-1][0], pts[-1][1])]]


def ring(*pts):
    return [*pts, pts[0]]


RUNES = {
    'diamond': [ring((0, 8), (5.5, 0), (0, -8), (-5.5, 0)), ring((0, 3.4), (2.3, 0), (0, -3.4), (-2.3, 0))],
    'spiral': spiral(2, 13, 13),
    'chevrons': [[(-4.5, y), (0, y + 4.5), (4.5, y)] for y in (3, -0.7, -4.4)] + [[(-4.5, -8), (4.5, -8)]],
    'steps': [[(-1, 9), (-1, 4.5), (-5, 4.5), (-5, -8), (-1, -8), (-1, -4), (2, -4), (2, 0), (5, 0), (5, 4)]],
    'hexagon': [ring((0, 9), (5, 5), (5, -5), (0, -9), (-5, -5), (-5, 5)), [(-7.5, 0), (7.5, 0)]],
    'triangles': [ring((0, 8), (7, -6), (-7, -6)), ring((0, 2.2), (2.6, -3), (-2.6, -3))],
    'frame': [ring((-7, 5), (7, 5), (7, -5), (-7, -5)), [(-3.6, -1.6), (-3.6, 1.6), (3.6, 1.6), (3.6, -1.6)]],
}
# In the finished shape: the side, where on it, and the scale.
PLACED = [
    ('diamond', 'front', (2, 61), 1), ('spiral', 'front', (0.5, 31), 1), ('chevrons', 'front', (-17, 48), 0.95), ('steps', 'front', (20.5, 46), 0.85),
    ('frame', 'roof', (18, 47), 1),
    ('hexagon', 'right', (10.5, 51), 0.9), ('spiral', 'right', (30, 31), 1), ('diamond', 'right', (29, 56), 1),
    ('triangles', 'left', (-8, 56), 1.1), ('steps', 'left', (-28, 60), 1), ('diamond', 'left', (-24, 30), 1.1),
    ('hexagon', 'back', (-9, 56), 1.1), ('chevrons', 'back', (10, 40), 1.2),
]
# Paths on a side of the finished shape; the number is the half width at its widest.
CRACKS = [
    ('front', 0.6, [(-7, 80), (-7.5, 70), (-6.8, 60), (-7.5, 51), (-10.5, 44), (-9.5, 38), (-8.5, 33)]),
    ('front', 0.45, [(-10.5, 44), (-15, 37), (-20, 30)]),
    ('front', 0.45, [(-8.5, 33), (-11.5, 26), (-15, 18), (-17, 10)]),
    ('front', 0.4, [(11, 38), (15, 31), (19, 26), (21, 18), (20, 9)]),
    ('right', 0.65, [(2, 34), (7, 27), (12, 22), (14, 13), (12, 4)]),
    ('right', 0.45, [(12, 22), (19, 18), (24, 12)]),
    ('right', 0.45, [(19, 67), (20.5, 60), (19, 52), (22, 45), (19, 38)]),
    ('left', 0.6, [(-16, 76), (-18, 66), (-17, 56), (-20, 47), (-15, 40), (-13, 30), (-16, 22)]),
    ('left', 0.45, [(-15, 40), (-8, 33), (-5, 24), (-7, 14)]),
    ('left', 0.45, [(-34, 48), (-36, 38), (-33, 28), (-35, 16)]),
    ('back', 0.6, [(2, 76), (0, 66), (3, 56), (1, 47), (-3, 40), (-2, 32), (-6, 24)]),
    ('back', 0.45, [(-3, 40), (-10, 34), (-15, 26), (-14, 16)]),
    ('back', 0.45, [(18, 30), (14, 22), (15, 13), (11, 5)]),
]


def frame_of(n):
    # The viewer's right and up on a face looking along n.
    right = np.cross([0, 1, 0], n)
    right /= np.linalg.norm(right)
    return right, np.cross(n, right)


def spread(m, cells, widest):
    # Each cell takes the highest, or the lowest, within `cells` of it.
    out = m.copy()
    for i in range(-cells, cells + 1):
        for j in range(-cells, cells + 1):
            if i * i + j * j <= cells * cells:
                out = widest(out, np.roll(m, (i, j), (0, 1)))
    return out


def fill_carving(g, bvh, look, mid, half):
    # Raises the floor of every groove narrower than 2 * GROOVE in one place on a side to the wall round it.
    right, up = frame_of(look)
    edge = 3 * GROOVE
    u, v = (np.arange(m - h - edge, m + h + edge, CELL) for m, h in zip(mid, half))
    deep = -1e3
    high = np.full((len(u), len(v)), deep)
    for i, a in enumerate(u):
        for j, b in enumerate(v):
            hit = bvh.ray_cast(Vector(right * a + up * b + look * 200), Vector(-look))[0]
            if hit is not None:
                high[i, j] = np.array(hit) @ look
    n = round(GROOVE / CELL)
    closed = spread(spread(high, n, np.maximum), n, np.minimum)
    a, b, h = g @ right, g @ up, g @ look
    inside = (np.abs(a - mid[0]) < half[0]) & (np.abs(b - mid[1]) < half[1])
    level = np.full(len(g), deep)
    level[inside] = closed[np.round((a[inside] - u[0]) / CELL).astype(int), np.round((b[inside] - v[0]) / CELL).astype(int)]
    low = inside & (h < level) & (h > level - 6)
    g[low] += look * (level[low] - h[low])[:, None]


def grown(have, *maps):
    # The texels beside the charts take their neighbours' values, so the filter never reaches unpainted ones.
    for _ in range(3):
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            new = np.roll(have, shift, axis) & ~have
            for m in maps:
                m[new] = np.roll(m, shift, axis)[new]
            have = have | new
    return have


def to_segments(p, a, b):
    # The distance from each point to each segment, and how far along it lies.
    ab = b - a
    t = np.clip(((p[:, None] - a) * ab).sum(-1) / np.maximum((ab * ab).sum(-1), 1e-9), 0, 1)
    return np.linalg.norm(p[:, None] - a - t[..., None] * ab, axis=-1), t


def flakes(p, size, seed):
    # Three random numbers for each point, the same all over one irregular flake of stone about `size` across.
    def noise(cell, k):
        h = (cell * np.array([73856093, 19349663, 83492791])).sum(-1) + seed * 9176 + k * 7919
        h = (h ^ (h >> 13)) * 1274126177 & 0x7fffffff
        return ((h ^ (h >> 16)) & 0xffff) / 65536
    home = np.floor(p / size).astype(np.int64)
    best, pick = np.full(len(p), 1e9), np.zeros((len(p), 3))
    for step in np.ndindex(3, 3, 3):
        cell = home + np.array(step) - 1
        d = np.linalg.norm(p / size - cell - np.stack([noise(cell, k) for k in range(3)], -1), axis=1)
        closer = d < best
        best[closer] = d[closer]
        pick[closer] = np.stack([noise(cell[closer], k) for k in (3, 4, 5)], -1)
    return pick


def hewn(line, rng):
    # The line as a chisel would cut it: in short strokes, none quite true.
    out = []
    for a, b in zip(line, line[1:]):
        n = max(1, round(math.dist(a, b) / 1.7))
        out += [(a[0] + (b[0] - a[0]) * i / n + rng.uniform(-0.36, 0.36), a[1] + (b[1] - a[1]) * i / n + rng.uniform(-0.36, 0.36)) for i in range(n)]
    closed = tuple(line[0]) == tuple(line[-1])
    return np.array([*out, out[0] if closed else line[-1]], float)


def carved(rgb, p, reach, halo):
    # Violet left in a worn cut. `reach` gives how far a point lies outside the cut's clean edge, and the half width there.
    whole, close = rgb, reach(p)[0] < 5
    rgb, p = rgb[close], p[close]

    def edge(q):
        d, half = reach(q)
        chip = flakes(q, CHIP, 1)
        return np.where(chip[:, 1] < 0.07, 1, d - half * (0.4 + 0.85 * chip[:, 0]))
    e, above = edge(p), edge(p + np.array([0, 0.5, 0]))
    cut, cut_above = (np.clip((0.1 - v) / 0.2, 0, 1)[:, None] for v in (e, above))
    e = e[:, None]
    grain = rgb.mean(-1, keepdims=True)
    grain = np.clip(grain / np.median(grain), 0.55, 1.5)
    stone = rgb * (1 - 0.4 * np.exp(-((e - 0.3) / 0.3) ** 2)) * (1 + 0.5 * cut_above * (1 - cut))   # the lower lip catches the light
    stone = stone + (VIOLET * 0.6 - stone) * 0.28 * np.exp(-np.maximum(e, 0) / halo)
    fill = VIOLET + (PALE - VIOLET) * flakes(p, 0.8, 2)[:, :1] ** 2
    fill = fill * grain * (0.8 + 0.4 * flakes(p, 3.5, 3)[:, :1]) * (1 - 0.4 * (1 - cut_above))              # the upper lip shades the cut
    whole = whole.copy()
    whole[close] = stone + (fill - stone) * cut
    return whole


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dense = A.import_mesh(os.path.join(MESHES, '0.glb'), 'vault', merge=True)
    to_dense, to_game = S.game_frame(dense, HEIGHT)
    tris, g0 = A.tris_of(dense), to_game(A.verts(dense))
    bvh0 = BVHTree.FromPolygons(g0.tolist(), tris.tolist())
    image = A.image_of(dense)
    rgb = E.image_array(image).astype(np.float32)
    px = rgb.shape[0]
    uvs = A.loop_uvs(dense)

    # The shape: the back doorway pressed flat into the wall round it, then the stretch.
    g = g0.copy()
    c, n = g0[tris].mean(1), np.cross(g0[tris[:, 1]] - g0[tris[:, 0]], g0[tris[:, 2]] - g0[tris[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    w, h = BACK_DOOR
    wall = (n[:, 2] < -0.9) & (c[:, 2] < -12) & (np.abs(c[:, 0]) < w + 6) & (c[:, 1] < h + 8) & ~((np.abs(c[:, 0]) < w) & (c[:, 1] < h))
    plane = np.linalg.lstsq(np.c_[c[wall][:, :2], np.ones(wall.sum())], c[wall][:, 2], rcond=None)[0]
    door = (g[:, 2] < -8) & (np.abs(g[:, 0]) < w) & (g[:, 1] < h)
    g[door, 2] = np.c_[g[door][:, :2], np.ones(door.sum())] @ plane
    for side, mid, half, _ in ERASE:
        if side != 'back' or mid[0]:
            fill_carving(g, bvh0, np.array(SIDES[side], float), mid, half)
    moved = np.abs(g - g0).max(1)[tris].max(1) > 0.01
    front, back = g[:, 2].max(), g[:, 2].min()
    k = (DEPTH - (front - DOOR_Z)) / (DOOR_Z - back)
    behind = g[:, 2] < DOOR_Z
    g[behind, 2] = DOOR_Z + (g[behind, 2] - DOOR_Z) * k
    bvh = BVHTree.FromPolygons(g.tolist(), tris.tolist())
    n1 = np.cross(g[tris[:, 1]] - g[tris[:, 0]], g[tris[:, 2]] - g[tris[:, 0]])
    n1 /= np.maximum(np.linalg.norm(n1, axis=1, keepdims=True), 1e-12)
    c1 = g[tris].mean(1)

    # Every texel's place on the mesh, before and after.
    faces = E.face_ids(uvs * px, px, px)
    have = faces >= 0
    ty, tx = np.nonzero(have)
    f = faces[have]
    bary = E.bary_of(np.stack([tx + 0.5, ty + 0.5], 1), *(uvs[f] * px).transpose(1, 0, 2))
    was, now, facing = (np.zeros((px, px, 3), np.float32) for _ in range(3))
    was[have] = (g0[tris[f]] * bary[..., None]).sum(1)
    now[have] = (g[tris[f]] * bary[..., None]).sum(1)
    facing[have] = n1[f]
    anyway = np.zeros((px, px), bool)   # a face that was moved has lost its own direction
    anyway[have] = moved[f]
    have = grown(have, was, now, facing, anyway)

    for side, mid, half, away in ERASE:
        source = rgb.copy()   # with the marks above already gone, so that none is copied
        look = np.array(SIDES[side], float)
        right, up = frame_of(look)
        across, high = was @ right - mid[0], was @ up - mid[1]
        inside = np.minimum(half[0] - np.abs(across), half[1] - np.abs(high))
        on = have & (inside > 0) & ((facing @ look > -0.2) | anyway) & (was @ look > 3)
        at = np.argwhere(on)
        q = was[on] + right * away[0] + up * away[1]
        uv = np.empty((len(q), 2))
        for i, p in enumerate(q):
            hit, _, face, _ = bvh0.ray_cast(Vector(p + look * 200), Vector(-look))
            if hit is None:
                hit, _, face, _ = bvh0.find_nearest(Vector(p))
            uv[i] = E.bary_of(np.array(hit)[None], *g0[tris[face]][:, None])[0] @ uvs[face]
        mix = np.clip(inside[on] / FEATHER, 0, 1)[:, None]
        if side == 'back' and mid[0] == 0:
            mix[was[on][:, 1] < FEATHER] = 1
        rgb[at[:, 0], at[:, 1]] += (E.sample_image(source, uv) - rgb[at[:, 0], at[:, 1]]) * mix
        print('vault: stone over', side, mid, len(at), 'texels')

    def on_surface(side, across, high):
        look = np.array(SIDES[side], float)
        look /= np.linalg.norm(look)
        right, up = frame_of(look)
        # The nearest of a few rays: one alone can slip through a slit in the generated shell.
        hits = [bvh.ray_cast(Vector(right * (across + i) + up * (high + j) + look * 200), Vector(-look))[0] for i, j in ((0, 0), (0.4, 0), (-0.4, 0), (0, 0.4), (0, -0.4))]
        hits = [np.array(h) for h in hits if h is not None]
        if not hits:
            raise RuntimeError(f'nothing at {across}, {high} on the {side}')
        return right * across + up * high + look * max(h @ look for h in hits), look

    rng = random.Random(7)
    for side, widest, path in CRACKS:
        pts = [on_surface(side, *path[0])[0]]
        for a, b in zip(path, path[1:]):
            steps = max(2, round(math.dist(a, b) / 1.6))
            for i in range(1, steps + 1):
                t, wander = i / steps, 0.9 if i < steps else 0
                pts.append(on_surface(side, a[0] + (b[0] - a[0]) * t + rng.uniform(-wander, wander), a[1] + (b[1] - a[1]) * t + rng.uniform(-wander, wander) / 2)[0])
        pts = np.array(pts)
        width = np.array([widest * (0.35 + 0.65 * math.sin(math.pi * (i + 0.7) / (len(pts) + 0.4))) * rng.uniform(0.75, 1.15) for i in range(len(pts))])
        near = have & np.all((now > pts.min(0) - 4) & (now < pts.max(0) + 4), -1)

        def reach(q):
            best, half = np.full(len(q), 1e9), np.zeros(len(q))
            for i in range(len(pts) - 1):
                d, t = to_segments(q, pts[i:i + 1], pts[i + 1:i + 2])
                closer = d[:, 0] < best
                best[closer], half[closer] = d[closer, 0], (width[i] + (width[i + 1] - width[i]) * t[:, 0])[closer]
            return best, half
        rgb[near] = carved(rgb[near], now[near].astype(float), reach, 0.7)

    for name, side, (across, high), scale in PLACED:
        mid, look = on_surface(side, across, high)
        around = (np.linalg.norm(c1 - mid, axis=1) < 7 * scale) & (n1 @ look > 0.5)
        area = np.linalg.norm(np.cross(g[tris[around][:, 1]] - g[tris[around][:, 0]], g[tris[around][:, 2]] - g[tris[around][:, 0]]), axis=1)
        out = (n1[around] * area[:, None]).sum(0)
        out /= np.linalg.norm(out)
        right, up = frame_of(out)
        rel = now - mid
        flat = np.stack([rel @ right, rel @ up], -1)
        near = have & (np.abs(flat).max(-1) < 12 * scale) & (np.abs(rel @ out) < 6) & ((facing @ out > 0) | anyway)
        lines = [hewn(line, rng) * scale for line in RUNES[name]]
        a, b = np.concatenate([q[:-1] for q in lines]), np.concatenate([q[1:] for q in lines])

        def reach(q):
            return to_segments(np.stack([(q - mid) @ right, (q - mid) @ up], -1), a, b)[0].min(1), STROKE
        rgb[near] = carved(rgb[near], now[near].astype(float), reach, 1)
        print('vault: rune', name, side, mid.round(1), 'facing', out.round(2))

    dense.data.vertices.foreach_set('co', to_dense(g).astype(np.float32).ravel())
    dense.data.update()
    full = np.ones((px, px, 4), np.float32)
    full[..., :3] = np.clip(rgb, 0, 1)
    image.pixels.foreach_set(full.ravel())
    image.update()
    image.pack()
    R.export(dense, os.path.join(MESHES, '1.glb'), quality=100)
    print('vault: size', np.ptp(g, axis=0).round(1), 'stretched', round(k, 2))


if __name__ == '__main__':
    main()
    sys.stdout.flush()
    os._exit(0)
