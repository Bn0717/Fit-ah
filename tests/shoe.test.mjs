import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shoeAt, walkShoeAt } from '../app/fit-widget/shoe.ts';
// two shoes 28 cm long, 9 cm wide, the toe 1 cm off the floor
const P = []; for (const s of [-1, 1]) for (let z = 0; z <= 28; z++) for (let x = -4; x <= 4; x++) for (let y = 0; y <= 5; y++) P.push(s * (0.18 + x * 0.01), y * 0.01 + 0.01 * (z / 28) ** 2, z * 0.01 - 0.13);
const S = shoeAt(P), n = P.length / 6;
test('each point knows its place on its shoe: along, from the middle line, over the sole', () => {
  for (let i = 0; i < P.length; i += 3) {
    const u = (P[i + 2] + 0.13) / 0.28, up = P[i + 1] - 0.01 * u * u;
    assert.ok(Math.abs(S[i] - u) < 1e-5); assert.ok(Math.abs(S[i + 1] - (Math.abs(P[i]) - 0.18)) < 1e-4); assert.ok(Math.abs(S[i + 2] - up) < 0.0025, `${S[i + 2]} is not ${up}`);
  }
});
test('left and right are painted alike', () => { for (let i = 0; i < n * 3; i++) assert.ok(Math.abs(S[i] - S[i + n * 3]) < 1e-5 || Math.abs(Math.abs(S[i]) - Math.abs(S[i + n * 3])) < 0.081); assert.equal(S.length, P.length); assert.ok(S.every(Number.isFinite)); });
test('a walking shoe, bent by its step, is painted as it stands; other shoes are refused', () => {
  const uv = Array.from({ length: P.length / 3 }, (_, i) => [((i % n) % 29) / 29, (i % n) / n]).flat();
  for (const s of [0, 1]) {
    const from = s * n * 3, bent = P.slice(from, from + n * 3).map((v, i) => i % 3 === 1 ? v + 3 * P[from + i + 1] ** 2 + 0.2 : v), at = walkShoeAt(bent, uv.slice(s * n * 2, (s + 1) * n * 2), P, uv);
    assert.deepEqual([...at], [...S.slice(from, from + n * 3)]);
  }
  assert.equal(walkShoeAt(P.slice(0, n * 3), uv.slice(0, n * 2).map(v => v + 0.1), P, uv), null);
  assert.equal(walkShoeAt(P.slice(0, 30), uv.slice(0, 20), P, uv), null);
});
