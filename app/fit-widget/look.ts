// Women's "Edit look" (16 Dec 2026, docs/plans/HANDOFF.md "persona round"): hair, brows / lashes and skin tone for the
// fit widget's body. The packs are made by blender/hair_pack.py (clean-CC0 MakeHuman system assets) and stored relative
// to a HEAD FRAME, so one pack fits all 42 grid bodies: frame = mean + per-axis spread of a fixed list of the body
// mesh's skull vertices (look/index.json), asset vertex = origin + spread * local.
// Rules: the shirt is never moved for the hair; hair that would sit inside the shirt is pushed out over it.

// push false = hair that ends at the collar: pushing it off the shirt would pull single tips into spikes
export type LookStyle = { id: string; pack: string; label: string; thumb: string; push?: boolean };
export type LookSkin = { id: string; label: string; swatch: string; tint: [number, number, number]; roughness?: number };
export type LookIndex = {
  head_frame: { indices: number[] }; hide_parts: string[]; face: { pack: string; replaces: string; replaces_material?: string };
  styles: LookStyle[]; skins: LookSkin[]; default: { hair: string; skin: string };
};
// hairColor: one of HAIR_COLOURS, or 'natural' = the style's own colour (as the pack looks)
export type LookChoice = { hair: string; skin: string; hairColor: string };
// hair colour (round 7, 17 Dec 2026): five natural shades over any style. lin = the hair's mean colour in linear RGB
// (the shader keeps the texture's strand detail around it); swatch = how the picker shows it (sRGB, lit a little)
export type HairColour = { id: string; label: string; swatch: string; lin: [number, number, number] };
export const HAIR_COLOURS: HairColour[] = [
  { id: 'black', label: 'Black', swatch: '#211c19', lin: [0.0105, 0.0078, 0.0066] },
  { id: 'dark_brown', label: 'Dark brown', swatch: '#3b281d', lin: [0.026, 0.0145, 0.009] },
  { id: 'brown', label: 'Brown', swatch: '#6b4a31', lin: [0.068, 0.037, 0.019] },
  { id: 'auburn', label: 'Auburn', swatch: '#8a3f22', lin: [0.13, 0.042, 0.017] },
  { id: 'blonde', label: 'Blonde', swatch: '#c49e66', lin: [0.37, 0.225, 0.09] },
  { id: 'grey', label: 'Grey', swatch: '#8f8c89', lin: [0.17, 0.165, 0.16] },
  { id: 'white', label: 'White', swatch: '#d9d5cf', lin: [0.5, 0.485, 0.46] },
];
export type PackPart = { name: string; verts: number; indices: number; texture: string;
  color?: [number, number, number]; alphaTest?: number; roughness?: number; opaque?: boolean; transparent?: boolean; opacity?: number };

// the shopper's choice, remembered on this device (private windows / blocked storage: just not remembered)
const KEY = 'fitah.look.v1';
export function readLook(ix: LookIndex): LookChoice {
  let c: Partial<LookChoice> = {};
  try { c = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* no storage */ }
  return {
    hair: ix.styles.some(s => s.id === c.hair) ? c.hair! : ix.default.hair,
    skin: ix.skins.some(s => s.id === c.skin) ? c.skin! : ix.default.skin,
    // saved before hair colours existed (or an unknown one): the style's own colour
    hairColor: HAIR_COLOURS.some(h => h.id === c.hairColor) ? c.hairColor! : 'natural',
  };
}
export function saveLook(c: LookChoice) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* no storage */ }
}

// the head frame of one body (positions P, the body part first): mean and per-axis standard deviation
export function headFrame(P: Float32Array, idx: number[]) {
  const o = [0, 0, 0], s = [0, 0, 0];
  for (const i of idx) for (let k = 0; k < 3; k++) o[k] += P[i * 3 + k];
  for (let k = 0; k < 3; k++) o[k] /= idx.length;
  for (const i of idx) for (let k = 0; k < 3; k++) s[k] += (P[i * 3 + k] - o[k]) ** 2;
  for (let k = 0; k < 3; k++) s[k] = Math.sqrt(s[k] / idx.length);
  return { o, s };
}

// one pack part's triangles, texture coordinates and placed positions, read from the pack's binary at byte offset bo
export function readPart(bin: ArrayBuffer, bo: number, p: PackPart, fr: { o: number[]; s: number[] }) {
  const idx = new Uint16Array(bin.slice(bo, bo + p.indices * 2)); bo += p.indices * 2;
  const uvq = new Uint16Array(bin.slice(bo, bo + p.verts * 4)); bo += p.verts * 4;
  const h = new Float32Array(bin.slice(bo, bo + 24)); bo += 24;
  const q = new Uint16Array(bin.slice(bo, bo + p.verts * 6)); bo += p.verts * 6;
  const uv = new Float32Array(p.verts * 2); for (let i = 0; i < uv.length; i++) uv[i] = uvq[i] / 65535;
  const P = new Float32Array(p.verts * 3);
  for (let i = 0; i < P.length; i++) { const k = i % 3; P[i] = fr.o[k] + fr.s[k] * (h[k] + q[i] * h[3 + k]); }
  return { idx, uv, P, next: bo };
}

