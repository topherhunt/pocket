"""Blender half of rig-kit.mjs: orthographic views of a creature, and the skin bind.

    blender --background --factory-startup --python rig-kit.py -- view --mesh <glb> --out <prefix> --views side,top,front [--bones <json>]
    blender --background --factory-startup --python rig-kit.py -- bind --tiers 2000=<glb>,... --bones <json> --rigid <json> --roughness <r> --out <glb> [--weights transfer]

Inputs are already in rig-kit's canonical frame (forward +X, up +Y, left -Z, in
glTF terms). The importer turns glTF (x, y, z) into Blender (x, -z, y), so bone
positions from the JSON go through `bl()` and everything else stays Blender-native.
"""

import sys

import bpy
import numpy as np
from mathutils import Vector

RES = 800
GRID = 0.1
# view: camera direction (Blender), camera up (Blender), and how the image's
# (right, up) read in glTF terms -- printed beside each render for the reader.
VIEWS = {
    "side": (Vector((0, 1, 0)), Vector((0, 0, 1)), "right = +x (head), up = +y; the creature's right flank faces you"),
    "top": (Vector((0, 0, -1)), Vector((0, 1, 0)), "right = +x (head), up = -z (the creature's LEFT)"),
    "front": (Vector((-1, 0, 0)), Vector((0, 0, 1)), "right = -z (the creature's LEFT), up = +y; you face its head"),
}


def bl(p):
    return Vector((p[0], -p[2], p[1]))


def args():
    a = sys.argv[sys.argv.index("--") + 1:]
    cmd, rest = a[0], a[1:]
    opts = {rest[i][2:]: rest[i + 1] for i in range(0, len(rest) - 1, 2)}
    return cmd, opts


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if len(meshes) != 1:
        raise SystemExit(f"rig-kit: {path} imported {len(meshes)} meshes, expected 1")
    return meshes[0]


def load_bones(path):
    import json
    with open(path) as f:
        return json.load(f)


# --- view -------------------------------------------------------------------

def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    return m


def side_colour(name):
    if name.endswith(".L"):
        return (0.9, 0.15, 0.15)
    if name.endswith(".R"):
        return (0.15, 0.35, 0.95)
    return (0.95, 0.8, 0.1)


def add_obj(name, data, colour):
    ob = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(ob)
    ob.color = (*colour, 1)
    return ob


def sphere(name, at, r, colour):
    import bmesh
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r)
    bm.to_mesh(me)
    bm.free()
    ob = add_obj(name, me, colour)
    ob.location = at
    return ob


def rod(name, a, b, r, colour):
    import bmesh
    d = b - a
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r * 1.6, radius2=r * 0.5, depth=d.length)
    bm.to_mesh(me)
    bm.free()
    ob = add_obj(name, me, colour)
    ob.location = (a + b) / 2
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return ob


def label(text, at, size, colour, rot):
    cu = bpy.data.curves.new(text, "FONT")
    cu.body = text
    cu.size = size
    ob = add_obj(f"label-{text}", cu, colour)
    ob.location = at
    ob.rotation_euler = rot
    return ob


def render(path, transparent):
    sc = bpy.context.scene
    sc.render.film_transparent = transparent
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(RES, RES, 4)
    bpy.data.images.remove(img)
    return px[::-1].copy()


def save(arr, path):
    img = bpy.data.images.new("out", width=RES, height=RES, alpha=True)
    img.pixels = arr[::-1].reshape(-1).tolist()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()


