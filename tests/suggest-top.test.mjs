import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { suggestTop } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

// shirt chest girth on the body (cm) per size, stretch 3 % unless given
const rows = (...chests) => chests.map(c => (c === null ? null : typeof c === 'number' ? { chest_cm: c, stretch_p95: 3 } : c));

test('suggests the smallest size that reaches the intended regular fit, not "between slim and regular"', () => {
  // body chest 100: 109 = 9 % room ("between slim and regular"), 112 = 12 % ("regular")
  const r = suggestTop(rows(104, 109, 112, 120), 100, 'Regular');
  assert.equal(r.index, 2);
  assert.match(r.rows[1].label, /^Between Slim and Regular/);
  assert.equal(r.rows[2].tier, 'Regular');
});

test('a stretched or too-small size is never suggested and is labelled tight', () => {
  const r = suggestTop(rows(95, { chest_cm: 115, stretch_p95: 18 }, 118), 100);
  assert.equal(r.rows[0].tight, true);                      // smaller than the body
  assert.equal(r.rows[1].tight, true);                      // 18 % of the fabric stretched: tight, still wearable
  assert.equal(r.rows[1].label, 'Tight in places: it pulls at the shoulders, arms or across the middle');   // 15 cm of bust room: it pulls elsewhere
  assert.equal(r.index, 2);
});

test('sizes not simulated for the body are skipped', () => {
  const r = suggestTop(rows(null, 113, 120), 100);
  assert.equal(r.rows[0], null);
  assert.equal(r.index, 1);
});

test('when no size reaches the intended fit, the largest size that is not tight is suggested', () => {
  const r = suggestTop(rows(101, 104, 106), 100);
  assert.equal(r.index, 2);
});

test('nothing wearable: no suggestion', () => {
  assert.equal(suggestTop(rows(90, 95), 100).index, -1);
});

test('a relaxed-fit brand asks for more room', () => {
  // 12 % room is regular, 20 % relaxed
  assert.equal(suggestTop(rows(112, 120), 100, 'Relaxed').index, 1);
});

test('a size stretched past what knit can give is too small to put on, never suggested', async () => {
  const { KNIT_STRETCH_MAX } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
  const r = suggestTop(rows({ chest_cm: 100, stretch_p95: 200 }, { chest_cm: 106, stretch_p95: 28 }, 118), 106);
  assert.equal(KNIT_STRETCH_MAX, 25);
  assert.equal(r.rows[0].tooSmall, true);
  assert.match(r.rows[0].label, /^Too small to put on/);
  assert.equal(r.rows[1].tooSmall, true);
  assert.equal(r.index, 2);
});

test('an oversized brand: the oversized tier is reachable, so a small body is not sent to the biggest size', () => {
  // body 80: 104 = 30 % room (oversized), then much bigger sizes
  const r = suggestTop(rows(96, 104, 120, 152), 80, 'Oversized');
  assert.equal(r.rows[1].tier, 'Oversized');
  assert.equal(r.index, 1);
});


// Uniqlo's men's / unisex body chart (chest ranges, cm)
const UQ = [[78, 84], [80, 88], [88, 96], [96, 104], [104, 112], [112, 120], [120, 128], [128, 136]];

test("with the brand's body chart: the brand's size, not the size that measures oversized", () => {
  // AIRism Oversized on 175/101 (5 Dec 2026): L = 16 % room; the tier rule went to XXL (32 cm). Uniqlo: L (96-104).
  const r = suggestTop(rows(100.7, 105.4, 111.5, 117.4, 125.1, 133.4, 141, 149), 101, 'Oversized', UQ);
  assert.equal(r.index, 3);
});

test("with the brand's body chart: a size that is tight on this body steps up", () => {
  const r = suggestTop(rows(95, { chest_cm: 110, stretch_p95: 14 }, 118), 100, 'Regular', [[88, 96], [96, 104], [104, 112]]);
  assert.equal(r.index, 2);
});

