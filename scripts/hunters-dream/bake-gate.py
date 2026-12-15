from pathlib import Path
from scene import json, parts, np
from panels import panels

gates = {}
chunks = json.load(open("../chunks.json"))
gate_indices = [i for i, part in enumerate(chunks) if part[1] == "gate"]
assert len(gate_indices) == 4
for k in gate_indices:
    data = np.load("../baked/" + str(k) + ".npz")
    v, idx, ao = data["v"], data["i"].reshape(-1, 3), data["ao"]
    ids = panels(v, idx)
    offset = (v[:, [0, 2]] - [2.5515, 27.55]) @ np.array([-0.443, 0.8965])
    half = np.bincount(ids, weights=offset)[ids] < 0
    assert np.all(half[idx] == half[idx[:, [0]]])
    for left in (True, False):
        h = k if left else len(chunks)
        pivot, angle = (
            ([3.31, 0, 25.97], np.pi / 2) if left else ([1.765, 0, 29.11], -np.pi / 2)
        )
        subset = idx[half[idx[:, 0]] == left]
        inds, coords = np.unique(subset.ravel(), return_inverse=True)
        local = v[inds].copy()
        local[:, :3] -= pivot
        kind = "gateLeft" if left else "gateRight"
        gates[kind] = [pivot, angle]
        info = [chunks[k][0], kind, len(inds), coords.size]
        if h == len(chunks):
            chunks.append(info)
        else:
            chunks[h] = info
        f = Path("baked/" + str(h) + ".npz")
        f.unlink(missing_ok=True)
        np.savez(f, v=local, i=coords.ravel().astype("uint32"), ao=ao[inds])
        moved = local[coords.ravel()].copy()
        moved[:, [0, 2]] = moved[:, [2, 0]] * [np.sin(angle), -np.sin(angle)]
        moved[:, :3] += pivot
        if left:
            gate = moved
        else:
            gate = np.concatenate([gate, moved])
    for p in parts:
        if p["col"] == "Gate" and p["mat"] == info[0]:
            path = Path("raw/" + p["key"] + ".npy")
            path.unlink(missing_ok=True)
            np.save(path, gate)
            gate = gate[:0]
json.dump(chunks, open("chunks.json", "w"))
json.dump(gates, open("gates.json", "w"))
