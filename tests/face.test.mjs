import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullness, fullFace } from '../app/fit-widget/face.ts';
const H = 1.6, head = neck => { const P = []; for (let y = 1.34; y <= 1.6; y += 0.004) for (let a = 0; a < 360; a += 6) { const r = y < 1.41 ? neck : 0.078, s = a * Math.PI / 180; P.push(Math.sin(s) * r, y, Math.cos(s) * r); } return Float32Array.from(P); };
const width = (P, y) => { let w = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.003) w = Math.max(w, Math.abs(P[i])); return w; };
test('a fuller neck means a fuller face; a slim one is left as it is', () => {
  assert.equal(fullness(head(0.05), H), 0); assert.ok(fullness(head(0.059), H) > 0.2); assert.ok(fullness(head(0.068), H) > 0.95);
  const slim = head(0.05), was = slim.slice(); fullFace(was, H, fullness(slim, H), slim); assert.deepEqual(slim, was);
});
test('cheeks and jaw go out by at most 7 mm; the eyes, the mouth, the ears and the neck stay', () => {
  const P = head(0.068), was = P.slice(); fullFace(was, H, 1, P); let most = 0;
  for (let i = 0; i < P.length; i += 3) {
    const d = Math.hypot(P[i] - was[i], P[i + 1] - was[i + 1], P[i + 2] - was[i + 2]); most = Math.max(most, d);
    if (was[i + 1] > 1.485 || was[i + 1] < 1.355 || Math.abs(was[i]) < 0.014 || was[i + 2] < -0.05) assert.ok(d < 1e-6, `${was[i]} ${was[i + 1]} ${was[i + 2]} moved ${d}`);
    if (d > 1e-6) assert.ok(Math.abs(P[i]) > Math.abs(was[i]));
  }
  assert.ok(most > 0.004 && most <= 0.0071, `${most}`); assert.equal(width(P, 1.52), width(was, 1.52));
});

test('hair beside the cheeks moves out with them', () => {
  const Q = Float32Array.from([0.08, 1.45, 0.03, 0.08, 1.58, 0.03, 0.08, 1.45, -0.07]), was = Q.slice(); fullFace(head(0.068), H, 1, Q);
  assert.ok(Q[0] - was[0] > 0.004); assert.equal(Q[3], was[3]); assert.equal(Q[6], was[6]);
});
