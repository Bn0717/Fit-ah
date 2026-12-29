// app/fit-widget/outfit.ts
// A tee worn over pants (women). Her pants were simulated on waist x hips bodies, her tees on height x bust bodies: the tee
// made on the same height and bust is laid over the pants, and she is drawn as the tee's body (the arms are where its
// sleeves are). Checked against two tees simulated on the pants' own bodies (hips 96 and 112, 29 Dec 2026): the outline
// differs about 1 cm (median), the hem 0.4 and 2.7 cm. No imports with side effects here: tests load this file on its own.

/** The tee's body for this pants body: the same height, and the bust it was made with (null = the tee has none). */
export function teeBody(b: { height: number; chest: number }, has: (key: string) => boolean): string | null {
  const k = `h${Math.round(b.height)}_c${Math.round(b.chest)}`;
  return has(k) ? k : null;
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
