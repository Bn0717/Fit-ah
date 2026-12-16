// Women's "Edit look" (16 Dec 2026, docs/plans/HANDOFF.md "persona round"): hair, brows / lashes and skin tone for the
// fit widget's body. The packs are made by blender/hair_pack.py (clean-CC0 MakeHuman system assets) and stored relative
// to a HEAD FRAME, so one pack fits all 42 grid bodies: frame = mean + per-axis spread of a fixed list of the body
// mesh's skull vertices (look/index.json), asset vertex = origin + spread * local.
// Rules: the shirt is never moved for the hair; hair that would sit inside the shirt is pushed out over it.

export type LookStyle = { id: string; pack: string; label: string; thumb: string };
export type LookSkin = { id: string; label: string; swatch: string; tint: [number, number, number]; roughness?: number };
export type LookIndex = {
  head_frame: { indices: number[] }; hide_parts: string[]; face: { pack: string; replaces: string; replaces_material?: string };
  styles: LookStyle[]; skins: LookSkin[]; default: { hair: string; skin: string };
};
export type LookChoice = { hair: string; skin: string };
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
export function relaxHands(P: Float32Array, idx: ArrayLike<number>, heightM: number, maxRad = 1.0) {
  const n = P.length / 3, yCut = 0.6 * heightM, par = new Int32Array(n).map((_, i) => i);
  const find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const low = (i: number) => P[i * 3 + 1] < yCut;
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f], b = idx[f + 1], c = idx[f + 2];
    if (low(a) && low(b)) join(a, b); if (low(b) && low(c)) join(b, c); if (low(a) && low(c)) join(a, c);
  }
  const at = new Map<string, number>();   // seam twins: same position = same piece
  for (let i = 0; i < n; i++) if (low(i)) {
    const k = `${P[i * 3].toFixed(5)},${P[i * 3 + 1].toFixed(5)},${P[i * 3 + 2].toFixed(5)}`;
    const j = at.get(k); if (j === undefined) at.set(k, i); else join(i, j);
  }
  const pieces = new Map<number, number[]>();
  for (let i = 0; i < n; i++) if (low(i)) { const r = find(i); let l = pieces.get(r); if (!l) pieces.set(r, l = []); l.push(i); }
  let bent = 0;
  for (const vs of pieces.values()) {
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
      P[i * 3 + 2] = kz + (P[i * 3 + 2] - kz) * (1 - 0.2 * Math.min(1, t));
      bent++;
    }
  }
  return bent;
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
