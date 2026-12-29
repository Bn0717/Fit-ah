// The belt on the women's pants pages (29 Dec 2026 reviews: "held up by the belt" stood under a picture without one).
// Picture only: a taut leather strip round the simulated waistband, which was already pulled in by the same belt in the
// simulation. No garment point and no fit number is changed.
const BINS = 120, TAU = Math.PI * 2;
export const BELT = { width: 0.032, below: 0.006, gap: 0.0015, thick: 0.0025 };   // metres: 3.2 cm wide, 6 mm under the waistband's edge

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

export type BeltShape = { pos: Float32Array; idx: number[]; buckle: { at: [number, number, number]; lean: number } };
/** The strip round the waistband of these pants (P = their points, metres, y up, front = +z). null = no closed waistband found. */
export function beltOf(P: ArrayLike<number>): BeltShape | null {
  let hi = -Infinity; for (let i = 1; i < P.length; i += 3) hi = Math.max(hi, P[i]);
  let cx = 0, cz = 0, n = 0;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > hi - 0.05) { cx += P[i]; cz += P[i + 2]; n++; }
  if (n < 24) return null;
  cx /= n; cz /= n;
  const at = (i: number) => (Math.round((Math.atan2(P[i] - cx, P[i + 2] - cz) / TAU) * BINS) + BINS) % BINS;
  // the waistband's upper edge in every direction (it dips at the front), evened out
  const raw = new Float32Array(BINS).fill(-Infinity);
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > hi - 0.12) { const b = at(i); raw[b] = Math.max(raw[b], P[i + 1]); }
  if (raw.filter(v => v > -Infinity).length < BINS / 3) return null;
  const edge = level(raw.map((v, b) => { for (let k = 0; v === -Infinity && k < BINS / 2; k++) v = Math.max(raw[(b + k) % BINS], raw[(b + BINS - k) % BINS]); return v; }));
  // where the cloth is under the belt's upper and lower half: the strap leans with the hips and nothing sticks through it
  const halves: [number, number][][] = [[], []];
  for (let i = 0; i < P.length; i += 3) {
    const d = edge[at(i)] - BELT.below - P[i + 1];
    if (d < -0.004 || d > BELT.width + 0.004) continue;
    const pt: [number, number] = [P[i] - cx, P[i + 2] - cz];
    if (d < BELT.width * 0.6) halves[0].push(pt); if (d > BELT.width * 0.4) halves[1].push(pt);
  }
  if (halves.some(h => h.length < 12)) return null;
  const [up, low] = halves.map(h => smooth(reach(h), 2)), pos = new Float32Array(BINS * 8 * 3), idx: number[] = [];
  // four faces round the strap's section, each with its own points so the edges stay crisp
  for (let b = 0; b < BINS; b++) {
    const sx = Math.sin((b / BINS) * TAU), sz = Math.cos((b / BINS) * TAU), y1 = edge[b] - BELT.below, y0 = y1 - BELT.width;
    const c = [[up[b] + BELT.gap, y1], [up[b] + BELT.gap + BELT.thick, y1], [low[b] + BELT.gap + BELT.thick, y0], [low[b] + BELT.gap, y0]];
    c.forEach(([r, y], k) => { for (const o of [k * 2, ((k + 3) % 4) * 2 + 1]) pos.set([cx + sx * r, y, cz + sz * r], (b * 8 + o) * 3); });
    const e = ((b + 1) % BINS) * 8, a = b * 8;
    for (let k = 0; k < 4; k++) idx.push(a + k * 2, a + k * 2 + 1, e + k * 2, e + k * 2, a + k * 2 + 1, e + k * 2 + 1);
  }
  return { pos, idx, buckle: { at: [cx, edge[0] - BELT.below - BELT.width / 2, cz + (up[0] + low[0]) / 2 + BELT.gap + BELT.thick], lean: Math.atan2(low[0] - up[0], BELT.width) } };
}

/** The belt as meshes: the leather strap, a plain metal frame and its pin. */
export function beltGroup(T: typeof import('three'), P: ArrayLike<number>) {
  const B = beltOf(P); if (!B) return null;
  const g = new T.Group(), geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(B.pos, 3)); geo.setIndex(B.idx); geo.computeVertexNormals();
  const strap = new T.Mesh(geo, new T.MeshStandardMaterial({ color: 0x33211a, roughness: 0.6, side: T.DoubleSide })); strap.name = 'belt'; g.add(strap);
  const W = 0.044, H = BELT.width + 0.010, bar = 0.0045, frame = new T.Group();
  const box = (w: number, h: number, x: number, y: number, z = 0.002) => { const m = new T.Mesh(new T.BoxGeometry(w, h, 0.004), new T.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.35 })); m.position.set(x, y, z); frame.add(m); };
  box(W, bar, 0, (H - bar) / 2); box(W, bar, 0, -(H - bar) / 2); box(bar, H, (W - bar) / 2, 0); box(bar, H, -(W - bar) / 2, 0);
  box(W * 0.92, 0.003, 0, 0, 0.0035);
  frame.position.set(...B.buckle.at); frame.rotation.x = -B.buckle.lean; g.add(frame);
  return g;
}