test('brandSize: two ranges -> nearer middle (tie goes up); outside every range -> nearest end; gaps ignored', async () => {
  const { brandSize } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
  assert.equal(brandSize(UQ, 82), 0);                       // XS 78-84 (middle 81) and S 80-88 (84)
  assert.equal(brandSize(UQ, 96), 3);                       // M 88-96 and L 96-104, equally near: up
  assert.equal(brandSize(UQ, 70), 0);
  assert.equal(brandSize(UQ, 150), 7);
  assert.equal(brandSize([null, [88, 96], null], 90), 1);
});

test("between two of the brand's sizes: the other one is offered beside the suggestion", () => {
  // bust 88 = top of S (80-88) and bottom of M (88-96): M suggested (a tie goes up), S beside it
  const r = suggestTop(rows(98, 104, 108, 114), 88, 'Regular', UQ.slice(0, 4));
  assert.equal(r.index, 2);
  assert.equal(r.alt, 1);
  // inside one range only: no other size
  assert.equal(suggestTop(rows(98, 104, 108, 114), 92, 'Regular', UQ.slice(0, 4)).alt, -1);
  // without a chart: none
  assert.equal(suggestTop(rows(98, 104, 108), 88).alt, -1);
});

test('lengthWords: where the hem ends, scaled to the height', async () => {
  const { lengthWords } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
  assert.equal(lengthWords(84.8, 83.2, 175), 'Covers the seat');                  // men's M on 175 / 101
  assert.equal(lengthWords(90.3, 83.2, 175), 'Ends at the hips');                 // XS on the same body
  assert.equal(lengthWords(55, 70.5, 150), 'Very long: reaches mid-thigh');  // XL, 150 cm, bust 106
  assert.equal(lengthWords(65.6, 75.6, 160), 'Long: reaches the upper thighs');
  assert.equal(lengthWords(56.4, 66.7, 145), 'Long: reaches the upper thighs');   // a 72 cm M on 145 cm: not a dress (merchant review)
  assert.equal(lengthWords(50, 67, 145), 'Very long: ends below mid-thigh, like a short dress');
  assert.equal(lengthWords(95, 70, 150), 'Cropped: ends above the hips');
});

// 17 Dec 2026 accuracy review
test('a sim girth far off the chart is not trusted: the chart gives the room', () => {
  const r = suggestTop([{ chest_cm: 150, stretch_p95: 3, chart_cm: 106 }, { chest_cm: 114, stretch_p95: 3, chart_cm: 114 }], 100);
  assert.equal(r.rows[0].fromChart, true);
  assert.equal(r.rows[0].ease, 6);
});
test('stretch with plenty of chest room is a note (pulls), not tight; 15 %+ is tight', () => {
  const r = suggestTop([{ chest_cm: 117, stretch_p95: 12 }, { chest_cm: 117, stretch_p95: 16 }, { chest_cm: 108, stretch_p95: 11 }], 100);
  assert.equal(r.rows[0].tight, false); assert.equal(r.rows[0].pulls, true);
  assert.equal(r.rows[1].tight, true);
  assert.equal(r.rows[2].tight, true);
});
test('a few cm under the body on the chart is tight, not too small to put on', () => {
  const r = suggestTop([{ chest_cm: 140, stretch_p95: 3, chart_cm: 97 }, { chest_cm: 140, stretch_p95: 3, chart_cm: 85 }], 100);
  assert.equal(r.rows[0].tight, true); assert.equal(r.rows[0].tooSmall, false);
  assert.equal(r.rows[1].tooSmall, true);
});
test("the brand chart reads her own bust (112 is XXL even when drawn on the 106 body)", () => {
  const UQ8 = [[78, 84], [80, 88], [88, 96], [96, 104], [104, 112], [112, 120], [120, 128], [128, 136]];
  const rows8 = [92, 100, 108, 116, 124, 132, 140, 148].map(c => ({ chest_cm: c, stretch_p95: 3 }));
  assert.equal(suggestTop(rows8, 106, 'Regular', UQ8).index, 4);
  assert.equal(suggestTop(rows8, 106, 'Regular', UQ8, 113).index, 5);
});
test('loose on the smallest size is not called "sized up"', () => {
  const r = suggestTop([{ chest_cm: 110, stretch_p95: 2 }, { chest_cm: 118, stretch_p95: 2 }], 80);
  assert.equal(r.rows[0].label, 'Loose on you, even the smallest size');
});
