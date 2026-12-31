// The soft hairline (app/fit-widget/look.ts nearHair): 1 at the hair's roots, fading along the skin
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../app/fit-widget/look.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { nearHair } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('nearHair: fades along the skin, crosses texture seams, not through the air', () => {
  // a strip of skin 1 cm per step going down from the root (0); point 3 is a seam copy of point 2; 5-7 = an ear close by in the air
  const y = [1.7, 1.69, 1.68, 1.68, 1.67], P = [];
  for (const v of y) P.push(0, v, 0);
  P.push(0.002, 1.7, 0.001, 0.002, 1.69, 0.001, 0.003, 1.69, 0.001);
  const near = nearHair(new Float32Array(P), [0, 1, 2, 3, 4, 4, 5, 6, 7], [0], 0.03);
  const want = [1, 2 / 3, 1 / 3, 1 / 3, 0, 0, 0, 0];
  want.forEach((w, i) => assert.ok(Math.abs(near[i] - w) < 0.01, `${i}: ${near[i]} not ${w}`));
});
