import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { bustFromBra } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('EU / Asian sizes (band in cm): EN 13402 cup steps (bust - underbust, 2 cm a cup, AA 10-12)', () => {
  assert.deepEqual(bustFromBra('75B'), { low: 89, high: 91, bust: 90 });
  assert.deepEqual(bustFromBra(' 70 a '), { low: 82, high: 84, bust: 83 });
  const h = bustFromBra('75H'); assert.ok(h.low < h.high);                // never a backwards range (was 102.5-102)
  assert.equal(bustFromBra('80dd').low, bustFromBra('80E').low);        // DD is E in EU letters
});

test('UK / US sizes (band in inches): bust ~ band + an inch a cup letter', () => {
  assert.deepEqual(bustFromBra('34C'), { low: 94, high: 94, bust: 94 });
  assert.deepEqual(bustFromBra('34E'), { low: 99.1, high: 101.6, bust: 100 });   // US E = DD (5 in), UK E = 6 in
  assert.equal(bustFromBra('36ddd').bust, Math.round(42 * 2.54));
});

test('EU and UK labels for the same bra land close (75B ~ 34B)', () => {
  assert.ok(Math.abs(bustFromBra('75B').bust - bustFromBra('34B').bust) <= 3);
});

test('not a bra size: null', () => {
  for (const s of ['', 'abc', '34', '34Z', '50C', '200B', '34 C D']) assert.equal(bustFromBra(s), null, s);
});

test('UK or US chosen: only that cup table (34F is 7 inches in the UK, 6 in the US)', () => {
  assert.equal(bustFromBra('34F', 'UK').bust, 104); assert.equal(bustFromBra('34F', 'US').bust, 102);
  assert.equal(bustFromBra('34FF', 'US'), null);   // no such US cup
});
