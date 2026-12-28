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

/** How close the drawn body is to her: 'match' within 3 cm everywhere, 'far' when the picture may mislead (over 6 cm at the
 *  waist or hips, over 5 cm in height), else 'near'. */
export function bodyCloseness(b: { height: number; waist?: number; hip?: number }, want: PantsWant): 'match' | 'near' | 'far' {
  const dh = Math.abs(b.height - want.height);
  const d = Math.max(want.waist !== null && b.waist ? Math.abs(b.waist - want.waist) : 0, want.hip !== null && b.hip ? Math.abs(b.hip - want.hip) : 0);
  return dh > 5 || d > 6 ? 'far' : dh <= 3 && d <= 3 ? 'match' : 'near';
}
