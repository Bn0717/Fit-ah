import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const js = ts.transpileModule(read('app/fit-lab/engine.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { ridesUp } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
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
test('three.js still has the shader part the shirt\'s depth step hooks into (page.tsx build)', () => {
  assert.match(read('node_modules/three/src/renderers/shaders/ShaderLib/meshphysical.glsl.js'), /#include <project_vertex>/);
  assert.match(read('node_modules/three/src/renderers/shaders/ShaderChunk/project_vertex.glsl.js'), /vec4 mvPosition/);
  assert.ok(read('app/fit-widget/page.tsx').includes("'#include <project_vertex>'"));
});
