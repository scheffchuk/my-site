from collections import defaultdict
from pathlib import Path
from time import time

import meshoptimizer as mo

from scene import json, np, parts, rays, read, solid

t = time()
by = defaultdict(list)
for p in parts:
    name = p["mat"]
    by[
        (
            name,
            "world"
            if p["col"] in ["World", "Clouds"]
            else "gate"
            if p["col"] == "Gate"
            else "main",
        )
    ].append(p)
s = rays(solid)
print("ready", time() - t)
np.random.seed(27)


def ao(pos, n):
    out = np.zeros(len(pos), np.float32)
    orig = pos + 0.038 * n
    for i in range(14):
        a = 2.39996 * i
        y = (i + 0.5) / 14
        r = (1 - y * y) ** 0.5
        v = np.array([r * np.sin(a), y, r * np.cos(a)], np.float32)
        vec = n * 0.58 + v
        vec /= np.maximum(np.linalg.norm(vec, axis=1, keepdims=True), 0.01)
        depth = s.run(
            orig, vec, dists=np.full(len(pos), 4, np.float32), query="DISTANCE"
        )
        out += np.clip(depth, 0, 4) ** 0.5 / 2
    return out / 14


Path("baked").mkdir(exist_ok=True)
chunks = []
for (name, kind), pp in by.items():
    q = np.concatenate([read(p) for p in pp], axis=0)
    # Split dense vegetation and masonry into cullable squares.
    if len(q) > 90000 and kind == "main":
        cent = q.reshape(-1, 3, 8).mean(1)
        width = 10 if len(q) > 400000 else 18
        region = np.floor(cent[:, 0] / width) * 100 + np.floor(cent[:, 2] / width)
        order = np.argsort(region, kind="stable")
        q = q.reshape(-1, 3, 8)[order].reshape(-1, 8)
        splits = np.flatnonzero(np.diff(region[order])) * 3 + 3
    else:
        splits = []
    for a in np.split(q, splits):
        if len(a) == 0:
            continue
        # Preserve the original corner positions and UVs, including seam splits.
        a[:, 5:] = np.rint(a[:, 5:] * 127) / 127
        _, unique, idx = np.unique(
            a.view("V32").ravel(), return_index=True, return_inverse=True
        )
        order = np.argsort(unique)
        inv = np.empty(len(order), dtype=np.uint32)
        inv[order] = np.arange(len(order))
        vert = a[unique[order]]
        idx = inv[idx.ravel()]
        if kind == "main" and len(idx) >= 900:
            # Group nearby triangles for cache reuse and early depth rejection.
            # Keep each vertex's UVs and normals together when remapping.
            cached = np.empty_like(idx)
            mo.optimize_vertex_cache(cached, idx, vertex_count=len(vert))
            mo.optimize_overdraw(idx, cached, np.ascontiguousarray(vert[:, :3]))
            remap = np.empty(len(vert), dtype=np.uint32)
            count = mo.optimize_vertex_fetch_remap(remap, idx, vertex_count=len(vert))
            assert count == len(vert)
            vert = vert[np.argsort(remap)]
            idx = remap[idx]
        if kind == "world":
            shadow = np.ones(len(vert))
        else:
            shadow = ao(vert[:, :3], vert[:, 5:])
        colors = np.clip(0.20 + 0.8 * shadow, 0, 1)
        key = len(chunks)
        np.savez("baked/" + str(key), v=vert, i=idx, ao=colors)
        chunks.append([name, kind, len(vert), len(idx)])
    print(name, kind, len(q) // 3, len(chunks), round(time() - t, 1))
Path("chunks.json").write_text(json.dumps(chunks))
