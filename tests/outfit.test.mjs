import test from 'node:test';
import assert from 'node:assert/strict';
import { teeBody, uncoveredSkin } from '../app/fit-widget/outfit.ts';

// a tube of skin (or cloth) from y0 to y1 round (cx, 0)
const tube = (cx, r, y0, y1, step = 0.02, n = 12) => {
  const P = [], I = [], rows = Math.round((y1 - y0) / step) + 1;
  for (let h = 0; h < rows; h++) for (let a = 0; a < n; a++) P.push(cx + r * Math.cos(a / n * 2 * Math.PI), y0 + h * step, r * Math.sin(a / n * 2 * Math.PI));
  for (let h = 0; h + 1 < rows; h++) for (let a = 0; a < n; a++) { const b = (a + 1) % n, k = h * n; I.push(k + a, k + b, k + n + a, k + b, k + n + b, k + n + a); }
  return { P, I };
};
const body = tube(0, 0.1, 0, 1.4), hand = tube(0.35, 0.03, 0.7, 1.4), off = body.P.length / 3;
const P = [...body.P, ...hand.P], idx = [...body.I, ...hand.I.map(i => i + off)], pants = tube(0, 0.12, 0.1, 1.0).P;

test('skin under both garments is left out; ankles, the part above the waistband and the hands stay', () => {
  const kept = uncoveredSkin(P, idx, pants), ys = [...kept].filter(i => i < off).map(i => P[i * 3 + 1]);
  assert.ok(ys.some(y => y < 0.1) && ys.some(y => y > 1.0));
  assert.ok(!ys.some(y => y > 0.25 && y < 0.9), 'no leg skin in the middle');
  assert.equal([...kept].filter(i => i >= off).length, hand.I.length, 'the hand is whole');
});

test('the tee comes from the same height and bust, or there is none', () => {
  const has = k => ['h160_c94', 'h160_c100'].includes(k);
  assert.equal(teeBody({ height: 160, chest: 100 }, has), 'h160_c100');
  assert.equal(teeBody({ height: 170, chest: 100 }, has), null);
});