// hair vertices inside the shirt (the nape, the shoulders, a ponytail on the back) are moved straight out from the
// body's centre line to just outside it. The shirt is a ring map: its largest radius per 1 cm of height and 5 degrees
// round the body (the neighbouring cells too, so hair cannot slip between two shirt vertices). Only hair changes.
export function pushHairOut(hair: Float32Array, shirt: Float32Array, gapM = 0.006) {
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 1; i < shirt.length; i += 3) { y0 = Math.min(y0, shirt[i]); y1 = Math.max(y1, shirt[i]); }
  if (!isFinite(y0)) return 0;
  // the centre line: the shirt's top 30 cm (chest + shoulders), so long sleeves or a hem flare do not pull it
  let cx = 0, cz = 0, cn = 0;
  for (let i = 0; i < shirt.length; i += 3) if (shirt[i + 1] > y1 - 0.3) { cx += shirt[i]; cz += shirt[i + 2]; cn++; }
  cx /= cn; cz /= cn;
  const A = 72, H = Math.ceil((y1 - y0) / 0.01) + 1, R = new Float32Array(H * A);
  const cell = (y: number) => Math.min(H - 1, Math.max(0, Math.floor((y - y0) / 0.01)));
  const ang = (x: number, z: number) => Math.floor(((Math.atan2(z - cz, x - cx) + Math.PI) / (2 * Math.PI)) * A) % A;
  for (let i = 0; i < shirt.length; i += 3) {
    const k = cell(shirt[i + 1]) * A + ang(shirt[i], shirt[i + 2]), r = Math.hypot(shirt[i] - cx, shirt[i + 2] - cz);
    if (r > R[k]) R[k] = r;
  }
  let moved = 0;
  for (let i = 0; i < hair.length; i += 3) {
    const y = hair[i + 1]; if (y < y0 || y > y1 + 0.005) continue;
    const h = cell(y), a = ang(hair[i], hair[i + 2]);
    let r = 0;
    for (let dh = -1; dh <= 1; dh++) for (let da = -1; da <= 1; da++) {
      const hh = h + dh; if (hh >= 0 && hh < H) r = Math.max(r, R[hh * A + (a + da + A) % A]);
    }
    if (!r) continue;
    const dx = hair[i] - cx, dz = hair[i + 2] - cz, d = Math.hypot(dx, dz) || 1e-6;
    if (d < r + gapM) { const f = (r + gapM) / d; hair[i] = cx + dx * f; hair[i + 2] = cz + dz * f; moved++; }
  }
  return moved;
}

// Round 3 prototype, on since round 4 (?hands=0 turns it off): relax the claw hands of an arms-down body by curling the fingers a little
// toward the palm (the palms face the thighs). Body vertices only, past the knuckles only: wrists, arms and every
// garment vertex stay as simulated. The hands are found from the mesh itself: below elbow height the two forearms
// are separate pieces (joined across texture seams by position); in each, the last 5.5 % of the height from the
// fingertips is bent round a line at the knuckles (a cylinder bend, ~1 rad at the tips) and the fingers' spread
// front-to-back is drawn in a little.
export function relaxHands(P: Float32Array, idx: ArrayLike<number>, heightM: number, maxRad = 1.0, closed = 0.2) {   // closed: how much of the fingers' spread goes at the tips
  let bent = 0;
  for (const vs of pieces(P, idx, 0.6 * heightM)) {
    // a forearm: a small piece entirely to one side
    let sx = 0, minY = Infinity; for (const i of vs) { sx += P[i * 3]; minY = Math.min(minY, P[i * 3 + 1]); }
    const cx = sx / vs.length;
    if (vs.length > 3000 || Math.abs(cx) < 0.1) continue;
    const L = 0.055 * heightM, yK = minY + L, side = Math.sign(cx);
    // knuckle centre line + the hand's front-back middle (for the spread)
    let kx = 0, kz = 0, kn = 0; for (const i of vs) if (Math.abs(P[i * 3 + 1] - yK) < 0.006) { kx += P[i * 3]; kz += P[i * 3 + 2]; kn++; }
    if (!kn) continue; kx /= kn; kz /= kn;
    const rho = L / maxRad, Cx = kx - side * rho;   // bend centre: toward the body's midline (the palm side)
    for (const i of vs) {
      const y = P[i * 3 + 1]; if (y >= yK) continue;
      const s = yK - y, t = s / L, v = (P[i * 3] - kx) * -side;   // v: toward the palm
      const phi = s / rho, r = rho - v;
      P[i * 3] = Cx + side * r * Math.cos(phi); P[i * 3 + 1] = yK - r * Math.sin(phi);
      P[i * 3 + 2] = kz + (P[i * 3 + 2] - kz) * (1 - closed * Math.min(1, t));
      bent++;
    }
  }
  return bent;
}

/** The pieces of skin under yCut that are not joined to each other there: two arms and the rest. */
export function pieces(P: Float32Array, idx: ArrayLike<number>, yCut: number): number[][] {
  const n = P.length / 3, par = new Int32Array(n).map((_, i) => i);
  const find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const low = (i: number) => P[i * 3 + 1] < yCut;
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f], b = idx[f + 1], c = idx[f + 2];
    if (low(a) && low(b)) join(a, b); if (low(b) && low(c)) join(b, c); if (low(a) && low(c)) join(a, c);
  }
  // seam twins: same position = same piece. Positions come from the same 16-bit numbers, so twins are bit-identical:
  // a number hash of the bits + an exact check (text keys took ~9 ms on a Mac, ~30 ms on a phone, per body)
  const bits = new Uint32Array(P.buffer, P.byteOffset, P.length), at = new Map<number, number[]>();
  for (let i = 0; i < n; i++) if (low(i)) {
    const x = bits[i * 3], y = bits[i * 3 + 1], z = bits[i * 3 + 2];
    const k = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
    const l = at.get(k);
    if (!l) { at.set(k, [i]); continue; }
    const j = l.find(o => bits[o * 3] === x && bits[o * 3 + 1] === y && bits[o * 3 + 2] === z);
    if (j === undefined) l.push(i); else join(i, j);
  }
  const out = new Map<number, number[]>();
  for (let i = 0; i < n; i++) if (low(i)) { const r = find(i); let l = out.get(r); if (!l) out.set(r, l = []); l.push(i); }
  return [...out.values()];
}

/** Women's fitting room (30 Dec 2026): both arms were simulated held out and alike, she stood like a mannequin. Her forearms hang
 *  down from the elbow now, one a little more bent. Only her skin turns, never the cloth, so nothing of the fit moves: each arm
 *  takes the easiest way to hang that stays inside its sleeve and off her clothes.
 *  `bend`: her right and left elbow, `inward`: how far the hand may come in to her side (radians). */
