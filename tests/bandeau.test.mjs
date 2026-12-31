// The women's basic top on the pants pages (app/fit-widget/bandeau.ts): the torso mask and the two level lines
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../app/fit-widget/bandeau.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { torsoMask, bandOf, drapeTop, levelAnkles, tuckFeet, SKIN_VERTS } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('torsoMask: one 0 / 1 per skin vertex, bits read lowest first', () => {
  assert.deepEqual([...torsoMask(btoa(String.fromCharCode(0b101, 1)), 9)], [1, 0, 1, 0, 0, 0, 0, 0, 1]);
  const m = torsoMask();
  assert.equal(m.length, SKIN_VERTS);
  assert.equal(m.reduce((a, b) => a + b), 9709);      // the torso, head and legs: everything but the arms
});

test('bandOf: a stray point does not move the lines', () => {
  const P = []; for (let i = 0; i <= 100; i++) P.push(0, 1 + i / 500, 0);
  P.push(0, 0.5, 0);
  const b = bandOf(P);
  assert.ok(b.lo > 0.99 && b.lo < 1.01 && b.hi > 1.19 && b.hi <= 1.2);
});

test('bandOf: a bottom row of about 1 % of the points still sets the line', () => {
  const P = []; for (let i = 0; i < 990; i++) P.push(0, 1.04 + i / 5000, 0);
  for (let i = 0; i < 10; i++) P.push(0, 1, 0);
  assert.equal(bandOf(P).lo, 1);
});

// a 12 cm wide round column, 60 cm tall, rows every 1 cm, 48 points round
const column = bump => {
  const P = [], I = [];
  for (let r = 0; r <= 60; r++) for (let k = 0; k < 48; k++) {
    const a = k / 48 * 2 * Math.PI, R = 0.12 + (r === 40 && k === 12 ? bump : 0); P.push(R * Math.cos(a), r / 100, R * Math.sin(a));
  }
  for (let r = 0; r < 60; r++) for (let k = 0; k < 48; k++) { const a = r * 48 + k, b = r * 48 + (k + 1) % 48; I.push(a, a + 48, b, b, a + 48, b + 48); }
  return { P: new Float32Array(P), I };
};
test('drapeTop: small detail goes, her size stays, nothing outside the band moves', () => {
  const { P, I } = column(0.008), n = P.length / 3, before = P.slice();
  const { pos, nor } = drapeTop(P, I, new Float32Array(n * 3), new Float32Array(n).fill(1), { lo: 0.1, hi: 0.55 }, 0.1);
  const R = i => Math.hypot(pos[i * 3], pos[i * 3 + 2]), at = 40 * 48 + 12;
  assert.ok(R(at) < 0.1225, `bump left ${R(at)}`);
  assert.ok(Math.abs(R(30 * 48) - 0.12) < 0.0015, `size ${R(30 * 48)}`);
  for (let i = 0; i < n; i++) if (P[i * 3 + 1] < 0.1 || P[i * 3 + 1] > 0.55) assert.equal(pos[i * 3], P[i * 3]);
  assert.deepEqual(P, before);                                             // the shared body is not touched
  assert.ok(Math.abs(Math.hypot(nor[at * 3], nor[at * 3 + 1], nor[at * 3 + 2]) - 1) < 1e-3);
});

test('tuckFeet: only the skin below the sock edge goes in', () => {
  const pos = new Float32Array([1, 0.05, 0, 1, 0.5, 0]), nor = new Float32Array([1, 0, 0, 1, 0, 0]);
  tuckFeet(pos, nor, 0.2);
  assert.ok(Math.abs(pos[0] - 0.99) < 1e-6); assert.equal(pos[3], 1);
});

test('leggings: a corner hanging below the ankle hem goes up to the hem; nothing above it moves, each leg on its own', () => {
  const P = []; for (const s of [-1, 1]) for (let r = 0; r < 40; r++) for (let a = 0; a < 30; a++) P.push(s * (0.1 + 0.03 * Math.cos(a / 30 * 6.28)), 0.12 + (s > 0 ? 0.004 : 0) + r * 0.012, 0.03 * Math.sin(a / 30 * 6.28));
  const Q = Float32Array.from(P); Q[1] = 0.11; const edge = levelAnkles(Q), left = [], right = [];
  for (let i = 0; i < Q.length; i += 3) { (Q[i] < 0 ? left : right).push(Q[i + 1]); if (P[i + 1] > 0.13) assert.equal(Q[i + 1], Math.fround(P[i + 1])); }
  assert.ok(Math.abs(edge - 0.12) < 1e-6 && Math.abs(Math.min(...left) - 0.12) < 1e-6 && Math.abs(Math.min(...right) - 0.124) < 1e-6);
});
