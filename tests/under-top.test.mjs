import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDrawn, keepUnderTop } from '../app/fit-lab/underTop.ts';
const node = (name, o = {}) => ({ name, visible: true, parent: null, kids: [], add(k) { k.parent = this; this.kids.push(k); return this; }, traverse(f) { f(this); for (const k of this.kids) k.traverse(f); }, ...o });
const mesh = (name, a = [0, 1, 2]) => node(name, { isMesh: true, material: {}, geometry: { attributes: { position: { array: Float32Array.from(a) } } } });
const tee = (a) => node('tee').add(mesh('front', a));
const room = () => { const scene = node('scene'), top = mesh('Top'), t = tee(); scene.add(t); return { scene, top, t, S: { bodyMeshes: [mesh('Human'), top], shirts: { M: t, S: 'loading' } } }; };

test('standing: hidden under a tee that is drawn, on in every other case', () => {
  const { top, t, S } = room(); keepUnderTop(S); assert.equal(top.visible, false);
  t.visible = false; keepUnderTop(S); assert.equal(top.visible, true);                 // size not shown on this body
  t.visible = true; keepUnderTop(S); assert.equal(top.visible, false);
  S.shirts = { M: 'loading' }; keepUnderTop(S); assert.equal(top.visible, true);       // still downloading
  S.shirts = {}; keepUnderTop(S); assert.equal(top.visible, true);
});
test('walking: the walk\'s own tee counts, not the standing one', () => {
  const { scene, S } = room(), top = mesh('WalkTop'), group = node('walk'), w = tee(); scene.add(group); group.add(w);
  S.walk = { active: true, size: 'M', body: [{ mesh: top }], shirts: { M: { root: w } } };
  keepUnderTop(S); assert.equal(top.visible, false);
  w.visible = false; keepUnderTop(S); assert.equal(top.visible, true);
  w.visible = true; group.visible = false; keepUnderTop(S); assert.equal(top.visible, true);
  group.visible = true; S.walk.size = 'L'; keepUnderTop(S); assert.equal(top.visible, true);
});
test('a tee with broken points, no cloth or outside the scene is not drawn; the men have no under-top', () => {
  const p = node('scene');
  const bad = tee([NaN, NaN, NaN]); p.add(bad); assert.equal(isDrawn(bad), false);
  const short = tee(); p.add(short); assert.equal(isDrawn(short), true);
  Object.assign(short.kids[0].geometry.attributes, { position: { array: new Float32Array(6), count: 2 }, seamD: { count: 0 } }); assert.equal(isDrawn(short), false);
  const empty = node('tee'); p.add(empty); assert.equal(isDrawn(empty), false);
  assert.equal(isDrawn(tee()), false); assert.equal(isDrawn('loading'), false); assert.equal(isDrawn(undefined), false);
  const him = { bodyMeshes: [mesh('Human')], shirts: {} }; keepUnderTop(him); assert.equal(him.bodyMeshes[0].visible, true); keepUnderTop({});
});
