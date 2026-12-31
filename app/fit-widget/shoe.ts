import type { MeshStandardMaterial } from 'three';
// Her shoes in the fitting room (31 Dec 2026 reviews: "plain clogs"): their own picture is blotched and its pattern runs, so the same
// shoes are painted as plain white leather trainers: rubber sole, sewn toe, tongue and laces. No point moves; the socks stay.

/** For each point: how far along its shoe (0 heel, 1 toe), how far from the shoe's middle line (metres, + = outside), how high over its sole. */
export function shoeAt(P: ArrayLike<number>): Float32Array {
  const n = P.length / 3, out = new Float32Array(P.length), BINS = 12;
  for (const side of [-1, 1]) {
    let z0 = Infinity, z1 = -Infinity, y0 = Infinity; const mine: number[] = [];
    for (let i = 0; i < n; i++) if (P[i * 3] * side > 0) { mine.push(i); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); y0 = Math.min(y0, P[i * 3 + 1]); }
    if (mine.length < 3) continue;
    const bin = (i: number) => Math.min(BINS - 1, Math.floor(((P[i * 3 + 2] - z0) / (z1 - z0)) * BINS)), low = new Float32Array(BINS).fill(Infinity), x0 = new Float32Array(BINS).fill(Infinity), x1 = new Float32Array(BINS).fill(-Infinity);
    for (const i of mine) if (P[i * 3 + 1] < y0 + 0.07) { const b = bin(i), x = P[i * 3] * side; low[b] = Math.min(low[b], P[i * 3 + 1]); x0[b] = Math.min(x0[b], x); x1[b] = Math.max(x1[b], x); }
    const mid = x0.map((v, b) => (v + x1[b]) / 2);
    const even = (a: Float32Array) => a.map((v, b) => { let t = 0, c = 0; for (let k = Math.max(0, b - 1); k <= Math.min(BINS - 1, b + 1); k++) if (Number.isFinite(a[k])) { t += a[k]; c++; } return c ? t / c : v; });
    const L = even(low), M = even(even(mid)), at = (a: Float32Array, u: number) => { const g = Math.min(BINS - 1, Math.max(0, u * BINS - 0.5)), b = Math.min(BINS - 2, Math.floor(g)); return a[b] + (a[b + 1] - a[b]) * (g - b); };
    for (const i of mine) { const u = (P[i * 3 + 2] - z0) / (z1 - z0); out[i * 3] = u; out[i * 3 + 1] = P[i * 3] * side - at(M, u); out[i * 3 + 2] = P[i * 3 + 1] - at(L, u); }
  }
  return out;
}
/** The same for one walking shoe. The walk's file has the shoes in the middle of a stride (a lifted heel, a bent toe), so nothing can be measured
 *  there: it is taken from the standing shoes, which have the same points in the same order. null = other shoes. */
export function walkShoeAt(P: ArrayLike<number>, uv: ArrayLike<number>, standP: ArrayLike<number>, standUv: ArrayLike<number>): Float32Array | null {
  const n = P.length / 3; let x = 0; for (let i = 0; i < n; i++) x += P[i * 3];
  const all = shoeAt(standP), out = new Float32Array(n * 3); let k = 0;
  for (let i = 0; i < standP.length / 3; i++) if (standP[i * 3] * x > 0) {
    if (k >= n || Math.abs(standUv[i * 2] - uv[k * 2]) > 1e-4 || Math.abs(standUv[i * 2 + 1] - uv[k * 2 + 1]) > 1e-4) return null;
    out.set(all.subarray(i * 3, i * 3 + 3), k++ * 3);
  }
  return k === n ? out : null;
}
/** Paints them. mat has the shoes' own picture: of it only the dark parts above the sole stay, as a light shade (socks, lining). */
export function trainers(mat: MeshStandardMaterial) {
  mat.roughness = 0.5; mat.transparent = false; mat.depthWrite = true;   // solid: as see-through things the floor was painted over them and their inside showed
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 shoe;\nvarying vec3 vShoe;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvShoe = shoe;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vShoe;
float shLace(vec3 s) {   // six laces across the instep, each a rounded band
	float in1 = smoothstep(0.40, 0.42, s.x) * (1.0 - smoothstep(0.72, 0.74, s.x)) * (1.0 - smoothstep(0.019, 0.021, abs(s.y))) * step(0.03, s.z);
	float p = abs(fract((s.x - 0.40) / 0.054) - 0.5);
	return in1 * (1.0 - smoothstep(0.16, 0.30, p));
}
float shHigh(vec3 s) {   // what stands out: laces, the edge of the sole, the toe's sewn-on piece
	return 0.0022 * shLace(s) + 0.0016 * (1.0 - smoothstep(0.020, 0.0225, s.z)) + 0.0007 * smoothstep(0.775, 0.785, s.x - 60.0 * s.y * s.y);
}`).replace('#include <color_fragment>', `#include <color_fragment>
	float shSock = (1.0 - smoothstep(0.16, 0.24, dot(diffuseColor.rgb, vec3(0.3333)))) * smoothstep(0.045, 0.055, vShoe.z), shW = max(length(fwidth(vShoe.yz)), 1e-5), shU = max(fwidth(vShoe.x), 1e-5);
	vec3 shC = vec3(0.80, 0.79, 0.765);
	float shTongue = smoothstep(0.40, 0.41, vShoe.x) * (1.0 - smoothstep(0.745, 0.755, vShoe.x)) * (1.0 - smoothstep(0.0155, 0.0165, abs(vShoe.y))) * step(0.03, vShoe.z);
	shC *= 1.0 - 0.34 * shTongue * (1.0 - shLace(vShoe));   // the gap between the laces is in shade
	shC = mix(shC, vec3(0.86, 0.85, 0.83), shLace(vShoe));
	float shCap = vShoe.x - 60.0 * vShoe.y * vShoe.y;
	shC *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.004 + shU, abs(shCap - 0.78))) * step(0.024, vShoe.z);   // the toe's seam
	shC *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.004 + shU, abs(vShoe.x - 0.20 - 0.9 * vShoe.z))) * step(0.024, vShoe.z) * step(vShoe.x, 0.4);   // the heel piece's seam
	float shSole = 1.0 - smoothstep(0.0205, 0.0205 + shW, vShoe.z);
	shC = mix(shC, vec3(0.74, 0.72, 0.68), shSole);
	shC *= 1.0 - 0.45 * (1.0 - smoothstep(0.0006, 0.0006 + shW, abs(vShoe.z - 0.0212)));   // where the leather meets the rubber
	shC *= 1.0 - 0.22 * (1.0 - smoothstep(0.0005, 0.0005 + shW, abs(vShoe.z - 0.0145)));
	shC *= mix(0.35, 1.0, smoothstep(0.0, 0.004, vShoe.z));
	diffuseColor.rgb = shC * (1.0 - 0.22 * shSock);   // the picture's dark streaks are only the rib of a white sock and the shade in the opening`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{ // the raised parts catch the light (bump from the picture's own slope on the screen)
		float h = shHigh(vShoe); vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
		normal = normalize(abs(det) * normal - 0.8 * sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`);
  };
  mat.customProgramCacheKey = () => 'fitah-trainers';
}
