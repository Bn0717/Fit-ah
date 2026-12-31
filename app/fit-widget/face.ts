// app/fit-widget/face.ts
// A fuller woman has fuller cheeks and jaw (31 Dec 2026: ours got NARROWER with a bigger body, 16.0 cm at bust 88 and 15.4 at bust 124, so the
// head read as pasted on). How full comes from her own neck, which does grow with her body (10.7 -> 13.3 cm on 160 cm). Picture only: nothing
// is worn there, and eyes, mouth and ears stay where they are.
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 0 = a slim face (left as it is) .. 1 = the fullest, from the width of her neck. */
export function fullness(P: ArrayLike<number>, heightM: number): number {
  let l = 0, r = 0; const y = 0.869 * heightM;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.004 * heightM && Math.abs(P[i]) < 0.09) { l = Math.min(l, P[i]); r = Math.max(r, P[i]); }
  return smooth(0.066, 0.086, (r - l) / heightM);
}

/** Moves the cheeks and jaw of the skin points P out by at most 7 mm (on 160 cm). Changes P. */
export function fullFace(P: Float32Array, heightM: number, full: number) {
  if (full <= 0) return;
  let top = -Infinity, front = -Infinity; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const down = (i: number) => (top - P[i + 1]) / heightM;
  for (let i = 0; i < P.length; i += 3) { const d = down(i); if (d > 0.075 && d < 0.13 && Math.abs(P[i]) < 0.02) front = Math.max(front, P[i + 2]); }
  for (let i = 0; i < P.length; i += 3) {
    const d = down(i); if (d < 0.074 || d > 0.15) continue;
    const back = (front - P[i + 2]) / heightM, w = smooth(0.074, 0.1, d) * (1 - smooth(0.115, 0.15, d)) * smooth(0.009, 0.03, Math.abs(P[i]) / heightM) * (1 - smooth(0.05, 0.072, back));
    P[i] += Math.sign(P[i]) * full * 0.0044 * heightM * w;
  }
}
