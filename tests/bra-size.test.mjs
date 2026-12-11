import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { bustFromBra } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('EU / Asian sizes (band in cm): the range spans JIS and EN 13402 cup steps', () => {
  assert.deepEqual(bustFromBra('75B'), { low: 87.5, high: 90, bust: 89 });
  assert.deepEqual(bustFromBra(' 70 a '), { low: 80, high: 83, bust: 82 });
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
