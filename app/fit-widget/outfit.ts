// app/fit-widget/outfit.ts
// A tee worn over pants (women). Her pants were simulated on waist x hips bodies, her tees on height x bust bodies: the tee
// made on the same height and bust is laid over the pants, and she is drawn as the tee's body (the arms are where its
// sleeves are). Checked against two tees simulated on the pants' own bodies (hips 96 and 112, 29 Dec 2026): the outline
// differs about 1 cm (median), the hem 0.4 and 2.7 cm. No imports with side effects here: tests load this file on its own.

/** Most fabric stretch (95th percentile, %) a knit top can show and still be put on (see page.tsx SHIRT_STRETCH_MAX). */
export const KNIT_STRETCH_MAX = 25;

/** The tee's body: the height of the pants' body, and the simulated bust closest to HER bust (the pants' body was picked by her
 *  waist and hips, its bust can be 10 cm from hers). off = how far that bust is from hers; null = no tee at this height. */
export function teeBody(height: number, bust: number, keys: string[]): { key: string; off: number } | null {
  let best: { key: string; off: number } | null = null;
  for (const key of keys) {
    const m = /^h(\d+)_c(\d{2,3})$/.exec(key); if (!m || +m[1] !== Math.round(height)) continue;
    const off = +m[2] - bust; if (!best || Math.abs(off) < Math.abs(best.off)) best = { key, off };
  }
  return best;
}

/** A tee worn alone: the simulated body nearest to her height, then to her bust (null = never simulated, or more than 7 cm of height or bust away). */
export function teeAlone(height: number, bust: number, keys: string[]): { key: string; height: number; bust: number } | null {
  const hs = [...new Set(keys.flatMap(k => { const m = /^h(\d+)_c\d{2,3}$/.exec(k); return m ? [+m[1]] : []; }))].sort((a, b) => Math.abs(a - height) - Math.abs(b - height) || a - b);
  const at = hs.length ? teeBody(hs[0], bust, keys) : null;
  return at && Math.abs(hs[0] - height) <= 7 && Math.abs(at.off) <= 7 ? { key: at.key, height: hs[0], bust: bust + at.off } : null;
}

/** Her skin without the part both garments cover: the legs and hips from 8 cm above the pants' hem up to 4 cm under their
 *  waistband. The tee's body may be wider at the hips than the pants' own, and would show through the denim. Hands hang at
 *  the same height: only skin joined to her feet below the waistband counts. P: x y z in metres; returns the kept triangles. */
