import test from 'node:test';
import assert from 'node:assert/strict';
import { evenOut, floorShade, hairShadow, skyShade, softTurn, spareCloth, underHem } from '../app/fit-widget/shade.ts';
// a flat square sheet of points, 1 cm apart, at height y, facing up or down
const sheet = (half, y, ny) => { const P = [], N = []; for (let x = -half; x <= half; x += 0.01) for (let z = -half; z <= half; z += 0.01) { P.push(x, y, z); N.push(0, ny, 0); } return { P, N }; };
const at = (s, v, x, z) => { let b = 0, d = 9; for (let i = 0; i < s.P.length; i += 3) { const q = Math.hypot(s.P[i] - x, s.P[i + 2] - z); if (q < d) { d = q; b = i / 3; } } return v[b]; };

test('open cloth sees the whole sky; under a roof it is dark in the middle and lighter at the edge', () => {
  const floor = sheet(0.3, 0, 1), roof = sheet(0.15, 0.1, 1);
  const [alone] = skyShade([floor], [floor.P]); assert.ok(Math.min(...alone) > 0.97, 'does not shade itself');
  const [v, top] = skyShade([floor, roof], [floor.P, roof.P]);
  assert.ok(at(floor, v, 0, 0) < 0.4, `middle ${at(floor, v, 0, 0)}`); assert.ok(at(floor, v, 0.28, 0) > at(floor, v, 0, 0) + 0.3); assert.ok(Math.min(...top) > 0.97);
});
test('cloth lying on skin (under 1 cm) does not shade itself', () => {
  const cloth = sheet(0.2, 0.008, 1), skin = sheet(0.2, 0, 1), [v] = skyShade([cloth], [cloth.P, skin.P]);
  assert.ok(Math.min(...v) > 0.97);
});
test('evening out keeps a constant shade, and points doubled along a seam stay the same', () => {
  const P = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], idx = [0, 1, 2, 3, 5, 4];
  assert.deepEqual([...evenOut(Float32Array.from([1, 1, 1, 1, 1, 1]), idx, P)], [1, 1, 1, 1, 1, 1]);
  const v = evenOut(Float32Array.from([0, 1, 0, 0, 1, 1]), idx, P); assert.equal(v[1], v[3]); assert.equal(v[2], v[4]);
});
test('the floor is dark under a shoe, soft round it and clear at the edge of the square', () => {
  const v = floorShade([sheet(0.05, 0.01, 1).P], 1.6, 96), m = (b, a) => v[b * 96 + a];
  assert.ok(m(48, 48) > 0.3); assert.ok(m(48, 48) > m(48, 54)); assert.equal(m(0, 0), 0); assert.ok(Math.max(...v) <= 1);
});
test('the hem lays its shadow on the pants just under it, gone 10 cm lower', () => {
  const ring = (r, y) => Array.from({ length: 72 }, (_, a) => [r * Math.cos(a / 72 * 2 * Math.PI), y, r * Math.sin(a / 72 * 2 * Math.PI)]).flat();
  const tee = [...ring(0.2, 0.8), ...ring(0.2, 0.85)], v = underHem([...ring(0.18, 0.795), ...ring(0.18, 0.7)], tee);
  assert.ok(v[0] < 0.75 && v[40] < 0.75, `${v[0]}`); assert.ok(v[72] > 0.99 && v[110] > 0.99);
});
test('a sharp turn in the cloth is lit softly; directions stay one unit long', () => {
  const P = [], N = [], idx = [], n = 21;   // a strip: flat, then turning down in one row
  for (let y = 0; y < n; y++) for (let x = 0; x < 3; x++) { P.push(x * 0.01, y * 0.01, 0); N.push(0, y < 10 ? 0 : 0.7071, y < 10 ? 1 : 0.7071); }
  for (let y = 0; y + 1 < n; y++) for (let x = 0; x < 2; x++) { const a = y * 3 + x; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  const S = softTurn(N, idx, P), jump = A => Math.max(...Array.from({ length: n - 1 }, (_, y) => Math.abs(A[(y + 1) * 9 + 1] - A[y * 9 + 1])));
  assert.ok(jump(S) < jump(N) * 0.5, `${jump(S)}`); for (let i = 0; i < S.length; i += 3) assert.ok(Math.abs(Math.hypot(S[i], S[i + 1], S[i + 2]) - 1) < 1e-5);
});

test('hair throws a soft shadow on the skin under and behind it, none beside it or from far off', () => {
  const fringe = z => [{ P: [-0.05, 0.02, z, 0.05, 0.02, z, 0.05, 0.08, z, -0.05, 0.08, z], idx: [0, 1, 2, 0, 2, 3] }];
  const skin = [0, 0.04, 0, 0, 0.012, 0, 0, -0.03, 0, 0, 0.12, 0];   // under the fringe, just below its edge, well below, above
  const [under, edge, below, above] = hairShadow(skin, fringe(0.01));
  assert.ok(under > 0.6 && edge > 0.1 && edge < under && below === 0 && above === 0, `${under} ${edge} ${below} ${above}`);
  assert.deepEqual([...hairShadow(skin, fringe(0.2))], [0, 0, 0, 0]); assert.deepEqual([...hairShadow(skin, [])], [0, 0, 0, 0]);
});
test('the spare cloth of a tee round her waist: its way round less hers; her arms do not count', () => {
  const tube = (r, x0 = 0) => { const P = []; for (let y = 0.8; y <= 1.3; y += 0.01) for (let a = 0; a < 72; a++) P.push(x0 + r * Math.sin(a / 72 * 2 * Math.PI), y, r * Math.cos(a / 72 * 2 * Math.PI)); return P; };
  const her = [...tube(0.12), ...tube(0.04, 0.3), ...tube(0.04, -0.3)];
  assert.ok(Math.abs(spareCloth(tube(0.16), her) - 25.1) < 0.6, `${spareCloth(tube(0.16), her)}`); assert.ok(spareCloth(tube(0.122), her) < 1.5); assert.equal(spareCloth(tube(0.16), []), 0);
});
