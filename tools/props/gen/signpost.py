# Splits the town signpost's dense mesh into a post whole by itself and an arrow board that hangs anywhere on one, as the source meshes of `sign-post` and `sign-board`:
#   blender --background --factory-startup --python-exit-code 1 --python tools/props/gen/signpost.py
# The board's face and the post's back were never hidden, so each is mirrored to make its other side.
import os
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector

WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')
# The board's own frame in the source: a point on its parchment, along it to the arrow's tip, up it, and out of its face.
MID, ALONG, UP, OUT = (0.0555, -0.0339, 0.3028), (0.9777, -0.1047, 0.1820), (-0.1730, 0.0870, 0.9794), (-0.1737, -0.9832, 0.0567)
BACK = -0.018  # the board's middle, behind its parchment
JOIN, GAP = 0.06, 0.004  # the height the post is its own below, and the ring that joins it to the mirrored part
EASE = 0.06  # the height over which the mirrored part takes the width of the post below it


def load():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(WORK, 'town-signpost/meshes/0.glb'))
    ob, = [o for o in bpy.data.objects if o.type == 'MESH']
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = Matrix()
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return ob, bm


def cut(bm, at, normal):
    """Drops what lies on the side of the plane that `normal` points to."""
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=at, plane_no=normal, clear_outer=True, dist=1e-7)


def biggest(bm):
    """Drops all but the largest connected piece."""
    left, best = set(bm.verts), []
    while left:
        piece = [left.pop()]
        for v in piece:
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in left:
                    left.discard(o)
                    piece.append(o)
        if len(piece) > len(best):
            best = piece
    keep = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS')


def mirrored(bm):
    """Adds the mirror image in y of what `bm` has, welded along y = 0."""
    new = bmesh.ops.duplicate(bm, geom=[*bm.verts, *bm.edges, *bm.faces])['geom']
    for v in new:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y = -v.co.y
    bmesh.ops.reverse_faces(bm, faces=[f for f in new if isinstance(f, bmesh.types.BMFace)])
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if abs(v.co.y) < 1e-6], dist=1e-6)


def patched(bm):
    """Closes every hole, each new face in the colour beside it."""
    uv = bm.loops.layers.uv.active
    for f in bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if len(e.link_faces) == 1], sides=0)['faces']:
        own = next(l for l in f.loops[0].vert.link_loops if l.face is not f)[uv].uv.copy()
        for l in f.loops:
            l[uv].uv = own
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])


def save(ob, bm, name):
    open_ = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    P = np.array([v.co for v in bm.verts])
    print(f'{name}: {len(bm.faces)} triangles, {open_} open edges, {P.min(0).round(4)} to {P.max(0).round(4)}')
    bm.to_mesh(ob.data)
    ob.name = ob.data.name = name
    out = os.path.join(WORK, name, 'meshes')
    os.makedirs(out, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, '0.glb'), export_format='GLB', export_image_format='JPEG', export_yup=True)


def board():
    ob, bm = load()
    frame = Matrix((ALONG, [-c for c in OUT], UP)).to_4x4() @ Matrix.Translation(-Vector(MID))
    bmesh.ops.transform(bm, matrix=frame, verts=bm.verts)
    cut(bm, (0, -BACK, 0), (0, 1, 0))
    for up, (a, b) in ((1, (-0.15, -0.035)), (-1, (-0.137, -0.052))):  # the post's stub over the board, and under it, each between two x clear of it
        edge = [max(v.co.z * up for v in bm.verts if abs(v.co.x - x) < 0.003 and v.co.z * up < 0.1) + 0.0015 for x in (a, b)]
        n = Vector((-(edge[1] - edge[0]) / (b - a), 0, 1)).normalized()
        n.z *= up
        stub = [f for f in bm.faces if a < f.calc_center_median().x < b and f.calc_center_median().z * up > 0.05]
        bmesh.ops.bisect_plane(bm, geom=list({*stub, *(e for f in stub for e in f.edges), *(v for f in stub for v in f.verts)}), plane_co=(a, 0, up * edge[0]), plane_no=n, dist=1e-7)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if a < f.calc_center_median().x < b and (f.calc_center_median() - Vector((a, 0, up * edge[0]))).dot(n) > 0], context='FACES')
    biggest(bm)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, BACK, 0))
    mirrored(bm)
    patched(bm)
    save(ob, bm, 'sign-board')


def ring(bm, z):
    """The open edges at height z."""
    return [e for e in bm.edges if len(e.link_faces) == 1 and all(abs(v.co.z - z) < 1e-5 for v in e.verts)]


def post():
    ob, bm = load()
    P = np.array([v.co for v in bm.verts])
    zs = np.arange(-0.25, JOIN, 0.02)
    mids = np.array([(lambda q: (q.min(0) + q.max(0)) / 2)(P[abs(P[:, 2] - z) < 0.004]) for z in zs])
    lean = [np.polyfit(zs, mids[:, k], 1) for k in (0, 1)]
    axis = lambda z: Vector((*(np.polyval(p, z) for p in lean), 0))
    print('post: its middle at height z is', [[round(float(c), 4) for c in p] for p in lean])
    for v in bm.verts:
        v.co -= axis(v.co.z)
    top = bm.copy()
    cut(bm, (0, 0, JOIN), (0, 0, 1))
    cut(top, (0, 0, JOIN + GAP), (0, 0, -1))
    cut(top, (0, 0, 0), (0, -1, 0))
    biggest(top)
    mirrored(top)

    around = np.linspace(-np.pi, np.pi, 181)
    def width(b, z):
        q = np.array([v.co for v in {v for e in ring(b, z) for v in e.verts}])
        a = np.arctan2(q[:, 1], q[:, 0])
        s = np.argsort(a)
        return np.interp(around, a[s], np.hypot(q[:, 0], q[:, 1])[s], period=2 * np.pi)
    ratio = width(bm, JOIN) / width(top, JOIN + GAP)
    for v in top.verts:
        t = min(1, (v.co.z - JOIN - GAP) / EASE)
        if t < 1:
            k = 1 + (np.interp(np.arctan2(v.co.y, v.co.x), around, ratio) - 1) * (1 - t * t * (3 - 2 * t))
            v.co.x *= k
            v.co.y *= k

    whole = bpy.data.meshes.new('top')
    top.to_mesh(whole)
    bm.from_mesh(whole)
    low, high = ring(bm, JOIN), ring(bm, JOIN + GAP)
    uv = bm.loops.layers.uv.active
    near = {v: v.link_loops[0][uv].uv.copy() for e in low for v in e.verts}
    made = bmesh.ops.bridge_loops(bm, edges=low + high)['faces']
    for f in made:
        own = next(near[v] for v in f.verts if v in near)
        for l in f.loops:
            l[uv].uv = own
    bmesh.ops.triangulate(bm, faces=made)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts:
        v.co += axis(v.co.z)
    save(ob, bm, 'sign-post')


board()
post()
