// Rounder outlines (30 Dec 2026 reviews: "angular, polygon-like shoulders and arms", "stepped sleeves"): a mesh is drawn from a finer copy. An edge that
// bends gets a new point in its middle, on the curve its two ends' normals describe. The points it had stay where they are, so no garment, body or fit
// number changes. Straight edges are left alone: only the curved places cost triangles.
export type Rounded = { idx: Uint32Array; /** the two points each new point lies between */ from: Uint32Array; /** how far it is moved off their middle */ off: Float32Array; old: number };

/** The finer triangles for points P with normals N. tol = the smallest bend that is rounded (metres). */
export function roundPlan(P: ArrayLike<number>, N: ArrayLike<number>, idx: ArrayLike<number>, passes = 3, tol = 0.00012): Rounded {
  const old = P.length / 3, p = Array.from(P), n = Array.from(N), from: number[] = [], off: number[] = []; let tris = Array.from(idx);
  for (let pass = 0; pass < passes; pass++) {
    const mids = new Map<number, number>(), size = p.length / 3, next: number[] = [];
    const mid = (a: number, b: number) => {   // -1 = straight enough. The same answer from both sides of an edge and across a texture seam: no gaps
      const k = a < b ? a * size + b : b * size + a, was = mids.get(k); if (was !== undefined) return was;
      const A = a * 3, B = b * 3, ex = p[B] - p[A], ey = p[B + 1] - p[A + 1], ez = p[B + 2] - p[A + 2];
      const u = (ex * n[A] + ey * n[A + 1] + ez * n[A + 2]) / 8, w = (ex * n[B] + ey * n[B + 1] + ez * n[B + 2]) / 8;
      const d = [0, 1, 2].map(q => w * n[B + q] - u * n[A + q]), l = Math.hypot(d[0], d[1], d[2]), most = 0.12 * Math.hypot(ex, ey, ez);
      let v = -1;
      if (l > tol && n[A] * n[B] + n[A + 1] * n[B + 1] + n[A + 2] * n[B + 2] > 0) {   // a fold sharper than a right angle stays a fold
        const f = l > most ? most / l : 1, m = [0, 1, 2].map(q => n[A + q] + n[B + q]), s = Math.hypot(m[0], m[1], m[2]) || 1; v = p.length / 3;
        for (let q = 0; q < 3; q++) { p.push((p[A + q] + p[B + q]) / 2 + d[q] * f); n.push(m[q] / s); off.push(d[q] * f); }
        from.push(a, b);
      }
      mids.set(k, v); return v;
    };
    for (let t = 0; t < tris.length; t += 3) {
      let [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a);
      const cut = +(x >= 0) + +(y >= 0) + +(z >= 0);
      if (!cut) { next.push(a, b, c); continue; }
      if (cut === 3) { next.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      while (cut === 1 ? x < 0 : z >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x];   // turned so that the cut edge is a-b, or the uncut one c-a
      if (cut === 1) next.push(a, x, c, x, b, c); else next.push(x, b, y, a, x, y, a, y, c);
    }
    const same = next.length === tris.length; tris = next; if (same) break;
  }
  return { idx: Uint32Array.from(tris), from: Uint32Array.from(from), off: Float32Array.from(off), old };
}
/** One kind of point data for the finer copy: the old values, then the middles (position: plus the move; normal: length 1). */
export function roundData(R: Rounded, A: ArrayLike<number>, wide: number, kind: 'position' | 'normal' | '' = ''): Float32Array {
  const out = new Float32Array((R.old + R.from.length / 2) * wide); for (let i = 0; i < R.old * wide; i++) out[i] = A[i];
  for (let v = 0; v < R.from.length / 2; v++) {
    const a = R.from[v * 2] * wide, b = R.from[v * 2 + 1] * wide, o = (R.old + v) * wide; let l = 0;
    for (let q = 0; q < wide; q++) { out[o + q] = (out[a + q] + out[b + q]) / 2 + (kind === 'position' ? R.off[v * 3 + q] : 0); l += out[o + q] ** 2; }
    if (kind === 'normal' && l) { l = Math.sqrt(l); for (let q = 0; q < wide; q++) out[o + q] /= l; }
  }
  return out;
}

type Mesh = import('three').Mesh;
type Copy = Mesh & { userData: { round: { plan: Rounded; seen: Map<string, readonly [object, number]> } } };
/** Draws a mesh from its finer copy; the mesh itself stays, undrawn, for everything that reads or paints it (roundFresh carries that over). */
export function drawRound(THREE: typeof import('three'), m: Mesh) {
  const c = new THREE.Mesh(new THREE.BufferGeometry(), m.material) as unknown as Copy; c.name = 'rounded'; c.renderOrder = m.renderOrder;
  c.userData.round = { plan: null as unknown as Rounded, seen: new Map() }; m.layers.set(1); m.add(c); copyOver(THREE, m, c);
}
function copyOver(THREE: typeof import('three'), m: Mesh, c: Copy) {
  const { seen } = c.userData.round, g = m.geometry, at = (k: string) => (k === 'index' ? g.index! : g.getAttribute(k)) as import('three').BufferAttribute;
  const isNew = (k: string) => { const a = at(k), s = seen.get(k); return !s || s[0] !== a || s[1] !== a.version; }, mark = (k: string) => seen.set(k, [at(k), at(k).version]);
  if (isNew('index') || isNew('position') || isNew('normal')) {
    c.userData.round.plan = roundPlan(at('position').array, at('normal').array, g.index!.array); seen.clear(); mark('index');
    c.geometry.setIndex(new THREE.BufferAttribute(c.userData.round.plan.idx, 1));
  }
  for (const k of Object.keys(g.attributes)) if (isNew(k)) {
    const a = at(k), data = roundData(c.userData.round.plan, a.array, a.itemSize, k === 'position' || k === 'normal' ? k : ''), was = c.geometry.getAttribute(k) as import('three').BufferAttribute | undefined;
    if (was && was.array.length === data.length) { was.array.set(data); was.needsUpdate = true; } else c.geometry.setAttribute(k, new THREE.BufferAttribute(data, a.itemSize));
    mark(k);
  }
  if (c.material !== m.material) c.material = m.material;
}
/** Before each picture: what was painted on the meshes since (her hair's shade, a hairline) goes onto their finer copies. */
export function roundFresh(THREE: typeof import('three'), g: import('three').Object3D) {
  g.traverse(o => { if (o.name === 'rounded' && o.parent) copyOver(THREE, o.parent as Mesh, o as unknown as Copy); });
}
