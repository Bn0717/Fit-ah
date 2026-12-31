// app/fit-widget/strands.ts
// Single fine hairs over the hair cards (30 Dec 2026 reviews: "a hard helmet with a cut-out edge"). The cards are a few smooth sheets;
// real hair has loose hairs along its outline, ends that are not cut with a ruler, and short soft hairs at the hairline. They follow the
// strands painted in the style's own picture. Picture only; women's fitting room only.
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function rng(seed: number) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The way the painted strands run, per picture point: (cos 2a, sin 2a) of their angle and how sure it is. px = RGBA bytes, n x n. */
export function paintedFlow(px: ArrayLike<number>, n: number, blur = 3): { c: Float32Array; s: Float32Array; a: Float32Array } {
  const L = new Float32Array(n * n), a = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { L[i] = lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) / 255; a[i] = px[i * 4 + 3] / 255; }
  // evened out over R points each way (a running sum: any R costs the same)
  const even = (q: Float32Array, R: number): Float32Array => {
    let v: Float32Array = q; for (const [d, e] of [[1, n], [n, 1]]) { const o = new Float32Array(n * n); for (let l = 0; l < n; l++) { let sum = 0; for (let k = -R; k < n; k++) { if (k + R < n) sum += v[l * e + (k + R) * d]; if (k - R - 1 >= 0) sum -= v[l * e + (k - R - 1) * d]; if (k >= 0) o[l * e + k * d] = sum / (2 * R + 1); } } v = o; }
    return v;
  };
  // only the fine strands: the picture's broad light and dark (its painted shine) runs across them
  const wide = even(L, Math.max(2, n >> 7)); for (let i = 0; i < n * n; i++) L[i] -= wide[i];
  let c: Float32Array = new Float32Array(n * n), s: Float32Array = new Float32Array(n * n);
  for (let y = 1; y + 1 < n; y++) for (let x = 1; x + 1 < n; x++) {
    const i = y * n + x; if (Math.min(a[i], a[i - 1], a[i + 1], a[i - n], a[i + n]) < 0.9) continue;   // the cut-out's own edge is not a strand
    const gx = L[i + 1] - L[i - 1], gy = L[i + n] - L[i - n]; c[i] = gy * gy - gx * gx; s[i] = -2 * gx * gy;   // across the change in light = along the strand
  }
  for (let k = 0; k < blur; k++) { c = even(c, 3); s = even(s, 3); }
  // a smooth picture has faint strands and its slow light and dark would bend the hairs in waves: there the wider neighbourhood decides
  const R = Math.max(4, n >> 4), cw = even(even(c, R), R), sw = even(even(s, R), R);
  for (let i = 0; i < n * n; i++) { const l = Math.hypot(c[i], s[i]) || 1, m = Math.hypot(cw[i], sw[i]) || 1, own = Math.min(1, Math.max(0, l / m - 0.6)) * 0.5; if (m < 1e-9) continue; c[i] = (c[i] / l) * own + cw[i] / m; s[i] = (s[i] / l) * own + sw[i] / m; }
  return { c, s, a };
}

export type Hairs = { pos: Float32Array; along: Float32Array; side: Float32Array; tone: Float32Array; idx: number[]; count: number };
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** lines -> ribbons: each point twice (side -1 / +1); tone = [light, alpha] per point */
function ribbons(lines: { P: V[]; light: number; from: number; to: number; alpha: number }[]): Hairs {
  const n = lines.reduce((k, l) => k + l.P.length * 2, 0), pos = new Float32Array(n * 3), along = new Float32Array(n * 3), side = new Float32Array(n), tone = new Float32Array(n * 2), idx: number[] = []; let o = 0;
  for (const l of lines) {
    const m = l.P.length;
    for (let i = 0; i < m; i++) {
      const t = unit(sub(l.P[Math.min(m - 1, i + 1)], l.P[Math.max(0, i - 1)])), f = i / (m - 1), fade = Math.min(1, f / Math.max(l.from, 1e-3), (1 - f) / Math.max(l.to, 1e-3));
      for (const s of [-1, 1]) { pos.set(l.P[i], o * 3); along.set(t, o * 3); side[o] = s; tone[o * 2] = l.light; tone[o * 2 + 1] = l.alpha * Math.max(0, fade); o++; }
      if (i) { const e = o - 4; idx.push(e, e + 1, e + 2, e + 2, e + 1, e + 3); }
    }
  }
  return { pos, along, side, tone, idx, count: lines.length };
}

