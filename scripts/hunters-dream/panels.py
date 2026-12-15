import numpy as np
from scipy.sparse import coo_matrix, csgraph


def panels(v, idx):
    _, ids = np.unique(v[:, :3].round(5), axis=0, return_inverse=True)
    e = ids[idx.reshape(-1, 3)]
    n = len(_)
    g = coo_matrix(
        (np.ones(e.size), (e.ravel(), np.roll(e, 1, axis=1).ravel())), shape=(n, n)
    )
    _, labs = csgraph.connected_components(g, directed=False)
    return labs[ids]
