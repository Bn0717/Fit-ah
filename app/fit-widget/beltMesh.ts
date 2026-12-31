// The belt on the women's pants pages (29 Dec 2026 reviews: "held up by the belt" stood under a picture without one).
// Picture only: a taut leather strip round the simulated waistband, which was already pulled in by the same belt in the
// simulation. No garment point and no fit number is changed.
const BINS = 120, TAU = Math.PI * 2;
export const BELT = { width: 0.032, below: 0.006, gap: 0.001, thick: 0.0022 };   // metres: 3.2 cm wide, 6 mm under the waistband's edge

// the outline's outermost distance from the middle in every direction: a pulled strap goes straight over the hollows
function reach(pts: [number, number][]) {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: [number, number][]) => {
    const h: [number, number][] = [];
    for (const c of q) {
      while (h.length > 1) {
        const [a, b] = h.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; h.pop();
      }
      h.push(c);
    }
    return h.slice(0, -1);
  };
  const H = [...half(s), ...half(s.reverse())], out = new Float32Array(BINS);
  for (let b = 0; b < BINS; b++) {
    const dx = Math.sin((b / BINS) * TAU), dz = Math.cos((b / BINS) * TAU);
    for (let i = 0; i < H.length; i++) {
      const p = H[i], q = H[(i + 1) % H.length], ex = q[0] - p[0], ez = q[1] - p[1], d = dx * ez - dz * ex;
      if (Math.abs(d) < 1e-12) continue;
      const t = (p[0] * ez - p[1] * ex) / d, u = (p[0] * dz - p[1] * dx) / d;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) out[b] = Math.max(out[b], t);
    }
  }
  return out;
}
const smooth = (a: Float32Array, times: number) => {
  let v = a;
  for (let k = 0; k < times; k++) { const p = v; v = p.map((x, i) => (p[(i + BINS - 1) % BINS] + 2 * x + p[(i + 1) % BINS]) / 4); }
  return v;
};
// a stiff strap's own line: it may tip and bend once round her, never follow each wave of the cloth
const level = (a: Float32Array) => {
  const out = new Float32Array(BINS);
  for (let h = 0; h <= 2; h++) {
    let c = 0, s = 0; a.forEach((v, b) => { c += v * Math.cos((h * b * TAU) / BINS); s += v * Math.sin((h * b * TAU) / BINS); });
    const k = (h ? 2 : 1) / BINS; for (let b = 0; b < BINS; b++) out[b] += k * (c * Math.cos((h * b * TAU) / BINS) + s * Math.sin((h * b * TAU) / BINS));
  }
  return out;
};

