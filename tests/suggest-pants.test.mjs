import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src.slice(src.indexOf('type Judged')), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { suggestPants, typicalWaist, atLargest, hemForHeight } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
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

const body = Object.fromEntries([[155, 100, 84], [155, 106, 90], [155, 114, 100], [155, 124, 110], [160, 106, 90]].map(([height, chest, waist]) => [`h${height}_c${chest}`, { height, chest, waist }]));
test('typical waist: her own bust, not the last body the pants were simulated on', () => {
  assert.equal(typicalWaist({ body }, 155, 114), 100);
  assert.equal(typicalWaist({ body }, 156, 110), 95);    // between two bodies, nearest height
  assert.equal(typicalWaist({ body }, 155, 140), 110);   // past the last body: the last one
  assert.equal(typicalWaist({ body }, 155, 70), 84);
  assert.equal(typicalWaist({ body: {} }, 155, 100), null);
});
test('no "try a larger size" on the largest', () => {
  assert.equal(atLargest('Tight at the waist: try a larger size'), 'Tight at the waist. This is the largest size.');
  assert.equal(atLargest('Too small to close at the waist. Try a larger size.'), 'Too small to close at the waist. This is the largest size.');
  assert.equal(atLargest('Tight at the waist (borderline: under 2 cm): a larger size is safer'), 'Tight at the waist (borderline: under 2 cm). This is the largest size.');
  assert.equal(atLargest('Snug at the waist'), 'Snug at the waist');
});
test('the hem is worked out for her height', () => {
  assert.equal(Math.round(hemForHeight(14, 170, 175) * 10) / 10, 16.3);
  assert.equal(Math.round(hemForHeight(4, 160, 157) * 10) / 10, 2.6);
  assert.equal(hemForHeight(0.2, 160, 155), 0.2);
  assert.equal(hemForHeight(1, 160, 150), 0);
});