export function uncoveredSkin(P: ArrayLike<number>, idx: ArrayLike<number>, pants: ArrayLike<number>): Uint32Array {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < pants.length; i += 3) { lo = Math.min(lo, pants[i]); hi = Math.max(hi, pants[i]); }
  lo += 0.08; hi -= 0.04;
  const n = P.length / 3, up = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  // the skin's vertices are doubled along its texture seams: the ones at one spot are the same skin
  const at = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    if (P[i * 3 + 1] > hi) continue;
    const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`, j = at.get(k);
    if (j === undefined) at.set(k, i); else up[root(i)] = root(j);
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (P[a * 3 + 1] <= hi && P[b * 3 + 1] <= hi && P[c * 3 + 1] <= hi) { up[root(a)] = root(b); up[root(b)] = root(c); }
  }
  const legs = new Set<number>();
  for (let i = 0; i < n; i++) if (P[i * 3 + 1] < 0.1) legs.add(root(i));
  const under = (i: number) => P[i * 3 + 1] > lo && P[i * 3 + 1] <= hi && legs.has(root(i)), keep: number[] = [];
  for (let t = 0; t < idx.length; t += 3) if (!(under(idx[t]) && under(idx[t + 1]) && under(idx[t + 2]))) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  return Uint32Array.from(keep);
}

/** The tee was moved out over the pants (before -> after): cloth above the hips follows, less and less over 20 cm, as a hanging
 *  tee does. Without it the outline steps out like a shelf where the pants begin to fill. Only ever moves out. Changes after. */
export function easeOver(before: ArrayLike<number>, after: Float32Array, reach = 0.2) {
  const A = 72, STEP = 0.01; let lo = Infinity, hi = -Infinity, cx = 0, cz = 0;
  for (let i = 0; i < before.length; i += 3) { lo = Math.min(lo, before[i + 1]); hi = Math.max(hi, before[i + 1]); cx += before[i]; cz += before[i + 2]; }
  cx /= before.length / 3; cz /= before.length / 3;
  const H = Math.ceil((hi - lo) / STEP) + 2, K = Math.round(reach / STEP), out = (P: ArrayLike<number>, i: number) => Math.hypot(P[i] - cx, P[i + 2] - cz);
  const row = (i: number) => (before[i + 1] - lo) / STEP, col = (i: number) => (Math.atan2(before[i + 2] - cz, before[i] - cx) / (2 * Math.PI) + 0.5) * A;
  let T = new Float32Array(H * A);   // how far the cloth moved, per cm of height and 5 degrees
  for (let i = 0; i < before.length; i += 3) { const k = Math.round(row(i)) * A + Math.floor(col(i)) % A; T[k] = Math.max(T[k], out(after, i) - out(before, i)); }
  const up = new Float32Array(H * A);
  for (let h = 0; h < H; h++) for (let a = 0; a < A; a++) for (let d = 0; d <= Math.min(K, h); d++) up[h * A + a] = Math.max(up[h * A + a], T[(h - d) * A + a] * (1 + Math.cos(Math.PI * d / K)) / 2);
  T = up;
  for (let pass = 0; pass < 3; pass++) {
    const n = new Float32Array(H * A);
    for (let h = 0; h < H; h++) for (let a = 0; a < A; a++) {
      let t = 0, c = 0;
      for (let y = Math.max(0, h - 1); y <= Math.min(H - 1, h + 1); y++) for (let q = -2; q <= 2; q++) { t += T[y * A + (a + q + A) % A]; c++; }
      n[h * A + a] = t / c;
    }
    T = n;
  }
  for (let i = 0; i < before.length; i += 3) {
    const y = row(i), h = Math.floor(y), v = y - h, c = col(i) - 0.5, a = Math.floor(c), u = c - a, at = (q: number) => T[q * A + (a + A) % A] * (1 - u) + T[q * A + (a + 1 + A) % A] * u;
    const r = out(before, i), now = out(after, i), want = r + at(h) * (1 - v) + at(Math.min(H - 1, h + 1)) * v;
    if (want > now && now > 1e-4) { const k = want / now; after[i] = cx + (after[i] - cx) * k; after[i + 2] = cz + (after[i + 2] - cz) * k; }
  }
}

/** The tee's back above her seat: cloth resting on the seat slopes into it (at most 0.65 cm out per cm down); some simulated tees
 *  tuck into the small of the back and jump out like a knob. Back only (70 degrees each side, fading), from the hem up to top (the
 *  pants' waistband), so sleeves and front stay. Only ever moves out. Changes P. */
export function overSeat(P: Float32Array, top: number, slope = 0.65) {
  const A = 28, SPAN = Math.PI * 70 / 180, STEP = 0.01; let lo = Infinity, cx = 0, cz = 0, c = 0;
  for (let i = 0; i < P.length; i += 3) { lo = Math.min(lo, P[i + 1]); if (P[i + 1] < top) { cx += P[i]; cz += P[i + 2]; c++; } }
  const H = Math.ceil((top - lo) / STEP) + 1; if (!c || !(H > 8)) return;
  cx /= c; cz /= c;
  const turn = (i: number) => Math.atan2(P[i] - cx, cz - P[i + 2]), R = new Float32Array(H * A);   // 0 = straight behind her
  for (let i = 0; i < P.length; i += 3) {
    const t = turn(i), h = Math.round((P[i + 1] - lo) / STEP); if (Math.abs(t) >= SPAN || h < 0 || h >= H) continue;
    const k = h * A + Math.floor((t / SPAN + 1) / 2 * A); R[k] = Math.max(R[k], Math.hypot(P[i] - cx, P[i + 2] - cz));
  }
  let M = new Float32Array(H * A);
  for (let a = 0; a < A; a++) { let w = 0; for (let h = 0; h < H; h++) { const r = R[h * A + a]; w = Math.max(r, w - slope * STEP); if (r) M[h * A + a] = w - r; else if (h) M[h * A + a] = M[(h - 1) * A + a]; } }
  for (let pass = 0; pass < 3; pass++) {
    const n = new Float32Array(H * A);
    for (let h = 0; h < H; h++) for (let a = 0; a < A; a++) {
      let t = 0, k = 0; for (let y = Math.max(0, h - 1); y <= Math.min(H - 1, h + 1); y++) for (let q = Math.max(0, a - 1); q <= Math.min(A - 1, a + 1); q++) { t += M[y * A + q]; k++; }
      n[h * A + a] = Math.max(M[h * A + a], t / k);   // softened outwards only: less than needed would leave a nick
    }
    M = n;
  }
  for (let i = 0; i < P.length; i += 3) {
    const t = turn(i), y = (P[i + 1] - lo) / STEP; if (Math.abs(t) >= SPAN || y >= H - 1) continue;
    const h = Math.floor(y), v = y - h, u = Math.min(A - 1.001, Math.max(0, (t / SPAN + 1) / 2 * A - 0.5)), a = Math.floor(u), f = u - a, at = (q: number) => M[q * A + a] * (1 - f) + M[q * A + a + 1] * f;
    const out = (at(h) * (1 - v) + at(h + 1) * v) * Math.min(1, 2 * Math.cos(t / SPAN * Math.PI / 2)) * Math.min(1, (H - 1 - y) / 6), r = Math.hypot(P[i] - cx, P[i + 2] - cz);
    if (out > 0 && r > 1e-4) { P[i] += (P[i] - cx) / r * out; P[i + 2] += (P[i + 2] - cz) / r * out; }
  }
}

/** Sleeves stay where they were simulated, on her arms, when the tee is moved out over the pants (before -> after): the pushes work all
 *  round her, and half sleeves hang low enough to be pushed into the arm (its skin then bites the sleeve's edge, 30 Dec 2026).
 *  A sleeve is cloth below the armpit that is not joined to the hem; above it the move fades in over the cloth. Changes after. */
export function keepSleeves(before: ArrayLike<number>, after: Float32Array, idx: ArrayLike<number>) {
  const n = before.length / 3, at = new Map<string, number>(), same = new Int32Array(n);   // points doubled along seams are one
  let lo = Infinity, hi = -Infinity, cx = 0;
  for (let i = 0; i < n; i++) {
    const y = before[i * 3 + 1], k = `${before[i * 3].toFixed(4)},${y.toFixed(4)},${before[i * 3 + 2].toFixed(4)}`, j = at.get(k);
    if (j === undefined) at.set(k, i);
    same[i] = j ?? i; lo = Math.min(lo, y); hi = Math.max(hi, y); cx += before[i * 3] / n;
  }
  const pairs: number[] = [];
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; if (a !== b) pairs.push(a, b); }
  const up = new Int32Array(n), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  // the highest cut with a loose piece on both her sides = just under the armpits
  for (let cut = hi - 0.1; cut > lo + 0.1; cut -= 0.01) {
    for (let i = 0; i < n; i++) up[i] = i;
    for (let e = 0; e < pairs.length; e += 2) if (before[pairs[e] * 3 + 1] < cut && before[pairs[e + 1] * 3 + 1] < cut) up[root(pairs[e])] = root(pairs[e + 1]);
    const piece = new Map<number, { n: number; x: number; lo: number }>();
    for (let i = 0; i < n; i++) {
      const y = before[i * 3 + 1]; if (same[i] !== i || y >= cut) continue;
      const r = root(i), q = piece.get(r) ?? { n: 0, x: 0, lo: Infinity }; q.n++; q.x += before[i * 3] - cx; q.lo = Math.min(q.lo, y); piece.set(r, q);
    }
    const loose = [...piece].filter(([, q]) => q.n >= 20 && q.lo > lo + 0.05 && Math.abs(q.x / q.n) > 0.1);
    if (!loose.some(([, q]) => q.x < 0) || !loose.some(([, q]) => q.x > 0)) continue;
    const arm = new Set(loose.map(([r]) => r)); let w = new Float32Array(n).fill(1);   // how much of the move each point keeps
    for (let i = 0; i < n; i++) if (same[i] === i && before[i * 3 + 1] < cut && arm.has(root(i))) w[i] = 0;
    for (let pass = 0; pass < 60; pass++) {
      const s = new Float32Array(n), c = new Float32Array(n);
      for (let e = 0; e < pairs.length; e += 2) { const a = pairs[e], b = pairs[e + 1]; s[a] += w[b]; s[b] += w[a]; c[a]++; c[b]++; }
      const v = w.slice(); for (let i = 0; i < n; i++) if (c[i] && before[i * 3 + 1] >= cut) v[i] = s[i] / c[i];
      w = v;
    }
    for (let i = 0; i < n; i++) { const k = w[same[i]]; if (k < 1) for (let a = i * 3; a < i * 3 + 3; a++) after[a] = before[a] + (after[a] - before[a]) * k; }
    return;
  }
}

/** Small dents and lumps the simulation left in a tee (they show in its outline) evened out, folds kept: each point moves at most
 *  `most` metres, and its edges (hems, collar) stay. For the picture only: the fit is judged from the simulation itself. Changes P. */
export function evenCloth(P: Float32Array, idx: ArrayLike<number>, most = 0.004, passes = 12) {
  const n = P.length / 3, at = new Map<string, number>(), same = new Int32Array(n), seen = new Map<number, number>();
  for (let i = 0; i < n; i++) { const k = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`, j = at.get(k); if (j === undefined) at.set(k, i); same[i] = j ?? i; }
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]]; if (a === b) continue;
    const k = Math.min(a, b) * n + Math.max(a, b); seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const edge = new Uint8Array(n), pairs = new Int32Array(seen.size * 2), near = new Float32Array(n); let m = 0;
  for (const [k, c] of seen) { const a = Math.floor(k / n), b = k % n; pairs[m++] = a; pairs[m++] = b; near[a]++; near[b]++; if (c === 1) edge[a] = edge[b] = 1; }
  const Q = Float32Array.from(P), sum = new Float32Array(P.length);
  for (let pass = 0; pass < passes * 2; pass++) {   // in, then a little further out again: small lumps go, the size stays
    const f = pass % 2 ? -0.53 : 0.5; sum.fill(0);
    for (let e = 0; e < m; e += 2) { const a = pairs[e] * 3, b = pairs[e + 1] * 3; for (let k = 0; k < 3; k++) { const d = Q[b + k] - Q[a + k]; sum[a + k] += d; sum[b + k] -= d; } }
    for (let i = 0; i < n; i++) if (same[i] === i && near[i] && !edge[i]) for (let k = 0; k < 3; k++) Q[i * 3 + k] += f * sum[i * 3 + k] / near[i];
  }
  for (let i = 0; i < n; i++) {
    const s = same[i] * 3, d = [Q[s] - P[s], Q[s + 1] - P[s + 1], Q[s + 2] - P[s + 2]], l = Math.hypot(...d), f = l > most ? most / l : 1;
    if (s !== i * 3) { P[i * 3] = P[s]; P[i * 3 + 1] = P[s + 1]; P[i * 3 + 2] = P[s + 2]; } else for (let k = 0; k < 3; k++) P[s + k] += d[k] * f;
  }
}
