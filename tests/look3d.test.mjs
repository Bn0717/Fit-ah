// the look follows the walking head: headMove finds the exact turn + shift between two copies of the same points
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = readFileSync(new URL('../app/fit-lab/look3d.ts', import.meta.url), 'utf8');
const fn = src.slice(src.indexOf('export function headMove'));
const js = ts.transpileModule(fn, { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const { headMove } = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const pts = Array.from({ length: 64 }, (_, i) => [Math.sin(i) * 0.08, 1.68 + Math.cos(i * 1.7) * 0.06, Math.sin(i * 2.3) * 0.1]);
for (const [ax, deg] of [['y', 0], ['y', 12], ['x', -25], ['y', 170]]) test(`head turned ${deg} degrees about ${ax}`, () => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), move = [0.03, -0.02, 0.4];
  const turn = ([x, y, z]) => (ax === 'y' ? [c * x + s * z, y, -s * x + c * z] : [x, c * y - s * z, s * y + c * z]).map((v, k) => v + move[k]);
  const m = new Array(16); headMove(pts.flat(), pts.map(turn).flat(), pts.map((_, i) => i), m);
  for (const p of pts) { const want = turn(p); for (let r = 0; r < 3; r++) assert.ok(Math.abs(m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] - want[r]) < 1e-4); }
});
