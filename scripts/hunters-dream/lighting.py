"""Bake visibility and one diffuse bounce into the existing vertex channels."""

import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image

from scene import data, parts, rays, read, solid


def occluder(p):
    return (
        solid(p) and p["col"] != "Gate" and p["mat"] not in ("Lamp", "Glass", "Candles")
    )


def dot(a, b):
    return np.einsum("ij,ij->i", a, b)


def unit(d):
    return d / np.sqrt(dot(d, d).clip(1e-10))[:, None]


scene = rays(occluder)
chunks = json.loads(Path("chunks.json").read_text())
hinges = json.loads(Path("gates.json").read_text())
field = np.frombuffer(gzip.decompress(Path("radiance.bin").read_bytes()), "u1")
field = field.reshape(200, 80, 240, 4)
sun = np.array([-0.10, 0.52, -1], "f")
sun /= np.linalg.norm(sun)
Path("light").mkdir(exist_ok=True)


def incoming(p):
    # The field stores moon visibility and a compressed vector towards local lights.
    cell = ((p - np.array([-32, 26, -40], "f")) * 2.5).astype("i")
    cell = np.clip(cell, 0, np.array([239, 79, 199], "i"))
    value = field[cell[:, 2], cell[:, 1], cell[:, 0]].astype("f")
    direction = (value[:, 1:] - 128) / 127
    magnitude = np.sqrt(dot(direction, direction))
    return value[:, 0] / 255, direction, magnitude


def reflectance():
    # Triangle IDs follow the input order to Embree. Pre-filter the source
    # colour at each triangle's centre to limit noise in a low-frequency bake.
    colors = {}
    reflectors = []
    for part in parts:
        if not occluder(part):
            continue
        path = Path(data["mats"][part["mat"]]["c"])
        if path not in colors:
            with Image.open("webp/" + path.name + ".webp") as src:
                tex = np.array(src.convert("RGB").resize((64, 64)), "f") / 255
            colors[path] = np.maximum(tex**2.2, 0.025)
        uv = read(part)[:, 3:5].reshape(-1, 3, 2).mean(1)
        x, y = np.floor(uv * 64).astype("i").T % 64
        rgb = colors[path][y, x]
        reflectors.append(rgb[:, [2, 0]])
    return np.concatenate(reflectors)


albedo = reflectance()


def trace(origin, direction, limit, hits=False):
    return scene.run(
        np.ascontiguousarray(origin, "f"),
        np.ascontiguousarray(np.broadcast_to(direction, origin.shape), "f"),
        dists=np.full(len(origin), limit, "f"),
        query="DISTANCE",
        output=int(hits),
    )


def bake(pos, normal, vegetation):
    origin = pos + 0.022 * normal
    count = len(origin)
    direct = np.zeros(count, "f")
    rays_sun = 4 if vegetation else 12
    for i in range(rays_sun):
        angle = 2.399963 * i
        radius = 0.078 * np.sqrt((i + 0.5) / rays_sun)
        direction = sun + radius * np.array([np.cos(angle), np.sin(angle), 0])
        direct += (trace(origin, direction, 120) > 119) / rays_sun

    # Orient a cosine-weighted Fibonacci hemisphere at each surface. First
    # hits return the material's reflected skylight and warm irradiance.
    sign = np.where(normal[:, 2] >= 0, 1, -1).astype("f")
    a = -1 / (sign + normal[:, 2])
    x, y = normal[:, 0], normal[:, 1]
    tangent = np.column_stack([1 + sign * x * x * a, sign * x * y * a, -sign * x])
    bitangent = np.cross(normal, tangent)
    sky = np.zeros(count, "f")
    warm = np.zeros(count, "f")
    rays_sky = 6 if vegetation else 24
    for i in range(rays_sky):
        angle = 2.399963 * i
        radius = np.sqrt((i + 0.5) / rays_sky)
        direction = (
            normal * np.sqrt(1 - radius**2)
            + tangent * (radius * np.cos(angle))
            + bitangent * (radius * np.sin(angle))
        )
        hit = trace(origin, direction, 24, hits=True)
        ids = hit["primID"]
        visible = ids < 0
        sky += visible * (0.18 + 0.63 * np.clip(direction[:, 1], 0, 1))
        contact = ~visible
        if not contact.any():
            continue
        d = direction[contact]
        n = unit(hit["Ng"][contact])
        n[dot(n, d) > 0] *= -1
        point = origin[contact] + hit["tfar"][contact, None] * d + 0.16 * n
        moon, local, power = incoming(point)
        reflect = albedo[ids[contact]]
        moonlight = moon * (n @ sun).clip(0, 1)
        sky[contact] += (0.24 + 1.85 * moonlight) * reflect[:, 0]
        lamp = (0.16 * power + dot(n, local).clip(0, 1)) / np.maximum(0.1, 1 - power)
        warm[contact] += (1.45 * lamp).clip(0, 5) * reflect[:, 1]

    sky /= rays_sky
    warm /= rays_sky
    _, local, power = incoming(pos + 0.16 * normal)
    local_power = (0.2 * power + dot(normal, local).clip(0, 1)) / np.maximum(
        0.1, 1 - power
    )
    warm = 1 - np.exp(-3.6 * warm - 0.18 * local_power)
    return np.rint(np.stack([direct, warm, sky], axis=1).clip(0, 1) * 255).astype("u1")


for i, (name, kind, n, count) in enumerate(chunks):
    path = Path("light", f"{i}.npy")
    if kind == "world":
        continue
    with np.load(f"baked/{i}.npz") as baked:
        v = baked["v"]
    if kind in hinges:
        v[:, :3] += hinges[kind][0]
    leaves = name.startswith(
        (
            "Flowers",
            "Bush",
            "Tree Leaves",
            "Plant",
            "Tombstone Leaves",
            "Tombstone Plants",
            "mat_7",
        )
    )
    result = [
        bake(batch[:, :3], unit(batch[:, 5:]), leaves)
        for batch in np.array_split(v, 1 + n // 32768)
    ]
    np.save(path, np.concatenate(result))
    if i % 50 == 0:
        print("lit", i, name, flush=True)
