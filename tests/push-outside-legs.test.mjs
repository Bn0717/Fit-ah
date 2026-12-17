import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { pushOutsideLegs } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

// Synthetic leggings (metres, y up): a hip ring round the body (radius 17 cm) from the crotch (y 0.60) to the
// waistband (y 0.90), and below the crotch two legs: cylinders of radius 6 cm centred at x = +-9 cm (a 6 cm gap between).
const LEG_R = 0.06, LEG_X = 0.09, GAP = 0.008, CROTCH = 0.6;
function leggings() {
  const p = [];
  for (let y = 0.1; y <= 0.9 + 1e-9; y += 0.005) for (let k = 0; k < 64; k++) {
    const a = (k / 64) * 2 * Math.PI;
    if (y >= CROTCH) p.push(0.17 * Math.cos(a), y, 0.17 * Math.sin(a));
    else for (const cx of [-LEG_X, LEG_X]) p.push(cx + LEG_R * Math.cos(a), y, LEG_R * Math.sin(a));
  }
  return new Float32Array(p);
}
// a skirt-like sheet: a ring of radius 14 cm round the body, from y 0.42 to 0.55 (below the crotch). At the sides
// (near +-x) it cuts through the thighs; at the front and back it hangs well clear of them.
function skirt() {
  const p = [];
  for (let y = 0.42; y <= 0.55 + 1e-9; y += 0.01) for (let d = 0; d < 360; d += 5) {
    const a = (d * Math.PI) / 180;
    p.push(0.14 * Math.cos(a), y, 0.14 * Math.sin(a));
  }
  return p;
}
const legDist = (x, z) => Math.min(Math.hypot(x - LEG_X, z), Math.hypot(x + LEG_X, z));

test('cloth inside a thigh moves out to just over it; cloth far from the legs and between them stays', () => {
  const sheet = skirt();
  const n0 = sheet.length / 3;
  // between the legs: a column at the centre line, just in front of the gap
  for (let y = 0.42; y <= 0.55 + 1e-9; y += 0.01) sheet.push(0, y, 0.01);
  const before = new Float32Array(sheet), shirt = new Float32Array(sheet);
  const moved = pushOutsideLegs(shirt, leggings(), GAP);
  assert.ok(moved > 0);
  let inside = 0;
  for (let i = 0; i < shirt.length / 3; i++) {
    const [x0, y0, z0] = [before[3 * i], before[3 * i + 1], before[3 * i + 2]];
    const [x, y, z] = [shirt[3 * i], shirt[3 * i + 1], shirt[3 * i + 2]];
    assert.equal(y, y0, 'heights never change');
    if (legDist(x0, z0) < LEG_R + GAP) {
      inside++;
      assert.ok(legDist(x, z) >= LEG_R + GAP - 0.001, `point ${i} still inside a leg: ${legDist(x, z).toFixed(4)}`);
    }
    const ang = (Math.atan2(z0, x0) * 180) / Math.PI;
    const farFromLegs = i < n0 && Math.abs(Math.abs(ang) - 90) <= 25;
    if (farFromLegs || i >= n0) assert.deepEqual([x, z], [x0, z0], `point ${i} (${ang.toFixed(0)} deg) should not move`);
  }
  assert.ok(inside > 0, 'the test sheet cuts through the legs');
});

test('the push is capped: a stray deep inside a thigh moves at most capM', () => {
  const shirt = new Float32Array([LEG_X + 0.001, 0.45, 0.001]);
  pushOutsideLegs(shirt, leggings(), GAP, 0.03);
  const d = Math.hypot(shirt[0] - (LEG_X + 0.001), shirt[2] - 0.001);
  assert.ok(d > 0.02 && d <= 0.03 + 1e-6, `moved ${d}`);
});

test('a hem above the crotch (a regular tee) is left exactly as it was', () => {
  const sheet = [];
  for (let y = 0.62; y <= 0.8; y += 0.01) for (let d = 0; d < 360; d += 10) {
    const a = (d * Math.PI) / 180; sheet.push(0.18 * Math.cos(a), y, 0.18 * Math.sin(a));
  }
  const shirt = new Float32Array(sheet), before = shirt.slice();
  assert.equal(pushOutsideLegs(shirt, leggings(), GAP), 0);
  assert.deepEqual(shirt, before);
});