export type BeltShape = { pos: Float32Array; idx: number[]; buckle: { at: [number, number, number]; lean: number }; mid: [number, number]; /** how far out the strap's face is, for a direction (x, z from mid) and height; 0 = not at that height */ face: (dx: number, dz: number, y: number) => number };
const ROWS = 5;   // rows of points from the strap's upper to its lower edge, each at the cloth it lies on
/** The strip round the waistband of these pants (P = their points, metres, y up, front = +z). null = no closed waistband found. */
export function beltOf(P: ArrayLike<number>): BeltShape | null {
  let hi = -Infinity; for (let i = 1; i < P.length; i += 3) hi = Math.max(hi, P[i]);
  let cx = 0, cz = 0, n = 0;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > hi - 0.05) { cx += P[i]; cz += P[i + 2]; n++; }
  if (n < 24) return null;
  cx /= n; cz /= n;
  const turn = (dx: number, dz: number) => ((Math.atan2(dx, dz) / TAU) * BINS + BINS) % BINS, at = (i: number) => Math.round(turn(P[i] - cx, P[i + 2] - cz)) % BINS;
  // the waistband's upper edge in every direction (it dips at the front), evened out
  const raw = new Float32Array(BINS).fill(-Infinity);
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > hi - 0.12) { const b = at(i); raw[b] = Math.max(raw[b], P[i + 1]); }
  if (raw.filter(v => v > -Infinity).length < BINS / 3) return null;
  const edge = level(raw.map((v, b) => { for (let k = 0; v === -Infinity && k < BINS / 2; k++) v = Math.max(raw[(b + k) % BINS], raw[(b + BINS - k) % BINS]); return v; }));
  // the cloth under each row of the strap: it hugs the waistband and leans with the hips, and nothing sticks through it.
  // (30 Dec 2026: two halves only, each as wide as its widest cloth, stood 1 cm off her at the sides)
  // (31 Dec 2026: each row reaches a row up and down for its cloth, and took it as wide as it is there: the lower edge stood 6 mm
  // off her sides. So twice: the second time each point counts as wide as the cloth's own slope makes it at the row's height)
  const step = BELT.width / (ROWS - 1);
  const hug = (was: Float32Array[] | null) => {
    const rows: [number, number][][] = Array.from({ length: ROWS }, () => []);
    for (let i = 0; i < P.length; i += 3) {
      const b = at(i), d = (edge[b] - BELT.below - P[i + 1]) / step;
      if (d < -0.3 || d > ROWS - 0.7) continue;   // cloth past the strap's edges does not push it out
      const x = P[i] - cx, z = P[i + 2] - cz, r = Math.hypot(x, z) || 1;
      for (let k = 0; k < ROWS; k++) if (Math.abs(d - k) < 1) {
        const lean = was ? (was[Math.min(ROWS - 1, k + 1)][b] - was[Math.max(0, k - 1)][b]) / (Math.min(ROWS - 1, k + 1) - Math.max(0, k - 1)) : 0, f = 1 - Math.max(0, lean * (d - k)) / r;
        rows[k].push([x * f, z * f]);
      }
    }
    return rows.some(h => h.length < 12) ? null : rows.map(h => smooth(reach(h), 2));
  };
  const first = hug(null), R = first && hug(first); if (!R) return null;
  // and where a gather would still come through, the strap lies over it
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i] - cx, z = P[i + 2] - cz, u = turn(x, z), b = Math.floor(u) % BINS, c = (b + 1) % BINS, f = u - Math.floor(u), d = (edge[b] * (1 - f) + edge[c] * f - BELT.below - P[i + 1]) / step;
    if (d < -0.3 || d > ROWS - 0.7) continue;
    const k = Math.min(ROWS - 1.001, Math.max(0, d)), j = Math.floor(k), g = k - j, on = (q: Float32Array) => q[b] * (1 - f) + q[c] * f, more = Math.hypot(x, z) - on(R[j]) * (1 - g) - on(R[j + 1]) * g - BELT.gap;
    if (more > 0) for (const q of [R[j], R[j + 1]]) for (let e = -2; e < 4; e++) q[(b + e + BINS) % BINS] += more * (e === 0 || e === 1 ? 1 : e === -1 || e === 2 ? 0.6 : 0.25);
  }
  const S = ROWS + 2, pos = new Float32Array(BINS * S * 3), idx: number[] = [];
  // the section: in at the upper edge, down the face (its first and last row a little lower: a rounded edge), in again
  for (let b = 0; b < BINS; b++) {
    const sx = Math.sin((b / BINS) * TAU), sz = Math.cos((b / BINS) * TAU), y1 = edge[b] - BELT.below;
    const put = (k: number, r: number, y: number) => pos.set([cx + sx * r, y, cz + sz * r], (b * S + k) * 3);
    // the face's rows: the edges 2 mm thinner than the rest, so they catch the light as cut leather does
    const down = Array.from({ length: ROWS }, (_, k) => (k === 0 ? 0 : k === ROWS - 1 ? BELT.width : k === 1 ? 0.0022 : k === ROWS - 2 ? BELT.width - 0.0022 : k * step));
    const out = (d: number) => { const k = Math.min(ROWS - 1.001, d / step), i = Math.floor(k); return R[i][b] * (1 - k + i) + R[i + 1][b] * (k - i); };
    put(0, R[0][b], y1 - 0.0005); put(S - 1, R[ROWS - 1][b], y1 - BELT.width + 0.0005);
    for (let k = 0; k < ROWS; k++) { const rim = k === 0 || k === ROWS - 1; put(k + 1, out(down[k]) + BELT.gap + (rim ? BELT.thick * 0.55 : BELT.thick), y1 - down[k]); }
    const e = ((b + 1) % BINS) * S, a = b * S;
    for (let k = 0; k + 1 < S; k++) idx.push(a + k, a + k + 1, e + k, e + k, a + k + 1, e + k + 1);
  }
  const face = (dx: number, dz: number, y: number) => {
    const u = turn(dx, dz), b = Math.floor(u) % BINS, c = (b + 1) % BINS, f = u - Math.floor(u), top = edge[b] * (1 - f) + edge[c] * f - BELT.below;
    if (y > top + 0.001 || y < top - BELT.width - 0.001) return 0;
    const k = Math.min(ROWS - 1.001, Math.max(0, (top - y) / step)), i = Math.floor(k), g = k - i, r = (q: Float32Array) => q[b] * (1 - f) + q[c] * f;
    return r(R[i]) * (1 - g) + r(R[i + 1]) * g + BELT.gap + BELT.thick;
  };
  const up = R[0][0], low = R[ROWS - 1][0];
  return { pos, idx, mid: [cx, cz], face, buckle: { at: [cx, edge[0] - BELT.below - BELT.width / 2, cz + (up + low) / 2 + BELT.gap + BELT.thick], lean: Math.atan2(low - up, BELT.width) } };
}

