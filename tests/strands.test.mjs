import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const js = ts.transpileModule(readFileSync(new URL('../app/fit-widget/strands.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { paintedFlow, looseHairs, hairlineHairs, wisps, coils } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const n = 64, stripes = f => { const px = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 128 + 80 * Math.sin(f(x, y)); px.set([v, v, v, 255], (y * n + x) * 4); } return px; };
const angle = F => { const i = 32 * n + 32; return ((Math.atan2(F.s[i], F.c[i]) / 2) * 180 / Math.PI + 180) % 180; };
test('the painted direction: upright, lying and slanting strands', () => {
  assert.ok(Math.abs(angle(paintedFlow(stripes(x => x * 1.1), n)) - 90) < 3);
  const lying = angle(paintedFlow(stripes((x, y) => y * 1.1), n)); assert.ok(Math.min(lying, 180 - lying) < 3);
  assert.ok(Math.abs(angle(paintedFlow(stripes((x, y) => (x - y) * 0.8), n)) - 45) < 4);
});
// an upright sheet of hair 20 cm wide and high, 10 cm in front of the head's middle
const sheet = () => { const P = [], uv = [], idx = [], k = 21; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) { P.push(x * 0.01 - 0.1, 0.1 - y * 0.01, 0.1); uv.push(0.05 + 0.9 * x / 20, 0.05 + 0.9 * y / 20); }
  for (let y = 0; y + 1 < k; y++) for (let x = 0; x + 1 < k; x++) { const a = y * k + x; idx.push(a, a + k, a + 1, a + 1, a + k, a + k + 1); } return { P, uv, idx }; };
test('loose hairs follow the painted strands, stay by the sheet and end a little past its cut edge', () => {
  const { P, uv, idx } = sheet(), H = looseHairs(P, uv, idx, paintedFlow(stripes(x => x * 1.1), n), n, [0, 0, 0], [0, 0.12, 0], 300);
  assert.ok(H.count > 250, `${H.count}`); assert.ok(H.pos.every(Number.isFinite));
  let up = 0, low = Infinity; for (let i = 0; i < H.along.length; i += 3) up += Math.abs(H.along[i + 1]) / (H.along.length / 3);
  for (let i = 0; i < H.pos.length; i += 3) { low = Math.min(low, H.pos[i + 1]); assert.ok(H.pos[i + 2] > 0.09 && H.pos[i + 2] < 0.112, `${H.pos[i + 2]}`); }
  assert.ok(up > 0.93, `${up}`); assert.ok(low < -0.102 && low > -0.125, `${low}`);
  assert.deepEqual(H.pos, looseHairs(P, uv, idx, paintedFlow(stripes(x => x * 1.1), n), n, [0, 0, 0], [0, 0.12, 0], 300).pos);   // the same every time
});
test('hairline hairs grow from the skin into the hair, only above the given height', () => {
  const { P, idx } = sheet(), near = P.filter((_, i) => i % 3 === 1).map(y => Math.min(1, Math.max(0, (y - 0.0) / 0.08))), H = hairlineHairs(P, idx, near, [0, 0, 0], 0.02, Infinity, 100);
  assert.ok(H.count > 50, `${H.count}`); let up = 0; for (let i = 1; i < H.along.length; i += 3) up += H.along[i] / (H.along.length / 3);
  assert.ok(up > 0.7, `${up}`); for (let i = 1; i < H.pos.length; i += 3) assert.ok(H.pos[i] > 0.01);
  assert.equal(hairlineHairs(P, idx, near.map(() => 1), [0, 0, 0], 0.02, Infinity, 100).count, 0);
  const low = hairlineHairs(P, idx, near, [0, 0, 0], 0.02, 0.071, 400), all = hairlineHairs(P, idx, near, [0, 0, 0], 0.02, Infinity, 400); assert.ok(low.count > 0 && low.count < all.count, `${low.count} of ${all.count}`);
});
test('wisps fall over the forehead, off the skin, away from the parting; none where there is no hair', () => {
  const R = 0.09, P = [], idx = [], M = 24; for (let a = 0; a <= M; a++) for (let b = 0; b <= M; b++) { const y = a / M * 1.6 - 0.6, x = b / M * 2.4 - 1.2; P.push(R * Math.cos(y) * Math.sin(x), R * Math.sin(y), R * Math.cos(y) * Math.cos(x)); }
  for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) { const i = a * (M + 1) + b; idx.push(i, i + 1, i + M + 1, i + 1, i + M + 2, i + M + 1); }
  const near = P.filter((_, i) => i % 3 === 1).map(y => Math.min(1, Math.max(0, (y - 0.03) / 0.03))), H = wisps(P, idx, near, [0, 0, 0], 0, 0.02, 60); assert.equal(H.count, 60);
  for (let i = 0; i < H.pos.length; i += 3) assert.ok(Math.hypot(H.pos[i], H.pos[i + 1], H.pos[i + 2]) > R * 0.985);
  const one = H.pos.length / 60; for (let k = 0; k < 60; k++) { const a = k * one, z = a + one - 3; assert.ok(H.pos[z + 1] < H.pos[a + 1], 'down'); const s = H.pos[a] < 0.02 ? -1 : 1; assert.ok((H.pos[z] - H.pos[a]) * s > 0, 'to its side'); }
  assert.equal(wisps(P, idx, near.map(() => 0), [0, 0, 0], 0).count, 0);
});

test('coils: small springs on the outside of an afro, none on the cards inside it', () => {
  const quad = (z, w) => [[-w, -w, z], [w, -w, z], [w, w, z], [-w, w, z]].flat(), P = [...quad(0.12, 0.06), ...quad(0.05, 0.01)], idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const h = coils(P, idx, [0, 0, 0], 200);
  assert.equal(h.count, 200);
  for (let i = 2; i < h.pos.length; i += 3) assert.ok(h.pos[i] > 0.1 && h.pos[i] < 0.14, `z ${h.pos[i]}`);
});

test('tips: more hairs past the lower edge of a bob, none higher than just under the eyes', () => {
  const { P, uv, idx } = sheet(), flow = paintedFlow(stripes(x => x * 1.1), n), ends = (tips, many) => { const H = looseHairs(P, uv, idx, flow, n, [0, 0, 0], [0, 0.12, 0], many, 7, tips); let past = 0, top = -Infinity; for (let i = 1; i < H.pos.length; i += 3) { past += H.pos[i] < -0.102; top = Math.max(top, H.pos[i]); } return { count: H.count, past, top }; };
  const was = ends(0, 100), more = ends(200, 100), only = ends(200, 0);
  assert.ok(more.count > was.count + 150, `${more.count}`); assert.ok(more.past > was.past * 2, `${was.past} ${more.past}`); assert.ok(only.count > 150 && only.top < -0.01, `${only.count} ${only.top}`);
});
