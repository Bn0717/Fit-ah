import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const js = ts.transpileModule(readFileSync(new URL('../app/fit-widget/beltMesh.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { beltOf, loopOver, strapAt, BELT } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
// pants' upper part: an oval waistband with gathers, wider toward the hips, its front edge 1 cm lower; off the middle by 2 cm
const waistband = (gather = 0.004) => {
  const P = [];
  for (let row = 0; row < 40; row++) for (let a = 0; a < 200; a++) {
    const t = (a / 200) * Math.PI * 2, d = row * 0.005, r = 0.12 + 0.25 * d + gather * Math.sin(t * 20);
    P.push(0.02 + r * 1.2 * Math.sin(t), 1.0 - 0.01 * Math.max(0, Math.cos(t)) - d, r * Math.cos(t));
  }
  return P;
};
test('the belt closes round the waistband and no gathered cloth sticks through it', () => {
  const P = waistband(), B = beltOf(P);
  assert.ok(B);
  assert.ok(B.pos.every(Number.isFinite));
  assert.equal(B.idx.length, 120 * 6 * 6);
  const out = new Map();   // the belt's outer distance per direction
  for (let i = 0; i < B.pos.length; i += 3) { const b = Math.floor(i / 21); out.set(b, Math.max(out.get(b) ?? 0, Math.hypot(B.pos[i] - 0.02, B.pos[i + 2]))); }
  const ys = [...B.pos].filter((_, i) => i % 3 === 1), lo = Math.min(...ys), hi = Math.max(...ys);
  for (let i = 0; i < P.length; i += 3) {
    if (P[i + 1] < lo || P[i + 1] > hi) continue;
    const b = (Math.round((Math.atan2(P[i] - 0.02, P[i + 2]) / (Math.PI * 2)) * 120) + 120) % 120;
    assert.ok(Math.hypot(P[i] - 0.02, P[i + 2]) < out.get(b) + 0.0005, `cloth outside the belt at ${b}`);
  }
});
test('it sits just under the edge, level with the dipped front, buckle in front', () => {
  const B = beltOf(waistband(0));
  assert.ok(Math.abs(B.buckle.at[0] - 0.02) < 0.002);
  assert.ok(B.buckle.at[2] > 0.12);
  assert.ok(Math.abs(B.buckle.at[1] + BELT.width / 2 + BELT.below - 0.99) < 0.004);
  assert.ok(B.buckle.lean > 0);   // it leans with the hips
});
test('no belt without a waistband', () => {
  assert.equal(beltOf([]), null);
  assert.equal(beltOf([0, 1, 0, 0.1, 1, 0]), null);
});
test('the strap hugs the waistband: under 1 cm out from the cloth all round, at its upper and its lower edge', () => {
  const P = waistband(0), B = beltOf(P);
  for (let a = 0; a < 200; a += 5) for (const row of [3, 6]) {
    const i = (row * 200 + a) * 3, dx = P[i] - 0.02, dz = P[i + 2], f = B.face(dx, dz, P[i + 1]);
    assert.ok(f > 0 && f - Math.hypot(dx, dz) < 0.01, `${f - Math.hypot(dx, dz)}`);
  }
});
test('a loop lies over the belt and comes back to the cloth at both ends', () => {
  const W = 200, H = 40, P = waistband(0), uv = [], idx = [];
  for (let y = 0; y < H; y++) for (let a = 0; a < W; a++) uv.push(a / W, y / H);
  for (let y = 0; y + 1 < H; y++) for (let a = 0; a + 1 < W; a++) { const i = y * W + a; idx.push(i, i + 1, i + W, i + 1, i + W + 1, i + W); }
  const B = beltOf(P), o = loopOver({ P, uv, idx }, { part: 0, top: [0.12, 0], end: [0.12, 0.4], wide: 0.02 }, B);
  assert.ok(o); let over = 0;
  for (let i = 0; i < o.pos.length; i += 3) { const f = B.face(o.pos[i] - B.mid[0], o.pos[i + 2] - B.mid[1], o.pos[i + 1]); if (f) { over++; assert.ok(Math.hypot(o.pos[i] - B.mid[0], o.pos[i + 2] - B.mid[1]) > f, 'under the belt'); } }
  assert.ok(over > 20);
  const last = o.pos.length - 9, r = Math.hypot(o.pos[last] - 0.02, o.pos[last + 2]), y = o.pos[last + 1], t = Math.atan2((o.pos[last] - 0.02) / 1.2, o.pos[last + 2]);
  const cloth = (0.12 + 0.25 * (1.0 - 0.01 * Math.max(0, Math.cos(t)) - y)) * Math.hypot(1.2 * Math.sin(t), Math.cos(t)); assert.ok(Math.abs(r - cloth) < 0.004, `${r - cloth}`);
  assert.equal(loopOver({ P, uv, idx }, { part: 0, top: [2, 0], end: [2, 0.4], wide: 0.02 }, B), null);
});

test('the leather is laid out once round her: from the buckle both ways, no triangle torn across the ring', () => {
  const B = beltOf(waistband(0)), A = strapAt(B); let lo = 0, hi = 0;
  assert.equal(A.length, B.idx.length * 2);
  for (let t = 0; t < A.length; t += 6) {
    const x = [A[t], A[t + 2], A[t + 4]]; assert.ok(Math.max(...x) - Math.min(...x) < 0.012, `torn at ${t}`); lo = Math.min(lo, ...x); hi = Math.max(hi, ...x);
  }
  assert.ok(Math.abs(hi + lo) < 0.02 && hi - lo > 0.7 && hi - lo < 1.1, `${lo} ${hi}`);
});
