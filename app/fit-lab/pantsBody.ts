// app/fit-lab/pantsBody.ts
// Women's pants: which of the simulated bodies stands in for her, and how honest the picture then is. Pants are drawn on
// one real simulated body, never a blend of two. No imports with side effects here: tests load this file on its own.
import type { GridMeta } from './engine';

export type PantsWant = { height: number; bust: number; waist: number | null; hip: number | null };

/** The nearest simulated body: height + waist / hips when known (pants fit there), else height + bust. A body built to a
 *  waist x hips pair (by_tape) only when her hips are given or guessed. */
export function pickPantsBody(meta: GridMeta, keys: Iterable<string>, want: PantsWant): string | null {
  let best: string | null = null, min = Infinity;
  for (const k of keys) {
    const b = meta.body[k]; if (!b || (b.by_tape && want.hip === null)) continue;
    const d = Math.abs(b.height - want.height) / 5 + (want.waist === null && want.hip === null ? Math.abs(b.chest - want.bust) / 5
      : (want.waist !== null ? Math.abs((b.waist ?? 0) - want.waist) / 4 : 0) + (want.hip !== null ? Math.abs((b.hip ?? 0) - want.hip) / 4 : 0));
    if (d < min) { min = d; best = k; }
  }
  return best;
}

/** Her waist and hips, with a typical number for each one she did not give. Read from the height x bust bodies of her nearest
 *  height, along the best number she gave: her waist, else her hips, else her bust (a 66 cm waist with bust 94 has the hips
 *  of a 66 cm waist, not of a 94 bust). Past the slimmest or fullest body: that one. null = no such bodies. */
export function guessTape(meta: Pick<GridMeta, 'body'>, want: PantsWant): { waist: number; hip: number } | null {
  const grid = Object.values(meta.body).filter(b => !b.by_tape && (b.waist ?? 0) > 0 && (b.hip ?? 0) > 0);
  if (!grid.length || !(want.height > 0)) return null;
  const near = Math.min(...grid.map(b => Math.abs(b.height - want.height)));
  const by = want.waist !== null ? 'waist' : want.hip !== null ? 'hip' : 'chest', x = want.waist ?? want.hip ?? want.bust;
  if (!(x > 0)) return null;
  const row = grid.filter(b => Math.abs(b.height - want.height) - near < 1e-6).sort((a, b) => a[by]! - b[by]!);
  const hi = row.find(b => b[by]! >= x) ?? row[row.length - 1], lo = row.findLast(b => b[by]! <= x) ?? row[0];
  const t = hi[by]! > lo[by]! ? (x - lo[by]!) / (hi[by]! - lo[by]!) : 0;
  return { waist: want.waist ?? lo.waist! + t * (hi.waist! - lo.waist!), hip: want.hip ?? lo.hip! + t * (hi.hip! - lo.hip!) };
}

/** How close the drawn body is to her: 'match' within 3 cm everywhere, 'far' when the picture may mislead (over 6 cm at the
 *  waist or hips, over 5 cm in height), else 'near'. */
export function bodyCloseness(b: { height: number; waist?: number; hip?: number }, want: PantsWant): 'match' | 'near' | 'far' {
  const dh = Math.abs(b.height - want.height);
  const d = Math.max(want.waist !== null && b.waist ? Math.abs(b.waist - want.waist) : 0, want.hip !== null && b.hip ? Math.abs(b.hip - want.hip) : 0);
  return dh > 5 || d > 6 ? 'far' : dh <= 3 && d <= 3 ? 'match' : 'near';
}
