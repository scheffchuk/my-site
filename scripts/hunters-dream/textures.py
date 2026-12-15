from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

from scene import mats

Path("webp").mkdir(exist_ok=True)
sizes = {}
for name, m in mats.items():
    for k in ["c", "n"]:
        if not m[k]:
            continue
        file = m[k]
        mx = 512 if k == "c" else 256
        if name in [
            "Flowers",
            "Metal Fence",
            "Tombstone Leaves_N",
            "Stairs House",
            "House Brick Wall",
            "Plant3",
            "House Flooring",
            "Stone Path Small",
            "Island",
            "Island Muddy",
            "Bushes",
            "Stone Patch",
            "Rocks",
            "Doors 1",
            "Lamp",
            "Tree Leaves",
            "Doll Stand Face",
            "Doll Stand Cloak",
            "Medium Tree Bottom",
            "House Pillers",
            "Stone Wall",
            "Clouds",
            "Ground",
            "Large Tree",
            "Stone Patch (Grassy)",
        ]:
            mx = 1024 if k == "c" else 512
        if name in ("Stone Path Main", "Skybox", "Moon", "Stairs House"):
            mx = 2048 if k == "c" else 1024
        sizes[file] = max(mx, sizes.get(file, 0))


def job(item):
    f, mx = item
    im = Image.open(f)
    im.thumbnail((mx, mx), Image.Resampling.LANCZOS)
    im.save("webp/" + Path(f).name + ".webp", quality=91, method=4)
    return im.width * im.height


with ThreadPoolExecutor(max_workers=6) as p:
    print(sum(p.map(job, sizes.items())) / 1e6, "mp")
