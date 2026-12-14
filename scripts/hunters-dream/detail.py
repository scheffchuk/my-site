"""Build mipmapped native-resolution texture replacements for the WebP previews."""

import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

source = json.loads(Path("raw.json").read_text())["mats"]
target = Path(sys.argv[1]) / "detail"
target.mkdir(parents=True, exist_ok=True)
jobs = {}
manifest = {}
for name, material in source.items():
    for channel in ("c", "n"):
        path = material[channel]
        if not path:
            continue
        original = Path(path)
        preview = Path("webp", original.name + ".webp")
        with Image.open(original) as a, Image.open(preview) as b:
            if a.size == b.size:
                continue
        key = (channel, path)
        number = jobs.setdefault(key, len(jobs))
        manifest.setdefault(name, {})[channel] = number


def encode(item):
    (channel, path), number = item
    file = target / f"{number}.ktx2"
    if file.exists():
        return
    args = [
        os.environ.get("BASISU", "basisu"),
        "-ktx2",
        "-uastc",
        "-uastc_level",
        "1",
        "-mipmap",
        "-ktx2_zstandard_level",
        "6",
        "-no_multithreading",
    ]
    if channel == "n":
        # BC1 uses gamma-encoded RG slopes and a separate blue mask.
        # Normalizing all three channels would tilt flat areas in the mip chain.
        args += ["-linear", "-no_alpha"]
        if "BC1_RGBA_UNORM" not in path:
            args.append("-mip_renorm")
    subprocess.run(
        args + ["-file", path, "-output_file", str(file)],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    print(number, file.stat().st_size, flush=True)


with ThreadPoolExecutor(4) as pool:
    list(pool.map(encode, jobs.items()))
(target / "index.json").write_text(json.dumps(manifest, separators=(",", ":")))