/** tips = this many more that start just above the hair's lower edge, all round: a long bob ended like cut card.
 *  Loose hairs over one hair mesh (metres). flow = paintedFlow of its picture (n x n), centre = the middle of the head, crown = its top. */
export function looseHairs(P: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>, flow: ReturnType<typeof paintedFlow>, n: number, centre: V, crown: V, many = 1500, seed = 7, tips = 0): Hairs {
  const rand = rng(seed), T = idx.length / 3, p = (i: number): V => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  // neighbours over shared edges, by place (points are doubled along the picture's seams)
  const id = new Map<string, number>(), w = Array.from({ length: P.length / 3 }, (_, i) => { const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`; let v = id.get(k); if (v === undefined) id.set(k, v = id.size); return v; });
  const edge = new Map<number, number[]>(), ek = (a: number, b: number) => Math.min(a, b) * id.size + Math.max(a, b), area = new Float32Array(T); let sum = 0;
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < 3; k++) { const q = ek(w[idx[t * 3 + k]], w[idx[t * 3 + (k + 1) % 3]]), e = edge.get(q); if (e) e.push(t); else edge.set(q, [t]); }
    const a = p(idx[t * 3]), u = sub(p(idx[t * 3 + 1]), a), v = sub(p(idx[t * 3 + 2]), a); sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); area[t] = sum;
  }
  const at = (t: number, b: V) => { const u = b[0] * uv[idx[t * 3] * 2] + b[1] * uv[idx[t * 3 + 1] * 2] + b[2] * uv[idx[t * 3 + 2] * 2], v = b[0] * uv[idx[t * 3] * 2 + 1] + b[1] * uv[idx[t * 3 + 1] * 2 + 1] + b[2] * uv[idx[t * 3 + 2] * 2 + 1]; return Math.min(n - 1, Math.max(0, Math.floor(v * n))) * n + Math.min(n - 1, Math.max(0, Math.floor(u * n))); };
  // the painted direction in triangle t at picture point i, as a step in (b1, b2) and in space
  const way = (t: number, i: number): { d: V; db: [number, number] } | null => {
    if (Math.abs(flow.c[i]) + Math.abs(flow.s[i]) < 1e-9) return null;
    const g = Math.atan2(flow.s[i], flow.c[i]) / 2, du = Math.cos(g), dv = Math.sin(g), [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]];
    const bu = uv[b * 2] - uv[a * 2], bv = uv[b * 2 + 1] - uv[a * 2 + 1], cu = uv[c * 2] - uv[a * 2], cv = uv[c * 2 + 1] - uv[a * 2 + 1], D = bu * cv - bv * cu; if (Math.abs(D) < 1e-12) return null;
    const x = (du * cv - dv * cu) / D, y = (bu * dv - bv * du) / D, e = sub(p(b), p(a)), f = sub(p(c), p(a)), d: V = [e[0] * x + f[0] * y, e[1] * x + f[1] * y, e[2] * x + f[2] * y], l = Math.hypot(...d); if (l < 1e-9) return null;
    return { d: [d[0] / l, d[1] / l, d[2] / l], db: [x / l, y / l] };
  };
  const lines: Parameters<typeof ribbons>[0] = [];
  const round = (q: V) => Math.floor((Math.atan2(q[0] - centre[0], q[2] - centre[2]) / Math.PI + 1) * 20) % 40, low = new Float32Array(40).fill(Infinity);
  if (tips) for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) { const i = idx[t * 3 + k], b: V = [0, 0, 0]; b[k] = 1; const q = p(i), o = round(q); if (flow.a[at(t, b)] > 0.5) low[o] = Math.min(low[o], q[1]); }
  for (let k = 0; k < many * 4 + tips * 40 && lines.length < many + tips; k++) {
    const tip = lines.length >= many || k >= many * 4;
    let lo = 0, hi = T - 1; const r = rand() * sum; while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < r) lo = m + 1; else hi = m; }
    let t = lo, u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    let b: V = [1 - u - v, u, v]; if (flow.a[at(t, b)] < 0.8) continue;
    const want = 0.035 + 0.09 * rand(), Q: V[] = [], place = (): V => { const [a, c, d] = [p(idx[t * 3]), p(idx[t * 3 + 1]), p(idx[t * 3 + 2])]; return [0, 1, 2].map(j => a[j] * b[0] + c[j] * b[1] + d[j] * b[2]) as V; };
    const from = sub(place(), crown); if (Math.hypot(...from) < 0.045 || (tip && place()[1] > Math.min(low[round(place())] + 0.03, centre[1] - 0.02))) continue;   // on the crown the hair runs every way: hairs there were scribbles
    let dir: V = unit(from), len = 0, off = false; Q.push(place());
    for (let step = 0; step < 40 && len < want; step++) {
      const g = way(t, at(t, b)); if (!g) break;
      const s = dot(g.d, dir) < 0 ? -1 : 1, x = g.db[0] * s, y = g.db[1] * s, z = -x - y; if (step && dot(g.d, dir) * s < 0.3) break;   // a sharp turn: another lock
      // to the edge of this triangle, at most 1.2 cm
      let go = 0.012, out = -1; [z, x, y].forEach((q, j) => { if (q < -1e-9) { const m = -b[j] / q; if (m < go) { go = Math.max(0, m); out = j; } } });
      b = [b[0] + z * go, b[1] + x * go, b[2] + y * go]; dir = [g.d[0] * s, g.d[1] * s, g.d[2] * s]; len += go; if (go > 1e-4) Q.push(place());
      if (flow.a[at(t, b)] < 0.35) { off = true; break; }
      if (out >= 0) {
        const c1 = (out + 1) % 3, c2 = (out + 2) % 3, i1 = idx[t * 3 + c1], i2 = idx[t * 3 + c2], next = edge.get(ek(w[i1], w[i2]))?.find(q => q !== t); if (next === undefined) { off = true; break; }
        const nb: V = [0, 0, 0]; for (let j = 0; j < 3; j++) { const q = w[idx[next * 3 + j]]; if (q === w[i1]) nb[j] = b[c1]; else if (q === w[i2]) nb[j] = b[c2]; }
        const m = nb[0] + nb[1] + nb[2] || 1; b = [nb[0] / m, nb[1] / m, nb[2] / m]; t = next;
      }
    }
    if (len < (tip ? 0.004 : 0.015) || (tip && !off)) continue;
    // where the sheet ends the hair goes on a little, thinner, bending down: ends of different lengths
    if (off) { const more = tip ? 0.003 + 0.013 * rand() : 0.004 + 0.014 * rand() ** 2; for (let j = 1; j <= 3; j++) { const e = Q[Q.length - 1]; dir = unit([dir[0], dir[1] - 0.12, dir[2]]); Q.push([e[0] + dir[0] * more / 3, e[1] + dir[1] * more / 3, e[2] + dir[2] * more / 3]); } }
    // the sheet is a few flat pieces: the hair over it bends softly
    for (let q = 0; q < 6; q++) for (let j = 1; j + 1 < Q.length; j++) for (let a = 0; a < 3; a++) Q[j][a] = (Q[j - 1][a] + 2 * Q[j][a] + Q[j + 1][a]) / 4;
    // off the sheet: most lie on it (under 1 mm), a few lift away along the way
    const lift = rand() < 0.16 ? 0.0015 + 0.006 * rand() ** 2 : 0.0004 + 0.0007 * rand(), turn = (rand() - 0.5) * lift * 1.2, m = Q.length - 1;
    const R = Q.map((q, i): V => { const o = unit([q[0] - centre[0], (q[1] - centre[1]) * 0.5, q[2] - centre[2]]), f = i / m, h = 0.0004 + lift * Math.sin(Math.min(1, f * 1.15) * Math.PI * 0.75); return [q[0] + o[0] * h - o[2] * turn * f, q[1] + o[1] * h, q[2] + o[2] * h + o[0] * turn * f]; });
    lines.push({ P: R, light: 1.0 + 1.1 * rand(), from: 0.25, to: tip ? 0.3 : off ? 0.45 : 0.3, alpha: (tip ? 0.6 : 0.35) + 0.4 * rand() });
  }
  return ribbons(lines);
}

/** Short soft hairs from the skin along the hairline into the hair. near = per skin point 0..1 (1 = under the hair), above, below = only between these heights (m): on top of the head they were scribbles. */
export function hairlineHairs(P: ArrayLike<number>, idx: ArrayLike<number>, near: ArrayLike<number>, centre: V, above: number, below = Infinity, many = 700, seed = 11): Hairs {
  const rand = rng(seed), tri: number[] = [], p = (i: number): V => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) { const q = [0, 1, 2].map(k => near[idx[t + k]]), y = P[idx[t] * 3 + 1]; if (y > above && Math.max(...q) > 0.62 && Math.min(...q) < 0.98 && Math.max(...q) - Math.min(...q) > 0.02) tri.push(t); }
  const lines: Parameters<typeof ribbons>[0] = []; if (!tri.length) return ribbons(lines);
  for (let k = 0, left = 0; k < many * 3 && lines.length + left < many; k++) {
    const t = tri[Math.floor(rand() * tri.length)], [a, b, c] = [0, 1, 2].map(j => idx[t + j]); let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const g = near[a] * (1 - u - v) + near[b] * u + near[c] * v; if (g < 0.6 + 0.3 * rand()) continue;
    if (P[a * 3 + 1] > below) { left++; continue; }   // left out, not drawn elsewhere instead: they would crowd into tufts
    // up the slope of `near`: the shortest way into the hair
    const A = p(a), e = sub(p(b), A), f = sub(p(c), A), ee = dot(e, e), ff = dot(f, f), ef = dot(e, f), D = ee * ff - ef * ef; if (D < 1e-14) continue;
    const x = near[b] - near[a], y = near[c] - near[a], s = (x * ff - y * ef) / D, r = (y * ee - x * ef) / D, d = unit([0, 1, 2].map(j => e[j] * s + f[j] * r) as V), q: V = [0, 1, 2].map(j => A[j] + e[j] * u + f[j] * v) as V;
    const o = unit(sub(q, centre)), len = 0.008 + 0.016 * rand(), lean = (rand() - 0.5) * 0.9, sd: V = [o[1] * d[2] - o[2] * d[1], o[2] * d[0] - o[0] * d[2], o[0] * d[1] - o[1] * d[0]];
    const w = unit([0, 1, 2].map(j => d[j] + sd[j] * lean) as V), L: V[] = [];
    for (let i = 0; i <= 5; i++) { const z = i / 5, h = 0.0006 + 0.0028 * Math.sin(z * Math.PI * 0.55); L.push([0, 1, 2].map(j => q[j] + w[j] * len * z + o[j] * h) as V); }
    lines.push({ P: L, light: 0.7 + 0.5 * rand(), from: 0.5, to: 0.2, alpha: 0.25 + 0.35 * rand() });
  }
  return ribbons(lines);
}

/** Wisps that fall out of the hair over her forehead: the hair's lower edge there was one straight line, like a headband. They start under the
 *  hair (near = 1), are swept away from her parting (part = its x, m) and come down over the skin. from = lowest height for a root (m). */
export function wisps(P: ArrayLike<number>, idx: ArrayLike<number>, near: ArrayLike<number>, centre: V, from: number, part = 0, many = 110, seed = 23): Hairs {
  const rand = rng(seed), p = (i: number): V => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], roots: number[] = [], skin: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const q = [0, 1, 2].map(k => near[idx[t + k]]), a = p(idx[t]); if (a[2] < centre[2] + 0.02 || a[1] < centre[1] - 0.03) continue;
    skin.push(t); if (a[1] > from && Math.max(...q) > 0.6 && Math.min(...q) < 0.98) roots.push(t);
  }
  const lines: Parameters<typeof ribbons>[0] = []; if (!roots.length) return ribbons(lines);
  // how far out the skin is in a direction from the middle of the head (the forehead is nearly a ball)
  const cell = (o: V) => `${Math.round(Math.atan2(o[0], o[2]) * 6)} ${Math.round(Math.asin(Math.max(-1, Math.min(1, o[1]))) * 6)}`, out = new Map<string, [number, number]>();
  for (const t of skin) for (const k of [0, 1, 2]) { const v = sub(p(idx[t + k]), centre), l = Math.hypot(...v), c = out.get(cell(unit(v))) ?? [0, 0]; out.set(cell(unit(v)), [c[0] + l, c[1] + 1]); }
  for (let k = 0; k < many * 4 && lines.length < many; k++) {   // the root's place in the triangle: u, v
    const t = roots[Math.floor(rand() * roots.length)], a = p(idx[t]), b = p(idx[t + 1]), c = p(idx[t + 2]); let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const g = near[idx[t]] * (1 - u - v) + near[idx[t + 1]] * u + near[idx[t + 2]] * v; if (g < 0.6) continue;
    const q = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * u + (c[j] - a[j]) * v) as V, x = q[0] - centre[0] - part, s = x < 0 ? -1 : 1;
    const len = 0.014 + 0.03 * rand() * rand() + 0.012 * rand(), sweep = 1 + 2.6 * rand(), L: V[] = []; let at = q, r0 = Math.hypot(...sub(q, centre)), ok = true;
    for (let i = 0; i <= 8 && ok; i++) {
      const z = i / 8, o = unit(sub(at, centre)), g = out.get(cell(o)), r = g ? g[0] / g[1] : r0; if (!g && i) ok = false; r0 += (r - r0) * 0.35;
      const R = Math.max(r0, Math.hypot(...sub(at, centre))) * 1 + 0.0012 + 0.0022 * Math.sin(z * Math.PI); L.push([0, 1, 2].map(j => centre[j] + o[j] * R) as V);
      const w = unit([s * sweep * (1 - 0.6 * z), -1, 0]), n = dot(w, o), d = unit([0, 1, 2].map(j => w[j] - n * o[j]) as V); at = [0, 1, 2].map(j => at[j] + d[j] * len / 8) as V;
    }
    if (ok) lines.push({ P: L, light: 0.75 + 0.5 * rand(), from: 0.15, to: 0.55, alpha: 0.3 + 0.4 * rand() });
  }
  return ribbons(lines);
}

/** Small coils over the outside of an afro (P, idx = its cards): the cards are flat painted patches, a real one is thousands of little springs. */
export function coils(P: ArrayLike<number>, idx: ArrayLike<number>, centre: V, many = 5000, seed = 31): Hairs {
  const rand = rng(seed), p = (i: number): V => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], far = new Map<string, number>(), lines: Parameters<typeof ribbons>[0] = [];
  const cell = (o: V) => `${Math.round(Math.atan2(o[0], o[2]) * 5)} ${Math.round(Math.asin(Math.max(-1, Math.min(1, o[1]))) * 5)}`;
  const sum: number[] = []; let all = 0;   // by area: large cards get as many per cm2 as small ones
  for (let t = 0; t < idx.length; t += 3) { const a = p(idx[t]), e = sub(p(idx[t + 1]), a), f = sub(p(idx[t + 2]), a); all += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]); sum.push(all); }
  const spots: { q: V; o: V; l: number }[] = [];   // places all over the cards; the farthest out in each direction is the outside
  for (let k = 0; k < many * 6; k++) {
    const want = rand() * all; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m; }
    const [a, b, c] = [0, 1, 2].map(j => p(idx[lo * 3 + j])); let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const q = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * u + (c[j] - a[j]) * v) as V, w = sub(q, centre), l = Math.hypot(...w), o = unit(w), at = cell(o);
    spots.push({ q, o, l }); far.set(at, Math.max(far.get(at) ?? 0, l));
  }
  for (const { q, o, l } of spots) {
    if (lines.length >= many) break;
    if (l < 0.7 * far.get(cell(o))!) continue;   // only what is seen
    const d = unit([o[0] * 0.5 + rand() - 0.5, o[1] * 0.5 + rand() - 0.5, o[2] * 0.5 + rand() - 0.5]), x = unit([d[1] - d[2], d[2] - d[0], d[0] - d[1]]), y: V = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
    const r = 0.0012 + 0.0016 * rand(), len = 0.004 + 0.007 * rand(), turns = 1.2 + 1.3 * rand(), at = rand() * 6.28, L: V[] = [];
    for (let i = 0; i <= 14; i++) { const z = i / 14, g = at + z * turns * 6.28; L.push([0, 1, 2].map(j => q[j] + o[j] * 0.0012 + d[j] * len * z + (x[j] * Math.cos(g) + y[j] * Math.sin(g)) * r) as V); }
    lines.push({ P: L, light: 0.7 + 1.7 * rand() ** 2, from: 0.1, to: 0.8, alpha: 0.55 + 0.4 * rand() });
  }
  return ribbons(lines);
}

/** The hairs as one mesh in the hair's colour; always a hair's width and never thinner than half a dot of the screen (it fades instead). */
export function hairsMesh(T: typeof import('three'), H: Hairs, centre: V, colour: readonly number[]) {
  const g = new T.BufferGeometry(), N = new Float32Array(H.pos.length);
  for (let i = 0; i < N.length; i += 3) { const o = unit([H.pos[i] - centre[0], (H.pos[i + 1] - centre[1]) * 0.5, H.pos[i + 2] - centre[2]]); N.set(o, i); }
  g.setAttribute('position', new T.BufferAttribute(H.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('along', new T.BufferAttribute(H.along, 3));
  g.setAttribute('side', new T.BufferAttribute(H.side, 1)); g.setAttribute('tone', new T.BufferAttribute(H.tone, 2)); g.setIndex(H.idx);
  const high = { value: 1000 }, mat = new T.MeshStandardMaterial({ color: new T.Color(colour[0], colour[1], colour[2]), roughness: 0.7, metalness: 0, side: T.DoubleSide, transparent: true, depthWrite: false });
  mat.onBeforeCompile = sh => {
    sh.uniforms.high = high;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 along;\nattribute float side;\nattribute vec2 tone;\nuniform float high;\nvarying vec2 vTone;')
      .replace('#include <project_vertex>', `#include <project_vertex>
	vec2 hd = ( modelViewMatrix * vec4( along, 0.0 ) ).xy; hd = length( hd ) > 1e-4 ? normalize( hd ) : vec2( 0.0, 1.0 );
	float dotM = -mvPosition.z * 2.0 / ( projectionMatrix[1][1] * high ), hw = max( 0.00011, dotM * 0.5 );
	vTone = vec2( tone.x, tone.y * clamp( 0.00035 / dotM, 0.35, 1.0 ) );
	mvPosition.xy += vec2( -hd.y, hd.x ) * side * hw; gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTone;').replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= vTone.x; diffuseColor.a *= vTone.y;');
  };
  mat.customProgramCacheKey = () => 'fitah-strands';
  const m = new T.Mesh(g, mat), size = new T.Vector2(); m.name = 'loose hairs'; m.renderOrder = 2; m.frustumCulled = false;
  m.onBeforeRender = r => { high.value = r.getDrawingBufferSize(size).y; };
  return m;
}
