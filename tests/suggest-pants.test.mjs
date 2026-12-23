import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src.slice(src.indexOf('type Judged')), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { suggestPants } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const s = (ease, tone = 'green', o = {}) => ({ hide: false, cantPullOn: false, looseElastic: false, now: { waistEase: ease, tone }, ...o });
const failed = e => s(e, 'red', { hide: true, cantPullOn: true }), loose = e => s(e, 'blue', { hide: true, looseElastic: true });

test('the smallest drawn size with room', () => assert.equal(suggestPants([s(-5, 'amber'), s(1), s(6)]), 1));
test('never a size whose elastic would slip down', () => {
  assert.equal(suggestPants([s(-9, 'amber'), s(-2, 'amber'), failed(3.9), loose(9)]), 1);   // 145 cm / bust 106, XXL picture failed
  assert.equal(suggestPants([loose(6), loose(9)]), -1);                                        // slimmer than the smallest elastic
});
test('no size has room: the nearest one; every size too small: the largest', () => {
  assert.equal(suggestPants([s(-20, 'red'), s(-12, 'amber'), s(-9, 'amber')]), 2);
  assert.equal(suggestPants([s(-20, 'red'), s(-12, 'red')]), 1);
});
test('sizes that were never judged are skipped', () => assert.equal(suggestPants([null, s(2), null]), 1));
test('no picture at all: the size that closes by the numbers, not the smallest', () => {
  assert.equal(suggestPants([failed(-23), failed(-3), failed(1.4)]), 2);
});
