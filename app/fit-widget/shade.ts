// app/fit-widget/shade.ts
// Soft shade from the light that comes from all round (women's fitting room): how much of the open room each point of her skin and
// clothes can see. Dark under a hem, in the armpits, between the legs; without it the clothes looked pasted on her (30 Dec 2026).
// Points only (cloth and skin are ~1 cm meshes): from each of DIRS directions the nearest point per small square (CELL) is kept, and what lies
// clearly behind it is in its shade. No imports: tests load this file on its own.
export type Shaded = { P: ArrayLike<number>; N: ArrayLike<number> };
const DIRS = 64;

/** The directions light comes from: all of the upper half and a little from below (the floor gives some back). */
function sky(): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let k = 0; k < DIRS; k++) {
    const y = 1 - (k + 0.5) / DIRS * 1.5, r = Math.sqrt(Math.max(0, 1 - y * y)), a = k * Math.PI * (3 - Math.sqrt(5));   // y from 1 to -0.5
    out.push([Math.cos(a) * r, y, Math.sin(a) * r, y > 0 ? 1 : 0.5]);
  }
  return out;
}

/** Per point 0 (sees nothing) to 1 (sees all it could with nothing round it). by = what throws the shade (all the parts together);
 *  near = how far behind the nearest point it must be, metres (cloth lying on skin must not shade itself). */
export function skyShade(of: Shaded[], by: ArrayLike<number>[], near = 0.02, CELL = 0.02): Float32Array[] {
  const got = of.map(s => new Float32Array(s.P.length / 3)), all = of.map(s => new Float32Array(s.P.length / 3));
  for (const [dx, dy, dz, w] of sky()) {
    // two axes across the direction
    const h = Math.hypot(dx, dz) || 1, ux = h > 1e-3 ? dz / h : 1, uz = h > 1e-3 ? -dx / h : 0, vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const P of by) for (let i = 0; i < P.length; i += 3) {
      const u = P[i] * ux + P[i + 2] * uz, v = P[i] * vx + P[i + 1] * vy + P[i + 2] * vz;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const W = Math.ceil((u1 - u0) / CELL) + 3, H = Math.ceil((v1 - v0) / CELL) + 3, D = new Float32Array(W * H).fill(-Infinity);
    for (const P of by) for (let i = 0; i < P.length; i += 3) {
      const u = P[i] * ux + P[i + 2] * uz, v = P[i] * vx + P[i + 1] * vy + P[i + 2] * vz, d = P[i] * dx + P[i + 1] * dy + P[i + 2] * dz;
      const k = (((v - v0) / CELL + 1) | 0) * W + (((u - u0) / CELL + 1) | 0); if (d > D[k]) D[k] = d;
    }
    of.forEach(({ P, N }, s) => {
      for (let i = 0, j = 0; i < P.length; i += 3, j++) {
        const c = (N[i] * dx + N[i + 1] * dy + N[i + 2] * dz) * w; if (c <= 0) continue;
        all[s][j] += c;
        // a little out from the surface, so its own neighbours do not shade it
        const x = P[i] + N[i] * near, y = P[i + 1] + N[i + 1] * near, z = P[i + 2] + N[i + 2] * near, d = x * dx + y * dy + z * dz + near;
        const u = (x * ux + z * uz - u0) / CELL + 0.5, v = (x * vx + y * vy + z * vz - v0) / CELL + 0.5, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
        let open = 0;   // the four squares round it, weighed: soft edges
        for (let q = 0; q < 4; q++) {
          const cu = a + (q & 1), cv = b + (q >> 1), k = (q & 1 ? f : 1 - f) * (q >> 1 ? g : 1 - g);
          if (cu < 0 || cv < 0 || cu >= W || cv >= H || D[cv * W + cu] <= d) open += k;
        }
        got[s][j] += c * open;
      }
    });
  }
  return got.map((g, s) => g.map((v, j) => (all[s][j] ? v / all[s][j] : 1)));
}

