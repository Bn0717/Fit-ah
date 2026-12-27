import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const at = src.indexOf('export function sitsBelow'), fn = src.slice(at, src.indexOf('\n}\n', at) + 3);
const js = (s) => ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const url = (s) => `data:text/javascript;base64,${Buffer.from(js(s)).toString('base64')}`;
const { sitsBelow } = await import(url(fn));
const engine = url(readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8'));
const { jeansState, brandPantsSize, nearTape } = await import(url(src.replace(/from '\.\/engine'/g, `from '${engine}'`)));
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
test('a band at the waist already lies where she is a little wider: only what is added lower down counts', () => {
  assert.equal(sitsBelow(b(116.5, 85.5), 84, 85.5).wider, 0);
  assert.ok(Math.abs(sitsBelow(b(115.5, 86.3), 84, 85.5).wider - 0.8) < 1e-9);
});

// the same body (waist 84) everywhere, one pair of pants with its band 5 cm under her waist, where she is 95 cm round
const keys = ['h160_c90', 'h160_c100', 'h170_c90', 'h170_c100'], each = (f) => Object.fromEntries(keys.map(k => [k, f(+k.slice(1, 4), +k.slice(6))]));
const meta = { heights: [160, 170], chests: [90, 100], centre: 'h170_c100', body: each((height, chest) => ({ height, chest, waist: 84, hip: 107, waist_band: 85 })) };
const pants = (chart) => {
  const J = { chart: { hip: 60, length: 99, rise: 30, ...chart }, bodies: each(() => ({ natural_waist_height_cm: 111, waistband_height_cm: 105.5,
    body_girth_at_waistband_cm: 95, hem_lowest_cm: 6, crotch_drop_cm: 0, floor_cm: -1.7, seam_gap_mean_cm: 0, stretch_p95: 1 })) };
  return { name: 't', sizes: { a: J }, belt: { a: J } };
};
const state = (chart, atBand) => jeansState(meta, pants(chart), 'a', true, 170, 100, null, null, 0, { atBand });
test('jeans that close at her waist but not where they sit are too small, and not drawn', () => {
  assert.equal(state({ waist: 42 }, false).hide, false);            // 84 cm band, 84 cm waist
  const s = state({ waist: 42 }, true);                             // 94 cm where it sits
  assert.equal(s.hide, true); assert.match(s.now.label, /Too small at the waist/);
  assert.equal(state({ waist: 48 }, true).hide, false);
});
test('elastic past its stretch where it sits is not drawn', () => {
  assert.equal(state({ waist: 50, elastic_waist: 34 }, false).tooSmall, false);   // 68 cm x 1.3 = 88.4
  assert.equal(state({ waist: 50, elastic_waist: 34 }, true).tooSmall, true);
  assert.equal(state({ waist: 50, elastic_waist: 38 }, true).tooSmall, false);
});
test("the brand's own size for her waist", () => {
  const Z = ['S', 'M', 'L'], c = { S: { waist: [68, 76] }, M: { waist: [74, 84] }, L: { waist: [84, 92] } };
  assert.equal(brandPantsSize(c, Z, 70), 0); assert.equal(brandPantsSize(c, Z, 75), 0); assert.equal(brandPantsSize(c, Z, 75.8), 1); assert.equal(brandPantsSize(c, Z, 90), 2);
  assert.equal(brandPantsSize(c, Z, 93), 2); assert.equal(brandPantsSize(c, Z, 110), -1); assert.equal(brandPantsSize(null, Z, 70), -1);
  assert.equal(brandPantsSize({ S: { waist: [66, 66] }, M: { waist: [68.5, 68.5] } }, Z, 68), 1);
});
test('"matched to your tape numbers" only when it is', () => {
  const b = { waist: 72, hip: 95 };
  assert.equal(nearTape(b, 70, 108), false); assert.equal(nearTape(b, 70, null), true); assert.equal(nearTape(b, null, 96), true);
});

test("her own waist x hips body: only that simulation answers, and without it nothing is claimed", () => {
  const k = 'h160_c84112', m2 = { ...meta, body: { ...meta.body, [k]: { height: 160, chest: 100, waist: 84, hip: 112, waist_band: 85, by_tape: true } } }, p = pants({ waist: 48 });
  const ask = (q) => jeansState(m2, q, 'a', true, 160, 100, null, null, 0, { atBand: true, body: k });
  assert.equal(ask(p).noSim, true);
  p.sizes.a.bodies[k] = { ...p.sizes.a.bodies.h160_c100, hem_lowest_cm: 12, waistband_height_cm: 110.5, body_girth_at_waistband_cm: 85 };
  const s = ask(p);
  assert.equal(s.hide, false); assert.equal(Math.round(s.now.bodyHip), 112);
});