export function easeArms(P: Float32Array, idx: ArrayLike<number>, heightM: number, clothes: { P: Float32Array; idx: ArrayLike<number> }[] = [], bend: readonly [number, number] = [-0.5, -0.32], inward: readonly [number, number] = [0.22, 0.3], gap = 0.012) {
  type Piece = { vs: number[]; cx: number; lo: number };
  let moved = 0, arms: Piece[] = [], cut = 0.73;
  const parts = (Q: Float32Array, ix: ArrayLike<number>, h: number): Piece[] => pieces(Q, ix, h).map(vs => {
    let sx = 0, lo = Infinity; for (const i of vs) { sx += Q[i * 3]; lo = Math.min(lo, Q[i * 3 + 1]); }
    return { vs, cx: sx / vs.length, lo };
  }), aside = (a: Piece) => a.lo > 0.4 * heightM && Math.abs(a.cx) > 0.1;   // an arm or a sleeve, not a leg
  while (arms.length !== 2 && cut > 0.61) { cut -= 0.01; arms = parts(P, idx, cut * heightM).filter(a => a.vs.length > 300 && aside(a)); }   // from where they hang free
  if (arms.length !== 2) return 0;
  // how far out her clothes come on each side, and her sleeves
  const CELL = 0.015, out = new Map<number, number>(), cell = (y: number, z: number, s: number) => ((Math.floor(y / CELL) + 50) * 1000 + Math.floor(z / CELL) + 300) * 2 + (s < 0 ? 0 : 1);
  const near = sleeveGrid(), REACH = 0.03;
  for (const c of clothes) {
    let q = parts(c.P, c.idx, 0.72 * heightM);   // wide sleeves hang free only from low down
    for (let h = 0.72; h > 0.56 && q.filter(aside).length < 2; h -= 0.02) q = parts(c.P, c.idx, h * heightM);
    const sleeves = q.filter(aside); if (sleeves.length >= 2) near.add(c.P, c.idx, sleeves.flatMap(a => a.vs)); else q = parts(c.P, c.idx, 0.72 * heightM);
    for (const a of q) if (!sleeves.includes(a)) for (const i of a.vs) { const k = cell(c.P[i * 3 + 1], c.P[i * 3 + 2], c.P[i * 3]); out.set(k, Math.max(out.get(k) ?? 0, Math.abs(c.P[i * 3]))); }
  }
  const free = (x: number, y: number, z: number, s: number) => {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (x * s < (out.get(cell(y + a * CELL, z + b * CELL, s)) ?? -1) + gap) return false;
    return true;
  };
  for (const { vs, cx, lo } of arms) {
    const half = 0.032 * heightM, k = cx < 0 ? 0 : 1, side = Math.sign(cx), elbow = Math.min(lo + 0.18 * heightM, cut * heightM - half);
    const through = vs.filter(i => near.outside(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], REACH)).length;   // as simulated
    // turned by `much` of the full way, round a line `lower` metres under the elbow
    const hang = (much: number, lower: number) => {
      const y0 = elbow - lower; let ex = 0, ez = 0, m = 0;
      for (const i of vs) if (Math.abs(P[i * 3 + 1] - y0) < 0.012) { ex += P[i * 3]; ez += P[i * 3 + 2]; m++; }
      if (!m) return null; ex /= m; ez /= m;
      const turn = (i: number, into: number): [number, number, number, number] => {
        const u = Math.min(1, Math.max(0, (y0 + half - P[i * 3 + 1]) / (2 * half))), w = u * u * (3 - 2 * u), a = bend[k] * much * w, b = -into * w * side;
        const x = P[i * 3] - ex, y = P[i * 3 + 1] - y0, z = P[i * 3 + 2] - ez;
        const y1 = y * Math.cos(a) + z * Math.sin(a), z1 = z * Math.cos(a) - y * Math.sin(a);   // to the front (or down from it)
        return [ex + x * Math.cos(b) - y1 * Math.sin(b), y0 + y1 * Math.cos(b) + x * Math.sin(b), ez + z1, w];
      };
      let into = inward[k] * much; const full = vs.filter(i => P[i * 3 + 1] <= y0 - half);
      for (; into > -0.1; into -= 0.03) if (full.every(i => { const [x, y, z] = turn(i, into); return free(x, y, z, side); })) break;
      if (into <= -0.1) return null;
      const to = vs.map(i => turn(i, into)); let n = 0;
      for (const [x, y, z] of to) if (near.outside(x, y, z, REACH)) n++;
      return n <= through + 2 ? to : null;
    };
    let to: ReturnType<typeof hang> = null;
    for (let much = 1; much > 0.15 && !to; much -= 0.12) for (const lower of [0, 0.015, 0.03, 0.045]) if ((to = hang(much, lower))) break;
    if (to) vs.forEach((i, n) => { const [x, y, z, w] = to![n]; if (!w) return; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; moved++; });
  }
  return moved;
}

/** Women's fitting room (31 Dec 2026 review: "stiff hands"): her palms faced back and the thumbs stood out to the sides. The forearm turns, as a real
 *  one does, until the thumb points forward, and the thumb hangs beside the fingers. Skin only, below the elbow. Returns how many hands were found. */
