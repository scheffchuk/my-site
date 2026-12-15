import json
from pathlib import Path

import numpy as np

from common import bpy, meshes, obs, v

# The bpy wheel registers mathutils during initialization.
# isort: split
from mathutils import Vector

Path("raw").mkdir(exist_ok=True)


def get(arr, k, size, dtype=np.float32):
    a = np.empty(len(arr) * size, dtype=dtype)
    arr.foreach_get(k, a)
    return a.reshape(len(arr), size)


def coords(a):
    return [round(float(q), 7) for q in (a[0], a[2], -a[1])]


def repair_normals(corners):
    # Some evaluated loops have no usable normal. Only replace those corners,
    # preserving the split normals at hard edges and UV seams.
    normals = corners[:, 5:]
    bad = ~(np.einsum("ij,ij->i", normals, normals) > 0.5)
    if not bad.any():
        return
    faces = corners.reshape(-1, 3, 8)[np.flatnonzero(bad) // 3, :, :3]
    a, b, c = faces.transpose(1, 0, 2)
    cross = np.cross(b - a, c - a)
    length = np.linalg.norm(cross, axis=1, keepdims=True)
    # Zero-area faces have no geometric normal but still go through the bake.
    cross[length[:, 0] == 0] = (0, 1, 0)
    normals[bad] = cross / np.where(length > 0, length, 1)


cameras = [
    {
        "pos": coords(o.matrix_world.translation),
        "dir": coords(o.matrix_world.to_quaternion() @ Vector((0, 0, -1))),
        "up": coords(o.matrix_world.to_quaternion() @ Vector((0, 1, 0))),
        "lens": o.data.lens,
    }
    for o in obs
    if o.type == "CAMERA"
]
lights = [
    {
        "pos": coords(o.matrix_world.translation),
        "color": v(o.data.color),
        "energy": round(o.data.energy, 2),
        "type": o.data.type,
    }
    for o in obs
    if o.type == "LIGHT"
]


def images(s):
    for link in s.links:
        n = link.from_node
        if n.type == "TEX_IMAGE" and n.image:
            yield n.image.filepath[2:]
        elif n.type == "HUE_SAT":
            yield from images(n.inputs["Color"])
        elif n.type == "MIX":
            yield from images(n.inputs[7])
            yield from images(n.inputs[6])
        elif n.type == "NORMAL_MAP":
            yield from images(n.inputs["Color"])
        elif n.type not in ["AMBIENT_OCCLUSION", "VALTORGB"]:
            for k in n.inputs:
                if k.is_linked:
                    yield from images(k)


def mapped(m):
    nodes = m.node_tree.nodes
    p = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not p:
        return {}
    c = next(images(p.inputs["Base Color"]), None)
    n = next(images(p.inputs["Normal"]), None)
    if m.name == "Stone Path Main":
        c = "textures/2D_BC1_RGBA_SRGB_BLOCK_00000000EB6E4F50_0.png"
        n = "textures/2D_BC1_RGBA_UNORM_BLOCK_000000011ACBB820_0.png"
    if m.name == "Island Muddy":
        c = "textures/m21_00_ground_051_a.png"
        n = "textures/m21_00_ground_051_n.png"
    if m.name == "Stairs House":
        # The other input of the Blender Mix node is shared with loose dirt.
        # Use the chipped stair courses that match this mesh's render UVs.
        n = "textures/2D_BC1_RGBA_UNORM_BLOCK_00000000D6245CD0_0.png"
    return {"c": c, "n": n, "a": p.inputs["Alpha"].is_linked}


mats = {}
parts = []
deps = bpy.context.evaluated_depsgraph_get()
for i, o in enumerate(meshes):
    if not o.visible_get() or o.hide_render:
        continue
    obj = o.evaluated_get(deps)
    m = obj.data
    if not m.polygons:
        continue
    t = np.array(obj.matrix_world, dtype="f")
    pos = get(m.vertices, "co", 3) @ t[:3, :3].T + t[:3, 3]
    pos = pos[:, [0, 2, 1]].copy()
    pos[:, 2] *= -1
    uv = next((u for u in m.uv_layers if u.active_render), m.uv_layers.active)
    if not uv:
        print("NO UV", o.name)
        continue
    tex = get(uv.data, "uv", 2)
    tex[:, 1] = 1 - tex[:, 1]
    normals = get(m.corner_normals, "vector", 3) @ np.linalg.inv(t[:3, :3])
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-7)
    normals = normals[:, [0, 2, 1]].copy()
    normals[:, 2] *= -1
    idx = get(m.loops, "vertex_index", 1, np.int32).ravel()
    tri = get(m.loop_triangles, "loops", 3, np.int32)
    if np.linalg.det(t[:3, :3]) < 0:
        tri = tri[:, ::-1]
    ids = get(m.loop_triangles, "material_index", 1, np.int32).ravel()
    for j in np.unique(ids):
        mat = m.materials[j]
        name = mat.name
        if name not in mats:
            mats[name] = mapped(mat)
        a = tri[ids == j].ravel()
        key = str(len(parts))
        part = {
            "key": key,
            "mat": name,
            "obj": o.name,
            "col": o.users_collection[0].name,
            "uv": uv.name,
            "faces": len(a) // 3,
        }
        parts.append(part)
        if len(a) == 0:
            continue
        data = np.column_stack([pos[idx[a]], tex[a], normals[a]])
        repair_normals(data)
        np.save("raw/" + key, data)
        print(
            key,
            name,
            part["col"],
            len(a) // 3,
            uv.name,
            v(data[:, :3].min(0)),
            v(data[:, :3].max(0)),
            v(data[:, 3:5].min(0)),
            v(data[:, 3:5].max(0)),
            sep="|",
        )
Path("raw.json").write_text(
    json.dumps({"mats": mats, "parts": parts, "cameras": cameras, "lights": lights})
)
