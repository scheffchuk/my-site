import gzip
import json
import struct
import sys
from pathlib import Path

import meshoptimizer as mo
import numpy as np
from scipy.sparse import coo_matrix, csgraph

root = (
    Path(sys.argv[1])
    if len(sys.argv) > 1
    else Path(__file__).resolve().parents[2] / "public/prototypes/hunters-dream"
)


def verify(p):
    with open(p, "rb") as f:
        magic, version, size, n, chunk_type = struct.unpack("<4sIIII", f.read(20))
        assert magic == b"glTF" and version == 2 and size == p.stat().st_size
        assert chunk_type == 0x4E4F534A
        j = json.loads(f.read(n))
        _, chunk_type = struct.unpack("<II", f.read(8))
        assert chunk_type == 0x004E4942
        start = f.tell()
        triangles = 0
        for mesh in j["meshes"]:
            for primitive in mesh["primitives"]:
                triangles += j["accessors"][primitive["indices"]]["count"] // 3
                attr = j["accessors"][primitive["attributes"]["NORMAL"]]
                view = j["bufferViews"][attr["bufferView"]]
                stream = view["extensions"]["EXT_meshopt_compression"]
                assert attr["componentType"] == 5120 and stream["byteStride"] == 4
                f.seek(start + stream["byteOffset"])
                raw = mo.decode_vertex_buffer(
                    attr["count"], 4, f.read(stream["byteLength"])
                )
                normals = raw.view("i1").reshape(-1, 4)[:, :3].astype("f")
                length = np.linalg.norm(normals, axis=1)
                assert np.all(abs(length - 127) < 1), f"Invalid normals in {p.name}"
        return triangles


assert sum(verify(p) for p in root.glob("*.glb")) == 6553567
print("6,553,567 triangles")
a = (
    np.frombuffer(gzip.decompress((root / "ground.bin").read_bytes()), "<u2")
    .reshape(1024, 1024)
    .astype("int32")
)


surfaces = np.frombuffer(
    gzip.decompress((root / "surface.bin").read_bytes()), "u1"
).reshape(a.shape)
assert np.array_equal(surfaces == 0, a == 0)
assert set(np.unique(surfaces)) == set(range(8))
for x, z, surface in [
    (-15.5, 4.2, 1),  # garden paving
    (-5, 27.1, 2),  # gate approach
    (48.8, 15.7, 3),  # flower field
    (1.75, -9.6, 4),  # threshold
    (1, -15, 5),  # workshop rug
    (1, -3, 6),  # staircase
]:
    assert surfaces[round(z * 10) + 600, round(x * 10) + 380] == surface
print("Seven walking surfaces aligned with the collision grid")


def connected(x1, z1, x2, z2, xmin=-38, xmax=63, zmin=-60, zmax=42):
    b = a.copy()
    b[: 600 + 10 * zmin, :] = 0
    b[601 + 10 * zmax :, :] = 0
    b[:, : 380 + 10 * xmin] = 0
    b[:, 381 + 10 * xmax :] = 0
    ix = np.arange(b.size).reshape(b.shape)
    rows = []
    cols = []
    for r, c in ((ix[:, :-1], ix[:, 1:]), (ix[:-1, :], ix[1:, :])):
        mask = (
            (np.abs(b.ravel()[r] - b.ravel()[c]) <= 420)
            & (b.ravel()[r] > 0)
            & (b.ravel()[c] > 0)
        )
        rows.append(r[mask])
        cols.append(c[mask])
    r, c = np.concatenate(rows), np.concatenate(cols)
    g = coo_matrix((np.ones(len(r), dtype="uint8"), (r, c)), shape=(b.size, b.size))
    _, labs = csgraph.connected_components(g, directed=False)
    get = lambda x, z: labs[ix[round(z * 10) + 600, round(x * 10) + 380]]
    print((x1, z1), "to", (x2, z2), get(x1, z1) == get(x2, z2))
    assert get(x1, z1) == get(x2, z2)


connected(-13.8, 5.8, 48.8, 15.7)
connected(-13.8, 5.8, 1.5, -10, xmin=-17, xmax=5, zmin=-11, zmax=6)
connected(-10, -23, -1, -24, xmin=-12, xmax=2, zmin=-26, zmax=-20)
connected(-1, -24, 1.5, -10, xmin=-3, xmax=5, zmin=-26, zmax=-9)
for line in (a[525:770, 720], a[871, 330:481]):
    print(len(line), line.min(), line.max(), abs(np.diff(line)).max())
    assert line.min() > 0 and abs(np.diff(line)).max() <= 420
manifest = json.loads((root / "detail/index.json").read_text())
ids = {i for channels in manifest.values() for i in channels.values()}
assert len(ids) == 186
for i in ids:
    with open(root / "detail" / f"{i}.ktx2", "rb") as f:
        header = f.read(48)
        assert header[:12] == b"\xabKTX 20\xbb\r\n\x1a\n"
        assert struct.unpack_from("<I", header, 40)[0] > 1
print(len(ids), "KTX2 images with mipmaps")
assert len(gzip.decompress((root / "lod.bin").read_bytes())) > 0
assert len(gzip.decompress((root / "grain.bin").read_bytes())) == 512 * 512 * 4
volume = np.frombuffer(gzip.decompress((root / "radiance.bin").read_bytes()), "u1")
volume = volume.reshape(200, 80, 240, 4)


def cell(x, y, z):
    return volume[int((z + 40) / 0.4), int((y - 26) / 0.4), int((x + 32) / 0.4)]


assert cell(1, 45, -18)[0] < 20 and cell(-14, 44, -18)[0] > 230
assert np.linalg.norm(cell(-8, 40, -3)[1:].astype(float) - 128) > 30
print("Detail tile, workshop occlusion and garden lamp verified")
finish = gzip.decompress((root / "finish.bin").read_bytes())
offset = 4 + struct.unpack_from("<I", finish)[0]
masks = json.loads(finish[4:offset])
assert (
    sum(m["width"] * m["height"] * (2 if m["depth"] else 1) for m in masks)
    == len(finish) - offset
)
names = [name for m in masks for name in m["names"]]
assert len(set(names)) == len(names)
assert {"House Brick Wall", "Stone Path Small", "House Flooring"} <= set(names)
print(len(masks), "surface masks for", len(names), "materials")

height_names = set()
for m in masks:
    width, height, depth = m["width"], m["height"], m["depth"]
    n = width * height * (2 if depth else 1)
    pixels = np.frombuffer(finish, "u1", n, offset)
    if depth:
        assert 0 < depth < 0.02
        assert pixels[1::2].std() > 16
        height_names.update(m["names"])
    assert abs(pixels[:: 2 if depth else 1].mean() - m["center"]) <= 0.51
    offset += n
assert {"Stone Path Main", "Stone Path Small", "Stairs House"} <= height_names
assert "Stairs House" not in manifest
print(len(height_names), "reconstructed height fields")
