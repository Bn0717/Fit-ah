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

export type Seams = { /** per point: metres to the nearest armhole seam (+ on the body, - on the sleeve), to the nearest shoulder or side seam (+ on the front), to the neck's edge */ d: Float32Array; /** the middle of the neck, x z */ neck: [number, number] };
/** Where a tee is sewn together. The two largest pieces of its pattern are its front and back; a seam is where one of them meets another
 *  piece. The mesh's own border there goes in small steps, a sewn line is a smooth curve: so each point is marked with its side of the
 *  seam, the marks run into each other a little over the cloth, and the seam is where they are even. null = no such pieces. */
export function seamDistance(P: ArrayLike<number>, idx: ArrayLike<number>, far = 0.03, passes = 16): Seams | null {
  const n = P.length / 3, d = new Float32Array(n * 3).fill(far), up = Int32Array.from({ length: n }, (_, i) => i), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < idx.length; t += 3) { up[root(idx[t])] = root(idx[t + 1]); up[root(idx[t])] = root(idx[t + 2]); }
  const many = new Map<number, [number, number]>(); for (let i = 0; i < n; i++) { const q = many.get(root(i)); if (q) { q[0]++; q[1] += P[i * 3 + 2]; } else many.set(root(i), [1, P[i * 3 + 2]]); }
  const big = [...many].sort((a, b) => b[1][0] - a[1][0]).slice(0, 2); if (big.length < 2 || big[1][1][0] < n * 0.05) return null;
  const [front, back] = big.sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]).map(q => q[0]);
  // one point per spot of the cloth, marked by all the pieces that have it
  const at = new Map<string, number>(), same = new Int32Array(n), body = new Float32Array(n), side = new Float32Array(n), held = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`, j = at.get(k) ?? i, r = root(i); at.set(k, j); same[i] = j;
    held[j]++; body[j] += r === front || r === back ? 1 : -1; side[j] += r === front ? 1 : r === back ? -1 : 0;
  }
  for (let i = 0; i < n; i++) if (held[i]) { body[i] /= held[i]; side[i] /= held[i]; }
  const seen = new Map<number, number>(), pairs: number[] = [], near = new Float32Array(n);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; if (a === b) continue;
    const k = Math.min(a, b) * n + Math.max(a, b), c = seen.get(k) ?? 0; seen.set(k, c + 1); if (!c) { pairs.push(a, b); near[a]++; near[b]++; }
  }
  const run = (f: Float32Array, times: number, still?: Set<number>) => {
    const sum = new Float32Array(n);
    for (let q = 0; q < times; q++) {
      sum.fill(0); for (let e = 0; e < pairs.length; e += 2) { const a = pairs[e], b = pairs[e + 1], v = f[b] - f[a]; sum[a] += v; sum[b] -= v; }
      for (let i = 0; i < n; i++) if (near[i] && !still?.has(i)) f[i] += (0.6 * sum[i]) / near[i];
    }
  };
  // how fast the mark changes along the cloth turns it into metres
  const metres = (f: Float32Array, col: number) => {
    const g = new Float32Array(n), w = new Float32Array(n);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [same[idx[t]], same[idx[t + 1]], same[idx[t + 2]]], u = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]), v = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k]);
      const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], D = uu * vv - uv * uv; if (D < 1e-14) continue;
      const p = f[b] - f[a], q = f[c] - f[a], l = Math.sqrt(Math.max(0, (vv * p * p - 2 * uv * p * q + uu * q * q) / D)), area = Math.sqrt(D); for (const i of [a, b, c]) { g[i] += l * area; w[i] += area; }
    }
    for (let i = 0; i < n; i++) if (w[i]) g[i] /= w[i];
    run(g, 2); for (let i = 0; i < n; i++) if (held[i]) d[i * 3 + col] = Math.max(-far, Math.min(far, f[i] / Math.max(g[i], 1e-3)));
  };
  run(body, passes); run(side, passes); metres(body, 0); metres(side, 1);
  let hi = -Infinity; for (let i = 1; i < P.length; i += 3) hi = Math.max(hi, P[i]);
  const neck = new Set<number>(); for (const [k, c] of seen) if (c === 1) for (const v of [Math.floor(k / n), k % n]) if (P[v * 3 + 1] > hi - 0.13 && Math.abs(P[v * 3]) < 0.13) neck.add(v);
  let cx = 0, cz = 0; for (const v of neck) { cx += P[v * 3] / neck.size; cz += P[v * 3 + 2] / neck.size; }
  // the collar: straight to the nearest place on its edge
  const N = new Float32Array(n).fill(far * 2), rim = [...neck];
  for (let i = 0; i < n; i++) if (held[i] && P[i * 3 + 1] > hi - 0.2 && Math.abs(P[i * 3]) < 0.18) for (const v of rim) { const l = Math.hypot(P[i * 3] - P[v * 3], P[i * 3 + 1] - P[v * 3 + 1], P[i * 3 + 2] - P[v * 3 + 2]); if (l < N[i]) N[i] = l; }
  run(N, 2, neck); for (let i = 0; i < n; i++) d[i * 3 + 2] = Math.min(far, N[i]);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) d[i * 3 + k] = d[same[i] * 3 + k];
  return { d, neck: [cx, cz] };
}

/** Her walking tee's sewn edges, pressed: the simulation leaves the cloth crinkled in the few rows of points where sleeve and body meet.
 *  strength = per point how much it takes part (1 at the seam, 0 from 3 cm on). Returns a function that evens those points out in place. */
export function pressSeams(rest: ArrayLike<number>, idx: ArrayLike<number>, armhole: (i: number) => number, passes = 12): (P: Float32Array) => void {
  const n = rest.length / 3, at = new Map<string, number>(), same = new Int32Array(n), near = new Map<number, Set<number>>();
  for (let i = 0; i < n; i++) { const k = `${rest[i * 3].toFixed(4)},${rest[i * 3 + 1].toFixed(4)},${rest[i * 3 + 2].toFixed(4)}`, j = at.get(k) ?? i; at.set(k, j); same[i] = j; }
  const part = (i: number) => { const v = Math.max(0, 1 - Math.abs(armhole(i)) / 0.03); return v * v * (3 - 2 * v); }, open = new Map<number, number>();
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; if (a === b) continue;
    for (const [x, y] of [[a, b], [b, a]]) if (part(x) > 0) { const l = near.get(x); if (l) l.add(y); else near.set(x, new Set([y])); }
    const k = Math.min(a, b) * n + Math.max(a, b); open.set(k, (open.get(k) ?? 0) + 1);
  }
  for (const [k, c] of open) if (c === 1) { near.delete(Math.floor(k / n)); near.delete(k % n); }   // the open edges (neck, sleeves) stay where they are
  const who = [...near].map(([i, l]) => ({ i, l: [...l], f: 0.6 * part(i) })), next = new Float32Array(who.length * 3);
  const twins: number[] = []; for (let i = 0; i < n; i++) if (same[i] !== i && near.has(same[i])) twins.push(i, same[i]);
  return P => {
    for (let q = 0; q < passes; q++) {
      who.forEach(({ i, l, f }, j) => { for (let k = 0; k < 3; k++) { let s = 0; for (const b of l) s += P[b * 3 + k]; next[j * 3 + k] = P[i * 3 + k] + f * (s / l.length - P[i * 3 + k]); } });
      who.forEach(({ i }, j) => { P[i * 3] = next[j * 3]; P[i * 3 + 1] = next[j * 3 + 1]; P[i * 3 + 2] = next[j * 3 + 2]; });
    }
    for (let e = 0; e < twins.length; e += 2) for (let k = 0; k < 3; k++) P[twins[e] * 3 + k] = P[twins[e + 1] * 3 + k];
  };
}