export function settleHands(P: Float32Array, idx: ArrayLike<number>, heightM: number, thumbIn = 0.35, close = 0.12): number {
  const H = heightM, step = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  type V = [number, number, number];
  const mean = (vs: number[], Q: ArrayLike<number>): V => { const m: V = [0, 0, 0]; for (const i of vs) for (let k = 0; k < 3; k++) m[k] += Q[i * 3 + k] / vs.length; return m; };
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const turned = (p: V, at: V, ax: V, g: number): V => { const v = sub(p, at), c = Math.cos(g), s = Math.sin(g), x = cross(ax, v), d = dot(ax, v) * (1 - c); return [at[0] + v[0] * c + x[0] * s + ax[0] * d, at[1] + v[1] * c + x[1] * s + ax[1] * d, at[2] + v[2] * c + x[2] * s + ax[2] * d]; };
  // both arms, cut off as high as they hang free (held out on a full body they are high up)
  let found = 0, arms: number[][] = [], high = 0.7;
  for (; high > 0.55 && arms.length !== 2; high -= 0.03) arms = pieces(P, idx, high * H).filter(l => l.length < 3500 && l.length > 300 && Math.abs(mean(l, P)[0]) > 0.1 && l.reduce((m, i) => Math.min(m, P[i * 3 + 1]), 9) > 0.3 * H);
  if (arms.length !== 2) return 0;
  high += 0.03;
  for (const vs of arms) {
    // the arm on its own: a small mesh, cut lower and lower until the thumb comes free
    // (points on a texture seam are there twice: taken as one, or the skin comes apart there)
    const spot = new Map<string, number>(), own = new Map<number, number>(), pts: number[] = [], ix: number[] = [];
    for (const v of vs) { const k = `${P[v * 3]} ${P[v * 3 + 1]} ${P[v * 3 + 2]}`; let i = spot.get(k); if (i === undefined) { spot.set(k, i = pts.length / 3); pts.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } own.set(v, i); }
    const Q = new Float32Array(pts);
    for (let f = 0; f < idx.length; f += 3) { const a = own.get(idx[f]), b = own.get(idx[f + 1]), c = own.get(idx[f + 2]); if (a !== undefined && b !== undefined && c !== undefined) ix.push(a, b, c); }
    const side = Math.sign(Q[0]), all = Array.from({ length: Q.length / 3 }, (_, i) => i), y = (i: number) => Q[i * 3 + 1]; let lo = Infinity; for (const i of all) lo = Math.min(lo, y(i));
    const low = (l: number[]) => l.reduce((m, i) => Math.min(m, y(i)), Infinity);
    let cut = lo + 0.09 * H, thumb: number[] | null = null, rest: number[] = [];
    for (; cut > lo + 0.03 * H && !thumb; cut -= 0.0015) { const ps = pieces(Q, ix, cut).filter(l => l.length >= 12); if (ps.length < 2) continue; ps.sort((a, b) => low(b) - low(a)); thumb = ps[0]; rest = ps.slice(1).flat(); }
    if (!thumb) continue;
    const ring = (l: number[], h: number, r = 0.006) => l.filter(i => Math.abs(y(i) - h) < r), wrist = lo + 0.105 * H, elbow = Math.min(lo + 0.25 * H, (high - 0.01) * H);
    const E = ring(all, elbow, 0.01), W = ring(all, wrist, 0.01), R = ring(rest, cut, 0.01); if (!E.length || !W.length || !R.length) continue;
    const top = low(thumb), tips = thumb.filter(i => y(i) < top + 0.008); found++;
    // the forearm's turn, all of it from the elbow to the wrist, none at the elbow
    const wc = mean(W, Q), ax = unit(sub(mean(E, Q), wc)), t = sub(mean(tips, Q), mean(R, Q)), now = Math.atan2(-side * t[0], t[2]), by = Math.min(1.1, Math.max(0, now - thumbIn)) * side;
    for (const i of all) { const w = 1 - step(wrist, elbow, y(i)); if (!w) continue; const p = turned([Q[i * 3], y(i), Q[i * 3 + 2]], wc, ax, by * w); Q.set(p, i * 3); }
    // the thumb, round its root, toward the fingers. It lies nearly level, so a cut by height finds only its tip: the rest is what is near along the skin
    const mid0 = mean(R, Q), far = (i: number) => Math.hypot(Q[i * 3] - mid0[0], Q[i * 3 + 2] - mid0[2]), tip = thumb.reduce((a, b) => (far(b) > far(a) ? b : a)), way = new Float32Array(all.length).fill(Infinity), reach = 0.038 * H; way[tip] = 0;
    for (let again = true, r = 0; again && r < 200; r++) {
      again = false;
      for (let f = 0; f < ix.length; f += 3) for (let e = 0; e < 3; e++) { const a = ix[f + e], b = ix[f + (e + 1) % 3], l = Math.hypot(Q[a * 3] - Q[b * 3], y(a) - y(b), Q[a * 3 + 2] - Q[b * 3 + 2]); if (way[a] + l < way[b] && way[a] + l < reach) { way[b] = way[a] + l; again = true; } if (way[b] + l < way[a] && way[b] + l < reach) { way[a] = way[b] + l; again = true; } }
    }
    const isThumb = new Set(all.filter(i => way[i] < 0.03 * H)), root = all.filter(i => way[i] > 0.026 * H && way[i] < 0.031 * H);
    if (root.length > 3) {
      const base = mean(root, Q), dir = unit(sub(mean(all.filter(i => way[i] < 0.005 * H), Q), base)), fingers = unit(sub(mean(ring(rest, cut - 0.02 * H, 0.008), Q), mid0));   // the fingers before they curl
      const apart = Math.acos(Math.min(1, dot(dir, fingers))), fold = Math.min(1, Math.max(0, apart - close)), hinge = unit(cross(dir, fingers));
      if (fold > 0.02) for (const i of all) { const w = 1 - step(0.02 * H, reach, way[i]); if (w) Q.set(turned([Q[i * 3], y(i), Q[i * 3 + 2]], base, hinge, fold * w), i * 3); }
    }
    // the fingers closer together: each turns round its own root in the hand's plane, most of the way to the middle one's direction
    let each: number[][] = [], h = cut; for (; h > lo + 0.012 * H && each.length < 4; h -= 0.0015) each = pieces(Q, ix, h).filter(l => l.length >= 10 && !isThumb.has(l[0]));
    if (each.length >= 3) {
      const roots = each.map(l => mean(ring(l, h, 0.006).length ? ring(l, h, 0.006) : l, Q)), ways = each.map((l, k) => { const e = low(l); return unit(sub(mean(l.filter(i => y(i) < e + 0.006), Q), roots[k])); });
      const mid = unit(ways.reduce<V>((m, w) => [m[0] + w[0], m[1] + w[1], m[2] + w[2]], [0, 0, 0])), row = sub(roots.reduce((a, b) => (b[2] > a[2] ? b : a)), roots.reduce((a, b) => (b[2] < a[2] ? b : a))), off = dot(row, mid), across = unit([row[0] - off * mid[0], row[1] - off * mid[1], row[2] - off * mid[2]]), palm = unit(cross(mid, across));
      each.forEach((l, k) => {   // seen flat on the palm: how far this finger points to one side
        const g = Math.atan2(dot(ways[k], across), dot(ways[k], mid)) * 0.9;
        for (const i of l) { const p: V = [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], w = step(0, 0.012, roots[k][1] + 0.004 - p[1]); if (w) Q.set(turned(p, roots[k], palm, -g * w), i * 3); }
      });
    }
    for (const [v, i] of own) for (let k = 0; k < 3; k++) P[v * 3 + k] = Q[i * 3 + k];
  }
  return found;
}

