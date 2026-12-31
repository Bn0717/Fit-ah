// app/fit-widget/stance.ts
// How she stands (31 Dec 2026 reviews, worst point three times: "legs apart like a mannequin"). The clothes were simulated with the legs
// apart. Here each leg leans in from the hip as one piece: skin, leggings or trousers, sock and shoe by the same amount at the same height,
// so the cloth keeps its shape and its room round the leg and no fit number changes. Nothing above the crotch moves, no point changes height
// (the soles stay flat), and the legs stop before they, or what is worn on them, touch.

export type Stance = { from: number; lean: number; ankle: number; reach: Float32Array };
const BIN = 0.01, SOFT = 0.12, APART = 0.004, MOST = 0.12;   // m: height steps, how softly the lean starts, room left between the legs; more than 7 degrees looked bow-legged

/** How far (metres, for a lean of 1) a point at this height goes in: nothing at `from`, softly more below it, one amount for the whole foot. */
export function goesIn(y: number, from: number, ankle: number): number {
  const t = from - Math.max(y, ankle); return t <= 0 ? 0 : t < SOFT ? (t * t) / (2 * SOFT) : t - SOFT / 2;
}
const slope = (y: number, from: number, ankle: number) => (y <= ankle ? 0 : Math.min(1, Math.max(0, (from - y) / SOFT)));

/** legs = her own legs (the leggings layer of the body), worn = all that is on them (trousers, shoes), shoes: where the feet are. null = she stands closed already. */
export function stanceOf(legs: Float32Array, worn: Float32Array[], shoes: Float32Array, heightM: number): Stance | null {
  const n = Math.ceil((0.6 * heightM) / BIN), at = (y: number) => Math.floor(y / BIN), reach = new Float32Array(n), ankle = 0.09;
  const inner = (Ps: Float32Array[]) => { const g = new Float32Array(n).fill(Infinity); for (const P of Ps) for (let i = 0; i < P.length; i += 3) { const b = at(P[i + 1]); if (b >= 0 && b < n) g[b] = Math.min(g[b], Math.abs(P[i])); } return g; };
  for (let i = 0; i < legs.length; i += 3) { const b = at(legs[i + 1]); if (b >= 0 && b < n) reach[b] = Math.max(reach[b], Math.abs(legs[i])); }
  const gap = inner([legs, shoes, ...worn]);
  // the crotch, hers or the trousers' (it hangs lower), looked for from the knees up
  let top = at(0.3 * heightM); if (!(gap[top] > APART)) return null; while (top < n && gap[top] > APART) top++;
  const from = top * BIN;
  let x = 0; for (let i = 0; i < shoes.length; i += 3) x += Math.abs(shoes[i]) / (shoes.length / 3);
  let lean = Math.min(MOST, (x - 0.062 * heightM) / goesIn(ankle, from, ankle));   // feet under the hips
  for (let b = 0; b < top; b++) if (gap[b] < Infinity) { const g = goesIn(b * BIN, from, ankle); if (g > 0.002) lean = Math.min(lean, (gap[b] - APART) / g); }
  return lean > 0.004 ? { from, lean, ankle, reach } : null;
}

/** The points and their light, leaned in (copies). skin: her hands hang beside her legs and stay. */
export function leanIn(P: ArrayLike<number>, N: ArrayLike<number>, s: Stance, heightM: number, skin = false): { P: Float32Array; N: Float32Array } {
  const p = Float32Array.from(P), q = Float32Array.from(N);
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]; if (y >= s.from) continue;
    if (skin && y > 0.2 * heightM && Math.abs(p[i]) > s.reach[Math.max(0, Math.floor(y / BIN))] + 0.012) continue;
    const side = p[i] < 0 ? -1 : 1; p[i] -= side * s.lean * goesIn(y, s.from, s.ankle);
    const ny = q[i + 1] - side * s.lean * slope(y, s.from, s.ankle) * q[i], l = Math.hypot(q[i], ny, q[i + 2]) || 1; q[i] /= l; q[i + 1] = ny / l; q[i + 2] /= l;
  }
  return { P: p, N: q };
}
