from pathlib import Path
from scene import mats, data, json, np
import meshoptimizer as mo, struct

mo.encode_vertex_version(0)
mo.encode_index_version(1)
j = dict(
    asset=dict(
        version="2.0",
        generator="Hunter’s Dream · Blender to Three.js",
        copyright="Scene by @120NAP | Bloodborne",
    ),
    scene=0,
    scenes=[dict(nodes=[])],
    nodes=[],
    meshes=[],
    materials=[],
    textures=[],
    images=[],
    accessors=[],
    bufferViews=[],
    buffers=[
        dict(byteLength=0),
        dict(
            byteLength=0, extensions=dict(EXT_meshopt_compression=dict(fallback=True))
        ),
    ],
    extensionsUsed=[
        "EXT_meshopt_compression",
        "KHR_mesh_quantization",
        "EXT_texture_webp",
    ],
    extensionsRequired=[
        "EXT_meshopt_compression",
        "KHR_mesh_quantization",
        "EXT_texture_webp",
    ],
)
buf = bytearray()


def push(k, item):
    j[k].append(item)
    return len(j[k]) - 1


def put(b):
    off = len(buf)
    buf.extend(b)
    buf.extend(b"\0" * (-len(buf) % 4))
    return dict(buffer=0, byteOffset=off, byteLength=len(b))


texs = {}


def image(f):
    if not f:
        return
    if f in texs:
        return texs[f]
    bs = open("webp/" + Path(f).name + ".webp", "rb").read()
    i = push(
        "images", dict(bufferView=push("bufferViews", put(bs)), mimeType="image/webp")
    )
    texs[f] = push("textures", dict(extensions=dict(EXT_texture_webp=dict(source=i))))
    return texs[f]


matids = {}
import sys

chunkName = sys.argv[1]


def group(name, kind):
    if kind.startswith("gate"):
        return "garden"
    if kind == "world":
        return "horizon"
    if name in ["Flowers", "mat_7"]:
        return "flowers"
    if name in [
        "Bushes",
        "Plant1",
        "Plant2",
        "Plant3",
        "Tombstone Leaves_N",
        "Tree Leaves",
        "Tombstone Leaves (Field)",
        "Tombstone Plants/Sticks",
        "mat_66.002",
    ]:
        return "foliage"
    if name in [
        "Stone Patch (Grassy)",
        "Tombstone",
        "Stone Patch",
        "Rocks",
        "Rocks Small",
        "Metal Fence",
        "Metal Fence Middle",
        "Metal Fence Bottom",
        "Tree Branches",
        "Large Tree",
    ]:
        return "garden"
    return "workshop"


names = {n for n, k, _, _ in json.load(open("chunks.json")) if group(n, k) == chunkName}
for name, m in mats.items():
    if name not in names:
        continue
    p = dict(
        name=name,
        doubleSided=True,
        pbrMetallicRoughness=dict(
            baseColorTexture=dict(index=image(m["c"])),
            metallicFactor=0,
            roughnessFactor=0.85,
        ),
    )
    if m["n"]:
        p["normalTexture"] = dict(index=image(m["n"]), scale=0.62)
    if m["a"]:
        p.update(alphaMode="MASK", alphaCutoff=0.35)
    if name in ("Clouds", "Moon"):
        p.update(alphaMode="BLEND")
    matids[name] = push("materials", p)


def view(a, mode="ATTRIBUTES", size=0):
    count = len(a)
    stride = size or a.nbytes // count
    b = mo.encode_vertex_buffer(a) if not size else mo.encode_index_buffer(a)
    ext = dict(**put(b), count=count, byteStride=stride, mode=mode)
    buf = j["buffers"][1]
    item = dict(
        buffer=1,
        byteOffset=buf["byteLength"],
        byteLength=count * stride,
        extensions=dict(EXT_meshopt_compression=ext),
    )
    if not size:
        item.update(byteStride=stride, target=34962)
    else:
        item["target"] = 34963
    buf["byteLength"] += (count * stride + 3) // 4 * 4
    return push("bufferViews", item)


def acc(i, n, k, t, **options):
    return push(
        "accessors", dict(bufferView=i, count=n, componentType=k, type=t, **options)
    )


hinges = {}
for name, (pivot, angle) in json.load(open("gates.json")).items():
    if chunkName == "garden":
        hinges[name] = push(
            "nodes",
            dict(
                name=name, translation=pivot, children=[], extras=dict(openAngle=angle)
            ),
        )
        j["scenes"][0]["nodes"].append(hinges[name])
chunks = json.load(open("chunks.json"))
for h, (name, kind, n, count) in enumerate(chunks):
    if group(name, kind) != chunkName:
        continue
    dat = np.load(f"baked/{h}.npz")
    v, idx, ao = dat["v"], dat["i"], dat["ao"]
    xyz = v[:, :3]
    lo = xyz.min(0)
    extent = float((xyz.max(0) - lo).max())
    p = np.zeros((n, 4), np.uint16)
    p[:, :3] = np.rint((xyz - lo) * (65535 / max(extent, 1e-6)))
    position = acc(
        view(p),
        n,
        5123,
        "VEC3",
        normalized=True,
        min=[0, 0, 0],
        max=p.max(0)[:3].tolist(),
    )
    nr = np.zeros((n, 4), np.int8)
    nr[:, :3] = np.rint(v[:, 5:] * 127)
    normal = acc(view(nr), n, 5120, "VEC3", normalized=True)
    colors = np.full((n, 4), 255, np.uint8)
    colors[:, 0] = np.rint(ao * 255)
    if kind != "world":
        colors[:, 1:] = np.load(f"light/{h}.npy")
    color = acc(view(colors), n, 5121, "VEC4", normalized=True)
    uv = v[:, 3:5]
    if uv.min() >= 0 and uv.max() <= 1:
        uvId = acc(
            view(np.rint(uv * 65535).astype(np.uint16)),
            n,
            5123,
            "VEC2",
            normalized=True,
        )
    else:
        uvId = acc(view(np.ascontiguousarray(uv)), n, 5126, "VEC2")
    el = 2 if n < 65535 else 4
    faces = acc(view(idx, "TRIANGLES", el), count, 5123 if el == 2 else 5125, "SCALAR")
    primitive = dict(
        attributes=dict(
            POSITION=position, NORMAL=normal, TEXCOORD_0=uvId, COLOR_0=color
        ),
        indices=faces,
        material=matids[name],
    )
    mesh = push("meshes", dict(primitives=[primitive]))
    node = push(
        "nodes",
        dict(
            mesh=mesh, name=f"{kind}_{h}", translation=lo.tolist(), scale=[extent] * 3
        ),
    )
    if kind in hinges:
        j["nodes"][hinges[kind]]["children"].append(node)
    else:
        j["scenes"][0]["nodes"].append(node)
j["buffers"][0]["byteLength"] = len(buf)
j["scenes"][0]["extras"] = dict(views=data["cameras"], lights=data["lights"])
meta = json.dumps(j, separators=(",", ":")).encode()
meta += b" " * (-len(meta) % 4)
with open(chunkName + ".glb", "wb") as f:
    f.write(
        struct.pack(
            "<4sIII4s", b"glTF", 2, len(meta) + len(buf) + 28, len(meta), b"JSON"
        )
    )
    f.write(meta)
    f.write(struct.pack("<I4s", len(buf), b"BIN\0"))
    f.write(buf)
print("glb bytes", len(meta) + len(buf) + 28, "raw", j["buffers"][1]["byteLength"])
