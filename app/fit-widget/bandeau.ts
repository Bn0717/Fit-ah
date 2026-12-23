// The women's basic top on the pants pages. Its mesh is one fixed patch of the body, so on a full bust its edges followed
// the skin's triangles and hung in points (23 Dec 2026). Here the skin is coloured as the same fabric between two level
// lines, and the mesh is cut at those lines: straight edges on every body. No body or garment is changed.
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
// the skin, coloured as the fabric inside the band
export function paintBand(mat: MeshStandardMaterial, geo: BufferGeometry, torso: import('three').BufferAttribute, band: Band, fabric: import('three').Color) {
  geo.setAttribute('torso', torso);
  mat.onBeforeCompile = sh => {
    sh.uniforms.band = { value: [band.lo, band.hi] }; sh.uniforms.fabric = { value: fabric };
    vertex(sh, 'attribute float torso;\nvarying float vTorso;', '\tvTorso = torso;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float bandY;\nvarying float vTorso;\nuniform float band[2];\nuniform vec3 fabric;')
      .replace('#include <color_fragment>', `#include <color_fragment>
\tfloat bandW = max(fwidth(bandY), 1e-5), torsoW = max(fwidth(vTorso), 1e-5);
\tfloat inBand = clamp((bandY - band[0]) / bandW + 0.5, 0.0, 1.0) * clamp((band[1] - bandY) / bandW + 0.5, 0.0, 1.0) * clamp((vTorso - 0.5) / torsoW + 0.5, 0.0, 1.0);
\tdiffuseColor.rgb = mix(diffuseColor.rgb, fabric, inBand);`);
  };
  mat.customProgramCacheKey = () => 'fitah-band-skin';
}
// the top's own mesh, cut at the same lines
export function cutToBand(mat: MeshStandardMaterial, band: Band) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.band = { value: [band.lo, band.hi] };
    vertex(sh, '', '');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float bandY;\nuniform float band[2];')
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tif (bandY < band[0] || bandY > band[1]) discard;');
  };
  mat.customProgramCacheKey = () => 'fitah-band-top';
}
