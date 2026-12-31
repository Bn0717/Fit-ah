import test from 'node:test';
import assert from 'node:assert/strict';
import { easeOver, keepSleeves, overSeat, teeAlone, teeBody, uncoveredSkin } from '../app/fit-widget/outfit.ts';
import { hemDistance, turnBack } from '../app/fit-widget/stitch.ts';

// a tube of skin (or cloth) from y0 to y1 round (cx, 0)
const tube = (cx, r, y0, y1, step = 0.02, n = 12) => {
  const P = [], I = [], rows = Math.round((y1 - y0) / step) + 1;
  for (let h = 0; h < rows; h++) for (let a = 0; a < n; a++) P.push(cx + r * Math.cos(a / n * 2 * Math.PI), y0 + h * step, r * Math.sin(a / n * 2 * Math.PI));
  for (let h = 0; h + 1 < rows; h++) for (let a = 0; a < n; a++) { const b = (a + 1) % n, k = h * n; I.push(k + a, k + b, k + n + a, k + b, k + n + b, k + n + a); }
  return { P, I };
};
const body = tube(0, 0.1, 0, 1.4), hand = tube(0.35, 0.03, 0.7, 1.4), off = body.P.length / 3;
const P = [...body.P, ...hand.P], idx = [...body.I, ...hand.I.map(i => i + off)], pants = tube(0, 0.12, 0.1, 1.0).P;

test('skin under both garments is left out; ankles, the part above the waistband and the hands stay', () => {
  const kept = uncoveredSkin(P, idx, pants), ys = [...kept].filter(i => i < off).map(i => P[i * 3 + 1]);
  assert.ok(ys.some(y => y < 0.1) && ys.some(y => y > 1.0));
  assert.ok(!ys.some(y => y > 0.25 && y < 0.9), 'no leg skin in the middle');
  assert.equal([...kept].filter(i => i >= off).length, hand.I.length, 'the hand is whole');
});

test('the tee is the one for HER bust at the pants body\'s height, not the pants body\'s own bust', () => {
  const keys = ['h160_c84', 'h160_c94', 'h160_c100', 'h170_c84', 'h160_c78096'];
  assert.deepEqual(teeBody(160, 84, keys), { key: 'h160_c84', off: 0 });
  assert.deepEqual(teeBody(160, 98, keys), { key: 'h160_c100', off: 2 });
  assert.equal(teeBody(150, 84, keys), null);
});

test('a tee pushed out over the hips is eased out above them: no step, never inwards, far cloth keeps its place', () => {
  const tee = tube(0, 0.15, 0.7, 1.4, 0.01, 72).P, over = Float32Array.from(tee);
  for (let i = 0; i < over.length; i += 3) if (tee[i + 1] < 0.9) { over[i] *= 0.17 / 0.15; over[i + 2] *= 0.17 / 0.15; }
  easeOver(tee, over);
  const r = y => { let m = 0, c = 0; for (let i = 0; i < tee.length; i += 3) if (Math.abs(tee[i + 1] - y) < 0.004) { m += Math.hypot(over[i], over[i + 2]); c++; } return m / c; };
  for (let y = 0.72; y < 1.3; y += 0.01) assert.ok(r(y) - r(y + 0.01) < 0.004, `step at ${y.toFixed(2)}`);
  assert.ok(r(1.0) > 0.155 && Math.abs(r(1.3) - 0.15) < 1e-4 && r(0.8) >= 0.1699);
});

test('hem stitching: distance grows from the bottom edge, the neck (highest open edge) is not a hem', () => {
  const t = tube(0, 0.15, 0.7, 1.4, 0.01, 40), D = hemDistance(t.P, t.I), at = y => D[Math.round((y - 0.7) / 0.01) * 40];
  assert.equal(at(0.7), 0); assert.ok(Math.abs(at(0.72) - 0.02) < 1e-4); assert.ok(Math.abs(at(1.0) - 0.05) < 1e-6 && Math.abs(at(1.4) - 0.05) < 1e-6);
});

test('the back slopes into the seat: no jump, front and the cloth above the waistband stay', () => {
  const t = tube(0, 0.15, 0.7, 1.4, 0.01, 72).P, P = Float32Array.from(t);
  for (let i = 0; i < P.length; i += 3) if (P[i + 2] < 0) P[i + 2] *= (0.15 + Math.min(0.04, Math.max(0, 0.94 - P[i + 1]))) / 0.15;   // out 4 cm within 4 cm of height, as measured
  const before = P.slice(); overSeat(P, 1.05);
  const back = y => { let m = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.004) m = Math.min(m, P[i + 2]); return -m; };
  for (let y = 0.86; y < 1; y += 0.01) assert.ok(back(y) - back(y + 0.01) < 0.0085, `still steep at ${y.toFixed(2)}`);
  assert.ok(back(0.94) > 0.158 && Math.abs(back(0.8) - 0.19) < 0.001);
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 1.051 || P[i + 2] > 0.06) assert.ok(Math.abs(P[i + 2] - before[i + 2]) < 1e-6);
});

test('a triangle lying the wrong way round is turned back, a clean cloth is left as it is', () => {
  const P = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], N = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], good = Uint16Array.from([0, 1, 2, 1, 3, 2]);
  assert.equal(turnBack(P, N, good), good);
  assert.deepEqual([...turnBack(P, N, Uint16Array.from([0, 1, 2, 1, 2, 3]))], [...good]);
});

test('sleeves below the armpit stay on her arms when the tee moves out over the pants; the body of the tee keeps its move', () => {
  // three tubes below 1.2 m (body, two sleeves), joined above it by a bridge from each sleeve's top ring to the body
  const torso = tube(0, 0.15, 0.8, 1.4), P = [...torso.P], I = [...torso.I];
  for (const x of [-0.3, 0.3]) {
    const s = tube(x, 0.05, 1.1, 1.3), o = P.length / 3; P.push(...s.P); I.push(...s.I.map(i => i + o));
    const top = o + s.P.length / 3 - 12, body = 25 * 12; for (let a = 0; a < 12; a++) I.push(top + a, top + (a + 1) % 12, body + (x > 0 ? 0 : 6));
  }
  const own = Float32Array.from(P), after = own.map((v, i) => (i % 3 === 0 ? v * 1.1 : v)); keepSleeves(own, after, I);
  const moved = i => Math.abs(after[i * 3] - own[i * 3]), n = torso.P.length / 3;
  for (let i = n; i < own.length / 3; i++) if (own[i * 3 + 1] < 1.25) assert.ok(moved(i) < 1e-6, 'sleeve stays');
  for (let i = 0; i < n; i++) if (own[i * 3 + 1] < 1.2) assert.ok(Math.abs(moved(i) - Math.abs(own[i * 3]) * 0.1) < 1e-5, 'body moves');
});

test('a tee alone: her nearest height first, then bust; nothing when the nearest body is far', () => {
  const K = ['h160_c84', 'h160_c94', 'h170_c88', 'h170_c94', 'h180_c94'];
  assert.deepEqual(teeAlone(171, 92, K), { key: 'h170_c94', height: 170, bust: 94 });
  assert.equal(teeAlone(175, 94, K).key, 'h170_c94');   // half way: the shorter one, always the same
  assert.equal(teeAlone(171, 110, K), null); assert.equal(teeAlone(145, 84, K), null); assert.equal(teeAlone(160, 84, []), null);
});
