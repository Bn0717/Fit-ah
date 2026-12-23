"""Sewn seams that the cloth simulation left a little open are closed (positions only; no re-simulation).
Each stitch joins points of two panels. A few per cent end up to ~2 cm apart on full bodies, which showed as a slit with
skin in it (sweatpants, bust 124, 22 Dec 2026). Every stitched group moves to its middle, and the cloth round it moves
along, less and less over `rings` neighbours, so no crease forms at the seam."""
import numpy as np

def close_seams(P, faces, stitches, max_gap=0.03, rings=6):
    """P: (n,3) metres; faces: triangles (m,3); stitches: (k,2). Returns (new P, stitches closed, stitches left open)."""
    P = np.asarray(P, np.float64); S = np.asarray(stitches, int).reshape(-1, 2); n = len(P)
    gap = np.linalg.norm(P[S[:, 0]] - P[S[:, 1]], axis=1)
    use = S[gap <= max_gap]                               # a wider one is a failed simulation, not a loose stitch: kept
    group = np.arange(n)
    def root(i):
        while group[i] != i: group[i] = group[group[i]]; i = group[i]
        return i
    for a, b in use: group[root(a)] = root(b)             # several panels can meet in one point (the crotch)
    pinned = np.unique(use); g = np.array([root(i) for i in pinned])
    move = np.zeros((n, 3))
    if len(pinned):
        u, inv = np.unique(g, return_inverse=True)
        mid = np.stack([np.bincount(inv, P[pinned, c]) for c in range(3)], 1) / np.bincount(inv)[:, None]
        move[pinned] = mid[inv] - P[pinned]
    E = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1), axis=0)
    fixed = np.zeros(n, bool); fixed[pinned] = True
    ring = np.full(n, rings + 1); ring[pinned] = 0
    for _ in range(rings):                                # distance from the seam, in neighbours
        np.minimum.at(ring, E[:, 0], ring[E[:, 1]] + 1); np.minimum.at(ring, E[:, 1], ring[E[:, 0]] + 1)
    deg = np.maximum(np.bincount(E.ravel(), minlength=n), 1)[:, None]
    free = (~fixed) & (ring <= rings); out = move.copy()
    for _ in range(4 * rings):                            # the move spreads smoothly from the seam to nothing
        s = np.zeros((n, 3)); np.add.at(s, E[:, 0], out[E[:, 1]]); np.add.at(s, E[:, 1], out[E[:, 0]])
        out = np.where(free[:, None], s / deg, move)
    return (P + out).astype(np.float32), int((gap[gap <= max_gap] > 1e-4).sum()), int((gap > max_gap).sum())
