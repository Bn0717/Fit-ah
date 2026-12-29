// app/fit-widget/stitch.ts
// The sewn hem of a tee: a line of stitching 2 cm above the bottom edge and the sleeve edges, as on the real garment.
// Only the distance to the edge is worked out here (one number per point); the viewer's shader draws the line, nothing is
// moved and no picture file is needed. No imports: tests load this file on its own.

/** Distance (m) of every point to the nearest sewn edge, along the cloth, up to `far` (then `far`). Sewn edges = the cloth's open
 *  edges, without the neck (the open edge that sits highest). P: x y z in metres, idx: triangles. */
export function hemDistance(P: ArrayLike<number>, idx: ArrayLike<number>, far = 0.05): Float32Array {
  const n = P.length / 3, same = new Int32Array(n), at = new Map<string, number>();
  // points are doubled along texture seams: the ones at one spot are one point of the cloth
  for (let i = 0; i < n; i++) { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`, j = at.get(k); if (j === undefined) { at.set(k, i); same[i] = i; } else same[i] = j; }
  const count = new Map<number, number>(), near: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; if (a === b) continue;
    const k = Math.min(a, b) * n + Math.max(a, b), c = count.get(k) ?? 0; count.set(k, c + 1); if (!c) { near[a].push(b); near[b].push(a); }
  }
  // the open edges, joined into loops
  const up = new Map<number, number>(), root = (i: number): number => { let r = i; while (up.get(r) !== r) r = up.get(r)!; return r; };
  for (const [k, c] of count) if (c === 1) { const a = Math.floor(k / n), b = k % n; for (const v of [a, b]) if (!up.has(v)) up.set(v, v); up.set(root(a), root(b)); }
  const loops = new Map<number, number[]>(); for (const v of up.keys()) { const r = root(v); loops.set(r, [...(loops.get(r) ?? []), v]); }
  const real = [...loops.values()].filter(l => l.length >= 8), top = (l: number[]) => l.reduce((t, v) => t + P[v * 3 + 1], 0) / l.length;
  const neck = real.reduce<number[] | null>((b, l) => (!b || top(l) > top(b) ? l : b), null);
  const D = new Float32Array(n).fill(far); let edge: number[] = [];
  for (const l of real) if (l !== neck) for (const v of l) { D[v] = 0; edge.push(v); }
  while (edge.length) {   // outwards from the edges; a point is looked at again when a shorter way is found
    const next: number[] = [];
    for (const a of edge) for (const b of near[a]) {
      const d = D[a] + Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      if (d < D[b] - 1e-6) { D[b] = d; next.push(b); }
    }
    edge = next;
  }
  for (let i = 0; i < n; i++) D[i] = D[same[i]];
  return D;
}

/** Triangles lying the wrong way round in a fold (seen as a black dot on a white shoulder) are turned back: their two last corners
 *  change places. N: the smooth normals of the same points. Returns idx itself when there are none. */
export function turnBack<T extends Uint16Array | Uint32Array>(P: ArrayLike<number>, N: ArrayLike<number>, idx: T): T {
  let out: T | null = null;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const s = (uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]);
    if (s < 0) { out ??= idx.slice() as T; out[t + 1] = idx[t + 2]; out[t + 2] = idx[t + 1]; }
  }
  return out ?? idx;
}