def view(o):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = sc.render.resolution_y = RES
    sc.display.shading.light = "FLAT"
    sc.display.shading.show_cavity = False
    sc.display.shading.background_type = "VIEWPORT"
    sc.display.shading.background_color = (0.97, 0.97, 0.97)

    mesh = import_glb(o["mesh"])
    lo = Vector([min(v.co[i] for v in mesh.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in mesh.data.vertices) for i in range(3)])
    centre, span = (lo + hi) / 2, max(hi - lo)
    scale = span * 1.25

    overlay = []
    if "bones" in o:
        r = span * 0.012
        for b in load_bones(o["bones"]):
            c = side_colour(b["name"])
            overlay.append(sphere(b["name"], bl(b["head"]), r * 1.6, c))
            if (bl(b["tail"]) - bl(b["head"])).length > 1e-5:
                overlay.append(rod(f"{b['name']}-bone", bl(b["head"]), bl(b["tail"]), r * 0.6, c))

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = scale
    cam = bpy.data.objects.new("cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    for name in o["views"].split(","):
        look, up, legend = VIEWS[name]
        right = look.cross(up)
        cam.location = centre - look * span * 4
        cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler() if name != "top" else (0, 0, 0)
        labels = []
        if "bones" in o:
            for b in load_bones(o["bones"]):
                p = bl(b["head"]) + (right + up) * span * 0.012 - look * span
                labels.append(label(b["name"], p, span * 0.022, (0.1, 0.1, 0.1), cam.rotation_euler))

        mesh.hide_render = False
        for ob in overlay + labels:
            ob.hide_render = True
        sc.display.shading.color_type = "TEXTURE"
        base = render(f"{o['out']}-{name}.png", False)

        mesh.hide_render = True
        for ob in overlay + labels:
            ob.hide_render = False
        sc.display.shading.color_type = "OBJECT"
        over = render(f"{o['out']}-{name}.png", True)
        mesh.hide_render = False
        for ob in labels:
            bpy.data.objects.remove(ob, do_unlink=True)

        # Gridlines every GRID in the view's own (right, up) world coordinates,
        # darker on the zero lines, labelled along the left and bottom edges.
        cu, cv = centre.dot(right), centre.dot(up)
        u0, v0 = cu - scale / 2, cv - scale / 2
        px = lambda u: int(round((u - u0) / scale * (RES - 1)))
        py = lambda v: int(round((1 - (v - v0) / scale) * (RES - 1)))
        out = base.copy()
        marks = []
        for k in range(int(np.floor(u0 / GRID)), int(np.ceil((u0 + scale) / GRID)) + 1):
            c = px(k * GRID)
            if 0 <= c < RES:
                out[:, c, :3] *= 0.55 if k == 0 else 0.82
                marks.append(("u", k * GRID, c))
        for k in range(int(np.floor(v0 / GRID)), int(np.ceil((v0 + scale) / GRID)) + 1):
            r = py(k * GRID)
            if 0 <= r < RES:
                out[r, :, :3] *= 0.55 if k == 0 else 0.82
                marks.append(("v", k * GRID, r))
        a = over[..., 3:4]
        out[..., :3] = out[..., :3] * (1 - a) + over[..., :3] * a
        save(out, f"{o['out']}-{name}.png")
        print(f"rig-kit: view {name}: {legend}; grid every {GRID}; "
              + "x-axis gridlines at " + ", ".join(f"{m[1]:+.1f}" for m in marks if m[0] == "u")
              + "; y-axis gridlines at " + ", ".join(f"{m[1]:+.1f}" for m in marks if m[0] == "v"))


# --- bind -------------------------------------------------------------------

def build_armature(bones):
    arm = bpy.data.armatures.new("rig")
    ob = bpy.data.objects.new("rig", arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for b in bones:
        eb = arm.edit_bones.new(b["name"])
        eb.head, eb.tail = bl(b["head"]), bl(b["tail"])
        made[b["name"]] = eb
    for b in bones:
        if b["parent"]:
            made[b["name"]].parent = made[b["parent"]]
            made[b["name"]].use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.dot(ab), 1e-12)))
    return (p - (a + ab * t)).length


