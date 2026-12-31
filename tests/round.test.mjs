import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundData, roundPlan } from '../app/fit-widget/round.ts';
// a tube of 10 sides, 5 cm wide, split along one texture seam
const tube = (sides = 10, rows = 6) => {
  const P = [], N = [], idx = [];
  for (let r = 0; r < rows; r++) for (let a = 0; a <= sides; a++) { const t = ((a % sides) / sides) * Math.PI * 2; P.push(0.05 * Math.sin(t), r * 0.03, 0.05 * Math.cos(t)); N.push(Math.sin(t), 0, Math.cos(t)); }
  for (let r = 0; r + 1 < rows; r++) for (let a = 0; a < sides; a++) { const i = r * (sides + 1) + a, j = i + sides + 1; idx.push(i, i + 1, j, j, i + 1, j + 1); }
  return { P, N, idx };
};
test('a ten-sided tube becomes round; its own points do not move', () => {
  const { P, N, idx } = tube(), R = roundPlan(P, N, idx), Q = roundData(R, P, 3, 'position'), M = roundData(R, N, 3, 'normal');
  assert.deepEqual([...Q.subarray(0, P.length)], P.map(Math.fround));
  let worst = 0;
  for (let t = 0; t < R.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = R.idx[t + e] * 3, b = R.idx[t + (e + 1) % 3] * 3; worst = Math.max(worst, Math.abs(0.05 - Math.hypot((Q[a] + Q[b]) / 2, (Q[a + 2] + Q[b + 2]) / 2))); }
  assert.ok(worst < 0.0003, `still ${worst * 1000} mm off round (was ${(0.05 * (1 - Math.cos(Math.PI / 10))) * 1000})`);
  for (let i = 0; i < M.length; i += 3) assert.ok(Math.abs(Math.hypot(M[i], M[i + 1], M[i + 2]) - 1) < 1e-5);
});
test('no gaps: every edge inside the tube is shared by two triangles, also over the texture seam, all facing the same way', () => {
  const { P, N, idx } = tube(), R = roundPlan(P, N, idx), Q = roundData(R, P, 3, 'position'), key = i => [0, 1, 2].map(q => Math.round(Q[i * 3 + q] * 1e6)).join(' '), E = new Map();
  for (let t = 0; t < R.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = key(R.idx[t + e]), b = key(R.idx[t + (e + 1) % 3]); E.set(`${a}|${b}`, (E.get(`${a}|${b}`) ?? 0) + 1); }
  for (const [k, c] of E) { assert.equal(c, 1); const [a, b] = k.split('|'), end = y => y === '0' || y === '150000'; if (!E.has(`${b}|${a}`)) assert.ok(end(a.split(' ')[1]) && end(b.split(' ')[1]), `open edge ${k}`); }
});
test('a flat sheet and a sharp fold are left as they are; other point data goes half way', () => {
  const P = [0, 0, 0, 0.1, 0, 0, 0, 0.1, 0], up = [0, 0, 1, 0, 0, 1, 0, 0, 1];
  assert.equal(roundPlan(P, up, [0, 1, 2]).from.length, 0);
  assert.equal(roundPlan(P, [0.8, 0, -0.6, -0.8, 0, -0.6, 0, 0, 1], [0, 1, 2]).from.length, 0);
  const R = roundPlan(P, [-0.3, 0, 0.954, 0.3, 0, 0.954, 0, 0, 1], [0, 1, 2], 1), S = roundData(R, [0, 1, 0], 1);
  assert.ok(R.from.length >= 2 && R.off[2] > 0 && Math.abs(S[3] - (S[R.from[0]] + S[R.from[1]]) / 2) < 1e-6);
});
