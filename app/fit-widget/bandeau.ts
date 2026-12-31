// The women's basic top on the pants pages. Its mesh is one fixed patch of the body, so on a full bust its edges followed
// the skin's triangles and hung in points (23 Dec 2026). Here the skin is coloured as the same fabric between two level
// lines: straight edges on every body; drapeTop shapes it like a knit top. Picture only: no garment or fit number is changed.
import type { BufferGeometry, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';

// which skin vertices are torso, not arm (bone weight under 0.5), one bit each, in the women's body file's order
const TORSO = '///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////AAw8//vsBBx4AHngA/v9//v/////////jH/7//////wF84AEGAAAAAiAcPAAAAAAAAAAA/P////////////////////8DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4P//////////DwAA/oMAAAAAAAAA8P8/AAAAAAAABgAAAAAAAP///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////w888PDjvwEHHgAeeAD+/8////////8fP/z///8/gA88wAAAAEAAhIMHAAAAAAAAAID/////////////////////BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMD//////////w8AAP4gAAAAAAAAAPz/AAAAAAAAGAAAAAAAAPz///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8f';
export const SKIN_VERTS = 14517;

export function torsoMask(b64: string = TORSO, n = SKIN_VERTS) {
  const s = atob(b64), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}
// the lines: just inside the lowest / highest points of the patch on this body (metres above the floor). Low by 0.5 %, not 2 %: on
// four full bodies the bottom row holds under 2 % of the points, and the line jumped to the next row, 4 cm up
export function bandOf(top: ArrayLike<number>) {
  const y: number[] = [];
  for (let i = 1; i < top.length; i += 3) y.push(top[i]);
  y.sort((a, b) => a - b);
  return { lo: y[Math.max(1, Math.floor(y.length * 0.005))], hi: y[Math.floor(y.length * 0.98)] };
}

type Band = { lo: number; hi: number };
const vertex = (sh: WebGLProgramParametersWithUniforms, decl: string, set: string) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying float bandY;\n${decl}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tbandY = position.y;\n${set}`);
};
// the fitting room (30 Dec 2026 reviews: "a flat navy block, a ruler-straight edge"): a lighter navy, so her shape shows, in a fine rib, a folded and
// sewn upper edge, and the edge's soft shadow on the skin above it
const KNIT = `
	float down = band[1] - bandY, ribAt = atan(bandP.x, bandP.z) * 0.15 / 0.0026, ribW = fwidth(ribAt);
	float rib = mix(0.5 + 0.5 * cos(6.2832 * ribAt), 0.5, smoothstep(0.25, 0.6, ribW));
	vec3 knitted = fabric * 1.75 * (0.8 + 0.4 * rib);
	knitted *= 1.0 - 0.45 * (1.0 - smoothstep(0.0004, 0.0004 + bandW, abs(down - 0.018)));   // the fold is sewn 1.8 cm down
	knitted *= mix(1.35, 1.0, smoothstep(0.0, 0.0025, down));   // the rolled edge takes the light
	diffuseColor.rgb *= 1.0 - vec3(0.34, 0.42, 0.45) * exp(min(0.0, down) / 0.005) * step(down, 0.0) * smoothstep(0.4, 0.6, vTorso);
`;
// the skin, coloured as the fabric inside the band
export function paintBand(mat: MeshStandardMaterial, geo: BufferGeometry, torso: import('three').BufferAttribute, band: Band, fabric: import('three').Color, knit = false) {
  geo.setAttribute('torso', torso);
  mat.onBeforeCompile = sh => {
    sh.uniforms.band = { value: [band.lo, band.hi] }; sh.uniforms.fabric = { value: fabric };
    vertex(sh, 'attribute float torso;\nvarying float vTorso;', '\tvTorso = torso;');
    if (knit) sh.vertexShader = sh.vertexShader.replace('varying float bandY;', 'varying float bandY;\nvarying vec3 bandP;').replace('bandY = position.y;', 'bandY = position.y; bandP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float bandY;\nvarying float vTorso;\nuniform float band[2];\nuniform vec3 fabric;')
      .replace('#include <color_fragment>', `#include <color_fragment>
\tfloat bandW = max(fwidth(bandY), 1e-5), torsoW = max(fwidth(vTorso), 1e-5);
\tfloat inBand = clamp((bandY - band[0]) / bandW + 0.5, 0.0, 1.0) * clamp((band[1] - bandY) / bandW + 0.5, 0.0, 1.0) * clamp((vTorso - 0.5) / torsoW + 0.5, 0.0, 1.0);
${knit ? KNIT : ''}\tdiffuseColor.rgb = mix(diffuseColor.rgb, ${knit ? 'knitted' : 'fabric'}, inBand);`);
    if (knit) sh.fragmentShader = sh.fragmentShader.replace('varying float bandY;', 'varying float bandY;\nvarying vec3 bandP;');
  };
  mat.userData.band = true; mat.customProgramCacheKey = () => knit ? 'fitah-band-knit' : 'fitah-band-skin';
}
// The skin inside the band shaped like a knit top (25 Dec 2026): fabric does not follow every detail of the chest, it evens
// it out and spans the hollows between the high points. Picture only, on a copy; it fades out at the top edge and above the
// waistband, so the bare skin and the pants keep their places. P = the skin's positions (metres), from = where the fabric starts (its
// low line or the waistband, whichever is higher). Returns new positions and normals.
export function drapeTop(P: Float32Array, idx: ArrayLike<number>, N0: Float32Array, torso: ArrayLike<number>, band: Band, from: number) {
  const n = P.length / 3, id = new Int32Array(n), at = new Map<string, number>(), first: number[] = [];
  for (let i = 0; i < n; i++) {   // the skin is split along its texture seams: the split points move as one
    const k = `${Math.round(P[i * 3] * 2e4)} ${Math.round(P[i * 3 + 1] * 2e4)} ${Math.round(P[i * 3 + 2] * 2e4)}`;
    let j = at.get(k); if (j === undefined) { j = first.length; at.set(k, j); first.push(i); } id[i] = j;
  }
  const m = first.length, X = new Float32Array(m * 3), w = new Float32Array(m), ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
  for (let j = 0; j < m; j++) {
    const i = first[j], y = P[i * 3 + 1]; X.set(P.subarray(i * 3, i * 3 + 3), j * 3);
    w[j] = torso[i] * ease((band.hi - y) / 0.025) * ease((y - from) / 0.03);
  }
  const E: number[] = [];
  for (let f = 0; f < idx.length; f += 3) for (let e = 0; e < 3; e++) { const a = id[idx[f + e]], b = id[idx[f + (e + 1) % 3]]; if (a !== b && (w[a] || w[b])) E.push(a, b); }
  // evens out small detail without shrinking her: each step in is followed by a slightly larger step out (Taubin 1995)
  const even = (times: number) => {
    const S = new Float32Array(m * 3), c = new Float32Array(m);
    for (let step = 0; step < times * 2; step++) {
      const by = step % 2 ? -0.62 : 0.6; S.fill(0); c.fill(0);
      for (let e = 0; e < E.length; e += 2) { const a = E[e], b = E[e + 1]; for (let q = 0; q < 3; q++) { S[a * 3 + q] += X[b * 3 + q]; S[b * 3 + q] += X[a * 3 + q]; } c[a]++; c[b]++; }
      for (let j = 0; j < m; j++) if (w[j] && c[j]) for (let q = 0; q < 3; q++) X[j * 3 + q] += by * w[j] * (S[j * 3 + q] / c[j] - X[j * 3 + q]);
    }
  };
  even(EVEN);
  // spans the hollows: every centimetre of height, points inside the outline's straight spans go most of the way out to them
  const rows = new Map<number, number[]>();
  for (let j = 0; j < m; j++) if (w[j]) { const k = Math.round(X[j * 3 + 1] * 100); for (const r of [k - 1, k, k + 1]) { if (!rows.has(r)) rows.set(r, []); rows.get(r)!.push(j); } }
  const out = new Float32Array(m);   // how far each point goes along its ray from the row's middle (a factor)
  for (const [k, js] of rows) {
    const H = hull(js.map(j => [X[j * 3], X[j * 3 + 2]])); if (H.length < 3) continue;
    let cx = 0, cz = 0; for (const h of H) { cx += h[0] / H.length; cz += h[1] / H.length; }
    for (const j of js) {
      if (Math.round(X[j * 3 + 1] * 100) !== k) continue;
      const dx = X[j * 3] - cx, dz = X[j * 3 + 2] - cz; let t = Infinity;
      for (let a = 0; a < H.length; a++) {
        const p = H[a], q = H[(a + 1) % H.length], ex = q[0] - p[0], ez = q[1] - p[1], d = dx * ez - dz * ex;
        if (Math.abs(d) < 1e-12) continue;
        const s = ((p[0] - cx) * ez - (p[1] - cz) * ex) / d, u = ((p[0] - cx) * dz - (p[1] - cz) * dx) / d;
        if (s > 0 && u >= -1e-6 && u <= 1 + 1e-6) t = Math.min(t, s);
      }
      if (t > 1 && t < 2) out[j] = t - 1;
      if (out[j]) { X[j * 3] += dx * out[j] * SPAN * w[j]; X[j * 3 + 2] += dz * out[j] * SPAN * w[j]; }
    }
  }
  even(3);
  const A = new Float32Array(m * 3);
  for (let f = 0; f < idx.length; f += 3) {
    const a = id[idx[f]] * 3, b = id[idx[f + 1]] * 3, c = id[idx[f + 2]] * 3;
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { A[v] += nx; A[v + 1] += ny; A[v + 2] += nz; }
  }
  const pos = new Float32Array(P), nor = new Float32Array(N0);
  for (let i = 0; i < n; i++) if (w[id[i]]) {
    const j = id[i] * 3, l = Math.hypot(A[j], A[j + 1], A[j + 2]) || 1;
    for (let q = 0; q < 3; q++) { pos[i * 3 + q] = X[j + q]; nor[i * 3 + q] = A[j + q] / l; }
  }
  return { pos, nor };
}
/** The leggings' lower edge made level on each leg (one corner hung 1 cm lower: a spike at the ankle). Changes P (metres); returns the edge's height. */
export function levelAnkles(P: Float32Array): number {
  let edge = Infinity;
  for (const side of [-1, 1]) {
    const ys: number[] = []; for (let i = 0; i < P.length; i += 3) if (P[i] * side > 0) ys.push(P[i + 1]);
    if (ys.length < 50) continue;
    ys.sort((a, b) => a - b); const at = ys[Math.floor(ys.length * 0.008) + 1];   // the ring at the edge is about 3 % of a leg's points
    for (let i = 0; i < P.length; i += 3) if (P[i] * side > 0 && P[i + 1] < at + 0.006) P[i + 1] = at;
    edge = Math.min(edge, at);
  }
  return edge;
}
/** Leggings in the fitting room (30 Dec 2026 reviews: "a near-black flat shape"): the lighter navy of her top, a sewn ankle hem, stretch creases at the
 *  knee and ankle, and jersey's soft light along the outline. Light and colour only.
 *  walking: each point's place on the standing leg is its attribute 'legRest', and what hangs below the edge there is not drawn (levelAnkles moves points; a walk's points are its own). */
export function jerseyLegs(mat: MeshStandardMaterial, edge: number, knee: number, walking = false) {
  mat.color.multiplyScalar(1.6);
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${walking ? '\nattribute vec3 legRest;' : ''}\nvarying vec3 vLeg;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvLeg = ${walking ? 'legRest' : 'position'};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLeg;
float crease(vec3 p) {
	float k = exp(-pow((p.y - ${knee.toFixed(4)}) / 0.045, 2.0)) + 0.8 * exp(-pow((p.y - ${(edge + 0.035).toFixed(4)}) / 0.03, 2.0));
	float side = p.x < 0.0 ? -1.0 : 1.0;
	return k * ${walking ? '0.0006' : '0.0011'} * (sin(p.y * 330.0 + p.x * side * 55.0 + 3.0 * sin(p.z * 26.0)) + 0.6 * sin(p.y * 205.0 - p.x * side * 80.0 + 2.0 * sin(p.z * 41.0 + 1.0)));
}`).replace('#include <color_fragment>', `#include <color_fragment>${walking ? `
	if (vLeg.y < ${edge.toFixed(4)}) discard;` : ''}
	float legW = max(fwidth(vLeg.y), 1e-5);
	diffuseColor.rgb *= 1.0 - 0.4 * (1.0 - smoothstep(0.0005, 0.0005 + legW, abs(vLeg.y - ${(edge + 0.018).toFixed(4)})));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{ float e = 0.002, h = crease(vLeg); vec3 lean = vec3(crease(vLeg + vec3(e, 0, 0)), crease(vLeg + vec3(0, e, 0)), crease(vLeg + vec3(0, 0, e))) - h; normal = normalize(normal - mat3(viewMatrix) * (lean / e)); }`)
      .replace('#include <opaque_fragment>', '\toutgoingLight += diffuseColor.rgb * 0.7 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);\n\t#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `fitah-legs ${edge.toFixed(4)} ${knee.toFixed(4)} ${walking}`;
}
// her feet inside her shoes: the skin below the sock's top edge goes 1 cm in (heels and ankles stood up to 8 mm out of the shoe). Changes pos.
export function tuckFeet(pos: Float32Array, nor: Float32Array, shoeTop: number) {
  for (let i = 0; i < pos.length; i += 3) {
    const t = Math.min(1, Math.max(0, (shoeTop - pos[i + 1]) / 0.02)); if (!t) continue;
    for (let q = 0; q < 3; q++) pos[i + q] -= nor[i + q] * 0.01 * t;
  }
}
const EVEN = 25, SPAN = 0.85;
function hull(p: number[][]) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: number[][]) => {
    const h: number[][] = [];
    for (const c of q) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (c[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (c[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(c); }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}
