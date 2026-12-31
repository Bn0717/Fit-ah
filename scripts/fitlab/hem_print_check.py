"""Is the print smeared near the hem? For the lowest 4 cm of each leg and piece: the share of cloth where the picture is stretched more than 4 times
as much one way as the other. python -I scripts/fitlab/hem_print_check.py <product folder> [limit %]   exit 1 = some leg is over the limit (10 %)."""
import glob, gzip, json, os, sys, numpy as np
root, limit = sys.argv[1].rstrip('/'), float(sys.argv[2]) if len(sys.argv) > 2 else 10.0; bad = 0; worst = {}
for d in sorted(glob.glob(root + '/*/*/')):
    if not os.path.exists(d + 'base.json'): continue
    base = json.load(open(d + 'base.json')); raw = gzip.open(d + 'base.bin.gz').read(); f = [x for x in sorted(os.listdir(d)) if x.startswith('h160')][0]
    r = gzip.open(d + f).read(); h = np.frombuffer(r, np.float32, 6); P = np.frombuffer(r, np.uint16, offset=24).reshape(-1, 3) * h[3:] + h[:3]; o = vo = 0
    for k, p in enumerate(base['parts']):
        t = np.uint32 if p['index32'] else np.uint16; F = np.frombuffer(raw, t, p['indices'], o).astype(int).reshape(-1, 3); o += p['indices'] * t().itemsize
        uv = np.frombuffer(raw, np.uint16, p['verts'] * 2, o).reshape(-1, 2) / 65535; o += p['verts'] * 4; X = P[vo:vo + p['verts']]; vo += p['verts']
        a, b, U, V = X[F[:, 1]] - X[F[:, 0]], X[F[:, 2]] - X[F[:, 0]], uv[F[:, 1]] - uv[F[:, 0]], uv[F[:, 2]] - uv[F[:, 0]]
        ex = a / np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]; n = np.cross(a, b); area = np.linalg.norm(n, axis=1) / 2; ey = np.cross(n / np.maximum(2 * area, 1e-12)[:, None], ex)
        A = np.stack([np.stack([(a * ex).sum(1), (b * ex).sum(1)], 1), np.stack([(a * ey).sum(1), (b * ey).sum(1)], 1)], 1); ok = area > 1e-8
        J = np.zeros_like(A); J[ok] = np.stack([U, V], 2)[ok] @ np.linalg.inv(A[ok]); s = np.linalg.svd(J, compute_uv=False); ratio = s[:, 0] / np.maximum(s[:, 1], 1e-6)
        mid = X[F].mean(1); v = uv[F, 1].mean(1)
        for leg, w in (('right', mid[:, 0] < 0), ('left', mid[:, 0] >= 0)):
            m = ok & w & (mid[:, 1] < .35); m &= v > v[m].max() - 0.03; pct = 100 * area[m & (ratio > 4)].sum() / area[m].sum(); worst[(d[len(root) + 1:-1], ('front', 'back')[k], leg)] = pct
for key, pct in sorted(worst.items(), key=lambda q: -q[1])[:6]: print(f'{pct:5.1f} %', *key)
n = sum(p > limit for p in worst.values()); print(f'{os.path.basename(root)}: {n} of {len(worst)} leg pieces over {limit:.0f} %'); sys.exit(n > 0)
