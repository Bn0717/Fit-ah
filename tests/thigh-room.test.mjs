// Women in men's pants: the thighs can be too full for legs whose waist and hips fit (27 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const js = (s) => ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const url = (s) => `data:text/javascript;base64,${Buffer.from(js(s)).toString('base64')}`;
const engine = url(readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8'));
const { jeansState, suggestPants, herTone, waistAndHips } = await import(url(readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8').replace(/from '\.\/engine'/g, `from '${engine}'`)));
const keys = ['h160_c90', 'h160_c100', 'h170_c90', 'h170_c100'], each = (f) => Object.fromEntries(keys.map(k => [k, f(+k.slice(1, 4), +k.slice(6))]));
const meta = (thigh) => ({ heights: [160, 170], chests: [90, 100], centre: 'h170_c100', body: each((height, chest) => ({ height, chest, waist: 74, hip: 100, ...(thigh ? { thigh } : {}) })) });
const size = (chart) => ({ chart: { waist: 39, hip: 54, length: 98.5, rise: 28.6, ...chart }, bodies: each(() => ({ natural_waist_height_cm: 103, waistband_height_cm: 102.5,
  body_girth_at_waistband_cm: 75, hem_lowest_cm: 3, crotch_drop_cm: 0, floor_cm: -1.7, seam_gap_mean_cm: 0, stretch_p95: 1 })) });
const state = (thigh, chart, atBand = true) => { const J = size(chart); return jeansState(meta(thigh), { name: 't', sizes: { a: J }, belt: { a: J }, drop: { a: J } }, 'a', true, 170, 100, null, null, 0, { atBand }); };

test('thighs wider than the legs: not drawn, and she is told why', () => {
  const s = state(59.1, { thigh: 28.7 });          // 57.4 cm legs
  assert.equal(s.hide, true); assert.match(s.now.label, /Too tight at the thighs/); assert.match(s.reason, /thighs/);
});
test('a thigh width read off the photo is a maybe, never a certainty', () => {
  const s = state(59.1, { thigh: 28.7, thigh_est: 1 });
  assert.equal(s.hide, true); assert.match(s.now.label, /^May be too tight at the thighs/); assert.match(s.reason, /photo/);
});
test('enough room: nothing changes', () => assert.equal(state(56.5, { thigh: 28.7 }).hide, false));
test('men, stretch waists and pages without a thigh number are untouched', () => {
  assert.equal(state(59.1, { thigh: 28.7 }, false).hide, false);
  assert.equal(state(undefined, { thigh: 28.7 }).hide, false);
  assert.equal(state(59.1, {}).hide, false);
  assert.doesNotMatch(state(59.1, { thigh: 28.7, elastic_waist: 36 }).now.label, /thighs/);
});
test('the suggested size skips the one that stops at her thighs', () =>
  assert.equal(suggestPants([state(59.1, { thigh: 28.7 }), state(59.1, { waist: 42, thigh: 30.3 })]), 1));
test('no trusted picture: women get the room by the size chart, men the words they had', () => {
  const bad = (atBand) => { const J = size({}); for (const b of Object.values(J.bodies)) b.stretch_p95 = 30; return jeansState(meta(), { name: 't', sizes: { a: J }, belt: { a: J }, drop: { a: J } }, 'a', true, 170, 100, null, null, 0, { atBand }); };
  assert.equal(bad(true).hide, true); assert.match(bad(true).reason, /about 4 cm of room at your waist and 8 cm at your hips/);
  assert.match(bad(false).reason, /^Simulation unavailable/);
});
test('over 10 cm gathered by the belt is loose for women, not a good fit', () => {
  assert.match(state(undefined, { waist: 44 }).now.label, /^Loose: only the belt holds it up \(14 cm/);
  assert.match(state(undefined, { waist: 44 }, false).now.label, /^Held up by the belt/);
});
test('never simulated on her body: the size chart says why, for women only', () => {
  const none = (chart, atBand = true) => { const J = { ...size(chart), bodies: {} }; return jeansState(meta(), { name: 't', sizes: { a: J }, belt: { a: J }, drop: { a: J } }, 'a', true, 170, 100, null, null, 0, { atBand }); };
  assert.equal(none({}).hide, true); assert.match(none({}).reason, /^No picture for this size .* about 4 cm of room at your waist and 8 cm at your hips/);
  assert.match(none({ waist: 34 }).reason, /^Too small to close at the waist/);
  assert.match(none({ waist: 36.5 }).reason, /too small at your waist/);
  assert.match(none({ hip: 49 }).reason, /too small at your hips/);
  assert.match(none({}, false).reason, /^Not available for your body size yet/);
});

test('women: pants that fall down are told in words, never drawn (she would be undressed)', () => {
  const at = (drop_cm, atBand, belt = false) => {
    const J = size({ waist: 54 }); for (const b of Object.values(J.bodies)) b.drop_cm = drop_cm;   // a band wide enough to pass her hips
    return jeansState(meta(), { name: 't', sizes: { a: J }, belt: { a: J }, drop: { a: J } }, 'a', belt, 170, 100, null, null, 0, { atBand });
  };
  assert.equal(at(60, true).hide, true); assert.match(at(60, true).reason, /fall right down/);
  assert.equal(at(8, true).hide, false);
  assert.equal(at(60, true, true).hide, false);    // with a belt they stay up
  assert.equal(at(60, false).hide, false);         // men's page unchanged
});
test('a size that falls down is never the suggested one', () => {
  const s = (o) => ({ hide: false, cantPullOn: false, looseElastic: false, tightThigh: false, fallsDown: false, ...o });
  const red = s({ hide: true, cantPullOn: true, now: { tone: 'red', waistEase: -6, label: 'Too tight' } }), falls = s({ hide: true, fallsDown: true, now: { tone: 'blue', waistEase: 14, label: 'Too big' } });
  assert.notEqual(suggestPants([red, falls], true), 1);
  const ok = s({ now: { tone: 'green', waistEase: 3, label: 'Comfortable at the waist' } });
  assert.equal(suggestPants([red, ok, falls], true), 1);
});
test('women: a waist only the belt holds up is said as loose, in blue', () => {
  const n = { label: 'Held up by the belt (6 cm of waistband gathered)', tone: 'green', hipEase: 3, chart: { hip: 50 } };
  assert.equal(waistAndHips(n), 'Loose at the waist: the belt gathers 6 cm'); assert.equal(herTone(n), 'blue');
  assert.equal(herTone({ label: 'Snug at the waist', tone: 'amber' }), 'amber');
  assert.equal(waistAndHips({ label: 'Comfortable at the waist', hipEase: 0.5, chart: { hip: 50 } }), 'Comfortable at the waist, snug at the hips');
});
