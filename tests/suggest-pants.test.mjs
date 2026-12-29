import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src.slice(src.indexOf('type Judged')), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { suggestPants, typicalWaist, atLargest, noLarger, hemForHeight, hemText, spareForHeight, herHem, hipText } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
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
test('too tight at her thighs: never that size, nor a smaller one', () => {
  const thigh = e => s(e, 'red', { hide: true, cantPullOn: true, tightThigh: true });
  assert.equal(suggestPants([s(-12, 'red'), s(-6, 'amber'), thigh(0), failed(6)], true), 3);   // waist 84 / hips 112: L was suggested
  assert.equal(suggestPants([s(-6, 'amber'), thigh(0)], true), -1);
});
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
test('pants far too long say so', () => {
  assert.equal(hemText(0, spareForHeight(4, 160, 150)), 'rests on the shoes, about 11 cm too long for you (hem or cuff them)');
  assert.equal(hemText(0, 4), 'rests on the shoes, about 4 cm long for you');
  assert.equal(hemText(0, 2.9), 'rests on the shoes');
  assert.equal(hemText(0), 'rests on the shoes');
  assert.equal(hemText(7.6, -9), '8 cm above the floor');
});
test('the hem follows her own inside leg', () => {
  const b = { height: 160, inseam: 74, by_tape: true }, near = (x, y) => assert.equal(Math.round(x * 10) / 10, y);
  const n = { hem: 3, extra: -3 }, onShoes = { hem: 0, extra: 5 };
  assert.deepEqual(herHem(n, b, 160), { hem: 3, spare: -3, how: null });
  assert.equal(herHem(n, b, 160, 75).how, null);                      // 1 cm: within a tape measure's error
  near(herHem(n, b, 160, 79).hem, 8); near(herHem(n, b, 160, 70).hem, 0);
  near(herHem(onShoes, b, 160, 78).hem, 0); near(herHem(onShoes, b, 160, 78).spare, 1);   // the cloth on the shoes is used up first
  near(herHem(onShoes, b, 160, 81).hem, 2);
  // no inside leg: exactly the old rule for her height
  for (const h of [150, 158, 165, 172]) near(herHem(n, b, h).hem, Math.round((Math.abs(h - 160) >= 3 ? hemForHeight(3, 160, h, -3) : 3) * 10) / 10);
  assert.equal(herHem(n, { height: 160, by_tape: true }, 160, 80).how, null);   // a body without its own inside leg
});
test('the hem is worked out for her height', () => {
  assert.equal(Math.round(hemForHeight(14, 170, 175) * 10) / 10, 16.3);
  assert.equal(Math.round(hemForHeight(4, 160, 157) * 10) / 10, 2.6);
  assert.equal(hemForHeight(0.2, 160, 155), 0.2);
  assert.equal(hemForHeight(1, 160, 150), 0);
  // waist x hips bodies: 0.7 cm per cm, and spare cloth on the shoes is used up first
  assert.equal(Math.round(hemForHeight(5, 160, 170, -5) * 10) / 10, 12);
  assert.equal(Math.round(hemForHeight(0, 160, 170, 5) * 10) / 10, 2);
  assert.equal(hemForHeight(0, 160, 165, 8), 0);
  assert.equal(hemForHeight(0.2, 160, 155, 8), 0.2);
});

test('women: a comfortable size wins over a snug or roomy one, men unchanged', () => {
  const say = (e, tone, label) => ({ ...s(e, tone), now: { waistEase: e, tone, label } });
  const jeans = [say(-2, 'red', 'Tight at the waist'), say(1, 'amber', 'Snug at the waist'), say(3.5, 'green', 'Comfortable at the waist')];
  const sweat = [say(-4, 'green', 'Comfortable at the elastic waist'), say(2, 'blue', 'Roomy at the elastic waist')];
  assert.equal(suggestPants(jeans, true), 2); assert.equal(suggestPants(jeans), 1);
  assert.equal(suggestPants(sweat, true), 0); assert.equal(suggestPants(sweat), 1);
  assert.equal(suggestPants([say(1, 'amber', 'Snug at the waist'), say(9, 'green', 'Held up by the belt (9 cm of waistband gathered)')], true), 0);
});
test('no size fits: never "try a larger size"', () => assert.equal(noLarger('Tight at the waist: try a larger size'), 'Tight at the waist.'));

test('little room at the hips is said as it is, never rounded up', () => {
  assert.equal(hipText(0.5), 'only 0.5 cm of room, snug');
  assert.equal(hipText(0.02), 'no room, snug at the hips');
  assert.equal(hipText(2.5), '3 cm of room');
  assert.equal(hipText(-0.4), '0.4 cm too small');
  assert.equal(hipText(-3.2), '3 cm too small');
});
