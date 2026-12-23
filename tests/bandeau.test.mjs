// The women's basic top on the pants pages (app/fit-widget/bandeau.ts): the torso mask and the two level lines
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../app/fit-widget/bandeau.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { torsoMask, bandOf, SKIN_VERTS } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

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
