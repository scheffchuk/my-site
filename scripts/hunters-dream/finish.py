"""Recover surface heights from normals and pack the supplied BC4 masks."""

import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import fft

from common import bpy

materials = json.loads(Path("raw.json").read_text())["mats"]
index = []
data = bytearray()
files = {}

# Peak-to-trough relief as a fraction of one UV repeat. The main path has
# 3.3 m repeats. 0.009 gives an approximately 3 cm deep mortar seam.
depths = {
    "Stone Path Main": 0.009,
    "Stone Path Small": 0.009,
    "Stone Patch": 0.006,
    "Stone Patch (Grassy)": 0.006,
    "Rocks": 0.0045,
    "House Brick Wall": 0.005,
    "House Flooring": 0.002,
    "Stairs House": 0.0035,
    "House Stairs": 0.003,
    "Tombstone": 0.003,
}


def height_field(path):
    # Integrate the two tangent slopes with a screened Poisson solve.
    # A periodic boundary keeps tiled paths seamless. Damp very low
    # frequencies so normal-map compression bias cannot tilt an entire tile.
    with Image.open(path) as source:
        dim = min(768, source.width)
        slopes = np.asarray(source.resize((dim, dim)), dtype="f")[:, :, :2] / 255
    slopes = slopes * (slopes * (0.305306 * slopes + 0.682171) + 0.012523)
    slopes = slopes * 2 - 1
    dz = np.sqrt(np.maximum(0.25, 1 - (slopes**2).sum(axis=2, keepdims=True)))
    dx, dy = (-slopes / dz).transpose(2, 0, 1)
    x = 2j * np.pi * fft.rfftfreq(dim)[None, :].astype("f")
    y = 2j * np.pi * fft.fftfreq(dim)[:, None].astype("f")
    divergence = x * fft.rfft2(dx) + y * fft.rfft2(dy)
    h = fft.irfft2(divergence / (x * x + y * y - (np.pi * 10 / dim) ** 2))
    low, high = np.percentile(h, (1, 99))
    return ((h - low) * (255 / max(0.001, high - low))).clip(0, 255).astype("u1")


for name, material in materials.items():
    if not material["n"] or name == "Ground":
        continue
    graph = bpy.data.materials[name].node_tree
    masks = {
        Path(node.image.filepath[2:])
        for node in graph.nodes
        if node.type == "TEX_IMAGE" and node.image and "2D_BC4_" in node.image.filepath
    }
    # Multi-layer materials may use a mask to blend two sets of textures.
    source = masks.pop() if len(masks) == 1 and name != "Stone Path Main" else None
    depth = depths.get(name, 0)
    if not (source or depth):
        continue
    key = (source, material["n"] if depth else None)
    if key not in files:
        plane = None
        if source:
            with Image.open(source) as mask:
                plane = mask.getchannel(0)
            low, high = plane.getextrema()
            if high - low < 10 and not depth:
                continue

        if depth:
            height = height_field(material["n"])
            # The red channel is centred on each material's own mask value.
            # Where a blend weight was excluded, derive cavity from height.
            mask = (
                np.asarray(plane.resize(height.shape))
                if plane
                else (height * 0.32 + 88).astype("u1")
            )
            pixels = np.stack([mask, height], axis=2)
        else:
            mask = pixels = np.asarray(plane)
        center = round(float(mask.mean()))
        files[key] = len(index)
        index.append(
            {
                "names": [],
                "width": mask.shape[1],
                "height": mask.shape[0],
                "center": center,
                "depth": depth,
            }
        )
        data.extend(pixels.tobytes())
    index[files[key]]["names"].append(name)

header = json.dumps(index, separators=(",", ":")).encode()
payload = struct.pack("<I", len(header)) + header + data
(Path(sys.argv[1]) / "finish.bin").write_bytes(gzip.compress(payload, mtime=0))
print(len(index), "surface maps", len(payload), "bytes")
