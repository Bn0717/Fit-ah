import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { hairMaterial, hairShade, strandHair } from '../app/fit-widget/look.ts';
const DIR = 'public/models/fitlab/widget/look';
const compiled = m => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh); return sh; };
test('every strands picture a hair pack names is there', () => {
  for (const s of JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')).styles) if (s.pack) {
    const { strands } = JSON.parse(readFileSync(`${DIR}/${s.pack}/pack.json`, 'utf8')); if (strands) assert.ok(existsSync(`${DIR}/${s.pack}/${strands}`), s.pack);
  }
});
test('strands are drawn only on hair that was given them, by a program of its own', () => {
  const shade = hairShade('hair_bob02', [0.1, 0.06, 0.04], 0.3, 0.45, null), a = hairMaterial(THREE, null, shade, false), b = hairMaterial(THREE, null, shade, false), t = new THREE.Texture(), g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BufferGeometry(), b), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())); strandHair(g, t);
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.equal(compiled(a).uniforms.hairStrands, undefined); assert.ok(!compiled(a).fragmentShader.startsWith('#define HAIR_STRANDS'));
  const sh = compiled(b); assert.equal(sh.uniforms.hairStrands.value, t); assert.ok(sh.fragmentShader.startsWith('#define HAIR_STRANDS'));
  assert.equal(g.children[1].material.userData.strands, undefined);
});
