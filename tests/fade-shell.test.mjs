import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as THREE from 'three';
const src = readFileSync(new URL('../app/fit-widget/lookMesh.ts', import.meta.url), 'utf8'), from = src.indexOf('export function fadeShell');
const js = ts.transpileModule(src.slice(from), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { fadeShell, thinEdge } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
test('the shell fades at its border only; a texture seam through its middle is no border', () => {
  const N = 10, P = [], idx = [], at = (s, x, y) => s * (N + 1) * (N + 1) + y * (N + 1) + x;   // two sheets side by side, their shared points there twice
  for (const s of [0, 1]) for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) P.push((s * N + x) * 0.01, y * 0.01, 0);
  for (const s of [0, 1]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) idx.push(at(s, x, y), at(s, x + 1, y), at(s, x, y + 1), at(s, x + 1, y), at(s, x + 1, y + 1), at(s, x, y + 1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx);
  const m = fadeShell(THREE, new THREE.Mesh(g, new THREE.MeshStandardMaterial())), a = (s, x, y) => m.geometry.getAttribute('color').getW(at(s, x, y));
  assert.equal(a(0, 0, 5), 0); assert.equal(a(1, N, 5), 0); assert.ok(a(0, 1, 5) > 0.4 && a(0, 1, 5) < 0.5); assert.equal(a(0, N, 5), 1); assert.equal(a(1, 0, 5), 1); assert.ok(m.material.transparent);
});
test('a hair piece thins out towards the cut that is asked for, not towards its other cuts', () => {
  const N = 10, P = [], idx = []; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) P.push(x * 0.01, y * 0.01, 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * (N + 1) + x; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
  const t = thinEdge(P, idx, 0.03, x => x < 0.001), at = x => t[5 * (N + 1) + x];
  assert.equal(at(0), 1); assert.ok(Math.abs(at(1) - 2 / 3) < 1e-6); assert.ok(at(2) > 0 && at(2) < at(1)); assert.equal(at(4), 0); assert.equal(at(N), 0);
});