export type HeadTurn = { from: number; full: number; z: number; yaw: number; tilt: number };
/** Women's fitting room: her head a little to one side and tipped, not dead straight. The turn starts above her collar and is whole
 *  at the chin; everything on her head (hair, brows, eyes) takes the same turn, so nothing shifts on it. P: her skin. */
export function headTurn(P: ArrayLike<number>, heightM: number, yaw = 0.13, tilt = 0.045): HeadTurn {
  let z = 0, n = 0; const lo = 0.85 * heightM, hi = 0.87 * heightM;   // the neck's middle
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > lo && P[i + 1] < hi && Math.abs(P[i]) < 0.09) { z += P[i + 2]; n++; }
  return { from: 0.835 * heightM, full: 0.9 * heightM, z: n ? z / n : 0, yaw, tilt };
}
/** Turns points P (and the ways they face, N) with her head. Changes them. */
export function turnHead(P: Float32Array, N: Float32Array | null, h: HeadTurn) {
  for (let i = 0; i < P.length; i += 3) {
    const u = Math.min(1, (P[i + 1] - h.from) / (h.full - h.from)); if (u <= 0) continue;
    const w = u * u * (3 - 2 * u), cy = Math.cos(h.yaw * w), sy = Math.sin(h.yaw * w), ct = Math.cos(h.tilt * w), st = Math.sin(h.tilt * w);
    const go = (A: Float32Array, y0: number, z0: number) => {
      const x = A[i] * cy + (A[i + 2] - z0) * sy, z = (A[i + 2] - z0) * cy - A[i] * sy, y = A[i + 1] - y0;
      A[i] = x * ct + y * st; A[i + 1] = y0 + y * ct - x * st; A[i + 2] = z0 + z;
    };
    if (N) go(N, 0, 0); go(P, h.from, h.z);
  }
}

/** Her sleeves, to ask whether a point of skin is outside the cloth next to it. */
function sleeveGrid() {
  const C = 0.03, at = new Map<number, number[]>(), pts: number[] = [];   // x y z and the way the cloth faces
  const key = (x: number, y: number, z: number) => ((Math.floor(x / C) + 100) * 200 + Math.floor(y / C) + 20) * 200 + Math.floor(z / C) + 100;
  return {
    add(P: Float32Array, idx: ArrayLike<number>, vs: number[]) {
      const N = new Float32Array(P.length);
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        for (const i of [a, b, c]) { N[i] += x; N[i + 1] += y; N[i + 2] += z; }
      }
      for (const v of vs) {
        const i = v * 3, l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1, k = key(P[i], P[i + 1], P[i + 2]);
        let q = at.get(k); if (!q) at.set(k, q = []); q.push(pts.length); pts.push(P[i], P[i + 1], P[i + 2], N[i] / l, N[i + 1] / l, N[i + 2] / l);
      }
    },
    outside(x: number, y: number, z: number, reach: number) {
      let best = reach * reach, b = -1;
      for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) for (const q of at.get(key(x + dx * C, y + dy * C, z + dz * C)) ?? []) {
        const d = (pts[q] - x) ** 2 + (pts[q + 1] - y) ** 2 + (pts[q + 2] - z) ** 2; if (d < best) { best = d; b = q; }
      }
      if (b < 0) return false;
      const d = (x - pts[b]) * pts[b + 3] + (y - pts[b + 1]) * pts[b + 4] + (z - pts[b + 2]) * pts[b + 5];
      return d > 0.002 && d > 0.6 * Math.sqrt(best);   // beside the cloth, not past its edge
    },
  };
}

// brow colour (round 5): follows the skin tone (a soft, lighter brown on fair skin, dark brown on deep skin) and leans
// 40 % toward the hair's own hue; a multiplier on the dark brow texture, in linear colour
export function browColour(toneIndex: number, toneCount: number, hair: number[] | null): [number, number, number] {
  const t = toneCount > 1 ? toneIndex / (toneCount - 1) : 0.5;
  const fair = [0.62, 0.47, 0.36], deep = [0.24, 0.17, 0.13];
  const base = fair.map((f, k) => f + (deep[k] - f) * t);
  if (!hair) return base as [number, number, number];
  const m = Math.max(...hair, 1e-4), hue = hair.map(h => h / m), bm = Math.max(...base);
  return base.map((b, k) => b * 0.6 + bm * hue[k] * 0.4) as [number, number, number];
}

