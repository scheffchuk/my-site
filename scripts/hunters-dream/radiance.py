"""Bake local light vectors, moon visibility and a seamless surface detail tile."""

import gzip
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter

from scene import data, parts, rays, read, solid

out = Path(sys.argv[1])


def save(name, array):
    payload = np.rint(array.clip(0, 1) * 255).astype(np.uint8).tobytes()
    (out / name).write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))


def grain():
    # Signed tangent slopes, porous relief and coarse variation in gloss.
    rng = np.random.default_rng(47)

    def noise(sigma):
        a = gaussian_filter(rng.standard_normal((512, 512)), sigma, mode="wrap")
        return a / a.std()

    stone = noise(0.55) * 0.25 + noise(1.5) * 0.4 + noise(4) * 0.5 + noise(11) * 0.35
    pits = np.maximum(0, -stone - 0.7)
    height = stone - pits * 1.8
    slope = [np.roll(height, 1, i) - np.roll(height, -1, i) for i in (1, 0)]
    gloss = noise(26) * 0.7 + noise(7) * 0.4 + stone * 0.35
    save("grain.bin", 0.5 + np.stack([*slope, height, gloss], axis=2) * 0.21)


def volume():
    scene = rays(
        lambda p: (
            solid(p)
            and p["col"] != "Gate"
            and p["mat"] not in ("Lamp", "Glass", "Candles")
        )
    )
    # Ignore the white studio fills in the Blender project.
    lamps = [
        (np.array(l["pos"], "f"), l["energy"])
        for l in data["lights"]
        if l["type"] == "POINT" and l["color"][2] < 0.8
    ]
    for part in parts:
        if part["mat"] == "Candles":
            vertices = read(part)[:, :3]
            center = vertices.mean(0)
            center[1] = vertices[:, 1].max() + 0.06
            lamps.append((center, 7.5))

    def trace(pos, direction, limit):
        return scene.run(
            np.ascontiguousarray(pos, "f"),
            np.ascontiguousarray(np.broadcast_to(direction, pos.shape), "f"),
            dists=np.broadcast_to(limit, len(pos)).astype("f"),
            query="DISTANCE",
        )

    # WebGL texture order, x changes fastest. Each cell spans 40 cm.
    field = np.empty((200, 80, 240, 4), "f")
    for start in range(0, len(field), 10):
        z, y, x = np.mgrid[start : start + 10, 0:80, 0:240]
        pos = np.column_stack([a.ravel() for a in (x, y, z)]).astype("f")
        pos = (pos + 0.5) * 0.4 + np.array([-32, 26, -40], "f")
        cells = field[start : start + 10].reshape(-1, 4)
        cells.fill(0)
        for dx, dy in [(-0.045, 0.03), (0.045, 0.03), (0, -0.045)]:
            ray = np.array([-0.1 + dx, 0.52 + dy, -1])
            cells[:, 0] += (trace(pos, ray / np.linalg.norm(ray), 120) > 119) / 3
        for lamp, energy in lamps:
            radius = 2.5 + np.sqrt(energy) * 0.58
            if abs(lamp[2] - (start + 5) * 0.4 + 40) > radius + 2:
                continue
            delta = lamp - pos
            square = np.einsum("ij,ij->i", delta, delta)
            close = square < radius**2
            if not close.any():
                continue
            dist = np.sqrt(square[close]).clip(0.001)
            direction = delta[close] / dist[:, None]
            depth = trace(pos[close], direction, (dist - 0.14).clip(0.01))
            visibility = np.where(depth >= dist - 0.16, 1.0, 0.04)
            power = (
                visibility * energy**0.72 * (1 - dist / radius) ** 2 / (dist**2 + 0.35)
            )
            cells[close, 1:] += direction * power[:, None]
    field[..., 0] = gaussian_filter(field[..., 0], 0.65)
    vector = field[..., 1:]
    for i in range(3):
        vector[..., i] = gaussian_filter(vector[..., i], 0.62)
    length = np.linalg.norm(vector, axis=3, keepdims=True)
    # Signed, compressed magnitude retains soft penumbras on an 8-bit grid.
    vector[:] = (128 + 127 * vector / (length + 4)) / 255
    save("radiance.bin", field)


grain()
volume()
