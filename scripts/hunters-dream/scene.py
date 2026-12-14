import json, numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

data = json.load(open("raw.json"))
parts = data["parts"]
mats = data["mats"]


def read(p):
    return np.load("raw/" + p["key"] + ".npy", mmap_mode="r")


def rays(select):
    s = EmbreeScene()
    arr = np.concatenate(
        [read(p)[:, :3].reshape(-1, 3, 3) for p in parts if select(p)], axis=0
    )
    TriangleMesh(s, np.ascontiguousarray(arr))
    return s


def solid(p):
    return p["col"] not in [
        "World",
        "Clouds",
        "Bushes Update",
        "Bushes (LOD)",
        "Flowers",
    ] and p["mat"] not in [
        "Flowers",
        "Plant1",
        "Plant2",
        "Plant3",
        "Tree Leaves",
        "Tombstone Leaves_N",
        "Tombstone Leaves (Field)",
        "Tombstone Plants/Sticks",
        "Candle Wax",
        "mat_7",
        'Metal "Sticks"',
    ]
