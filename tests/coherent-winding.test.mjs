import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coherentWinding } from '../scripts/fitlab/coherent_winding.mjs';

// a flat 6 x 6 sheet, every triangle facing +z
function sheet() {
  const N = 7, pos = [], uv = [], idx = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { pos.push(x, y, 0); uv.push(x / N, y / N); }
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const a = y * N + x; idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
  return { pos, uv, idx };
}
const flip = (idx, f) => { [idx[f * 3 + 1], idx[f * 3 + 2]] = [idx[f * 3 + 2], idx[f * 3 + 1]]; };

test('a coherent sheet is left as it is', () => {
  const { pos, uv, idx } = sheet(), before = [...idx];
  assert.equal(coherentWinding(idx, pos, uv), 0); assert.deepEqual(idx, before);
});
test('turned triangles go back, also when the exporter cut their points off the sheet', () => {
  const { pos, uv, idx } = sheet(), before = [...idx];
  for (const f of [10, 11, 30]) flip(idx, f);
  // triangle 30 gets its own copies of its three points
  for (let e = 0; e < 3; e++) { const v = idx[90 + e]; idx[90 + e] = pos.length / 3; pos.push(...pos.slice(v * 3, v * 3 + 3)); uv.push(...uv.slice(v * 2, v * 2 + 2)); }
  assert.equal(coherentWinding(idx, pos, uv), 3);
  assert.deepEqual(idx.slice(30, 36), before.slice(30, 36));
  const [a, b, c] = idx.slice(90, 93).map(v => [pos[v * 3], pos[v * 3 + 1]]);
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0);
});
test('two separate panels each keep their own side', () => {
  const A = sheet(), n = A.pos.length / 3, idx = [...A.idx, ...A.idx.map(i => i + n)];
  const pos = [...A.pos, ...A.pos.map((v, i) => (i % 3 === 0 ? v + 100 : v))], uv = [...A.uv, ...A.uv];
  for (let f = A.idx.length / 3; f < idx.length / 3; f++) flip(idx, f);
  assert.equal(coherentWinding(idx, pos, uv), 0);
});
