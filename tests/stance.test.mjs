import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goesIn, leanIn, stanceOf } from '../app/fit-widget/stance.ts';
const H = 1.7, CROTCH = 0.75;
// two round legs that stand apart: 1 cm between the thighs, 17 cm from the middle at the feet
const legs = (r0 = 0.085, r1 = 0.04) => { const P = [], N = []; for (const s of [-1, 1]) for (let k = 0; k <= 64; k++) for (let a = 0; a < 24; a++) {
  const y = 0.11 + k * 0.01, t = (CROTCH - y) / 0.64, r = r0 + (r1 - r0) * t, c = r0 + 0.005 + (0.17 - r0 - 0.005) * t, w = a / 24 * 2 * Math.PI; P.push(s * (c + r * Math.cos(w)), y, r * Math.sin(w)); N.push(s * Math.cos(w), 0, Math.sin(w)); } for (let y = CROTCH + 0.005; y < 1; y += 0.005) { P.push(0, y, 0.1); N.push(0, 0, 1); } return [Float32Array.from(P), Float32Array.from(N)]; };
const shoes = () => { const P = []; for (const s of [-1, 1]) for (let x = -4; x <= 4; x++) for (let y = 0; y <= 8; y++) P.push(s * (0.17 + x * 0.01), y * 0.01, 0); return Float32Array.from(P); };
const [L, N] = legs(), S = shoes(), st = stanceOf(L, [], S, H);
const LEG = 2 * 65 * 24 * 3, mean = P => P.reduce((t, v, i) => i % 3 ? t : t + Math.abs(v), 0) / (P.length / 3);

test('her feet come under her hips, legs and shoes together, heights unchanged', () => {
  assert.ok(st); const a = leanIn(L, N, st, H), b = leanIn(S, S.map(() => 0.5), st, H);
  assert.ok(mean(b.P) < 0.13 && mean(b.P) >= 0.062 * H - 1e-3, `${mean(b.P)}`);
  for (let i = 0; i < LEG; i += 3) { assert.equal(a.P[i + 1], L[i + 1]); assert.equal(a.P[i + 2], L[i + 2]); assert.ok(a.P[i] * L[i] > 0, 'the legs do not cross'); }
  const row = (P, k) => { const l = P.slice(k * 72, k * 72 + 72).filter((_, i) => i % 3 === 0); return Math.max(...l) - Math.min(...l); };
  for (const k of [0, 20, 50]) assert.ok(Math.abs(row(a.P, k) - row(L, k)) < 1e-6, 'the leg keeps its thickness');
});
test('wide trousers that nearly touch stop her: nothing meets in the middle', () => {
  const wide = legs(0.085, 0.13)[0], s = stanceOf(L, [wide], S, H); if (s) { assert.ok(s.lean < st.lean); const q = leanIn(wide, wide, s, H).P; for (let i = 0; i < LEG; i += 3) assert.ok(q[i] * wide[i] > 0 && Math.abs(q[i]) > 0.003); }
});
test('hands beside the legs stay; nothing above the crotch moves; already closed = nothing to do', () => {
  const hand = Float32Array.from([0.3, 0.65, 0, 0.09, 0.9, 0]), q = leanIn(hand, hand.map(() => 0.5), st, H, true).P; assert.deepEqual([...q], [...hand]);
  assert.equal(goesIn(0.8, CROTCH, 0.09), 0); assert.equal(goesIn(0.02, CROTCH, 0.09), goesIn(0.09, CROTCH, 0.09));
  const close = S.map((v, i) => i % 3 ? v : Math.sign(v) * (Math.abs(v) - 0.07)); assert.equal(stanceOf(L, [], close, H), null);
});