/** The shade evened out over the cloth (each pass: a point and its neighbours). same = points doubled along seams share a value. */
export function evenOut(v: Float32Array, idx: ArrayLike<number>, P: ArrayLike<number>, passes = 2): Float32Array {
  const n = v.length, at = new Map<string, number>(), same = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`, j = at.get(k); if (j === undefined) at.set(k, i); same[i] = j ?? i; }
  let w = v.slice();
  for (let pass = 0; pass < passes; pass++) {
    const s = new Float32Array(n), c = new Float32Array(n);
    for (let i = 0; i < n; i++) { s[same[i]] += w[i]; c[same[i]]++; }
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; s[a] += w[b]; s[b] += w[a]; c[a]++; c[b]++; }
    w = w.map((_, i) => s[same[i]] / c[same[i]]);
  }
  return w;
}

/** The soft shadow on the floor under her: a square of side x side metres, n x n values 0 (none) to 1, row 0 at the back (-z). */
export function floorShade(parts: ArrayLike<number>[], side = 1.6, n = 96): Float32Array {
  const pts: number[] = []; for (const P of parts) for (let i = 0; i < P.length; i += 9) if (P[i + 1] < 1.1) pts.push(P[i], Math.max(0.005, P[i + 1]), P[i + 2]);
  // what covers each square from above, felt less the higher it is; then blurred by its height's softness (three layers)
  const out = new Float32Array(n * n), cell = side / n;
  for (const [lo, hi, blur, power] of [[0, 0.04, 1, 0.45], [0.04, 0.3, 3, 0.24], [0.3, 1.1, 8, 0.2]] as const) {
    let L = new Float32Array(n * n);
    for (let i = 0; i < pts.length; i += 3) {
      if (pts[i + 1] < lo || pts[i + 1] >= hi) continue;
      const a = Math.floor((pts[i] + side / 2) / cell), b = Math.floor((pts[i + 2] + side / 2) / cell); if (a >= 0 && b >= 0 && a < n && b < n) L[b * n + a] = 1;
    }
    for (let pass = 0; pass < 3; pass++) for (const [sx, sy] of [[1, 0], [0, 1]]) {
      const M = new Float32Array(n * n);
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { let t = 0; for (let k = -blur; k <= blur; k++) { const x = a + k * sx, y = b + k * sy; if (x >= 0 && y >= 0 && x < n && y < n) t += L[y * n + x]; } M[b * n + a] = t / (2 * blur + 1); }
      L = M;
    }
    for (let i = 0; i < out.length; i++) out[i] = 1 - (1 - out[i]) * (1 - Math.min(1, L[i] * 1.6) * power);
  }
  return out;
}

/** A tee's surface directions evened out over ~3 cm, for its light only: where the cloth leaves the bust the simulated sheet turns in
 *  one row of points, and the light drew a straight line across her chest. Mostly the up-and-down turn: hanging folds turn sideways, they stay. N and P: all parts together. */
export function softTurn(N: ArrayLike<number>, idx: ArrayLike<number>, P: ArrayLike<number>, passes = 8): Float32Array {
  const n = N.length / 3, out = new Float32Array(N.length);
  const axes = [0, 1, 2].map(a => evenOut(Float32Array.from({ length: n }, (_, i) => N[i * 3 + a]), idx, P, passes));
  for (let i = 0; i < n; i++) {
    const v = [0, 1, 2].map(a => { const k = a === 1 ? 0.8 : 0.15; return axes[a][i] * k + N[i * 3 + a] * (1 - k); }), l = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let a = 0; a < 3; a++) out[i * 3 + a] = v[a] / l;
  }
  return out;
}

/** The shadow a tee's hem lays on the pants just under it: per pants point 1 (none) down to 1 - depth right at the hem. */
export function underHem(pants: ArrayLike<number>, tee: ArrayLike<number>, depth = 0.42, reach = 0.02): Float32Array {
  const A = 72; let lo = Infinity, cx = 0, cz = 0, c = 0;
  for (let i = 1; i < tee.length; i += 3) lo = Math.min(lo, tee[i]);
  for (let i = 0; i < tee.length; i += 3) if (tee[i + 1] < lo + 0.12) { cx += tee[i]; cz += tee[i + 2]; c++; }
  cx /= c; cz /= c;
  const at = (x: number, z: number) => (Math.atan2(z - cz, x - cx) / (2 * Math.PI) + 0.5) * A, hem = new Float32Array(A).fill(Infinity);
  for (let i = 0; i < tee.length; i += 3) if (tee[i + 1] < lo + 0.12) { const a = Math.floor(at(tee[i], tee[i + 2])) % A; hem[a] = Math.min(hem[a], tee[i + 1]); }
  for (let a = 0; a < A; a++) if (!Number.isFinite(hem[a])) hem[a] = lo;
  return Float32Array.from({ length: pants.length / 3 }, (_, i) => {
    const u = at(pants[i * 3], pants[i * 3 + 2]) - 0.5, a = Math.floor(u), f = u - a, y = hem[(a + A) % A] * (1 - f) + hem[(a + 1 + A) % A] * f;
    return 1 - depth * Math.min(1, Math.exp(-(y - pants[i * 3 + 1]) / reach));
  });
}

/** The soft shadow hair throws on the skin, from a wide light in front and above (30 Dec 2026 reviews: "helmet", "cut-out": the fringe lay on the
 *  forehead without any shadow). For each skin point, 0 = lit, 1 = in full shadow. The hair is drawn as seen from the light, once for each of a few directions
 *  across that light, on a CELL grid; hair further off than `reach` no longer counts. Metres. */
export function hairShadow(P: ArrayLike<number>, hair: { P: ArrayLike<number>; idx: ArrayLike<number> }[], reach = 0.06, CELL = 0.0015): Float32Array {
  const n = P.length / 3, out = new Float32Array(n), DIRS = [[0, 0.75], [0, 0.4], [0, 1.15], [0.3, 0.6], [-0.3, 0.6], [0.3, 0.95], [-0.3, 0.95], [0.55, 0.75], [-0.55, 0.75]];
  for (const [dx, dy] of DIRS) {
    const l = Math.hypot(dx, dy, 1), L = [dx / l, dy / l, 1 / l], k = Math.hypot(L[0], L[2]), U = [L[2] / k, 0, -L[0] / k], V = [L[1] * U[2], L[2] * U[0] - L[0] * U[2], -L[1] * U[0]];
    const at = (A: ArrayLike<number>, i: number, W: number[]) => A[i * 3] * W[0] + A[i * 3 + 1] * W[1] + A[i * 3 + 2] * W[2];
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const h of hair) for (let i = 0; i < h.P.length / 3; i++) { const u = at(h.P, i, U), v = at(h.P, i, V); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if (!(u1 > u0)) return out;
    const w = Math.ceil((u1 - u0) / CELL) + 1, H = Math.ceil((v1 - v0) / CELL) + 1, map = new Float32Array(w * H).fill(-Infinity);
    for (const h of hair) for (let f = 0; f < h.idx.length; f += 3) {
      const [a, b, c] = [0, 1, 2].map(e => { const i = h.idx[f + e]; return [(at(h.P, i, U) - u0) / CELL, (at(h.P, i, V) - v0) / CELL, at(h.P, i, L)]; });
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.ceil(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.ceil(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const d = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]), q = y * w + x; if (d > map[q]) map[q] = d;
      }
    }
    for (let i = 0; i < n; i++) {
      const x = (at(P, i, U) - u0) / CELL, y = (at(P, i, V) - v0) / CELL, d = at(P, i, L); let hit = 0;
      for (let j = -2; j <= 2; j += 2) for (let e = -2; e <= 2; e += 2) {   // 3 mm each way: no jagged edge between the skin's own points
        const X = Math.round(x + e), Y = Math.round(y + j); if (X < 0 || Y < 0 || X >= w || Y >= H) continue;
        const far = map[Y * w + X] - d; if (far > 0.0015 && far < reach) hit += Math.min(1, far / 0.008) * (1 - (far / reach) ** 2);   // hair lying flat on the skin throws hardly any (a brown band beside a ponytail)
      }
      out[i] += hit / 9 / DIRS.length;
    }
  }
  return out;
}

/** How many cm the tee is wider round than she is, at her waist: its loose folds are drawn from this (none on a tee that lies on her).
 *  Seen from the middle, the outermost point of cloth and skin in each of 24 directions; arms are outside the tee and left out. */
export function spareCloth(tee: ArrayLike<number>, skin: ArrayLike<number>): number {
  const S = 24; let top = -Infinity; for (let i = 1; i < tee.length; i += 3) top = Math.max(top, tee[i]);
  const ring = (P: ArrayLike<number>, out: Float64Array | null) => { const r = new Float64Array(S); for (let i = 0; i < P.length; i += 3) {
    const down = top - P[i + 1]; if (down < 0.32 || down > 0.42) continue;
    const k = Math.floor((Math.atan2(P[i], P[i + 2]) / (2 * Math.PI) + 1) * S) % S, d = Math.hypot(P[i], P[i + 2]); if (!out || d < out[k] + 0.005) r[k] = Math.max(r[k], d);
  } return r; };
  const t = ring(tee, null), b = ring(skin, t); let sum = 0, n = 0;
  for (let k = 0; k < S; k++) if (t[k] && b[k]) { sum += t[k] - b[k]; n++; }
  return n < S / 2 ? 0 : (sum / n) * 2 * Math.PI * 100;
}