def bind_tier(mesh, rig, rigid):
    # The GLB splits every vertex on a UV seam, and heat weighting finds no
    # solution on a surface in pieces: weld first (UVs live on face corners, so
    # the seams survive the export).
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Heat weighting leaves a vertex empty where it cannot see a bone through
    # the mesh -- a fin, a flap, a horn separated by a crease. Empty vertices
    # would ship pinned to the origin, so they go to the nearest bone outright.
    names = [b.name for b in rig.data.bones]
    segs = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in rig.data.bones]
    for n in names:
        if n not in mesh.vertex_groups:
            mesh.vertex_groups.new(name=n)
    gi = {g.index: g.name for g in mesh.vertex_groups}
    empty = 0
    for v in mesh.data.vertices:
        if sum(g.weight for g in v.groups if gi.get(g.group) in names) > 1e-6:
            continue
        empty += 1
        near = min(segs, key=lambda s: seg_dist(v.co, s[1], s[2]))[0]
        mesh.vertex_groups[near].add([v.index], 1.0, "REPLACE")

    for box in rigid:
        lo, hi, soft = box["min"], box["max"], box["soft"]
        for v in mesh.data.vertices:
            p = (v.co.x, v.co.z, -v.co.y)  # back to the canonical frame the boxes are written in
            d = sum(max(lo[k] - p[k], 0.0, p[k] - hi[k]) ** 2 for k in range(3)) ** 0.5
            w = 1.0 if d == 0 else (1.0 - d / soft if d < soft else 0.0)
            if w <= 0:
                continue
            held = [(gi[g.group], g.weight) for g in v.groups if gi.get(g.group) in names]
            total = sum(x for _, x in held) or 1.0
            for n, x in held:
                mesh.vertex_groups[n].add([v.index], x * (1.0 - w) / total, "REPLACE")
            mesh.vertex_groups[box["bone"]].add([v.index], w + (dict(held).get(box["bone"], 0.0) * (1.0 - w) / total), "REPLACE")

    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    used = {gi[g.group] for v in mesh.data.vertices for g in v.groups if g.weight > 0.05}
    return empty, len(mesh.data.vertices), [n for n in names if n not in used]


def transfer_tier(mesh, src, rig):
    """Weight mesh from the nearest point of src's surface, so an LOD switch keeps each vertex on the same bones."""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    for g in src.vertex_groups:
        mesh.vertex_groups.new(name=g.name)
    mod = mesh.modifiers.new("weights", "DATA_TRANSFER")
    mod.object = src
    mod.use_vert_data = True
    mod.data_types_verts = {"VGROUP_WEIGHTS"}
    mod.vert_mapping = "POLYINTERP_NEAREST"
    mod.layers_vgroup_select_src = "ALL"
    mod.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.modifier_apply(modifier=mod.name)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE")
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    gi = {g.index: g.name for g in mesh.vertex_groups}
    used = {gi[g.group] for v in mesh.data.vertices for g in v.groups if g.weight > 0.05}
    return [b.name for b in rig.data.bones if b.name not in used]


def flat_gloss(mesh, roughness):
    """Colour map only: no normal map, no metal/rough texture, one roughness for the creature."""
    for slot in mesh.material_slots:
        nt = slot.material.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for key in ("Metallic", "Roughness", "Normal"):
            for link in list(bsdf.inputs[key].links):
                nt.links.remove(link)
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = roughness
        # Drop every node no longer feeding the output, or the exporter keeps their images.
        live, todo = set(), [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"]
        while todo:
            n = todo.pop()
            if n in live:
                continue
            live.add(n)
            todo += [l.from_node for i in n.inputs for l in i.links]
        for n in [n for n in nt.nodes if n not in live]:
            nt.nodes.remove(n)


def bind(o):
    bones = load_bones(o["bones"])
    tiers = [t.split("=", 1) for t in o["tiers"].split(",")]
    meshes = []
    for tris, path in tiers:
        m = import_glb(path)
        m.name = m.data.name = f"tier{tris}"
        meshes.append(m)
    rig = build_armature(bones)
    rigid = load_bones(o["rigid"])
    top = max(meshes, key=lambda m: len(m.data.polygons))
    for m in [top] + [m for m in meshes if m is not top]:
        if o.get("weights") == "transfer" and m is not top:
            unused = transfer_tier(m, top, rig)
            said = f"weights from {top.name}"
        else:
            empty, total, unused = bind_tier(m, rig, rigid)
            said = f"{empty} had no heat weight ({100 * empty / total:.1f}%) and went to the nearest bone"
        flat_gloss(m, float(o["roughness"]))
        print(f"rig-kit: {m.name}: {len(m.data.vertices)} verts, {said}" + (f"; bones with no vertices: {' '.join(unused)}" if unused else ""))
    for img in [i for i in bpy.data.images if i.users == 0]:
        bpy.data.images.remove(img)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in [rig, *meshes]:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=o["out"], export_format="GLB", use_selection=True, export_image_format="AUTO",
                              export_yup=True, export_apply=False, export_animations=False, export_skins=True,
                              export_def_bones=False)
    print(f"rig-kit: wrote {o['out']}")


cmd, opts = args()
bpy.ops.wm.read_factory_settings(use_empty=True)
{"view": view, "bind": bind}[cmd](opts)
