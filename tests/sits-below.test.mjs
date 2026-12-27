import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const at = src.indexOf('export function sitsBelow'), fn = src.slice(at, src.indexOf('\n}\n', at) + 3);
const js = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { sitsBelow } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const b = (band, girth) => ({ natural_waist_height_cm: 117, waistband_height_cm: band, body_girth_at_waistband_cm: girth });

test('at the waist: nothing changes', () => assert.deepEqual(sitsBelow(b(116.5, 84.3), 84), { below: 0, wider: 0 }));
test('5 cm lower: read where she is wider', () => {
  const r = sitsBelow(b(111.5, 88.1), 84);
  assert.equal(r.below, 5); assert.ok(Math.abs(r.wider - 4.1) < 1e-9);
});
test('no numbers, no claim', () => {
  assert.deepEqual(sitsBelow(undefined, 84), { below: 0, wider: 0 });
  assert.deepEqual(sitsBelow(b(111.5, undefined), 84), { below: 0, wider: 0 });
});
test('never narrower than her waist', () => assert.equal(sitsBelow(b(111, 82), 84).wider, 0));
