"""Underarm sleeve-flap measure for a drape npz (20 Dec 2026).

A flap = shirt cloth beside the torso, under the arm, hanging far from any body point. Arms-out plus bodies show white
sheets there. Reports the cloth area (vertex count share) more than FAR cm from the body, in the band from the armpit
down 18 cm, outside the torso's side. Run with Blender's python: python3 -I flap_check.py a.npz [b.npz ...]
"""
import sys
import numpy as np

FAR = 4.0  # cm

def nearest(a, b, chunk=2000):
    out = np.empty(len(a))
    for i in range(0, len(a), chunk):
        d = ((a[i:i + chunk, None, :] - b[None, :, :]) ** 2).sum(-1)
        out[i:i + chunk] = np.sqrt(d.min(1))
    return out

for p in sys.argv[1:]:
    z = np.load(p)
    B, S = z['Body'] * 100, z['Shirt'] * 100          # metres -> cm; z up, x across
    # armpit height: the lowest point where the body is still wider than the torso (arms out), roughly
    # per 1 cm slice: the torso edge = the first empty 1 cm bin out from the middle (arms out leave a gap under them);
    # the armpit = the highest slice that has that gap
    edge = {}
    for zc in range(int(B[:, 2].max() * 0.55), int(B[:, 2].max() * 0.85)):
        sl = np.abs(B[(B[:, 2] > zc - 0.5) & (B[:, 2] < zc + 0.5), 0])
        h = np.histogram(sl, bins=np.arange(0, 60, 1.0))[0]
        gap = np.where(h == 0)[0]
        if len(gap) and gap[0] + 1 < len(h) and h[gap[0] + 1:].sum() > 0: edge[zc] = gap[0]
    if not edge: print(p, 'no armpit gap found'); continue
    pit = max(edge)
    zi = np.clip(np.round(S[:, 2]).astype(int), min(edge), pit)
    e = np.array([edge.get(int(v), 99) for v in zi])
    band = S[(S[:, 2] <= pit) & (S[:, 2] > pit - 18) & (np.abs(S[:, 0]) > e + 1)]
    d = nearest(band, B[::2]) if len(band) else np.zeros(0)
    far = (d > FAR).sum()
    print(f"{p.split('/')[-1]:32s} band {len(band):5d}  far>{FAR:.0f}cm {far:5d} ({100 * far / max(1, len(S)):.2f}% of shirt)  max {d.max() if len(d) else 0:.1f} cm")
