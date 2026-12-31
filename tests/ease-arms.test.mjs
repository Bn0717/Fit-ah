import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easeArms, headTurn, settleHands, turnHead } from '../app/fit-widget/look.ts';
// a tube from a to b (closed round, outward facing), radius r0 -> r1
const tube = (a, b, r0, r1 = r0, sides = 12, rows = 40) => {
  const P = [], idx = [];
  for (let r = 0; r <= rows; r++) for (let s = 0; s < sides; s++) {
    const t = r / rows, g = (s / sides) * Math.PI * 2, R = r0 + (r1 - r0) * t;
    P.push(a[0] + (b[0] - a[0]) * t + R * Math.cos(g), a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + R * Math.sin(g));
  }
  for (let r = 0; r < rows; r++) for (let s = 0; s < sides; s++) { const i = r * sides + s, j = r * sides + (s + 1) % sides; idx.push(i, i + sides, j, j, i + sides, j + sides); }
  return { P, idx };
};
const join = (...m) => { const P = [], idx = []; for (const q of m) { const o = P.length / 3; P.push(...q.P); idx.push(...q.idx.map(i => i + o)); } return { P: new Float32Array(P), idx }; };
// 1.6 m tall: a trunk, and two arms held out and a little forward
const arm = s => tube([s * 0.17, 1.3, 0], [s * 0.36, 0.78, 0.12], 0.035);
const body = () => join(tube([0, 0, 0], [0, 1.6, 0], 0.13), arm(-1), arm(1));
const hand = (P, s) => { const o = (41 * 12) * (s < 0 ? 2 : 3) - 12; let x = 0, z = 0; for (let i = o; i < o + 12; i++) { x += P[i * 3] / 12; z += P[i * 3 + 2] / 12; } return { x: Math.abs(x), z }; };   // the last ring of the arm
test('both hands come in to her side and down, one not like the other; her trunk and upper arms do not move', () => {
  const B = body(), was = B.P.slice(); assert.ok(easeArms(B.P, B.idx, 1.6) > 100);
  for (const s of [-1, 1]) { const a = hand(was, s), b = hand(B.P, s); assert.ok(b.x < a.x - 0.04, `${a.x} -> ${b.x}`); assert.ok(b.z < a.z); }
  assert.ok(Math.abs(hand(B.P, 1).z - hand(B.P, -1).z) > 0.01, 'a mirror image');
  for (let i = 0; i < was.length; i += 3) if (Math.abs(was[i]) < 0.131 || was[i + 1] > 1.2) assert.equal(B.P[i], was[i]);
});
test('wide clothes at her side keep the hands out, and are not moved', () => {
  const B = body(), skirt = join(tube([0, 0.6, 0], [0, 1.2, 0], 0.27, 0.16, 24)), keep = skirt.P.slice();
  easeArms(B.P, B.idx, 1.6, [skirt]); assert.deepEqual(skirt.P, keep);
  const n = 41 * 12; for (let i = n; i < B.P.length / 3; i++) if (B.P[i * 3 + 1] < 0.95 && B.P[i * 3 + 1] > 0.62) {
    const R = 0.27 - 0.11 * (B.P[i * 3 + 1] - 0.6) / 0.6; assert.ok(Math.hypot(B.P[i * 3], B.P[i * 3 + 2]) > R, `a hand in the cloth at ${B.P[i * 3 + 1]}`);
  }
});
test('a long narrow sleeve holds the arm: no skin comes through it', () => {
  const B = body(), S = s => tube([s * 0.292, 0.966, 0.077], [s * 0.17, 1.3, 0], 0.043, 0.05, 24)
    , top = join(S(-1), S(1)), free = body();
  easeArms(free.P, free.idx, 1.6); easeArms(B.P, B.idx, 1.6, [top]);
  const out = P => { let n = 0; for (let i = 41 * 12; i < P.length / 3; i++) { const y = P[i * 3 + 1]; if (y < 0.98 || y > 1.25) continue; const t = (1.3 - y) / 0.52, s = Math.sign(P[i * 3]), d = Math.hypot(P[i * 3] - s * (0.17 + 0.19 * t), P[i * 3 + 2] - 0.12 * t); if (d > 0.05) n++; } return n; };
  assert.ok(out(B.P) <= 4, `${out(B.P)} points through the sleeve (${out(free.P)} without looking)`);
});
test('a mesh without two free arms is left alone', () => { const T = join(tube([0, 0, 0], [0, 1.6, 0], 0.13)), was = T.P.slice(); assert.equal(easeArms(T.P, T.idx, 1.6), 0); assert.deepEqual(T.P, was); });
test('her head turns and tips as one piece, her neck follows, nothing under the collar moves', () => {
  const T = tube([0, 0, 0], [0, 1.6, 0], 0.06, 0.06, 12, 160), P = new Float32Array(T.P), was = P.slice(), h = headTurn(P, 1.6), N = new Float32Array(P.length); for (let i = 0; i < N.length; i += 3) N[i] = 1;
  turnHead(P, N, h);
  const d = (A, a, b) => Math.hypot(...[0, 1, 2].map(k => A[a * 3 + k] - A[b * 3 + k])), n = P.length / 3; let most = 0;
  for (let i = 0; i < n; i++) {
    if (was[i * 3 + 1] <= h.from) for (let k = 0; k < 3; k++) assert.equal(P[i * 3 + k], was[i * 3 + k]);
    if (was[i * 3 + 1] >= h.full) assert.ok(Math.abs(d(P, i, n - 1) - d(was, i, n - 1)) < 1e-5, 'the head changed shape');
    assert.ok(Math.abs(Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) - 1) < 1e-5); most = Math.max(most, d([...P.slice(i * 3, i * 3 + 3), ...was.slice(i * 3, i * 3 + 3)], 0, 1));
  }
  assert.ok(most > 0.006 && most < 0.03, `${most}`);
});
// a forearm and flat hand with the thumb out to her other side (toward the middle), its root sewn to the arm
const thumbed = s => { const a = tube([s * 0.27, 1.3, 0], [s * 0.27, 0.72, 0], 0.03, 0.03, 12, 58), t = tube([s * 0.245, 0.83, 0], [s * 0.19, 0.79, 0], 0.008, 0.008, 12, 12), m = join(a, t), o = a.P.length / 3, r = 47 * 12; for (let k = 0; k < 12; k++) m.idx.push(o + k, o + (k + 1) % 12, r + k); return m; };
test('her thumbs come forward and down; her upper arms stay; an arm without a thumb is left alone', () => {
  const B = join(tube([0, 0, 0], [0, 1.6, 0], 0.13), thumbed(-1), thumbed(1)), was = B.P.slice(), one = 59 * 12 + 13 * 12, trunk = 41 * 12; assert.equal(settleHands(B.P, B.idx, 1.6), 2);
  [-1, 1].forEach((s, k) => { const i = trunk + (k + 1) * one - 6; assert.ok(B.P[i * 3 + 2] > was[i * 3 + 2] + 0.02, 'forward'); assert.ok(B.P[i * 3] * s > was[i * 3] * s + 0.01, 'away from her thigh'); });
  for (let i = 0; i < was.length; i += 3) if (was[i + 1] > 1.13 || Math.abs(was[i]) < 0.131) for (const c of [0, 1, 2]) assert.equal(B.P[i + c], was[i + c]);
  const C = body(), c0 = C.P.slice(); assert.equal(settleHands(C.P, C.idx, 1.6), 0); assert.deepEqual(C.P, c0);
});
