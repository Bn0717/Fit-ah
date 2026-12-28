import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const js = ts.transpileModule(read('app/fit-lab/engine.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { ridesUp, backHigher, frontBackWords, chartTooSmall } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const S = ['S', 'M', 'L', 'XL'], of = o => z => o[z] ?? null;

test('says nothing under 3 cm, or without a chart or a simulation', () => {
  assert.equal(ridesUp('S', S, of({ S: 2.9, M: 0 })), null);
  assert.equal(ridesUp('S', S, of({ M: 0 })), null);
  assert.equal(ridesUp('XXS', S, () => 9), null);
});
test('names the first bigger size that hangs to its length, not just the next one', () => {
  assert.deepEqual(ridesUp('S', S, of({ S: 8, M: 7, L: 1.4, XL: 0 })), { cm: 8, straight: 'L' });
  assert.deepEqual(ridesUp('S', S, of({ S: 3, L: 1.5, XL: -1 })), { cm: 3, straight: 'XL' });   // M was not simulated
});
test('names no size when none hangs straight, or it is the largest', () => {
  assert.deepEqual(ridesUp('L', S, of({ L: 5, XL: 4 })), { cm: 5, straight: null });
  assert.deepEqual(ridesUp('XL', S, of({ XL: 6 })), { cm: 6, straight: null });
});
test('says the back is higher from 4 cm, and nothing without both heights', () => {
  assert.equal(backHigher(70, 73.9), null);
  assert.equal(backHigher(70, 74), 4);
  assert.equal(backHigher(70, 80.4), 10);
  assert.equal(backHigher(74, 70), null);
  assert.equal(backHigher(70, undefined), null);
  assert.equal(backHigher(undefined, 70), null);
});
test('names front and back when they end in different places, never "covers the seat" for a raised back', () => {
  assert.equal(frontBackWords(80, 87.2, 80, 160), 'Ends over the seat in front, at the hips at the back');
  assert.equal(frontBackWords(87, 97.6, 78, 170), 'Ends at the hips in front, above the hips at the back');
  assert.equal(frontBackWords(80, 83, 80, 160), null);      // under 4 cm
  assert.equal(frontBackWords(84, 88.5, 80, 160), null);    // both at the hips
  assert.equal(frontBackWords(80, undefined, 80, 160), null);
});
test('three.js still has the shader part the shirt\'s depth step hooks into (page.tsx build)', () => {
  assert.match(read('node_modules/three/src/renderers/shaders/ShaderLib/meshphysical.glsl.js'), /#include <project_vertex>/);
  assert.match(read('node_modules/three/src/renderers/shaders/ShaderChunk/project_vertex.glsl.js'), /vec4 mvPosition/);
  assert.ok(read('app/fit-widget/viewer.tsx').includes("'#include <project_vertex>'"));
});
test('a size never simulated on her body is called too small from the chart, not "not ready"', () => {
  assert.deepEqual(chartTooSmall(106, 124), { cm: 18, cannotWear: true });
  assert.deepEqual(chartTooSmall(106, 114), { cm: 8, cannotWear: false });
  assert.equal(chartTooSmall(118, 114), null);
  assert.equal(chartTooSmall(null, 114), null);
});