/** Where each corner of the strap's triangles is on the leather: metres round her from the buckle (+ = her left), and 0..1 from the upper to the lower edge. */
export function strapAt(B: BeltShape): Float32Array {
  const S = ROWS + 2, out = new Float32Array(B.idx.length * 2), P = (i: number) => [B.pos[i * 3], B.pos[i * 3 + 2]], along = new Float32Array(BINS + 1);
  for (let b = 0; b < BINS; b++) { const [x, z] = P(b * S + 3), [u, w] = P(((b + 1) % BINS) * S + 3); along[b + 1] = along[b] + Math.hypot(u - x, w - z); }
  const deep = (k: number) => Math.min(1, Math.max(0, (k - 1) / (ROWS - 1)));
  for (let t = 0; t < B.idx.length; t += 3) {
    const bin = Math.floor(t / 6 / (S - 1));   // the triangles were made direction by direction: the last one closes the ring
    for (let e = 0; e < 3; e++) { const i = B.idx[t + e], b = Math.floor(i / S), at = along[b < bin ? BINS : b]; out[(t + e) * 2] = bin >= BINS / 2 ? at - along[BINS] : at; out[(t + e) * 2 + 1] = deep(i % S); }
  }
  return out;
}
// leather: grain, a sewn line along both edges, darker worn edges, and on her left the strap's end with its holes (30 Dec 2026 review: "a flat, uniform band")
function leatherLook(m: import('three').MeshStandardMaterial) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 strap;\nvarying vec2 vStrap;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvStrap = strap;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vStrap;
float lh( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float ln( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( lh( i ), lh( i + vec2( 1, 0 ) ), f.x ), mix( lh( i + vec2( 0, 1 ) ), lh( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
	vec2 lp = vec2( vStrap.x, vStrap.y * ${BELT.width.toFixed(3)} );
	float lw = max( length( fwidth( lp ) ), 1e-5 ), lfine = 1.0 - smoothstep( 0.0004, 0.0012, lw ), lrim = min( lp.y, ${BELT.width.toFixed(3)} - lp.y );
	diffuseColor.rgb *= 0.86 + 0.28 * ln( lp * vec2( 90.0, 260.0 ) ) + 0.24 * lfine * ( ln( lp * 1500.0 ) - 0.5 );
	diffuseColor.rgb *= mix( 0.62, 1.0, smoothstep( 0.0, 0.0022, lrim ) );
	float lsew = ( 1.0 - smoothstep( 0.0004, 0.0004 + lw, abs( lrim - 0.004 ) ) ) * smoothstep( 0.0, 0.15, abs( fract( lp.x / 0.0042 ) - 0.5 ) - 0.1 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.30, 0.17, 0.085 ), 0.75 * lsew );
	float tip = 0.125 - 28.0 * pow( lp.y - ${(BELT.width / 2).toFixed(4)}, 2.0 ), past = lp.x - tip;   // the strap's rounded end lies on the belt under it
	if ( lp.x > 0.0 ) diffuseColor.rgb *= 1.0 - 0.6 * smoothstep( -0.0004, 0.0004, past ) * ( 1.0 - smoothstep( 0.0004, 0.006, past ) );
	float lhole = lp.x > 0.035 && lp.x < 0.115 ? length( vec2( mod( lp.x - 0.035, 0.024 ) - 0.012, lp.y - ${(BELT.width / 2).toFixed(4)} ) ) : 1.0;
	diffuseColor.rgb *= 1.0 - 0.85 * ( 1.0 - smoothstep( 0.0017, 0.0017 + lw, lhole ) );`);
  };
  m.customProgramCacheKey = () => 'fitah-leather';
  return m;
}

/** One belt loop as it is in the pants' own picture: the part it is on, the middle of its two ends and its width there (0..1). */
export type BeltLoop = { part: number; top: [number, number]; end: [number, number]; wide: number };
/** One part of the pants: its points, its places in the picture, its triangles. */
export type Cloth = { P: ArrayLike<number>; uv: ArrayLike<number>; idx: ArrayLike<number> };
const ALONG = 14, ACROSS = 4;
/** A loop lifted off the cloth and laid over the belt. null = that piece of the picture is not on the pants. */
export function loopOver(c: Cloth, l: BeltLoop, B: BeltShape): { pos: Float32Array; uv: Float32Array; idx: number[] } | null {
  const { P, uv, idx } = c, W = l.wide / 2, box = [Math.min(l.top[0], l.end[0]) - W, Math.min(l.top[1], l.end[1]), Math.max(l.top[0], l.end[0]) + W, Math.max(l.top[1], l.end[1])], near: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9; for (let k = 0; k < 3; k++) { const u = uv[idx[t + k] * 2], v = uv[idx[t + k] * 2 + 1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if (u1 >= box[0] && u0 <= box[2] && v1 >= box[1] && v0 <= box[3]) near.push(t);
  }
  const on = (u: number, v: number): [number, number, number] | null => {
    for (const t of near) {
      const a = idx[t], b = idx[t + 1], d = idx[t + 2], bx = uv[b * 2] - uv[a * 2], by = uv[b * 2 + 1] - uv[a * 2 + 1], dx = uv[d * 2] - uv[a * 2], dy = uv[d * 2 + 1] - uv[a * 2 + 1], D = bx * dy - by * dx;
      if (Math.abs(D) < 1e-14) continue;
      const x = u - uv[a * 2], y = v - uv[a * 2 + 1], s = (x * dy - y * dx) / D, r = (bx * y - by * x) / D;
      if (s >= -1e-4 && r >= -1e-4 && s + r <= 1 + 1e-4) return [0, 1, 2].map(k => P[a * 3 + k] * (1 - s - r) + P[b * 3 + k] * s + P[d * 3 + k] * r) as [number, number, number];
    }
    return null;
  };
  // the photo's waistband can end a little above or below the cloth's own edge: only the piece that is on the cloth is lifted
  const whole = (f: number) => [-W, 0, W].every(s => on(l.top[0] + (l.end[0] - l.top[0]) * f + s, l.top[1] + (l.end[1] - l.top[1]) * f));
  let f0 = 0, f1 = 1; while (f0 < 0.5 && !whole(f0)) f0 += 0.02; while (f1 > f0 && !whole(f1)) f1 -= 0.02;
  if (f0 >= 0.5 || f1 - f0 < 0.4) return null;
  const n = (ALONG + 1) * (ACROSS + 1), pos = new Float32Array(n * 3), q = new Float32Array(n * 2), out: number[] = [];
  // a sewn strap of thick denim is straight and as wide all the way: the small gathers of the cloth under it do not bend it
  const mid = Array.from({ length: ALONG + 1 }, (_, i) => { const f = f0 + (f1 - f0) * (i / ALONG), at = [-1, 0, 1].map(s => on(l.top[0] + (l.end[0] - l.top[0]) * f + s * W, l.top[1] + (l.end[1] - l.top[1]) * f)); return at.every(Boolean) ? at as [number, number, number][] : null; });
  if (mid.some(m => !m)) return null;
  const wide = mid.map(m => Math.hypot(m![2][0] - m![0][0], m![2][1] - m![0][1], m![2][2] - m![0][2])).sort((a, b) => a - b)[ALONG >> 1], a0 = mid[0]![1], a1 = mid[ALONG]![1];
  const ang = (p: number[]) => Math.atan2(p[0] - B.mid[0], p[2] - B.mid[1]), t1 = ang(a1); let dt = t1 - ang(a0); dt -= Math.round(dt / TAU) * TAU;
  // at the very side of the photo the picture slants away: a loop leans at most 0.35 of its height, from its lower end
  const most = (0.35 * Math.abs(a0[1] - a1[1])) / (Math.hypot(a1[0] - B.mid[0], a1[2] - B.mid[1]) || 1); dt = Math.max(-most, Math.min(most, dt)); const t0 = t1 - dt;
  for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= ACROSS; j++) {
    const f = f0 + (f1 - f0) * (i / ALONG), s = (j / ACROSS) * 2 - 1, u = l.top[0] + (l.end[0] - l.top[0]) * f + s * W, v = l.top[1] + (l.end[1] - l.top[1]) * f, m = mid[i]![1], r = Math.max(...mid[i]!.map(q => Math.hypot(q[0] - B.mid[0], q[2] - B.mid[1]))) || 1;
    const g = i / ALONG, th = t0 + dt * g + (s * wide) / 2 / r, dx = Math.sin(th) * r, dz = Math.cos(th) * r, p = [0, (a0[1] + (a1[1] - a0[1]) * g) * 0.7 + m[1] * 0.3];
    // over the strap, and easing back to the cloth within 5 mm above and below it; its two sides turn in a little
    let R = r; for (let k = -5; k <= 5; k++) { const w = B.face(dx, dz, p[1] + k * 0.001); if (w) R = Math.max(R, r + (w - r) * (1 - Math.abs(k) / 6)); }
    R += 0.0012 - 0.0007 * s * s;
    pos.set([B.mid[0] + (dx / r) * R, p[1], B.mid[1] + (dz / r) * R], (i * (ACROSS + 1) + j) * 3); q.set([u, v], (i * (ACROSS + 1) + j) * 2);
    if (i < ALONG && j < ACROSS) { const a = i * (ACROSS + 1) + j, b = a + ACROSS + 1; out.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return { pos, uv: q, idx: out };
}

/** The belt as meshes: the leather strap, a rounded metal buckle, and the pants' own loops over it. */
export function beltGroup(T: typeof import('three'), P: ArrayLike<number>, cloth: (Cloth & { mat: import('three').Material })[] = [], loops: BeltLoop[] = []) {
  const B = beltOf(P); if (!B) return null;
  const g = new T.Group(); let geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(B.pos, 3)); geo.setIndex(B.idx); geo.computeVertexNormals(); geo = geo.toNonIndexed(); geo.setIndex(B.idx.map((_, i) => i)); geo.setAttribute('strap', new T.BufferAttribute(strapAt(B), 2));
  const leather = leatherLook(new T.MeshStandardMaterial({ color: 0x55382a, roughness: 0.55, side: T.DoubleSide })), strap = new T.Mesh(geo, leather); strap.name = 'belt'; g.add(strap);
  for (const l of loops) {
    const c = cloth[l.part], o = c && loopOver(c, l, B); if (!o) continue;
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(o.pos, 3)); lg.setAttribute('uv', new T.BufferAttribute(o.uv, 2)); lg.setIndex(o.idx); lg.computeVertexNormals();
    const m = new T.Mesh(lg, c.mat);   // the pants' own material: the same cloth in the same light
    m.name = 'belt loop'; g.add(m);
  }
  const W = 0.046, H = BELT.width + 0.012, bar = 0.0048, frame = new T.Group(), metal = new T.MeshStandardMaterial({ color: 0xc4c0b6, roughness: 0.3 });
  const round = (S: import('three').Path, w: number, h: number, r: number) => {
    S.moveTo(-w + r, -h); S.lineTo(w - r, -h); S.quadraticCurveTo(w, -h, w, -h + r); S.lineTo(w, h - r); S.quadraticCurveTo(w, h, w - r, h); S.lineTo(-w + r, h); S.quadraticCurveTo(-w, h, -w, h - r); S.lineTo(-w, -h + r); S.quadraticCurveTo(-w, -h, -w + r, -h);
  };
  const S = new T.Shape(), hole = new T.Path(); round(S, W / 2 - 0.001, H / 2 - 0.001, 0.007); round(hole, W / 2 - bar + 0.001, H / 2 - bar + 0.001, 0.004); S.holes.push(hole);
  frame.add(new T.Mesh(new T.ExtrudeGeometry(S, { depth: 0.0015, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 3, curveSegments: 6 }), metal));
  const pin = new T.Mesh(new T.CapsuleGeometry(0.0015, W * 0.86, 4, 8), metal); pin.rotation.z = Math.PI / 2; pin.position.z = 0.0042; frame.add(pin);
  frame.position.set(...B.buckle.at); frame.rotation.x = -B.buckle.lean; g.add(frame);
  return g;
}