// ---- hair shading (round 6, 17 Dec 2026) ----------------------------------------------------------------------------
// A customer panel (phone) saw the hair as a flat black shape with jagged edges. Three.js only, no new downloads:
//  - colour: brown packs keep their texture; near-black packs (curly, braid) are re-coloured to a soft dark brown with
//    the texture's own light/dark strands kept as detail (black hair is never pure black in a photo: it has sheen)
//  - depth: darker at the roots (near the scalp), a touch lighter at the tips; a Kajiya-Kay strand sheen (two lobes,
//    the hair's flow taken as "away from the crown" along the card), weak on coily hair
//  - soft edges: an opaque cut-out pass plus a blended pass for the thin edge texels (no depth write); the edge pass
//    takes the hair colour, not the texture's colour under see-through texels, so no light fringe can show
//  - a chosen colour (round 7): every pack is re-coloured the same way, colour = chosen * (texture lum / its mean)^0.3,
//    so the strands stay; light colours get deeper roots (blonde with flat roots read as a wig)
// root: the shade at the scalp (1 = none)
export type HairShade = { base: [number, number, number]; recolour: number; meanLum: number; sheen: number; cut: number; volume: number; root: number };
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
// per pack: how much strand sheen (coily hair scatters light: little sheen)
const SHEEN: Record<string, number> = { hair_afro01: 0.25, hair_bob02: 0.6, hair_braid01: 0.8, hair_lob01: 0.7, hair_ponytail01: 0.6, hair_short02: 0.45 };
// toneT: 0 = fairest skin, 1 = deepest; mean = the pack's average hair colour (linear; pack.json scalp_color);
// colour = a chosen hair colour (linear, HAIR_COLOURS), null = the style's own
export function hairShade(pack: string, mean: number[] | null, toneT: number, cut: number, colour: readonly number[] | null = null): HairShade {
  const m = mean ?? [0.03, 0.02, 0.015], ml = Math.max(lum(m), 1e-4);
  // the darkest a hair colour may be: a warm, very dark brown, a little deeper on deeper skin (it stays darker than her skin)
  const floor = [0.012, 0.0075, 0.0055].map(v => v * (1 - 0.2 * toneT)) as [number, number, number];
  const dark = ml < lum(floor);
  // how far the lighting follows the head's round shape instead of each card: the brown textures carry their own
  // painted shading, so less there
  const volume = dark ? 0.85 : 0.5, sheen = SHEEN[pack] ?? 1;
  if (colour) return { base: [colour[0], colour[1], colour[2]], recolour: 1, meanLum: ml, sheen, cut, volume,
    root: 0.72 - 0.14 * Math.min(1, lum(colour) / 0.2) };
  return { base: dark ? floor : [m[0], m[1], m[2]], recolour: dark ? 1 : 0, meanLum: ml, sheen, cut, volume, root: 0.72 };
}
// the hair-coloured scalp under the cards: the hair's colour at its roots (a style's own colour: as it was)
export function scalpColour(h: HairShade, chosen: boolean): [number, number, number] {
  const k = chosen ? h.root + 0.08 : 1;
  return [h.base[0] * k, h.base[1] * k, h.base[2] * k];
}

// per hair vertex, once when the hair is placed (no per-frame work): its distance to the nearest scalp vertex of the
// body (root shade), its flow direction (from the crown outward; the shader keeps the part along the card) and a
// "volume" normal (out from the head's centre, flattened upright) so the hair is lit as one soft mass, not as cards
// (cards seen edge-on were dark lines)
export function hairAttributes(P: Float32Array, bodyP: Float32Array, scalp: number[], centre: number[]) {
  const n = P.length / 3, dist = new Float32Array(n), flow = new Float32Array(n * 3), vol = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const vx = P[i * 3] - centre[0], vy = (P[i * 3 + 1] - centre[1]) * 0.5, vz = P[i * 3 + 2] - centre[2], l = Math.hypot(vx, vy, vz) || 1;
    vol[i * 3] = vx / l; vol[i * 3 + 1] = vy / l; vol[i * 3 + 2] = vz / l;
  }
  if (!scalp.length) { dist.fill(0.05); return { dist, flow, vol }; }
  const S = new Float32Array(scalp.length * 3);
  let top = -Infinity; scalp.forEach((v, k) => { for (let j = 0; j < 3; j++) S[k * 3 + j] = bodyP[v * 3 + j]; top = Math.max(top, S[k * 3 + 1]); });
  // the crown: the scalp's top 1.5 cm
  const cr = [0, 0, 0]; let cn = 0;
  for (let k = 0; k < S.length; k += 3) if (S[k + 1] > top - 0.015) { cr[0] += S[k]; cr[1] += S[k + 1]; cr[2] += S[k + 2]; cn++; }
  for (let j = 0; j < 3; j++) cr[j] /= cn;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let best = Infinity;
    for (let k = 0; k < S.length; k += 3) { const d = (x - S[k]) ** 2 + (y - S[k + 1]) ** 2 + (z - S[k + 2]) ** 2; if (d < best) best = d; }
    dist[i] = Math.sqrt(best);
    const fx = x - cr[0], fy = y - cr[1], fz = z - cr[2], l = Math.hypot(fx, fy, fz) || 1;
    flow[i * 3] = fx / l; flow[i * 3 + 1] = fy / l; flow[i * 3 + 2] = fz / l;
  }
  return { dist, flow, vol };
}

