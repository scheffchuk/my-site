from scene import rays, solid, data, np
from scipy.ndimage import minimum_filter, maximum_filter
from PIL import Image

s = rays(
    lambda p: (
        p["obj"] == "0_s00rp25_fb00_0x5305152a_id0351"
        or p["mat"]
        in [
            "Island Muddy",
            "Stone Patch",
            "Stone Patch (Grassy)",
            "Stone Path Small",
            "Stone Path Main",
            "Stone Path Small Rocks",
            "Stairs House",
            "House Flooring",
            "Rocks",
            "Rocks Small",
            "House Carpet",
            "House Paper (Floor)",
            "Stone Wall",
            "Large Tree Roots",
        ]
    )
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
import gzip

open("ground.bin", "wb").write(
    gzip.compress(np.rint(nav * 1000).astype("<u2").tobytes(), 6)
)
