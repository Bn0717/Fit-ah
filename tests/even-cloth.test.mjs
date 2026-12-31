import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evenCloth } from '../app/fit-widget/outfit.ts';
// a tube of cloth, 20 cm across, open at both ends, split along one seam; lumpy when asked, with a wide fold down it
const cloth = (lump = 0, sides = 60, rows = 50) => {
  const P = [], idx = [];
  for (let r = 0; r <= rows; r++) for (let s = 0; s <= sides; s++) {
    const g = ((s % sides) / sides) * Math.PI * 2, R = 0.2 + 0.01 * Math.cos(3 * g) + ((r * 7 + (s % sides) * 13) % 5 === 0 ? lump : 0);
    P.push(R * Math.cos(g), r * 0.012, R * Math.sin(g));
  }
  for (let r = 0; r < rows; r++) for (let s = 0; s < sides; s++) { const i = r * (sides + 1) + s, j = i + sides + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
  return { P: new Float32Array(P), idx, n: sides + 1, rows };
};
const far = (A, B, from = 0, to = A.length) => { let m = 0; for (let i = from; i < to; i += 3) m = Math.max(m, Math.hypot(A[i] - B[i], A[i + 1] - B[i + 1], A[i + 2] - B[i + 2])); return m; };
test('small lumps go, a wide fold and the size stay', () => {
  const L = cloth(0.003), smooth = cloth(), mid = [L.n * 15, L.n * 35], was = far(L.P, smooth.P, mid[0] * 3, mid[1] * 3); evenCloth(L.P, L.idx);
  const now = far(L.P, smooth.P, mid[0] * 3, mid[1] * 3); assert.ok(now < was * 0.5, `${was} -> ${now}`);
  const S = cloth(); evenCloth(S.P, S.idx); assert.ok(far(S.P, smooth.P) < 0.0008, `the smooth cloth moved ${far(S.P, smooth.P)}`);
});
test('no point moves more than 4 mm, both hems stay, the seam stays closed', () => {
  const L = cloth(0.02), was = L.P.slice(); evenCloth(L.P, L.idx); assert.ok(far(L.P, was) <= 0.00401);
  assert.equal(far(L.P, was, 0, L.n * 3), 0); assert.equal(far(L.P, was, L.n * L.rows * 3), 0);
  for (let r = 0; r <= L.rows; r++) for (let k = 0; k < 3; k++) assert.equal(L.P[r * L.n * 3 + k], L.P[(r * L.n + L.n - 1) * 3 + k]);
});
