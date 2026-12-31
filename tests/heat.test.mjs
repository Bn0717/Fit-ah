import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heatOf, walkHeat } from '../app/fit-widget/heat.ts';
// a tube of cloth, 40 cm high, 40 points round
const R = 40, H = 40, P = [], idx = [];
for (let y = 0; y <= H; y++) for (let a = 0; a < R; a++) P.push(0.16 * Math.sin(a / R * 2 * Math.PI), 1 + y * 0.01 + 0.002, 0.16 * Math.cos(a / R * 2 * Math.PI));
for (let y = 0; y < H; y++) for (let a = 0; a < R; a++) { const b = (a + 1) % R, k = y * R; idx.push(k + a, k + b, k + a + R, k + b, k + b + R, k + a + R); }
const n = P.length / 3, front = i => P[i * 3 + 2] > 0.1, file = (S, G) => { const q = new Int16Array(n * 2); for (let i = 0; i < n; i++) { q[i] = S(i) * 10000; q[n + i] = G(i) * 100; } return q.buffer; };
const at = (h, i) => [h[i * 2], h[i * 2 + 1]], mid = 20 * R;   // the front, half way up
test('cloth held all round and stretched stays tight', () => { const h = heatOf(file(() => 0.05, () => 0.75), P, idx, 0.7); assert.ok(Math.abs(at(h, mid)[0] - 0.05) < 0.002); assert.ok(at(h, mid)[1] < 0.1); });
test('the same stretch in front with room at the back is only its weight', () => { const h = heatOf(file(i => front(i) ? 0.05 : 0, i => front(i) ? 0.75 : 5), P, idx, 0.7); assert.ok(at(h, mid)[0] < 0.005, `${at(h, mid)}`); assert.ok(Math.abs(at(h, mid + 20)[1] - 4.3) < 0.1); });
test('one point is not a tight tee; not known = no reading; another tee is refused', () => {
  assert.ok(at(heatOf(file(i => i === mid ? 0.2 : 0, () => 0.7), P, idx, 0.7), mid)[0] < 0.02);
  const h = heatOf(file(() => 0.2, () => -0.01), P, idx, 0.7); assert.deepEqual(at(h, mid), [0, 0]);
  assert.throws(() => heatOf(new Int16Array(10).buffer, P, idx, 0.7), /another tee/);
});
test('a walk: the mean over its frames, per mesh point, in the still file\'s units; no numbers = not known', () => {
  const info = { n: 2, frames: 2 }, q = [...new Int16Array(walkHeat([{ vid: [1, 0, 1], strain: [10, 40, 30, 20], gap: [5, 20, 7, 40], info }, { vid: [0], info }]))];
  assert.deepEqual(q, [300, 200, 300, 0, 300, 60, 300, -1]);   // 3 % and 2 %; 3 cm and 0.6 cm
});
test('the room is that of a hand\'s width of cloth, but a tight place keeps its own', () => {
  const spot = i => Math.hypot(P[i * 3] - P[mid * 3], P[i * 3 + 1] - P[mid * 3 + 1]) < 0.02 && front(i), room = file(() => 0, i => spot(i) ? 0.7 : 2.2);
  const h = heatOf(room, P, idx, 0.7); assert.ok(at(h, mid)[1] > 1, `a resting spot: ${at(h, mid)}`);
  const t = heatOf(file(() => 0.05, () => 0.72), P, idx, 0.7); assert.ok(at(t, mid)[1] < 0.05 && at(t, mid)[0] > 0.045, `held: ${at(t, mid)}`);
  const own = heatOf(file(() => 0.05, i => spot(i) ? 0.7 : 0.9), P, idx, 0.7, () => false, [14, 8, 0]), wide = heatOf(file(() => 0.05, i => spot(i) ? 0.7 : 0.9), P, idx, 0.7); assert.ok(at(own, mid)[0] < 0.01 || at(wide, mid)[1] <= at(own, mid)[1] + 1e-6);
});