// the hair material: a rough MeshStandardMaterial (the scene's lights, tone curve) with the shading above added in its
// shader; edge = the blended pass for the soft edge texels
// shader; edge = the blended pass for the soft edge texels. Every number is a uniform (setHairShade changes the colour
// in place): the shader text is the same for every pack and colour, so a new colour never compiles a new program
export function hairMaterial(THREE: typeof import('three'), map: import('three').Texture | null, h: HairShade, edge: boolean) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide, map,
    transparent: edge, depthWrite: !edge });
  const u = { hairBase: { value: new THREE.Color() }, hairShade: { value: new THREE.Vector4() }, hairVolume: { value: new THREE.Vector2() } };
  mat.userData.hair = u; setHairShade(mat, h);
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    if (mat.userData.strands) { sh.uniforms.hairStrands = { value: mat.userData.strands }; sh.fragmentShader = '#define HAIR_STRANDS\n' + sh.fragmentShader; sh.vertexShader = '#define HAIR_STRANDS\n' + sh.vertexShader; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hairDist;\nattribute vec3 hairFlow;\nattribute vec3 hairVol;\nvarying float vHairDist;\nvarying vec3 vHairFlow;\nvarying vec3 vHairVol;\n#ifdef HAIR_STRANDS\nattribute float hairThin;\nvarying float vHairThin;\n#endif')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef HAIR_STRANDS\n\tvHairThin = hairThin;\n#endif\n\tvHairDist = hairDist;\n\tvHairFlow = normalize( ( modelViewMatrix * vec4( hairFlow, 0.0 ) ).xyz );\n\tvHairVol = normalize( ( modelViewMatrix * vec4( hairVol, 0.0 ) ).xyz );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 hairBase;\nuniform vec4 hairShade;\nuniform vec2 hairVolume;\n#ifdef HAIR_STRANDS\nuniform sampler2D hairStrands;\nvarying float vHairThin;\n#endif\nvarying float vHairDist;\nvarying vec3 vHairFlow;\nvarying vec3 vHairVol;')
      .replace('#include <map_fragment>', `
	vec4 hTex = texture2D( map, vMapUv );
	float hS = 0.0;   // which single hair: -1 a dark one lying deeper, 1 a light one on top
	#ifdef HAIR_STRANDS
	hS = clamp( texture2D( hairStrands, vMapUv ).g * 2.0 - 1.0, -1.0, 1.0 );
	hTex.a *= smoothstep( 0.07, 0.24, hTex.a );   // the faintest paint ends in a straight cut: it was a thin line on her temple
	hTex.a = clamp( hTex.a + 0.5 * hS * smoothstep( 0.0, 0.25, hTex.a ) * ( 1.0 - smoothstep( 0.75, 1.0, hTex.a ) ), 0.0, 1.0 );   // it ends in hairs
	hTex.a *= smoothstep( 0.2, 1.0, 1.0 - vHairThin + 0.42 * hS * min( 1.0, vHairThin * 4.0 ) + 0.2 * step( vHairThin, 0.0 ) );   // towards a cut edge against her face: fewer and fewer hairs
	#endif
	float hL = dot( hTex.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	vec3 hCol = mix( hTex.rgb, hairBase * clamp( pow( hL / hairShade.y, 0.3 ), 0.75, 1.35 ), hairShade.x );
	hCol = mix( hairBase, hCol, smoothstep( 0.3, 0.9, hTex.a ) );   // edge texels: the hair colour (no light fringe)
	hCol *= mix( 0.8, 1.0, hairShade.x );   // a brown texture's painted light + the rounder lighting: a touch deeper
	hCol *= mix( hairVolume.y, 1.0, smoothstep( 0.0, 0.035, vHairDist ) ) * mix( 1.0, 1.04, smoothstep( 0.05, 0.16, vHairDist ) );
	hCol *= 1.0 + 0.45 * hS;
	diffuseColor.rgb *= hCol; diffuseColor.a *= hTex.a;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tvec3 hGeoN = normal;\n\tnormal = normalize( mix( faceforward( normal, -vHairVol, normal ), vHairVol, hairVolume.x ) );')
      .replace('#include <alphatest_fragment>', edge
        ? '\tif ( diffuseColor.a >= hairShade.w || diffuseColor.a < 0.03 ) discard;\n\tdiffuseColor.a = smoothstep( 0.0, 1.0, diffuseColor.a / hairShade.w );'
        : '\tif ( diffuseColor.a < hairShade.w ) discard;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0
	{
		vec3 hV = normalize( vViewPosition ), hN = hGeoN;
		vec3 hT = vHairFlow - dot( vHairFlow, hN ) * hN; hT = length( hT ) > 1e-3 ? normalize( hT ) : vec3( 0.0, 1.0, 0.0 );
		vec3 hT1 = normalize( hT + ( 0.16 * hS - 0.08 ) * hN ), hT2 = normalize( hT + ( 0.12 + 0.2 * hS ) * hN );
		vec3 hSpec = vec3( 0.0 );
		for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
			vec3 hLd = directionalLights[ i ].direction, hH = normalize( hLd + hV );
			float t1 = dot( hT1, hH ), t2 = dot( hT2, hH );
			float vis = smoothstep( -0.2, 0.5, dot( hN, hLd ) );
			hSpec += directionalLights[ i ].color * vis * ( 0.04 * pow( max( 1.0 - t1 * t1, 0.0 ), 80.0 ) * mix( vec3( 1.0 ), normalize( hCol + 1e-4 ) * 1.7, 0.85 )
				+ 0.3 * pow( max( 1.0 - t2 * t2, 0.0 ), 16.0 ) * hCol );
		}
		reflectedLight.directSpecular += hairShade.z * hSpec * smoothstep( 0.0, 0.02, vHairDist );
	}
	#endif`);
  };
  mat.customProgramCacheKey = () => `fitah-hair-${edge ? 'edge' : 'body'}${mat.userData.strands ? '-strands' : ''}`;
  return mat;
}
/** Single hairs over the pack's blurred painting (blender/hair_strands.py): in the colour, the shine and the cut ends. Before its first drawing. */
export function strandHair(hair: import('three').Object3D, strands: import('three').Texture) {
  hair.traverse(o => { const m = (o as import('three').Mesh).material as import('three').Material | undefined; if (m?.userData.hair) m.userData.strands = strands; });
}
export function setHairShade(mat: import('three').Material, h: HairShade) {
  const u = mat.userData.hair as { hairBase: { value: import('three').Color }; hairShade: { value: import('three').Vector4 }; hairVolume: { value: import('three').Vector2 } } | undefined;
  if (!u) return;
  u.hairBase.value.setRGB(h.base[0], h.base[1], h.base[2]);
  u.hairShade.value.set(h.recolour, h.meanLum, h.sheen, h.cut);
  u.hairVolume.value.set(h.volume, h.root);
}

