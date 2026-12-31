// app/fit-widget/lookMesh.ts
// The look packs (look.ts) as three.js meshes: hair, brows / lashes / eyes, and the hair-coloured scalp under the hair.
// Shared by the shop widget and the fitting room (app/fit-lab/look3d.ts), so a hairstyle looks the same on both.
import { hairAttributes, hairMaterial, hairShade, readPart, scalpColour, type PackPart } from './look';

export type LookPack = { base: { parts: PackPart[] }; bin: ArrayBuffer; dir: string; scalp: number[]; scalpColor: number[] | null };
type Tex = import('three').Texture;
type Mat = import('three').MeshStandardMaterial | import('three').MeshLambertMaterial;

// one look pack placed on a body by its head frame (shared textures; hair cards cut out by their alpha)
// hair: the hair shading (look.ts hairMaterial) on the body's scalp; null = brows / lashes / eyes
export function packMeshes(THREE: typeof import('three'), id: string, pk: LookPack, tex: Map<string, Tex | null>, applyTex: (m: Mat, t: Tex) => void, fr: { o: number[]; s: number[] }, push: ((P: Float32Array) => void) | null,
  hair: { bodyP: Float32Array; toneT: number; colour: readonly number[] | null } | null = null) {
  const g = new THREE.Group(); let bo = 0;
  for (const p of pk.base.parts) {
    const r = readPart(pk.bin, bo, p, fr); bo = r.next; push?.(r.P);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(r.P, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(r.idx, 1)); geo.computeVertexNormals();
    // brows / lashes: matte (no specular) and a plain alpha cut-out; eyes: their own colour / gloss. Round 4:
    // alpha-to-coverage was the cause of the white dotted lines along hairlines, the nape and curl outlines (checked by
    // switching only it off in the browser: the lines went), so the hair's soft edge is its own blended pass instead
    const t = tex.get(p.texture) ?? null;
    if (hair && t) {
      // round 6: shaded hair (roots, sheen) drawn twice: the solid cut-out, then its soft edge blended over it
      const a = hairAttributes(r.P, hair.bodyP, pk.scalp, fr.o);
      geo.setAttribute('hairDist', new THREE.BufferAttribute(a.dist, 1)); geo.setAttribute('hairFlow', new THREE.BufferAttribute(a.flow, 3));
      geo.setAttribute('hairVol', new THREE.BufferAttribute(a.vol, 3));
      const sh = hairShade(id, pk.scalpColor, hair.toneT, p.alphaTest ?? 0.45, hair.colour);
      if (t.userData.flat) console.warn(`hair ${id}: a one-colour picture (its cut-out needs the picture)`);
      const edge = new THREE.Mesh(geo, hairMaterial(THREE, t, sh, true)); edge.renderOrder = 1;
      const body = new THREE.Mesh(geo, hairMaterial(THREE, t, sh, false));
      body.userData.cut = edge.userData.cut = p.alphaTest ?? 0.45;   // for a new colour in place (tintHair)
      g.add(body, edge);
      continue;
    }
    const mat = p.opaque ? new THREE.MeshStandardMaterial({ roughness: p.roughness ?? 0.4, metalness: 0 })
      : new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: p.alphaTest ?? 0.45, transparent: !!p.transparent, opacity: p.opacity ?? 1, depthWrite: !p.transparent });
    if (p.color) mat.color.setRGB(p.color[0], p.color[1], p.color[2]);
    if (t) applyTex(mat, t);
    const real = !!t && !t.userData.flat;   // the shaders below read the picture itself
    if (p.name === 'eyelashes' && real) {
      // round 6: thinner, softer lashes: the texture's alpha only (its colour is black), the colour set by the skin tone
      // 27 Dec: blended instead of cut out (close up the cut-out was black spikes, like false lashes)
      mat.alphaTest = 0.02; mat.transparent = true; mat.depthWrite = false; mat.opacity = 1;
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'float lashA = texture2D( map, vMapUv ).a; diffuseColor.a *= 0.6 * lashA * lashA;'); };
      mat.customProgramCacheKey = () => 'fitah-lash2';
    }
    if (p.name === 'eyes' && real && mat instanceof THREE.MeshStandardMaterial) {
      // round 6: brighter whites (a glow from their own texture was tried: it lit the brown irises red)
      // and the texture's red-brown irises (they read as red on a phone) turned to a warm brown
      mat.color.setRGB(0.88, 0.85, 0.81);
      // alive (the fitting room's woman, 30 Dec 2026 reviews: "dull eyes, blank stare"): lighter irises and the window's small glint
      const alive = mat.userData.alive = { value: 0 };
      mat.onBeforeCompile = sh => {
        sh.uniforms.alive = alive;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float alive;').replace('#include <opaque_fragment>', `
	vec3 eH = normalize( vec3( -0.16, 0.2, 1.0 ) );
	float hers = min( 1.0, alive * 4.0 );   // on for every woman's eye, off for his
	outgoingLight = ( outgoingLight - 0.7 * hers * reflectedLight.directSpecular ) * ( 1.0 - 0.14 * hers * smoothstep( 0.12, 0.35, eL ) ) * ( 1.0 - 0.28 * hers * smoothstep( 0.05, 0.5, normal.y ) );   // the upper lid and lashes shade the eye
	outgoingLight += alive * ( 0.6 * smoothstep( 0.9968, 0.9994, dot( normal, eH ) ) ) * mix( 1.0, 0.25, smoothstep( 0.12, 0.35, eL ) );   // faint on the white
	#include <opaque_fragment>`).replace('#include <map_fragment>', `
	vec4 eTex = texture2D( map, vMapUv );
	float eM = max( eTex.r, max( eTex.g, eTex.b ) ), eL = dot( eTex.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float eS = ( eM - min( eTex.r, min( eTex.g, eTex.b ) ) ) / max( eM, 1e-3 );   // saturation: the whites have little
	float iris = smoothstep( 0.25, 0.6, eS );
	eTex.rgb = mix( eTex.rgb, eL * vec3( 1.5, 1.0, 0.6 ) * ( 1.0 + 1.6 * alive ), iris );
	diffuseColor *= eTex;`);
      };
      mat.customProgramCacheKey = () => 'fitah-eyes2';
    }
    const m = new THREE.Mesh(geo, mat); m.name = p.name; g.add(m);
  }
  return g;
}
// a hair-coloured scalp under the hair cards (the pack lists the body's head vertices it covers), 1.5 mm out from
// the skin, so light skin does not show through the gaps between cards or along a jagged hairline
export function scalpShell(THREE: typeof import('three'), id: string, pk: LookPack, c: { bodyP: Float32Array; bodyIdx: ArrayLike<number> }, fr: { o: number[] }, toneT: number, colour: readonly number[] | null) {
  const on = new Set(pk.scalp), tri: number[] = [];
  for (let f = 0; f < c.bodyIdx.length; f += 3) {
    const a = c.bodyIdx[f], b = c.bodyIdx[f + 1], d = c.bodyIdx[f + 2];
    if (on.has(a) && on.has(b) && on.has(d)) tri.push(a, b, d);
  }
  const P = new Float32Array(pk.scalp.length * 3), map = new Map<number, number>();
  pk.scalp.forEach((v, k) => {
    map.set(v, k); const x = c.bodyP[v * 3] - fr.o[0], y = c.bodyP[v * 3 + 1] - fr.o[1], z = c.bodyP[v * 3 + 2] - fr.o[2], l = Math.hypot(x, y, z) || 1;
    P[k * 3] = c.bodyP[v * 3] + (x / l) * 0.0015; P[k * 3 + 1] = c.bodyP[v * 3 + 1] + (y / l) * 0.0015; P[k * 3 + 2] = c.bodyP[v * 3 + 2] + (z / l) * 0.0015;
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setIndex(tri.map(v => map.get(v)!)); geo.computeVertexNormals();
  // the hair's own colour at the roots (round 6: a black pack's scalp follows its re-coloured dark brown)
  const col = scalpColour(hairShade(id, pk.scalpColor, toneT, 0, colour), !!colour);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color(col[0], col[1], col[2]), roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
  m.userData.scalp = true; return m;
}

/** The shell's edge fades out over the last points before its border (women: behind the ear it ended in the skin's own triangles, like cut card). */
export function fadeShell(THREE: typeof import('three'), shell: import('three').Mesh) {
  const g = shell.geometry, P = g.getAttribute('position'), idx = g.index!.array, n = P.count, at = new Map<string, number>(), same = new Int32Array(n), edges = new Map<string, number>();
  for (let i = 0; i < n; i++) { const k = `${P.getX(i).toFixed(4)} ${P.getY(i).toFixed(4)} ${P.getZ(i).toFixed(4)}`; let j = at.get(k); if (j === undefined) at.set(k, j = i); same[i] = j; }   // split points (texture seams) are one
  const each = (f: (a: number, b: number) => void) => { for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) f(same[idx[t + e]], same[idx[t + (e + 1) % 3]]); };
  each((a, b) => { const k = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(k, (edges.get(k) ?? 0) + 1); });
  const d = new Float32Array(n).fill(9); for (const [k, c] of edges) if (c === 1) for (const v of k.split(' ')) d[+v] = 0;
  for (let r = 0; r < 3; r++) { const was = d.slice(); each((a, b) => { d[a] = Math.min(d[a], was[b] + 1); d[b] = Math.min(d[b], was[a] + 1); }); }
  const c = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) c[i * 4 + 3] = [0, 0.45, 0.85, 1][Math.min(3, d[same[i]])];
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  const m = shell.material as import('three').MeshStandardMaterial; m.vertexColors = true; m.transparent = true; m.depthWrite = false; m.needsUpdate = true;
  return shell;
}

/** How close each point of a hair piece is to where the piece is cut off (1 = at the cut, 0 = `wide` metres and more inside; the cuts `where` picks):
 *  the pieces stop while the hair painted on them is still solid, so at her temples they ended like cut card. */
export function thinEdge(P: ArrayLike<number>, idx: ArrayLike<number>, wide: number, where: (x: number, y: number, z: number) => boolean): Float32Array {
  const n = P.length / 3, at = new Map<string, number>(), same = new Int32Array(n), edges = new Map<string, number>(), next = new Map<number, Set<number>>();
  for (let i = 0; i < n; i++) { const k = `${P[i * 3].toFixed(4)} ${P[i * 3 + 1].toFixed(4)} ${P[i * 3 + 2].toFixed(4)}`; let j = at.get(k); if (j === undefined) at.set(k, j = i); same[i] = j; }
  const join = (a: number, b: number) => { let q = next.get(a); if (!q) next.set(a, q = new Set()); q.add(b); };
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]], k = a < b ? `${a} ${b}` : `${b} ${a}`; edges.set(k, (edges.get(k) ?? 0) + 1); join(a, b); join(b, a); }
  // the way along the piece, not through the air: another piece's cut does not count
  const d = new Float32Array(n).fill(Infinity); let now: number[] = [];
  for (const [k, c] of edges) if (c === 1) for (const v of k.split(' ').map(Number)) if (d[v] && where(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) { d[v] = 0; now.push(v); }
  while (now.length) {
    const then = new Set<number>();
    for (const a of now) for (const b of next.get(a)!) { const l = d[a] + Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (l < d[b] && l < wide) { d[b] = l; then.add(b); } }
    now = [...then];
  }
  return Float32Array.from(same, v => Math.max(0, 1 - d[v] / wide));
}
