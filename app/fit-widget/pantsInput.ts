// app/fit-widget/pantsInput.ts
// Women's pants on the shop page: numbers no size may be read from. A blank box is 0 (it once gave a "suggested" size three
// sizes too big) and 26 in the waist box is inches. No imports: tests load this file on its own.
const RANGE = { height: [140, 195], bust: [70, 140], waist: [50, 160], hip: [60, 170] } as const;

/** What to ask her for, or null when a size can be read. Waist and hips may be blank (a typical one is used); the bust is
 *  only needed when one of them is. */
export function pantsAsk(height: number, bust: number, waist: string, hip: string): string | null {
  const ok = (v: number, k: keyof typeof RANGE) => v >= RANGE[k][0] && v <= RANGE[k][1], ask: string[] = [];
  const say = (k: keyof typeof RANGE) => ask.push(`your ${k === 'hip' ? 'hips' : k} (${RANGE[k][0]}-${RANGE[k][1]})`);
  const w = waist.trim(), h = hip.trim();
  if (!ok(height, 'height')) say('height');
  if (w && !ok(+w, 'waist')) say('waist');
  if (h && !ok(+h, 'hip')) say('hip');
  if (!(w && h) && !ok(bust, 'bust')) say('bust');
  return ask.length ? `To see your size, check ${ask.join(' and ')}, in cm.` : null;
}

/** Her inside leg, crotch to floor: the number when it can be true for her height (39-54 % of it; the usual is 46 %), else what
 *  to say. It only moves the hem, so a bad one never hides her size. */
export function legAsk(height: number, typed: string): { cm: number | null; say: string | null } {
  const t = typed.trim().replace(',', '.'); if (!t) return { cm: null, say: null };
  const v = +t, lo = Math.round(height * 0.39), hi = Math.round(height * 0.54);
  return v >= lo && v <= hi ? { cm: v, say: null } : { cm: null, say: `Check your inside leg: at your height it is ${lo} to ${hi} cm, from the crotch to the floor.` };
}
