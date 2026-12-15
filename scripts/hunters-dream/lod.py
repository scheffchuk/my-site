"""Write reduced index buffers, reusing each sector's existing vertex data."""

import numpy as np, meshoptimizer as mo, json, struct, gzip

chunks = json.load(open("chunks.json"))
mo.encode_index_version(1)
total = 0
with gzip.open("lod.bin", "wb", compresslevel=5) as out:
    for i, (name, kind, n, count) in enumerate(chunks):
        if kind != "main" or count < 900:
            continue
        a = np.load(f"baked/{i}.npz")
        v = np.ascontiguousarray(a["v"][:, :3])
        idx = a["i"].astype("uint32").ravel()
        # Subsample disconnected leaf/flower cards as entire connected islands,
        # avoiding stretched UVs across petals on the remaining cards.
        if name in [
            "Flowers",
            "Bushes",
            "Tree Leaves",
            "Plant1",
            "Plant2",
            "Plant3",
            "Tombstone Leaves (Field)",
            "Tombstone Plants/Sticks",
        ]:
            from scipy.sparse import coo_matrix, csgraph

            t = idx.reshape(-1, 3)
            g = coo_matrix(
                (np.ones(count, dtype="uint8"), (idx, np.roll(t, 1, axis=1).ravel())),
                shape=(n, n),
            )
            size, labels = csgraph.connected_components(g, directed=False)
            if size < 12:
                continue
            keep = np.random.default_rng(i).random(size) < (
                0.28 if name == "Flowers" else 0.42
            )
            dest = t[keep[labels[t[:, 0]]]].ravel()
        else:
            dest = np.empty_like(idx)
            length = mo.simplify(
                dest, idx, v, target_index_count=int(count * 0.24), target_error=0.009
            )
            if length > count * 0.65:
                length = mo.simplify_sloppy(
                    dest,
                    idx,
                    v,
                    target_index_count=int(count * 0.30),
                    target_error=0.006,
                )
            dest = dest[:length]
        if not len(dest) or len(dest) > count * 0.8:
            continue
        total += count - len(dest)
        blob = mo.encode_index_buffer(dest)
        out.write(struct.pack("<III", i, len(dest), len(blob)))
        out.write(blob)
print("triangles saved", total // 3)