// lashes (round 6): the panel read the eyes as dark and stern. The lash texture is black, so its colour is dropped
// (only its alpha is used, cut thinner) and the lashes take a soft brown-black that follows the skin tone: lighter on
// fair skin, where black lashes looked heavy, near-black on deep skin
export function lashColour(toneT: number): [number, number, number] {
  const fair = [0.09, 0.06, 0.045], deep = [0.03, 0.022, 0.018];
  return fair.map((f, k) => f + (deep[k] - f) * toneT) as [number, number, number];
}

// a soft hairline (25 Dec 2026: the hair met the skin in one hard line, like a cap): how close each skin point is to the
// hair's roots, walked along the skin (so the ears stay clean): 1 at the roots, 0 from `reach` metres on
export function nearHair(P: Float32Array, idx: ArrayLike<number>, scalp: number[], reach = 0.03): Float32Array {
  const n = P.length / 3, id = new Int32Array(n), at = new Map<string, number>(), lo = Math.min(...scalp.map(v => P[v * 3 + 1])) - 0.06; let m = 0;
  for (let i = 0; i < n; i++) {                                   // split points (texture seams) count as one
    if (P[i * 3 + 1] < lo) { id[i] = -1; continue; }
    const k = `${Math.round(P[i * 3] * 2e4)} ${Math.round(P[i * 3 + 1] * 2e4)} ${Math.round(P[i * 3 + 2] * 2e4)}`;
    let j = at.get(k); if (j === undefined) at.set(k, j = m++); id[i] = j;
  }
  const E: [number, number, number][] = [];
  for (let f = 0; f < idx.length; f += 3) for (let e = 0; e < 3; e++) {
    const a = idx[f + e], b = idx[f + (e + 1) % 3]; if (id[a] < 0 || id[b] < 0) continue;
    E.push([id[a], id[b], Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])]);
  }
  const d = new Float32Array(m).fill(1); for (const v of scalp) if (id[v] >= 0) d[id[v]] = 0;
  for (let step = 0; step < 8; step++) for (const [a, b, l] of E) { if (d[a] + l < d[b]) d[b] = d[a] + l; if (d[b] + l < d[a]) d[a] = d[b] + l; }
  return Float32Array.from({ length: n }, (_, i) => id[i] < 0 ? 0 : Math.max(0, 1 - d[id[i]] / reach));
}
// the skin takes the hair's colour towards the roots, broken up into fine strands. The colour is a uniform (a new hair colour needs no new shader)
export function paintHairline(mat: import('three').MeshStandardMaterial, root: readonly number[], bare: readonly number[] = [0, 0, 0]) {
  const u = mat.userData.hairRoot as { value: number[] } | undefined;
  if (u) { u.value = [...root]; return; }
  const uniform = mat.userData.hairRoot = { value: [...root] }, band = mat.userData.band ? mat.onBeforeCompile : null;   // her basic top is painted on the same skin (bandeau.ts)
  mat.onBeforeCompile = (sh, r) => {
    band?.call(mat, sh, r);
    sh.uniforms.hairRoot = uniform; sh.uniforms.bareSkin = { value: [...bare] };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float nearHair;\nattribute float beard;\nattribute float bald;\nattribute float stubble;\nvarying float vStubble;\nvarying float vBald;\nvarying float vNear;\nvarying float vBeard;\nvarying vec3 vHead;\n#ifdef HEAD_REST\nattribute vec3 headRest;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvNear = nearHair; vBeard = beard; vBald = bald; vStubble = stubble; vHead = position;\n#ifdef HEAD_REST\n\tvHead = headRest;   // walking: its place on her standing, or pores and hair roots swim over the skin\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBald;\nvarying float vStubble;\nuniform vec3 bareSkin;\nvarying float vNear;\nvarying float vBeard;\nvarying vec3 vHead;\nuniform vec3 hairRoot;\nfloat fleck( vec3 p ) { vec3 q = fract( floor( p ) * 0.1031 ); q += dot( q, q.zyx + 31.32 ); return fract( ( q.x + q.y ) * q.z ); }\nfloat strand( float x ) { float i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( fract( sin( i * 12.9898 ) * 43758.5453 ), fract( sin( ( i + 1.0 ) * 12.9898 ) * 43758.5453 ), f ); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
\tvec3 plainSkin = bareSkin * diffuse;
#ifdef USE_COLOR
\tplainSkin *= vColor.rgb;   // in the same shade as the skin round it
#endif
\tdiffuseColor.rgb = mix( diffuseColor.rgb, max( diffuseColor.rgb, plainSkin ), vStubble );   // the stubble's faint last rim: only what is darker than her skin
\tdiffuseColor.rgb = mix( diffuseColor.rgb, plainSkin, clamp( vBald, 0.0, 1.0 ) );   // plain skin over the hair stubble in the skin picture
\tif (vNear > 0.0) {
\t\tfloat hs = strand( vHead.x * 700.0 + vHead.y * 90.0 ) * 0.6 + strand( vHead.z * 700.0 + vHead.y * 90.0 + 40.0 ) * 0.4;
\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, hairRoot, ( vNear > 1.0 ? 0.85 + 0.12 * min( 1.0, ( vNear - 1.0 ) * 5.0 ) : 0.85 ) * smoothstep( 0.15, 1.0, vNear + ( hs - 0.5 ) * 0.5 * vNear ) );   // above 1: a buzz cut (nothing drawn over it)
\t}
\tif (vBeard > 0.0) {   // short beard hairs: fine flecks, a little longer than wide, thinning out towards the edge
\t\tfloat bn = fleck( vHead * vec3( 1000.0, 420.0, 1000.0 ) ) * 0.5 + fleck( vHead.zxy * vec3( 1700.0, 1700.0, 800.0 ) + 31.0 ) * 0.5;
\t\tdiffuseColor.rgb = mix( diffuseColor.rgb, hairRoot, clamp( vBeard * ( 0.84 + 0.3 * bn ), 0.0, 0.95 ) );
\t}`);
  };
  mat.customProgramCacheKey = () => band ? 'fitah-hairline-band' : 'fitah-hairline'; mat.needsUpdate = true;
}
