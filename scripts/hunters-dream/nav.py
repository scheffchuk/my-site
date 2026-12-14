import gzip

from scene import rays, solid, data, np, parts
from scipy.ndimage import minimum_filter, maximum_filter
from PIL import Image

# Codes shared with the walking controller. Zero is reserved for blocked cells.
surfaces = {
    "Stone Patch": 1,
    "Stone Path Small": 1,
    "Stone Path Main": 1,
    "Rocks": 1,
    "Stone Wall": 1,
    "Island Muddy": 2,
    "Stone Patch (Grassy)": 3,
    "House Flooring": 4,
    "Large Tree Roots": 4,
    "House Carpet": 5,
    "House Paper (Floor)": 5,
    "Stairs House": 6,
    "Stone Path Small Rocks": 7,
    "Rocks Small": 7,
}


def surface(p):
    if p["obj"] == "0_s00rp25_fb00_0x5305152a_id0351":
        return 3
    return surfaces.get(p["mat"], 0)


s = rays(surface)
face_types = np.repeat(
    np.array([surface(p) for p in parts if surface(p)], dtype=np.uint8),
    [p["faces"] for p in parts if surface(p)],
)
ob = rays(lambda p: solid(p) and p["faces"] > 0)
n = 1024
x, z = np.meshgrid(
    np.arange(n, dtype=np.float32) / 10 - 38, np.arange(n, dtype=np.float32) / 10 - 60
)
origin = np.column_stack([x.ravel(), np.full(x.size, 60, np.float32), z.ravel()])
dir = np.zeros_like(origin)
dir[:, 1] = -1
h = 60 - s.run(
    origin, dir, query="DISTANCE", dists=np.full(x.size, 60, np.float32)
).reshape(n, n)
h[h < 24] = 0
hits = s.run(origin, dir, query="INTERSECT").reshape(n, n)
print("down", h.min(), h.max())
origin[:, 1] = h.ravel() + 0.45
blocked = (
    ob.run(
        origin, -dir, query="OCCLUDED", dists=np.full(x.size, 1.16, np.float32)
    ).reshape(n, n)
    != -1
)
for d in [(1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1)]:
    origin[:, 1] = h.ravel() + 0.92
    blocked |= (
        ob.run(
            origin,
            np.tile(np.float32(d), (len(origin), 1)),
            query="OCCLUDED",
            dists=np.full(x.size, 0.215, np.float32),
        ).reshape(n, n)
        != -1
    )
blocked |= h < 25
blocked |= maximum_filter(h, 3) - minimum_filter(h, 3) > 0.58
blocked = maximum_filter(blocked, 2)
nav = h.copy()
nav[blocked] = 0
for cam in data["cameras"]:
    a, b, c = cam["pos"]
    j, i = round((a + 38) * 10), round((c + 60) * 10)
    print(cam["pos"], h[i, j], nav[i, j])
np.save("h", h)
np.save("nav", nav)
Image.fromarray(np.uint8(np.clip((nav - 25) * 12, 0, 255))).save("nav.png")
open("ground.bin", "wb").write(
    gzip.compress(np.rint(nav * 1000).astype("<u2").tobytes(), 6)
)
assert (hits[~blocked] >= 0).all()
materials = np.zeros_like(nav, dtype=np.uint8)
materials[~blocked] = face_types[hits[~blocked]]
open("surface.bin", "wb").write(gzip.compress(materials.tobytes(), 9, mtime=0))
