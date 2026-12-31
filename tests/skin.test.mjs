import { test } from 'node:test';
import assert from 'node:assert/strict';
import { livingSkin } from '../app/fit-widget/skin.ts';
import { paintHairline } from '../app/fit-widget/look.ts';
import * as THREE from 'three';
const drawn = m => { const l = THREE.ShaderLib.standard, sh = { uniforms: {}, vertexShader: l.vertexShader, fragmentShader: l.fragmentShader }; m.onBeforeCompile(sh, null); return sh.fragmentShader; };
test('living skin goes over the painted hairline, once, and finds every place it needs in three.js', () => {
  const m = new THREE.MeshStandardMaterial(); livingSkin(m); assert.ok(!m.userData.living, 'not without the hairline: it has no vHead');
  paintHairline(m, [0.1, 0.1, 0.1]); const key = m.customProgramCacheKey(); livingSkin(m); livingSkin(m);
  assert.equal(m.customProgramCacheKey(), `${key} living`);
  const f = drawn(m); for (const s of ['float skinPores(', 'float skinSpot', 'float skinNear', 'float oil']) assert.equal(f.split(s).length, 2, s);
  assert.ok(f.includes('plainSkin'), 'the hairline is still painted');
});
