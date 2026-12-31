"""Close the tiny holes (8 points or fewer) where sleeve and body seams meet in a finished shirt file; skin showed through as dots.
Only adds triangles between points that are already there: no cloth moves, no measurement changes, body files stay as they are.
  <blender python> -P scripts/fitlab/close_holes.py <shirt.glb | shirt.glb.gz | shop-page size folder with base.json> ...
A .glb keeps its old face list inside (extras.faces_before = the old accessor), so it can be undone. Safe to run twice."""
import gzip, json, os, struct, sys
from collections import defaultdict
import numpy as np
T = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5122: '<i2', 5121: 'u1', 5120: 'i1'}; W = dict(SCALAR=1, VEC2=2, VEC3=3)

def read(j, b, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(T[a['componentType']]); w = W[a['type']]
    return np.ndarray((a['count'], w), t, b, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', t.itemsize * w), t.itemsize)).copy()

def fills(parts):
    """parts: [(points, triangles)] -> per part the new triangles"""
    off = np.cumsum([0] + [len(p) for p, _ in parts]); P = np.vstack([np.asarray(p, float) for p, _ in parts]); own = np.repeat(range(len(parts)), np.diff(off))
    inv = np.unique(P, axis=0, return_inverse=True)[1].ravel(); F = inv[np.vstack([t + off[k] for k, (_, t) in enumerate(parts)])]
    E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); have = {tuple(e) for e in E.tolist()}
    nxt = defaultdict(list); [nxt[b].append(a) for a, b in have if (b, a) not in have]      # the rim, walked the way the new faces must turn
    at = defaultdict(dict); [at[g].setdefault(int(own[i]), i) for i, g in enumerate(inv.tolist())]
    seen, new, n = set(), [[] for _ in parts], 0
    for s in list(nxt):
        if s in seen: continue
        ring, c = [], s
        while c not in ring and len(nxt[c]) == 1 and len(ring) < 400: ring.append(c); c = nxt[c][0]
        seen.update(ring)
        if c != s or not 3 <= len(ring) <= 8: continue
        # cut the hole into triangles that each belong to one part (a hole on the front/back seam uses both)
        def cut(i, e):
            if e - i < 2: return []
            for m in range(i + 1, e):
                k = next((k for k in range(len(parts)) if all(k in at[ring[x]] for x in (i, m, e))), None)
                l, r = (cut(i, m), cut(m, e)) if k is not None else (None, None)
                if l is not None and r is not None: return l + r + [(k, i, m, e)]
            return None
        tri = cut(0, len(ring) - 1)
        if tri is None: raise SystemExit(f'a hole of {len(ring)} points could not be shared between the parts')
        for k, *c3 in tri: new[k].append([at[ring[x]][k] - off[k] for x in c3])
        n += 1
    return [np.array(x, int).reshape(-1, 3) for x in new], n

def glb(path):
    raw = open(path, 'rb').read(); z = raw[:2] == b'\x1f\x8b'; raw = gzip.decompress(raw) if z else raw
    n = struct.unpack_from('<I', raw, 12)[0]; j = json.loads(raw[20:20 + n]); b = bytearray(raw[28 + n:]); total = 0
    for m in j['meshes']:
        pr = m['primitives']; new, c = fills([(read(j, b, q['attributes']['POSITION']), read(j, b, q['indices']).reshape(-1, 3).astype(int)) for q in pr]); total += c
        for q, x in zip(pr, new):
            if not len(x): continue
            a = dict(j['accessors'][q['indices']]); I = np.concatenate([read(j, b, q['indices']).ravel(), x.ravel()]).astype(T[a['componentType']])
            b += bytes(-len(b) % 4); j['bufferViews'].append(dict(buffer=0, byteOffset=len(b), byteLength=I.nbytes, target=34963)); b += I.tobytes()
            a.update(bufferView=len(j['bufferViews']) - 1, byteOffset=0, count=len(I)); [a.pop(k, 0) for k in ('min', 'max')]
            j['accessors'].append(a); q.setdefault('extras', {})['faces_before'] = q['indices']; q['indices'] = len(j['accessors']) - 1
    if not total: return 0
    b += bytes(-len(b) % 4); j['buffers'][0]['byteLength'] = len(b); h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    out = struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(b)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(b), b'BIN\0') + b
    save(path, gzip.compress(out, 9, mtime=0) if z else out); return total

def folder(d):
    j = json.load(open(f'{d}/base.json')); b = gzip.open(f'{d}/base.bin.gz').read(); o, P, I, U = 0, [], [], []
    for p in j['parts']:
        t = '<u4' if p['index32'] else '<u2'; I.append(np.frombuffer(b, t, p['indices'], o).reshape(-1, 3)); o += I[-1].nbytes; U.append(b[o:o + p['verts'] * 4]); o += p['verts'] * 4
    assert o == len(b), (d, o, len(b))
    q = np.frombuffer(gzip.open(f'{d}/_base.bin.gz').read(), '<u2', offset=24).reshape(-1, 3); k = np.cumsum([0] + [p['verts'] for p in j['parts']])
    assert len(q) == k[-1]; new, n = fills([(q[k[i]:k[i + 1]], x.astype(int)) for i, x in enumerate(I)])
    if n:
        save(f'{d}/base.bin.gz', gzip.compress(b''.join(np.vstack([x, y.astype(x.dtype)]).tobytes() + u for x, y, u in zip(I, new, U)), 9, mtime=0))
        for p, y in zip(j['parts'], new): p['indices'] += y.size
        save(f'{d}/base.json', json.dumps(j).encode())
    return n

def save(p, x):
    with open(p + '.next', 'wb') as f: f.write(x)
    os.replace(p + '.next', p)

for p in sys.argv[1:]: print(folder(p) if os.path.isdir(p) else glb(p), 'holes closed', p, flush=True)
