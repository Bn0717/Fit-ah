import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seamDistance } from '../app/fit-widget/stitch.ts';
// a flat "tee" in two layers 6 cm apart: front (z 0) and back (z -0.06), sewn at the right edge x = 0.4; a "sleeve" sewn to the front's left
// edge, which goes in steps of one square there
const S = 0.01, W = 40, H = 60;
const make = (jag = 1, sleeve = true) => {
  const P = [], idx = [], sheet = (at, x0, x1) => {   // cells row by row; own points
    const id = new Map(), pt = (x, y) => { const k = x * 1000 + y; if (!id.has(k)) { id.set(k, P.length / 3); P.push(...at(x, y)); } return id.get(k); };
    for (let y = 0; y < H; y++) for (let x = x0(y); x < x1(y); x++) { const a = pt(x, y), b = pt(x + 1, y), c = pt(x, y + 1), d = pt(x + 1, y + 1); idx.push(a, b, c, b, d, c); }
  };
  const flat = z => (x, y) => [x * S, y * S + 0.8, z], step = y => (y % 2 ? jag : 0);
  sheet(flat(0), step, () => W);
  sheet((x, y) => [x * S, y * S + 0.8, x === W ? 0 : -0.06], () => 0, () => W);
  if (sleeve) sheet(flat(0), () => -20, step);
  return { P, idx };
};
test('the seam of the sleeve is one straight line though the mesh goes in steps, in metres on both sides', () => {
  const { P, idx } = make(), R = seamDistance(P, idx); assert.ok(R);
  for (let i = 0; i < P.length / 3; i++) {
    const [x, y, z] = P.slice(i * 3, i * 3 + 3); if (z !== 0 || y < 0.95 || y > 1.25 || Math.abs(x) > 0.025) continue;
    assert.ok(Math.abs(R.d[i * 3] - (x - 0.005)) < 0.006, `${x} -> ${R.d[i * 3]}`);
    if (x > 0.015) assert.ok(R.d[i * 3] > 0); if (x < -0.005) assert.ok(R.d[i * 3] < 0);
  }
});
test('front and back meet at the side; far from every seam nothing is drawn', () => {
  const { P, idx } = make(), { d } = seamDistance(P, idx); let mid = 0;
  for (let i = 0; i < P.length / 3; i++) {
    const [x, y, z] = P.slice(i * 3, i * 3 + 3); if (y < 0.95 || y > 1.25) continue;
    if (x === 0.4) assert.ok(Math.abs(d[i * 3 + 1]) < 0.01, `the side seam is ${d[i * 3 + 1]} off`);
    if (x > 0.15 && x < 0.25) { mid++; assert.ok(Math.abs(d[i * 3]) > 0.02 && Math.abs(d[i * 3 + 1]) > 0.02); assert.equal(Math.sign(d[i * 3 + 1]), z === 0 ? 1 : -1); }
  }
  assert.ok(mid > 100);
});
test('cloth of one piece has no known seams', () => { const { P, idx } = make(0, false), one = idx.slice(0, W * H * 6), n = Math.max(...one) + 1; assert.equal(seamDistance(P.slice(0, n * 3), one), null); });

test('pressed seams: a crinkle at the seam goes, cloth further off and the open edge stay', async () => {
  const { pressSeams } = await import('../app/fit-widget/stitch.ts');
  const W = 20, P = [], idx = [];   // a flat 20 x 20 cm piece, seam at x = 0.1
  for (let y = 0; y <= W; y++) for (let x = 0; x <= W; x++) P.push(x * 0.01, y * 0.01, 0);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const a = y * (W + 1) + x; idx.push(a, a + 1, a + W + 1, a + 1, a + W + 2, a + W + 1); }
  const now = Float32Array.from(P), id = (x, y) => y * (W + 1) + x; for (let y = 0; y <= W; y++) { now[id(10, y) * 3 + 2] = y % 2 ? 0.003 : -0.003; now[id(3, y) * 3 + 2] = 0.003; }
  pressSeams(P, idx, i => P[i * 3] - 0.1)(now);
  assert.ok(Math.abs(now[id(10, 9) * 3 + 2]) < 0.0004, `${now[id(10, 9) * 3 + 2]}`);
  assert.equal(now[id(3, 9) * 3 + 2], Math.fround(0.003)); assert.equal(now[id(10, 0) * 3 + 2], Math.fround(-0.003));
});
