import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { shirtPose, shirtGrid, withShirt } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

// a 2 x 2 grid: heights 170 / 180, chests 90 / 100
const meta = { heights: [170, 180], chests: [90, 100] };
const nums = (pose) => ({ chest_cm: 100, length_cm: 70, shoulder_cm: 45, hem_cm: 80, stretch_p95: 4, ...(pose ? { pose } : {}) });
const product = (extra = {}) => ({
  id: 'tee', dir: '/p', arms: 'down', apose_grid: '/p/grid_apose',
  shirt: { S: { h170_c90: nums(), h180_c90: nums(), h170_c100: nums('apose'), h180_c100: nums('apose') },
           L: { h170_c90: nums(), h180_c90: nums(), h170_c100: nums(), h180_c100: nums() } },
  ...extra,
});

test('a size with no snug body in the blend is drawn arms-down', () => {
  assert.equal(shirtPose(product(), meta, 'L', 175, 95), 'down');
  assert.equal(shirtPose(product(), meta, 'S', 175, 90), 'down');   // only the c90 corners are used: none snug
});

test('one snug body in the blend draws the whole size arms-out (never both poses at once)', () => {
  assert.equal(shirtPose(product(), meta, 'S', 175, 95), 'apose');
  assert.equal(shirtPose(product(), meta, 'S', 170, 100), 'apose');
});

test('an arms-out-only product (no arms: down) keeps today\'s body: null', () => {
  assert.equal(shirtPose(product({ arms: undefined }), meta, 'S', 175, 95), null);
  assert.equal(shirtPose(null, meta, 'S', 175, 95), null);
});

test('without an arms-out export a snug size stays arms-down (no file to load)', () => {
  assert.equal(shirtPose(product({ apose_grid: undefined }), meta, 'S', 175, 95), 'down');
});

test('the shirt folder follows the pose', () => {
  assert.equal(shirtGrid(product(), 'down'), '/p/grid');
  assert.equal(shirtGrid(product(), 'apose'), '/p/grid_apose');
  assert.equal(shirtGrid(product(), null), '/p/grid');
  assert.equal(shirtGrid(null, null), undefined);
});

// the Gon tee (and photo shirts on its mesh) has no product: its pose fields live in the grid meta itself
const gonMeta = (extra = {}) => ({ ...meta, arms: 'down', apose_grid: '/gon/grid_apose', shirt: product().shirt, ...extra });

test('Gon: the grid meta is the pose source (same per-size rule), its arms-out folder only when snug', () => {
  assert.equal(shirtPose(gonMeta(), gonMeta(), 'L', 175, 95), 'down');
  assert.equal(shirtPose(gonMeta(), gonMeta(), 'S', 175, 95), 'apose');
  assert.equal(shirtGrid(null, 'apose', gonMeta()), '/gon/grid_apose');
  assert.equal(shirtGrid(null, 'down', gonMeta()), undefined);          // the caller's Gon folder
  assert.equal(shirtPose(meta, meta, 'S', 175, 95), null);             // before stage 3: no arms field, arms-out as today
});

test('a shirt product never inherits Gon\'s pose fields from the base meta', () => {
  const m = withShirt(gonMeta(), product({ arms: undefined, apose_grid: undefined }));
  assert.equal(m.arms, undefined);
  assert.equal(m.apose_grid, undefined);
});
