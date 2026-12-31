'use client';
// The 3D picture of one garment on one simulated body, as light files (scripts/fitlab/split_bodies.mjs): used by the shop
// widget (page.tsx) and by the fitting room for women's pants. One WebGL renderer for every view on the page.
import { useCallback, useEffect, useRef, useState } from 'react';
import { FABRIC, FIT_COLLISION_CM, FIT_CONTACT_CM, FIT_LEGEND, layerShirtOverPants, pushOutside, pushOutsideLegs } from '../fit-lab/engine';
import { heatLook, heatOf, walkHeat } from './heat';
import { ROOM, roomLight } from './light';
import { crashedBefore, lastCrash, note, reloadLighter } from './crashGuard';
import { beltGroup, type BeltLoop } from './beltMesh';
import { drawRound, roundFresh } from './round';
import { evenOut, floorShade, hairShadow, skyShade, spareCloth, softTurn, underHem } from './shade';
import { hemDistance, seamDistance, turnBack, type Seams, pressSeams } from './stitch';
import { shoeAt, trainers } from './shoe';
import { leanIn, stanceOf } from './stance';
import { fullFace, fullness, calmFace } from './face';
import { easeOver, evenCloth, keepSleeves, overSeat, uncoveredSkin } from './outfit';
import { SKIN_VERTS, bandOf, drapeTop, jerseyLegs, levelAnkles, paintBand, torsoMask, tuckFeet } from './bandeau';
import { browColour, easeArms, settleHands, HAIR_COLOURS, hairShade, nearHair, paintHairline, headFrame, headTurn, turnHead, type HeadTurn, lashColour, pushHairOut, relaxHands, scalpColour, setHairShade, type LookIndex } from './look';
import { packMeshes, scalpShell, type LookPack } from './lookMesh';

export const ROOT = '/models/fitlab/widget';
type Part = { mesh: string; material: string; verts: number; indices: number; index32: boolean; texture: string | null; color: number[] | null };
type Base = { parts: Part[]; keys: string[]; textures: string[] };
type Loaded = { base: Base; bin: ArrayBuffer; dir: string };

async function gunzip(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const r = await fetch(url, { signal }); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  let buf = await r.arrayBuffer(); const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}
const cache = new Map<string, Promise<unknown>>();
const once = <T,>(k: string, f: () => Promise<T>) => { if (!cache.has(k)) { const p = f(); cache.set(k, p); p.catch(() => { if (cache.get(k) === p) cache.delete(k); }); } return cache.get(k) as Promise<T>; };   // a failed download is asked again
const loadBase = (dir: string) => once(`base ${dir}`, async (): Promise<Loaded> =>
  // the list and the mesh at the same time (they waited on each other: one more round trip per size)
  { const [base, bin] = await Promise.all([fetch(`${dir}/base.json`).then(r => r.json()), gunzip(`${dir}/base.bin.gz`)]); return { base, bin, dir }; });
// one body / size file, downloaded once for every view that wants it; a download no view wants any more (the shopper
// moved on to another body before it arrived) is stopped and forgotten, so it does not hold up the one she wants now
const bodyFiles = new Map<string, { p: Promise<ArrayBuffer>; ac: AbortController; users: number; done: boolean }>();
function wantBody(dir: string, key: string) {
  const url = `${dir}/${key}.bin.gz`; let e = bodyFiles.get(url);
  if (!e) {
    const ac = new AbortController(), n: { p: Promise<ArrayBuffer>; ac: AbortController; users: number; done: boolean } = { p: null!, ac, users: 0, done: false };
    n.p = gunzip(url, ac.signal).then(b => { n.done = true; return b; }, err => { bodyFiles.delete(url); throw err; });
    n.p.catch(() => {}); bodyFiles.set(url, e = n);
  }
  const it = e; it.users++; let dropped = false;
  return { p: it.p, drop: () => {
    if (dropped) return; dropped = true;
    // a moment later, so a view that is only re-made (React's dev double effect) keeps the download
    if (--it.users <= 0) setTimeout(() => {
      if (it.users > 0 || bodyFiles.get(url) !== it) return;
      if (!it.done) { it.ac.abort(); bodyFiles.delete(url); return; }
      // a finished file no view uses is kept for going back to it, but only the newest 24 of those (it grew without
      // limit: ~45 MB after a long session of slider moves, 21 Dec 2026 audit); a re-visit comes from the browser cache
      bodyFiles.delete(url); bodyFiles.set(url, it);   // newest last
      let idle = 0; for (const v of bodyFiles.values()) if (v.users <= 0 && v.done) idle++;
      for (const [k, v] of bodyFiles) { if (idle <= 24) break; if (v.users <= 0 && v.done) { bodyFiles.delete(k); idle--; } }
    }, 0);
  } };
}
// a texture is downloaded + decoded once per page and shared by every view (switching size / body reuses it);
// one that fails to load is drawn without a texture (null)
type Tex = import('three').Texture;
// The same picture is kept once on the GPU, whatever its address: every size / belt folder ships its own copy of the
// product's textures (a women's tee session uploaded the same 768x1024 image ~10 times, ~4 MB of GPU each: phones
// ran out of memory and the tab was closed, 21 Dec 2026). Keyed by the file's bytes (FNV-1a + length: works on a phone
// over plain http, where crypto.subtle is missing; ~10-30 ms per MB on a phone); decoded off the main thread (createImageBitmap)
const bytesKey = (b: ArrayBuffer) => {
  const u = new Uint8Array(b); let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 0x01000193);
  return `${u.length}:${(h >>> 0).toString(16)}`;
};
// Safari before 17 ignores createImageBitmap's options (premultiplied alpha: dark fringes on the hair cards); three.js's
// own loaders avoid it there too: those decode through an <img>
const OLD_SAFARI = (() => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent, m = /Version\/(\d+)[\d.]* (Mobile\/\S+ )?Safari/.exec(ua), ios = /(?:iPhone|iPad|CPU) OS (\d+)_/.exec(ua);
  return (!!m && +m[1] < 17) || (!!ios && +ios[1] < 17);   // iOS: every browser is Safari's engine (Chrome / in-app have no Version/)
})();
async function decodeImage(b: ArrayBuffer): Promise<ImageBitmap | HTMLImageElement> {
  const blob = new Blob([b]);
  if (!OLD_SAFARI && typeof createImageBitmap === 'function') return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const u = URL.createObjectURL(blob), img = new Image();
  try { img.src = u; await img.decode(); return img; } finally { URL.revokeObjectURL(u); }
}
// one colour all over (the plain Uniqlo tees: a 768x1024 grey picture, ~4 MB of GPU each): [r, g, b] 0-1 sRGB, drawn
// as the material's colour instead (the picture is then never uploaded); null = a real picture. Read on a 256x256
// copy drawn with high-quality smoothing (every source pixel counts, so a small logo or a thin stripe still shows as a
// spread of colours)
function flatColour(im: ImageBitmap | HTMLImageElement): number[] | null {
  try {
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(im, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data, lo = [255, 255, 255], hi = [0, 0, 0], sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 250) return null;   // see-through parts (hair cards): a real picture
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], d[i + k]); hi[k] = Math.max(hi[k], d[i + k]); sum[k] += d[i + k]; }
    }
    c.width = c.height = 0;
    return hi.every((h, k) => h - lo[k] <= 6) ? sum.map(v => v / (d.length / 4) / 255) : null;
  } catch { return null; }
}
// a texture on a material: a one-colour picture becomes the material's colour
function applyTex(mat: import('three').MeshStandardMaterial | import('three').MeshLambertMaterial, t: Tex) {
  if (mat.userData.tex) return; mat.userData.tex = true;   // once (a flat colour must not be multiplied in twice)
  const f = t.userData.flat as number[] | null;
  if (f) { const c = mat.color.clone().setRGB(f[0], f[1], f[2], 'srgb'); mat.userData.flatMul = c; mat.color.multiply(c); } else mat.map = t;
}
// a failed download (a network blip, memory pressure) is not remembered: the next view asks again
const retryable = <T,>(k: string, f: () => Promise<T | null>) => {
  const p = once(k, async (): Promise<T | null> => {
    let v: T | null = null; try { v = await f(); } catch { v = null; }
    if (v === null && cache.get(k) === p) cache.delete(k);
    return v;
  });
  return p;
};
// a picture's bytes: may start before three.js has loaded (texFile, below)
const texFile = (url: string) => retryable<ArrayBuffer>(`texfile ${url}`, async () => { const r = await fetch(url); return r.ok ? r.arrayBuffer() : null; });
// an early start for a picture not yet made (once made, the texture is cached and its bytes are not needed again)
const prefetchTex = (url: string) => { if (!cache.has(`tex ${url}`)) { void texFile(url); return url; } return null; };
const loadTex = (THREE: typeof import('three'), url: string) => retryable<Tex>(`tex ${url}`, async () => {
  const k = `texfile ${url}`, f = texFile(url), b = await f;
  if (cache.get(k) === f) cache.delete(k);   // the bytes are not kept once read (only this download's entry)
  if (!b) return null;
  return retryable<Tex>(`texbytes ${bytesKey(b)}`, async () => {
    const im = await decodeImage(b), flat = flatColour(im);
    // a one-colour picture keeps only its colour: the decoded picture (~3 MB) is let go (iOS counts it too)
    if (flat && 'close' in im) im.close();
    const t = new THREE.Texture(flat ? null : im); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = !flat;
    t.userData.flat = flat; return t;
  });
});
// a picture shared by every size and belt folder is named '../../tex_0.jpg': one address, so it is downloaded once
const texUrl = (dir: string, name: string) => { let d = dir, n = name; while (n.startsWith('../')) { d = d.slice(0, d.lastIndexOf('/')); n = n.slice(3); } return `${d}/${n}`; };
// only the textures of the parts that are drawn and can come into the picture (want; default: all): e.g. the women's
// body never downloads its men's hair (hidden by the look) or, for a top framed chin to hips, its shoes
const loadTextures = async (THREE: typeof import('three'), L: { base: { parts: { texture: string | null }[] }; dir: string }, want: (i: number) => boolean = () => true) => {
  const names = [...new Set(L.base.parts.flatMap((p, i) => (p.texture && want(i) ? [p.texture] : [])))];
  return new Map(await Promise.all(names.map(async n => [n, await loadTex(THREE, texUrl(L.dir, n))] as const)));
};
// where a pair of pants has its belt loops in its own pictures (none listed = the belt is drawn without them)
const loadLoops = (garment: string) => once(`loops ${texUrl(garment, '../../')}`, async (): Promise<BeltLoop[]> => {
  try { const r = await fetch(`${texUrl(garment, '../../')}loops.json`); return r.ok ? await r.json() : []; } catch { return []; }
});
// women's look packs (./look.ts, blender/hair_pack.py): the list once, a hair / face pack only when it is shown
export const LOOK = `${ROOT}/look`;
const HELD = { bend: [-0.3, -0.15], inward: [0.5, 0.56] } as const;   // her elbows when the arms were held far out
const HANDS = typeof window === 'undefined' || new URLSearchParams(window.location.search).get('hands') !== '0';   // relaxed hands: on (?hands=0 = as simulated)
export const loadLookIndex = () => once('look index', async (): Promise<LookIndex> => {
  const r = await fetch(`${LOOK}/index.json`); if (!r.ok) throw new Error(`look: ${r.status}`); return r.json();
});
type Pack = LookPack;
const loadPack = (id: string) => once(`pack ${id}`, async (): Promise<Pack> => {
  const dir = `${LOOK}/${id}`;   // the list and the mesh side by side (no second round trip)
  const [j, bin] = await Promise.all([fetch(`${dir}/pack.json`).then(r => r.json()), gunzip(`${dir}/mesh.bin.gz`)]);
  return { base: { parts: j.parts }, bin, dir, scalp: j.scalp ?? [], scalpColor: j.scalp_color ?? null };
});
// the chosen look's packs (+ their textures, once three.js is here) start downloading beside the body, not after it
export function prefetchLook(L: LookProp | null, THREE?: typeof import('three')) {
  if (!L) return;
  const style = L.idx.styles.find(k => k.id === L.hair) ?? L.idx.styles[0];
  for (const id of [style?.pack, L.idx.face.pack]) if (id) loadPack(id).then(pk => (THREE ? loadTextures(THREE, pk) : null)).catch(() => {});
}

// one garment / body on one grid body -> three.js meshes (normals shared across parts so seams do not show)
// positions of one body file: 16-bit numbers back to metres (q is kept: shared normals are keyed on it)
function decode(pos: ArrayBuffer) {
  const head = new Float32Array(pos, 0, 6), q = new Uint16Array(pos, 24), P = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) P[i] = q[i] * head[3 + (i % 3)] + head[i % 3];
  return { P, q };
}
// one part's positions inside P (a view: changing it changes P)
function partOf(L: Loaded, P: Float32Array, mesh: string) {
  let vo = 0;
  for (const p of L.base.parts) { if (p.mesh === mesh) return P.subarray(vo * 3, (vo + p.verts) * 3); vo += p.verts; }
  return null;
}
// part i's positions inside P
function partAt(L: Loaded, P: Float32Array, i: number) {
  let vo = 0; for (let k = 0; k < i; k++) vo += L.base.parts[k].verts;
  return P.subarray(vo * 3, (vo + L.base.parts[i].verts) * 3);
}
// each part's triangles + texture coordinates, read from the base file once (the same for every body and size)
const partArrays = new WeakMap<Loaded, { idx: Uint16Array | Uint32Array; uv: Float32Array }[]>();
function arraysOf(L: Loaded) {
  let a = partArrays.get(L);
  if (!a) {
    a = []; let bo = 0;
    for (const p of L.base.parts) {
      const iBytes = p.indices * (p.index32 ? 4 : 2), idx = p.index32 ? new Uint32Array(L.bin.slice(bo, bo + iBytes)) : new Uint16Array(L.bin.slice(bo, bo + iBytes));
      bo += iBytes; const uvq = new Uint16Array(L.bin.slice(bo, bo + p.verts * 4)); bo += p.verts * 4;
      const uv = new Float32Array(p.verts * 2); for (let i = 0; i < uv.length; i++) uv[i] = uvq[i] / 65535;
      a.push({ idx, uv });
    }
    partArrays.set(L, a);
  }
  return a;
}
// one body / garment on one grid body, ready to draw: positions + each drawn part's normals (null = hidden part)
type Shape = { P: Float32Array; q: Uint16Array; N: (Float32Array | null)[] };
function shapeOf(L: Loaded, D: { P: Float32Array; q: Uint16Array }, hide: (p: Part) => boolean): Shape {
  const { P, q } = D, arrays = arraysOf(L);
  let vo = 0; const geos: { pi: number; vo: number; n: number }[] = [];
  L.base.parts.forEach((p, pi) => { if (!hide(p)) geos.push({ pi, vo, n: p.verts }); vo += p.verts; });
  // normals: face normals summed per POSITION (vertices doubled along texture seams and between parts share one).
  // A position is its three 16-bit numbers packed into one exact integer (< 2^48) with its own slot in acc; the sums
  // are made in the same order and precision as the old string-keyed map, so the normals are bit-for-bit the same
  const slot = new Map<number, number>(), key = (i: number) => (q[i * 3] * 65536 + q[i * 3 + 1]) * 65536 + q[i * 3 + 2];
  let acc = new Float64Array(3 * 4096), used = 0;
  const add = (v: number, nx: number, ny: number, nz: number) => {
    const k = key(v); let s = slot.get(k);
    if (s === undefined) {
      s = used++; slot.set(k, s);
      if (s * 3 >= acc.length) { const b = new Float64Array(acc.length * 2); b.set(acc); acc = b; }
      acc[s * 3] = nx; acc[s * 3 + 1] = ny; acc[s * 3 + 2] = nz;
    } else { acc[s * 3] += nx; acc[s * 3 + 1] += ny; acc[s * 3 + 2] += nz; }
  };
  for (const { pi, vo: o } of geos) {
    const ix = arrays[pi].idx;
    for (let f = 0; f < ix.length; f += 3) {
      const a = (o + ix[f]) * 3, b = (o + ix[f + 1]) * 3, c = (o + ix[f + 2]) * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      add(o + ix[f], nx, ny, nz); add(o + ix[f + 1], nx, ny, nz); add(o + ix[f + 2], nx, ny, nz);
    }
  }
  const N: (Float32Array | null)[] = L.base.parts.map(() => null);
  for (const { pi, vo: o, n } of geos) {
    const Np = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const s = slot.get(key(o + i)), ex = s === undefined ? 0 : acc[s * 3], ey = s === undefined ? 1 : acc[s * 3 + 1], ez = s === undefined ? 0 : acc[s * 3 + 2];
      const l = Math.hypot(ex, ey, ez) || 1; Np[i * 3] = ex / l; Np[i * 3 + 1] = ey / l; Np[i * 3 + 2] = ez / l;
    }
    N[pi] = Np;
  }
  return { P, q, N };
}
// the shapes made so far, shared by every view (the same body is in every size card) and kept for going back to a body
// already seen; the 24 most recently used are kept
const shapes = new Map<string, unknown>();
function shapeCached<T>(k: string, make: () => T): T {
  let v = shapes.get(k) as T | undefined;
  if (v === undefined) { v = make(); if (shapes.size >= 24) shapes.delete(shapes.keys().next().value!); } else shapes.delete(k);
  shapes.set(k, v); return v;
}
// inside = a garment: its inside (the back faces; the triangles face outward) gets a little of its own colour as light,
// so the inside of the back neck reads as the same fabric, not a grey band (no vertex is moved)
// overM: drawn as if this many metres nearer the camera when compared with what is behind it (its place in the picture
// does not change), so leggings a hair outside a shirt's hem do not show through as a dark notch (22 Dec 2026)
// the cloth's inside: lit up a little, else it is black; women's tops: in the shade as in real life (wide sleeves' insides glowed white, 25 Dec 2026)
type Inside = { glow: number; shade: number; hem?: number };
const INSIDE = { lit: { glow: 0.55, shade: 1 }, shaded: { glow: 0, shade: 0.4 }, room: { glow: 0, shade: 0.4, hem: 0.2 } };   // room = the fitting room: most just above the hem (the back's was a pale strip between her legs)
// the page's tone curve takes away the 4 % surface shine real cloth has, but these lights give none: charcoal denim came out purple-black.
// Given back, a dark cloth shows the colour of the brand's photo (women's pants, 27 Dec 2026)
const SHEEN = 0.04;
// a tee in a dark colour was one flat shape: cotton's shine, on the side of the folds turned to the window. None on light cloth
const FOLDS = 0.04;
// a worn cotton tee is never as even as the simulated sheet: its surface leans up to a few degrees here and there (long soft ripples
// down the cloth and a finer unevenness). Light only: no point moves, so the fit you see is the simulated one
const COTTON = `
varying vec3 vCloth;
float cottonHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float cottonNoise(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(cottonHash(i), cottonHash(i + vec3(1, 0, 0)), f.x), mix(cottonHash(i + vec3(0, 1, 0)), cottonHash(i + vec3(1, 1, 0)), f.x), f.y),
		mix(mix(cottonHash(i + vec3(0, 0, 1)), cottonHash(i + vec3(1, 0, 1)), f.x), mix(cottonHash(i + vec3(0, 1, 1)), cottonHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
uniform float clothTop;   // the tee's highest point (m)
uniform float clothSpare;   // 0 lies on her .. 1 loose (spareCloth)
float cottonHang(vec3 p) {   // 0..1: spare cloth hangs in a few long soft folds that open downwards; none above the bust, where it lies on her, few in the middle
	float down = clothTop - p.y, open = 12.0 * smoothstep(0.2, 0.7, down);
	float wide = cottonNoise(vec3(p.x * 36.0 - open * clamp(p.x, -0.08, 0.08), p.y * 2.6, p.z * 30.0) + 20.0);
	return clothSpare * smoothstep(0.25, 0.75, wide) * (0.5 + 0.5 * smoothstep(0.02, 0.12, abs(p.x))) * smoothstep(0.2, 0.42, down); }
float cottonHeight(vec3 p) { return cottonHang(p) * 0.009 + cottonNoise(p * vec3(34.0, 9.0, 34.0) + 50.0) * 0.0024 + cottonNoise(p * vec3(85.0, 60.0, 85.0) + 90.0) * 0.00045; }
float armCrease(vec3 p) {   // a few soft creases that run across the armhole and lean up towards the neck, as cloth gathers under an arm
	vec3 q = vec3(p.x * 9.0, (p.y + 0.55 * abs(p.x)) * 38.0, p.z * 20.0); q.y += 1.1 * cottonNoise(p * 14.0 + 11.0);
	float n = 2.0 * cottonNoise(q + 30.0) - 1.0, r = 1.0 - sqrt(n * n + 0.03); return r * r; }
float lowFold(vec3 p) {   // loose cloth below the bust: a few wide soft folds that grow on the way down and run into the hem (narrow short ones read as scratches, review 13)
	float down = clothTop - p.y, side = p.x - 0.3 * clamp(p.x, -0.08, 0.08) * smoothstep(0.25, 0.7, down);   // the lean stops at 8 cm: further out it bent the folds into shells
	vec3 q = vec3(side * 23.0, p.y * 0.9, p.z * 17.0); q.x += 0.5 * cottonNoise(p * vec3(4.0, 5.0, 4.0) + 61.0);
	float n = 2.0 * cottonNoise(q + 70.0) - 1.0, r = 1.0 - sqrt(n * n + 0.02), some = smoothstep(0.25, 0.6, cottonNoise(vec3(p.x * 9.0, p.y * 1.5, p.z * 9.0) + 83.0));
	return r * r * some * clothSpare * smoothstep(0.24, 0.6, down) * (0.45 + 0.55 * smoothstep(0.02, 0.08, abs(p.x))); }`;   // few in the middle: one alone there read as a slash
const OVER = 0.005;   // 5 mm: the leggings were up to 4 mm outside (XS on 145 cm / bust 80); 3 mm left specks
/** How cloth is painted: darker inside, its sewn hem and seams, small folds; still = its points stay where they are (not walking). */
function clothLook(mat: import('three').MeshStandardMaterial, inside: Inside, overM: number, sheen: number, folds: number, sewn: Sewn | null, still = true, top = 0, spare = 0) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n\tif (!gl_FrontFacing) { diffuseColor.rgb *= ${sewn && inside.hem ? `mix(${inside.hem.toFixed(2)}, ${inside.shade.toFixed(2)}, smoothstep(0.025, 0.05, vHem))` : inside.shade.toFixed(2)}; totalEmissiveRadiance += diffuseColor.rgb * ${inside.glow.toFixed(2)}; }${sheen ? `\n\ttotalEmissiveRadiance += vec3(${sheen.toFixed(3)});` : ''}${folds ? `\n\ttotalEmissiveRadiance += vec3(${folds.toFixed(3)}) * (1.0 - min(1.0, 2.0 * dot(diffuseColor.rgb, vec3(0.33)))) * (0.25 + pow(max(dot(normal, vec3(0.51, 0.56, 0.65)), 0.0), 3.0));` : ''}`);
    if (sewn) {   // the sewn hem: a thin darker line 2 cm above the edge (lighter on black), softer the smaller the picture (a line under one pixel would flicker)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hemD;\nvarying float vHem;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvHem = hemD;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHem;').replace('#include <map_fragment>', `#include <map_fragment>
\tfloat px = max(fwidth(vHem), 1e-5), line = 1.0 - smoothstep(0.0, max(px, 0.0009), abs(vHem - 0.02));
\tfloat seen = line * clamp(0.0022 / px, 0.4, 1.0), dark = 1.0 - smoothstep(0.02, 0.12, dot(diffuseColor.rgb, vec3(0.33)));
\tdiffuseColor.rgb = diffuseColor.rgb * (1.0 - 0.18 * seen) + vec3(0.05) * seen * dark;`);
      if (sewn.seams) seamLook(sh, sewn.seams.neck, still);
    }
    if (folds) {
      // the cloth goes with its folds, at most 9 mm out and never in; its hem waves up and down by 5 mm, so its length stays the same on the whole
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${COTTON}`).replace('#include <begin_vertex>', `#include <begin_vertex>
\tvCloth = position; { float hang = cottonHang(position), low = clothSpare * smoothstep(0.3, 0.6, clothTop - position.y);
\ttransformed += normalize(vec3(normal.x, 0.0, normal.z) + 1e-5) * 0.009 * hang * low; transformed.y += (0.4 - hang) * 0.009 * low; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>${COTTON}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
\t{ float e = 0.003, h = cottonHeight(vCloth); vec3 lean = vec3(cottonHeight(vCloth + vec3(e, 0, 0)), cottonHeight(vCloth + vec3(0, e, 0)), cottonHeight(vCloth + vec3(0, 0, e))) - h;
${sewn?.seams && still ? `	float gather = 0.0042 * max(mix(vSeam.x < 0.0 ? 0.45 : 0.0, 1.0, 1.0 - smoothstep(0.006, 0.0285, abs(vSeam.x))), 0.45 * smoothstep(0.06, 0.17, abs(vCloth.x)) * (1.0 - smoothstep(0.2, 0.36, clothTop - vCloth.y))) * smoothstep(0.05, 0.16, clothTop - vCloth.y);   // below 0 = the sleeve: a little all the way down; on the body a fan from the armhole, gone before the middle
	float knit = 1.0 - smoothstep(0.0003, 0.0009, length(fwidth(vCloth)));   // the knit, only from near
	if (knit > 0.0) { vec3 q = vec3(1100.0, 600.0, 1100.0); float c = cottonNoise(vCloth * q), k = 0.0003; lean += knit * 0.00005 * (e / k) * (vec3(cottonNoise((vCloth + vec3(k, 0, 0)) * q), cottonNoise((vCloth + vec3(0, k, 0)) * q), cottonNoise((vCloth + vec3(0, 0, k)) * q)) - c); }
	if (gather > 0.00005) { float c = armCrease(vCloth), k = 0.0015; lean += gather * (e / k) * (vec3(armCrease(vCloth + vec3(k, 0, 0)), armCrease(vCloth + vec3(0, k, 0)), armCrease(vCloth + vec3(0, 0, k))) - c); }
	{ float c = lowFold(vCloth), k = 0.002; if (clothSpare > 0.0) lean += 0.016 * (e / k) * (vec3(lowFold(vCloth + vec3(k, 0, 0)), lowFold(vCloth + vec3(0, k, 0)), lowFold(vCloth + vec3(0, 0, k))) - c); }
` : ''}\tnormal = normalize(normal - mat3(viewMatrix) * (lean / e)); diffuseColor.rgb *= 1.0 - 0.12 * clothSpare * smoothstep(0.2, 0.42, clothTop - vCloth.y) + 0.12 * cottonHang(vCloth); }`);
      sh.uniforms.clothTop = { value: top }; sh.uniforms.clothSpare = { value: spare };
    }
    if (overM) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
\tvec4 nearer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${overM.toFixed(4)}, 0.0));
\tgl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
  };
  mat.customProgramCacheKey = () => `fitah-inside ${inside.glow} ${inside.shade} ${inside.hem ?? ''} ${overM} ${sheen} ${folds} ${!!sewn} ${sewn?.seams?.neck.map(v => v.toFixed(3))} ${still}`;
}
/** The small folds of worn pants the simulated sheet is too smooth for (a print hid what shading it had, 31 Dec 2026): long ones down the leg, short
 *  ones across behind the knee's height and where the leg meets the shoe. Light only: no point moves. lo, hi = the pants' lowest and highest point (m). */
function legFolds(mat: import('three').Material, lo: number, hi: number) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, renderer) => {
    before.call(mat, sh, renderer); sh.uniforms.legSpan = { value: [lo, hi] };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeg;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLeg = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLeg;
uniform float legSpan[2];
float legHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float legNoise(vec3 p) {
	vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(legHash(i), legHash(i + vec3(1, 0, 0)), f.x), mix(legHash(i + vec3(0, 1, 0)), legHash(i + vec3(1, 1, 0)), f.x), f.y),
		mix(mix(legHash(i + vec3(0, 0, 1)), legHash(i + vec3(1, 0, 1)), f.x), mix(legHash(i + vec3(0, 1, 1)), legHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float legRidge(vec3 q) { float n = 2.0 * legNoise(q) - 1.0, v = 1.0 - sqrt(n * n + 0.03); return v * v; }   // a round top: a sharp one looked like bent card
float legHigh(vec3 p) {   // height in m
	float at = (p.y - legSpan[0]) / (legSpan[1] - legSpan[0]), side = abs(p.x), knee = exp(-pow((at - 0.42) / 0.09, 2.0)), foot = 1.0 - smoothstep(0.04, 0.17, at);
	vec3 bend = vec3(1.4 * legNoise(p * vec3(8.0, 7.0, 8.0) + 15.0));
	float down = legRidge(vec3(p.x * 30.0, p.y * 3.0, p.z * 24.0) + bend + 40.0) * smoothstep(0.3, 0.7, legNoise(p * vec3(9.0, 5.0, 9.0) + 71.0)) * (1.0 - smoothstep(0.8, 0.95, at));
	float across = legRidge(vec3(p.x * 9.0, (p.y + 0.5 * side) * 34.0, p.z * 9.0) + bend + 90.0) * smoothstep(0.3, 0.65, legNoise(p * vec3(12.0, 9.0, 12.0) + 33.0));
	return 0.0065 * down + 0.0034 * across * max(knee, foot);
}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{ float k = 0.002, h = legHigh(vLeg); vec3 lean = vec3(legHigh(vLeg + vec3(k, 0, 0)), legHigh(vLeg + vec3(0, k, 0)), legHigh(vLeg + vec3(0, 0, k))) - h;
	normal = normalize(normal - mat3(viewMatrix) * (lean / k)); diffuseColor.rgb *= 0.93 + min(0.07, 22.0 * h); }   // the dips between folds are a little in the shade
`);
  };
  mat.customProgramCacheKey = () => `${key} legs`;
}
/** How strongly a tee's loose folds are drawn: none up to 10 cm of spare cloth round her waist, all from 28 cm. */
const hangs = (tee: ArrayLike<number>, skin: ArrayLike<number>) => { const t = Math.min(1, Math.max(0, (spareCloth(tee, skin) - 10) / 18)); return t * t * (3 - 2 * t); };
function build(THREE: typeof import('three'), L: Loaded, sh: Shape, tex: Map<string, Tex | null>, inside: Inside | null = null, overM = 0, sheen = 0, folds = 0, sewn: Sewn | null = null, spare = 0) {
  const { P, N } = sh, arrays = arraysOf(L);
  const group = new THREE.Group(); let vo = 0, top = -Infinity; if (folds) for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  L.base.parts.forEach((p, pi) => {
    const Np = N[pi];
    if (Np) {
      const g = new THREE.BufferGeometry(), { idx, uv } = arrays[pi];
      g.setAttribute('position', new THREE.BufferAttribute(P.subarray(vo * 3, (vo + p.verts) * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (sewn) { g.setAttribute('hemD', new THREE.BufferAttribute(sewn.hem.subarray(vo, vo + p.verts), 1)); if (sewn.seams) g.setAttribute('seamD', new THREE.BufferAttribute(sewn.seams.d.subarray(vo * 3, (vo + p.verts) * 3), 3)); } g.setIndex(new THREE.BufferAttribute(sewn ? turnBack(P.subarray(vo * 3, (vo + p.verts) * 3), Np, idx) : idx, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(Np, 3));
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide, color: p.color ? new THREE.Color(p.color[0], p.color[1], p.color[2]) : 0xffffff });
      const t = p.texture ? tex.get(p.texture) : null; if (t) applyTex(mat, t);
      if (inside) clothLook(mat, inside, overM, sheen, folds, sewn, true, top, spare);
      const m = new THREE.Mesh(g, mat); m.name = p.mesh; m.userData.part = pi; m.userData.material = p.material; m.userData.texture = p.texture;
      group.add(m);
    }
    vo += p.verts;
  });
  return group;
}

// the triangles of all parts together (points counted through the parts)
function wholeIdx(L: Loaded) { const idx: number[] = []; let vo = 0; arraysOf(L).forEach((a, i) => { for (const v of a.idx) idx.push(v + vo); vo += L.base.parts[i].verts; }); return idx; }
// a tee's shape with its light evened out where the cloth leaves the bust (shade.ts softTurn)
function soften(L: Loaded, sh: Shape): Shape {
  const all = new Float32Array(sh.P.length); let vo = 0;
  L.base.parts.forEach((p, i) => { all.set(sh.N[i]!, vo * 3); vo += p.verts; }); vo = 0;
  const turn = softTurn(all, wholeIdx(L), sh.P); L.base.parts.forEach((p, i) => { sh.N[i] = turn.slice(vo * 3, (vo + p.verts) * 3); vo += p.verts; });
  return sh;
}
type Sewn = { hem: Float32Array; seams: Seams | null };
const sewnOf = new WeakMap<Float32Array, Sewn>();
/** The distances to the sewn edges for a tee's points (all its parts are one piece of cloth), and with `seams` to its seams and collar. */
function sewn(L: Loaded, P: Float32Array, seams = false) {
  let d = sewnOf.get(P);
  if (!d || (seams && !d.seams)) { const idx = wholeIdx(L); sewnOf.set(P, d = { hem: d?.hem ?? hemDistance(P, idx), seams: seams ? seamDistance(P, idx) : null }); }
  return d;
}
/** A tee as it is sewn (31 Dec 2026 reviews: "smooth plastic"): a ribbed collar, its seams, and the hem's second line of stitching. Light and colour only. */
function seamLook(sh: { vertexShader: string; fragmentShader: string }, neck: [number, number], still: boolean) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 seamD;${still ? '' : '\nattribute vec3 rest;'}\nvarying vec3 vSeam;\nvarying vec3 vSewn;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvSeam = seamD; vSewn = ${still ? 'position' : 'rest'};`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSeam;
varying vec3 vSewn;
float seamRib(vec3 p) { return sin(atan(p.x - (${neck[0].toFixed(4)}), p.z - (${neck[1].toFixed(4)})) * 150.0); }
float seamStep(float d) { return 0.0009 * exp(-pow((abs(d) - 0.0035) / 0.0025, 2.0)) - 0.0009 * exp(-pow(d / 0.0014, 2.0)); }   // sunk at a seam, raised beside it
float seamHigh(vec3 s, float hem) { return seamStep(s.x) + 0.7 * smoothstep(0.0, 0.004, s.x) * seamStep(s.y) + 0.0012 * (1.0 - smoothstep(0.0190, 0.0215, s.z)) + 0.0008 * (1.0 - smoothstep(0.018, 0.0215, hem)); }
float seamLine(float d, float w, float least) { float px = max(fwidth(d), 1e-5); return (1.0 - smoothstep(w, w + max(px, 0.0008), abs(d))) * clamp(0.0022 / px, least, 1.0); }`).replace('#include <color_fragment>', `#include <color_fragment>
	float band = 1.0 - smoothstep(0.0195, 0.0205, vSeam.z), fine = 1.0 - smoothstep(0.0005, 0.0013, length(fwidth(vSewn)));
	diffuseColor.rgb *= (1.0 - 0.13 * seamLine(vSeam.x, 0.0003, 0.4)) * (1.0 - 0.2 * smoothstep(0.0, 0.002, vSeam.x) * seamLine(vSeam.y, 0.0002, 0.4)) * (1.0 - 0.16 * seamLine(vSeam.z - 0.0205, 0.0002, 0.4)) * (1.0 - 0.2 * seamLine(vHem - 0.0145, 0.0, 0.3));
	diffuseColor.rgb *= 1.0 - band * (0.05 + 0.10 * fine * (0.5 + 0.5 * seamRib(vSewn)));`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{ float h = seamHigh(vSeam, vHem); vec3 px3 = dFdx(-vViewPosition), py3 = dFdy(-vViewPosition), r1 = cross(py3, normal), r2 = cross(normal, px3); float det = dot(px3, r1), tilt = clamp(0.0016 / max(length(px3), 1e-6), 0.0, 1.0);
	normal = normalize(abs(det) * normal - tilt * sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`);
}

/** Her walking tee (all its parts, as they are in the file) painted like the still one; colour = what she chose, null = as photographed. */
export function sewTee(THREE: typeof import('three'), parts: import('three').Mesh[], colour: string | null, tracks: (Parameters<typeof walkHeat>[0][number] & { info: { fit_collision_cm?: number } })[]) {
  const pos = parts.map(m => m.geometry.getAttribute('position').array), P = new Float32Array(pos.reduce((t, a) => t + a.length, 0)), idx: number[] = [], first: number[] = []; let all = 0;   // first = where each part starts in the whole tee
  parts.forEach((m, i) => { first.push(all); P.set(pos[i], all * 3); for (const v of m.geometry.index!.array) idx.push(v + all); all += pos[i].length / 3; });
  const at: Sewn = { hem: hemDistance(P, idx), seams: seamDistance(P, idx) }, flat = pressSeams(P, idx, i => at.seams?.d[i * 3] ?? 1);
  const mats = parts.map((m, i) => {
    const vo = first[i], n = pos[i].length / 3, own = m.material as import('three').MeshStandardMaterial, g = m.geometry;
    g.setAttribute('hemD', new THREE.BufferAttribute(at.hem.slice(vo, vo + n), 1)); g.setAttribute('seamD', new THREE.BufferAttribute(at.seams!.d.slice(vo * 3, (vo + n) * 3), 3)); g.setAttribute('rest', new THREE.BufferAttribute(P.slice(vo * 3, (vo + n) * 3), 3));
    const mat = new THREE.MeshStandardMaterial({ name: own.name, map: own.map, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    clothLook(mat, INSIDE.room, 0, 0, 0, at, false); dyeOne(mat, colour); return mat;
  });
  // its fit map: the still one's colours and rules
  const room = tracks[0]?.info.fit_collision_cm ?? 0.35, heat = heatOf(walkHeat(tracks), P, idx, room, i => (at.seams?.d[i * 3] ?? 1) < 0);
  const fits = parts.map((m, i) => {
    const vo = first[i], n = pos[i].length / 3, mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    m.geometry.setAttribute('heat', new THREE.BufferAttribute(heat.slice(vo * 2, (vo + n) * 2), 2));
    clothLook(mat, INSIDE.room, 0, 0, 0, at, false); heatLook(mat, FIT_LEGEND.map(q => q[0]), { ...FABRIC.jersey, collision: room, contact: FIT_CONTACT_CM }); return mat;
  });
  const press = (now: Float32Array[]) => { let o = 0; for (const a of now) { P.set(a, o); o += a.length; } flat(P); o = 0; for (const a of now) { a.set(P.subarray(o, o + a.length)); o += a.length; } };
  return { mats, fits, press };
}
// the tee in the colour she chose (null = as photographed / simulated); the shared texture itself is never changed
type Dyed = import('three').MeshStandardMaterial & { userData: { made?: { map: import('three').Texture | null; color: import('three').Color } } };
function dye(tee: import('three').Object3D, hex: string | null) { for (const o of tee.children) dyeOne((o as import('three').Mesh).material as Dyed, hex); }
export function dyeOne(mat: import('three').MeshStandardMaterial, hex: string | null) {
  const m = mat as Dyed, made = (m.userData.made ??= { map: m.map, color: m.color.clone() });
  const map = hex ? null : made.map; if (m.map !== map) { m.map = map; m.needsUpdate = true; }
  if (hex) m.color.set(hex); else m.color.copy(made.color);
}

// (a real shadow from the main light was tried, 30 Dec 2026: her hand's shadow lay on the tee like a stain)
// the room's soft shade on her and her clothes (shade.ts), as colours of the points: every material keeps its own shader
const SHADE = 0.62;   // how much of the light the most hidden point loses
function shadeAll(THREE: typeof import('three'), meshes: import('three').Mesh[], k: string, tee: Float32Array | null) {
  const arr = (m: import('three').Mesh, a: string) => m.geometry.getAttribute(a).array as Float32Array;
  const v = shapeCached(`shade ${k}`, () => { const P = meshes.map(m => arr(m, 'position')); return skyShade(meshes.map((m, i) => ({ P: P[i], N: arr(m, 'normal') })), P).map((q, i) => {
    const e = evenOut(q, meshes[i].geometry.index!.array, P[i]).map(x => 1 - SHADE * (1 - Math.min(1, x * 1.08))), h = tee && meshes[i].parent?.name === 'pants' ? underHem(P[i], tee) : null;
    return h ? e.map((x, j) => x * h[j]) : e;
  }); });
  meshes.forEach((m, i) => {
    const c = new Float32Array(v[i].length * 3); v[i].forEach((q, j) => { c[j * 3] = c[j * 3 + 1] = c[j * 3 + 2] = q; });
    m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); (m.material as import('three').MeshStandardMaterial).vertexColors = true;
  });
}
/** Her hair's shade on her forehead, cheeks and neck, over the shade she has (the hair comes later, and changes). */
/** Turns the points of these meshes with her head (own copies: a body's points are shared by every size). */
function headTurned(THREE: typeof import('three'), of: import('three').Object3D[], h: HeadTurn) {
  const done = new Set<unknown>();
  for (const q of of) q.traverse(o => {
    const g = (o as import('three').Mesh).geometry; if (!g || done.has(g)) return; done.add(g);
    const P = Float32Array.from(g.getAttribute('position').array), n = g.getAttribute('normal'), N = n ? Float32Array.from(n.array) : null; turnHead(P, N, h);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (N) g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  });
}
function hairShadeOn(THREE: typeof import('three'), skin: import('three').Mesh, look: import('three').Object3D) {
  const g = skin.geometry, c = g.getAttribute('color')?.array as Float32Array | undefined; if (!c) return;
  const own = (g.userData.shade ??= c.slice()) as Float32Array, P = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array;
  const hair: Float32Array[] = [], sheets = new Map<unknown, { P: Float32Array; idx: ArrayLike<number> }>(); look.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh && (m.material as { userData: { hair?: unknown } }).userData.hair) { const Q = m.geometry.getAttribute('position').array as Float32Array; hair.push(Q); if (m.geometry.index) sheets.set(m.geometry, { P: Q, idx: m.geometry.index.array }); } });
  c.set(own);
  if (hair.length) {
    let lo = Infinity; for (const H of hair) for (let i = 1; i < H.length; i += 3) lo = Math.min(lo, H[i]);
    const at: number[] = []; for (let i = 0; i < P.length / 3; i++) if (P[i * 3 + 1] > lo - 0.06) at.push(i);
    const pick = (A: Float32Array) => Float32Array.from(at.flatMap(i => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]])), Q = pick(P), [v] = skyShade([{ P: Q, N: pick(N) }], hair, 0.004, 0.01), cast = hairShadow(Q, [...sheets.values()]);
    // both shades are warm: light still comes through skin, red the most (nearly even ones were a grey band on her forehead)
    at.forEach((i, j) => { for (let a = 0; a < 3; a++) c[i * 3 + a] = own[i * 3 + a] * (1 - [0.17, 0.23, 0.26][a] * (1 - v[j])) * (1 - [0.36, 0.44, 0.48][a] * cast[j]); });
  }
  g.getAttribute('color').needsUpdate = true;
}
/** Her soft shadow on the floor: a flat square under the shoes (its picture is freed with it). */
function floorMesh(THREE: typeof import('three'), parts: ArrayLike<number>[], y: number) {
  const N = 96, side = 1.6, v = floorShade(parts, side, N), px = new Uint8Array(N * N * 4); v.forEach((q, i) => { px[i * 4 + 3] = Math.round(q * 255); });
  const t = new THREE.DataTexture(px, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  const g = new THREE.PlaneGeometry(side, side); g.rotateX(Math.PI / 2);   // seen from above: row 0 (v = 0) at the back
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2a211a, map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.position.y = y; m.name = 'floor'; m.renderOrder = -1; m.material.addEventListener('dispose', () => t.dispose()); return m;
}

// ONE WebGL renderer for the whole page, off screen: each view draws its scene into it and copies the picture into its
// own plain 2D canvas (a phone allows only a few WebGL contexts; ?all=1 had 8, each with its own copy of every texture).
// Kept while any view is on the page.
type Three = typeof import('three');
let gl: { r: import('three').WebGLRenderer; users: number; lost: boolean } | null = null;
const drawSize = { x: 0, y: 0 };   // the shared renderer's size (it only grows)
export const TOUCH = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
let glLost = 0;   // contexts lost this page (?debug=1)
const GL_RESTORED = 'fitah-gl-restored', GL_DEAD = 'fitah-gl-dead';
function takeRenderer(THREE: Three) {
  if (!gl) {
    // opaque, painted the card colour (nothing can show through a model's edges)
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    r.setClearColor(0xf4efe7, 1); r.setPixelRatio(1);
    // light (round 2, 16 Dec 2026): a neutral tone curve so a white tee keeps its folds instead of blowing out
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    gl = { r, users: 0, lost: false }; drawSize.x = drawSize.y = 0;
    // a lost context (a phone's GPU reset, too many tabs) would blank every card at once: the cards keep their last
    // picture meanwhile (nothing is drawn), and when the browser gives it back (three.js re-uploads what it needs)
    // every view draws again
    const g = gl;
    r.domElement.addEventListener('webglcontextlost', e => {
      e.preventDefault(); g.lost = true; glLost++; note('webgl context lost');
      // not given back (iOS under memory pressure often never restores it): the cards say so instead of freezing
      setTimeout(() => { if (g.lost) { note('webgl not restored'); window.dispatchEvent(new Event(GL_DEAD)); } }, 3000);
    });
    r.domElement.addEventListener('webglcontextrestored', () => { g.lost = false; r.setClearColor(0xf4efe7, 1); drawSize.x = drawSize.y = 0; window.dispatchEvent(new Event(GL_RESTORED)); });   // the clear colour does not survive (it came back black)
  }
  gl.users++; return gl.r;
}
// kept for the page's life once made, even while no card shows a picture (both sizes "Too small"): disposing it and
// making a new one re-uploaded every texture, and three.js keeps each old renderer alive through the cached textures'
// dispose listeners (21 Dec 2026 audit)
function dropRenderer() {
  if (gl) gl.users--;
}
// draw one view: its picture rendered in the shared renderer's bottom-left corner (W x H device pixels), then copied
// into the view's canvas in the same task (the drawing buffer is still there)
function drawView(r: import('three').WebGLRenderer, scene: import('three').Scene, cam: import('three').Camera, to: CanvasRenderingContext2D) {
  const W = to.canvas.width, H = to.canvas.height; if (!W || !H || gl?.lost) return;
  if (drawSize.x < W || drawSize.y < H) { drawSize.x = Math.max(drawSize.x, W); drawSize.y = Math.max(drawSize.y, H); r.setSize(drawSize.x, drawSize.y, false); }
  r.setViewport(0, 0, W, H); r.setScissor(0, 0, W, H); r.setScissorTest(true);
  r.render(scene, cam);
  to.drawImage(r.domElement, 0, r.domElement.height - H, W, H, 0, 0, W, H);
}

// ?debug=1 (the founder's phone test): what the page holds in memory, once a second, and the last crash on this device
export function DebugBox() {
  const [t, setT] = useState('');
  useEffect(() => {
    const crash = lastCrash();
    const tick = () => {
      const i = gl?.r.info, mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      setT([`gl ${gl ? (gl.lost ? 'LOST' : 'ok') : 'none'} lost×${glLost} draw ${drawSize.x}x${drawSize.y}`,
        i ? `textures ${i.memory.textures} geometries ${i.memory.geometries} programs ${i.programs?.length ?? 0} calls ${i.render.calls}` : '',
        `cache ${cache.size} body files ${bodyFiles.size} shapes ${shapes.size}${mem ? ` heap ${(mem.usedJSHeapSize / 1e6).toFixed(0)} MB` : ''}`,
        `crashed before: ${crashedBefore()}${crash ? ` | last crash ${crash.at}: ${crash.trail.slice(-4).join(' / ')}` : ''}`].filter(Boolean).join('\n'));
    };
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, []);
  return <pre className="whitespace-pre-wrap rounded p-2 text-[10px]" style={{ background: '#1c1917', color: '#fafaf9' }}>{t}</pre>;
}
// one scene / camera per view, kept while the view is on the page (a new size or body only swaps the meshes)
type Stage = {
  THREE: typeof import('three'); scene: import('three').Scene; cam: import('three').PerspectiveCamera;
  ctl: import('three/addons/controls/OrbitControls.js').OrbitControls; content: import('three').Group | null; render: () => void;
  // the shown body, for the women's look: its positions (head frame), the product's (hair goes outside it), its skin
  // material (tint), its own eyebrows (hidden when the look's brows show) and the look's meshes (null = none yet)
  ctx: { head: { own: Parameters<Dress['put']>[1]; P: Float32Array; E: Float32Array | null; turn: HeadTurn | null; cheeks: ((Q: Float32Array) => void) | null } | null; bodyP: Float32Array; bodyIdx: ArrayLike<number>; garmentP: Float32Array; shirtP: Float32Array | null; skin: import('three').MeshStandardMaterial | null; skinGeo: import('three').BufferGeometry | null; faceOwn: import('three').Object3D[]; ownTex: (name: string) => Promise<Tex | null>; look: import('three').Group | null; lookKey: string; seq: number; reframe: () => void } | null;
};
export type LookProp = { idx: LookIndex; hair: string; skin: string; hairColor: string };
// the fitting room shows pants on the whole person, head to floor, with the look chosen there (fit-lab/look3d.ts): put
// makes it for the shown body, tint = her skin (linear, times the skin picture), key changes when any of it changes
export type Dress = { key: string; tint: [number, number, number]; put: (T: typeof import('three'), own: { skin: import('three').Mesh; eyes: import('three').Mesh | null; brow: import('three').Mesh | null; hair: null }, P: Float32Array, E: Float32Array | null, still: () => boolean, shirt: Float32Array | null) => Promise<import('three').Group | null> };
const disposeTree = (g: import('three').Object3D) => g.traverse(o => {
  const m = o as import('three').Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as import('three').Material).dispose(); }
});
// a look pack / the scalp under it as meshes (lookMesh.ts, shared with the fitting room)
async function packGroup(s: Stage, id: string, fr: { o: number[]; s: number[] }, push: ((P: Float32Array) => void) | null,
  hair: { bodyP: Float32Array; toneT: number; colour: readonly number[] | null } | null = null) {
  const pk = await loadPack(id); return packMeshes(s.THREE, id, pk, await loadTextures(s.THREE, pk), applyTex, fr, push, hair);
}
const scalpMesh = async (s: Stage, id: string, c: NonNullable<Stage['ctx']>, fr: { o: number[] }, toneT: number, colour: readonly number[] | null) =>
  scalpShell(s.THREE, id, await loadPack(id), c, fr, toneT, colour);
// a chosen hair colour (linear), null = the style's own; and the brows' colour, which leans toward the hair's hue
const hairColourOf = (L: LookProp) => HAIR_COLOURS.find(h => h.id === L.hairColor)?.lin ?? null;
const browFor = (L: LookProp, toneIx: number, pk: Pack) => {
  const c = hairColourOf(L);
  return browColour(Math.max(0, toneIx), L.idx.skins.length, c ? [...c] : pk.scalpColor ? pk.scalpColor.map(v => v / 0.7) : null);
};
// only the hair colour changed: the shown hair, its scalp and the brows take it in place (uniforms + colours: no new
// meshes, no shader compile)
function tintHair(look: import('three').Group, L: LookProp, pk: Pack, pack: string, toneT: number, toneIx: number) {
  const colour = hairColourOf(L);
  look.traverse(o => {
    const m = o as import('three').Mesh; if (!m.isMesh) return;
    const mat = m.material as import('three').MeshStandardMaterial;
    if (mat.userData.hair) setHairShade(mat, hairShade(pack, pk.scalpColor, toneT, m.userData.cut, colour));
    else if (m.userData.scalp) { const c = scalpColour(hairShade(pack, pk.scalpColor, toneT, 0, colour), !!colour); mat.color.setRGB(c[0], c[1], c[2]); }
  });
  let brow: import('three').Object3D | undefined; look.traverse(o => { if (o.userData.brow) brow = o; });
  if (brow) { const b = browFor(L, toneIx, pk); ((brow as import('three').Mesh).material as import('three').MeshLambertMaterial).color.setRGB(b[0], b[1], b[2]); }
}
// put the chosen look on the shown body: skin tint at once, then the hair + brows / lashes (each pack downloaded once)
async function applyLook(s: Stage, L: LookProp | null, alive: () => boolean, dress?: Dress | null) {
  const c = s.ctx; if (!c || !L) return;
  const seq = ++c.seq;   // a newer choice made while this one downloads wins
  if (dress) {
    if (!c.head) return;
    if (c.skin) { c.skin.color.setRGB(...dress.tint); if (c.skin.userData.flatMul) c.skin.color.multiply(c.skin.userData.flatMul); s.render(); }
    const still = () => alive() && s.ctx === c && c.seq === seq, g = await dress.put(s.THREE, c.head.own, c.head.P, c.head.E, still, c.shirtP).catch(e => { console.warn('look', e); return null; });   // no hair picture: the pants still show
    if (!g || !still()) { if (g) disposeTree(g); return; }
    const old = c.look; old?.removeFromParent();   // freed after the new one is drawn: they share their shaders
    if (c.head.cheeks) { const cheeks = c.head.cheeks; g.traverse(o => { const m = o as import('three').Mesh; if (!m.isMesh || !(m.name === 'loose hairs' || m.userData.scalp || (m.material as { userData: { hair?: unknown } }).userData.hair)) return; const Q = Float32Array.from(m.geometry.getAttribute('position').array); cheeks(Q); m.geometry.setAttribute('position', new s.THREE.BufferAttribute(Q, 3)); }); }
    if (c.head.turn) headTurned(s.THREE, [g], c.head.turn);
    c.look = g; s.content?.add(g); hairShadeOn(s.THREE, c.head.own.skin, g);
    const locks: import('three').Mesh[] = []; g.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh && m.geometry.index && (m.material as { userData: { hair?: unknown } }).userData.hair) locks.push(m); }); for (const m of locks) drawRound(s.THREE, m);
    s.render(); if (old) disposeTree(old); return;
  }
  const tone = L.idx.skins.find(k => k.id === L.skin) ?? L.idx.skins[0];
  if (c.skin && tone) {
    c.skin.color.setRGB(tone.tint[0], tone.tint[1], tone.tint[2]);
    if (c.skin.userData.flatMul) c.skin.color.multiply(c.skin.userData.flatMul);   // a one-colour skin picture stays in
    c.skin.roughness = tone.roughness ?? 0.85; s.render(); }
  if (!c.skinGeo) return;   // pants pages end below the chin: her skin tone only, no hair to load
  const style = L.idx.styles.find(k => k.id === L.hair) ?? L.idx.styles[0];
  const fr = headFrame(c.bodyP, L.idx.head_frame.indices);
  const toneIx = L.idx.skins.indexOf(tone), toneT = Math.max(0, toneIx) / Math.max(1, L.idx.skins.length - 1);
  const key = `${style.pack} ${tone?.id}`, colour = hairColourOf(L);
  if (c.look && c.lookKey === key) { tintHair(c.look, L, await loadPack(style.pack), style.pack, toneT, toneIx); if (c.skin?.userData.hairRoot) paintHairline(c.skin, scalpColour(hairShade(style.pack, (await loadPack(style.pack)).scalpColor, toneT, 0, colour), !!colour)); s.render(); return; }
  const [hair, face] = await Promise.all([packGroup(s, style.pack, fr, style.push === false ? null : P => pushHairOut(P, c.garmentP), { bodyP: c.bodyP, toneT, colour }), packGroup(s, L.idx.face.pack, fr, null).catch(() => null)]);
  hair.add(await scalpMesh(s, style.pack, c, fr, toneT, colour));
  const pk = await loadPack(style.pack);
  if (!alive() || s.ctx !== c || c.seq !== seq) { disposeTree(hair); if (face) disposeTree(face); return; }
  if (c.skin && c.skinGeo && pk.scalp) {   // pants pages end below the chin: no hairline there
    c.skinGeo.setAttribute('nearHair', new s.THREE.BufferAttribute(nearHair(c.bodyP, c.bodyIdx, pk.scalp), 1));
    paintHairline(c.skin, scalpColour(hairShade(style.pack, pk.scalpColor, toneT, 0, colour), !!colour));
  }
  const g = new s.THREE.Group(); g.add(hair);
  if (!face) {
    // no face pack: the body's own brows / eyes show after all (their texture only now downloaded)
    await Promise.all(c.faceOwn.map(async o => {
      const m = (o as import('three').Mesh).material as import('three').MeshStandardMaterial, n = o.userData.texture as string | null;
      if (n && !m.userData.tex) { const t = await c.ownTex(n); if (t) { applyTex(m, t); m.needsUpdate = true; } }
      o.visible = true;
    }));
    if (!alive() || s.ctx !== c || c.seq !== seq) { disposeTree(hair); return; }
  }
  if (face) {
    g.add(face); for (const o of c.faceOwn) o.visible = false;   // the look's brows / lashes / eyes replace the body's
    const brow = face.children[0] as import('three').Mesh | undefined, col = browFor(L, toneIx, await loadPack(style.pack));
    if (brow) { brow.userData.brow = true; (brow.material as import('three').MeshLambertMaterial).alphaTest = 0.04;   // the fine outer hairs (cut at 0.3 they broke into dashes)
      (brow.material as import('three').MeshLambertMaterial).color.setRGB(col[0], col[1], col[2]); }
    const lash = face.getObjectByName('eyelashes') as import('three').Mesh | undefined, lc = lashColour(toneT);
    if (lash) (lash.material as import('three').MeshLambertMaterial).color.setRGB(lc[0], lc[1], lc[2]);
  }
  if (c.look) { c.look.removeFromParent(); disposeTree(c.look); }
  c.look = g; c.lookKey = key; s.content?.add(g); s.render();
}
// put a new picture in (null = empty), freeing the old one's buffers + materials (the shared textures are kept)
function setContent(s: Stage, g: import('three').Group | null) {
  if (s.content) { s.scene.remove(s.content); disposeTree(s.content); }
  s.content = g; s.ctx = null; if (g) s.scene.add(g);
}

// garment: the size's widget folder; top = a shirt (framed chin to hips, the women's plain top hidden under it), else
// pants (framed neck to floor, the body's basic leggings hidden under them); heightM = the body's height, for framing;
// dress (fitting room): the whole person fills the box it is in, head to floor, with this look instead
// belt (women's pants): the belt that holds them up is drawn too
// over (women's pants): a tee worn over them, simulated on the same body; its folder, and the centre and folder of the bodies it
// was made on (she is drawn as that body: the arms are where its sleeves are)
// look (women): hair / brows / skin tone on the body, and the picture framed from the hair down to below the hem
/** key: the tee's own body (outfit.ts); color: the colour she chose (null = the tee's own) */
export type Over = { garment: string; key: string; centre: string; bodyDir: string; color: string | null };
export function View({ garment, top, bodyKey, centre, bodyDir, heightM, look, frame, side, onReach, dress, belt = false, over = null, color = null, heat = false }: { heat?: boolean; color?: string | null; over?: Over | null; belt?: boolean; dress?: Dress | null; side?: { back: boolean; turn: () => void }; garment: string; top: boolean; bodyKey: string; centre: string; bodyDir: string; heightM: number; look?: LookProp | null; frame?: { bot?: number; r?: number; wide: boolean } | null; onReach?: (bot: number, r: number) => void }) {
  const ref = useRef<HTMLDivElement>(null); const [err, setErr] = useState(''), [lookErr, setLookErr] = useState(false), [heatErr, setHeatErr] = useState(false);
  const stage = useRef<Promise<Stage | null> | null>(null);
  const lookRef = useRef<LookProp | null>(null), dressRef = useRef<Dress | null>(null), colourRef = useRef<string | null>(null), full = !!dress;
  const backRef = useRef(!!side?.back);
  const ownBody = bodyDir, overG = over?.garment, overK = over?.key, overC = over?.centre, overB = over?.bodyDir, overColor = over?.color ?? color;
  const soft = bodyDir.includes('women');   // women: a gentler key light and more fill, so the face has no hard shadows round the nose and mouth
  // the page's shared frame (lowest point and widest reach over every shown card, metres, rounded to mm so a re-report
  // never loops); this card reports its own through onReach (a ref: not a picture dependency)
  const fb = frame?.bot != null ? Math.round(frame.bot * 1000) / 1000 : null, fr = Math.round((frame?.r ?? 0) * 1000) / 1000, fw = !!frame?.wide;
  const reachRef = useRef(onReach), frameRef = useRef({ fb, fr, fw });
  // the phone took the 3D drawing away and did not give it back: a plain message with a way back, not a frozen card
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const off = () => setPaused(true), on = () => setPaused(false);
    addEventListener(GL_DEAD, off); addEventListener(GL_RESTORED, on);
    return () => { removeEventListener(GL_DEAD, off); removeEventListener(GL_RESTORED, on); };
  }, []);
  useEffect(() => { lookRef.current = look ?? null; dressRef.current = dress ?? null; colourRef.current = overColor; reachRef.current = onReach; frameRef.current = { fb, fr, fw }; });
  // the renderer: made once per view; drawn only when something changes (a drag, a resize, a new picture), not every frame
  useEffect(() => {
    let dead = false, raf = 0, s: Stage | null = null, ro: ResizeObserver | null = null;
    let renderer: import('three').WebGLRenderer | null = null, onGone = () => {}, cvGone: HTMLCanvasElement | null = null;
    stage.current = (async () => {
      const [THREE, { OrbitControls }] = await Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]);
      if (dead || !ref.current) return null;
      const el = ref.current, r = takeRenderer(THREE); renderer = r;
      const cv = document.createElement('canvas'), to = cv.getContext('2d')!; cvGone = cv;
      cv.style.display = 'block';   // no gap under the canvas: the box keeps its 3:4 size when the canvas is resized
      el.replaceChildren(cv);
      // light (round 2, 16 Dec 2026): a soft sky + key / fill / rim that turn with the camera (the side being looked
      // at is always lit the same way). Women (25 Dec 2026): lower and less in all, white cloth facing up was clipped and hid the collar and the folds
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 3 / 4, 0.1, 20);
      // (women's fitting room: more light from below, a hard line lay under the bust; the dark places come from shadeAll there)
      if (soft && dressRef.current) roomLight(THREE, scene, cam);
      else {
        if (dressRef.current) scene.background = new THREE.Color(ROOM);
        scene.add(new THREE.HemisphereLight(0xffffff, 0xb8afa2, 1.1), cam);
        for (const [c, i, x, y, z] of [[soft ? 0xfffaf5 : 0xfff4e8, soft ? 1.4 : 2.1, 1.6, soft ? 1.4 : 2.2, 2.6], [soft ? 0xf4f3f2 : 0xe6eeff, soft ? 1.0 : 0.7, -2.4, soft ? -0.3 : 0.6, 1.8], [0xffffff, soft ? 1.2 : 1.5, -0.8, 2.4, -3]] as const) {
          const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.target.position.set(0, 0, -3); cam.add(l, l.target);
        }
      }
      const ctl = new OrbitControls(cam, cv); ctl.enablePan = false; ctl.enableZoom = false;
      ctl.minPolarAngle = ctl.maxPolarAngle = Math.PI / 2 - 0.02;
      // one frame; with damping on, ctl.update() asks for the next frame (via 'change') only while the view still moves
      const frame = () => { raf = 0; if (dead) return; if (ctl.enableDamping) ctl.update(); if (soft) roundFresh(THREE, scene); drawView(r, scene, cam, to); };
      const render = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
      ctl.addEventListener('change', render);
      addEventListener(GL_RESTORED, render); onGone = () => removeEventListener(GL_RESTORED, render);
      // sharp enough without drawing 9x the pixels on a phone: pixel ratio at most 1.5 up to 768 px wide or on a touch
      // screen under 1024 px (a big phone turned sideways is wider than 768 px and drew at 2: ~1.8x the pixels), else 2
      let lw = 0, lh = 0, lp = 0;
      const fit = () => {
        const w = el.clientWidth, h = el.clientHeight, pr = crashedBefore() ? 1 : Math.min(devicePixelRatio, innerWidth <= 768 || (TOUCH && innerWidth < 1024) ? 1.5 : 2);   // lighter after a crash
        if (!w || !h || (w === lw && h === lh && pr === lp)) return;
        lw = w; lh = h; lp = pr;
        cv.width = Math.floor(w * pr); cv.height = Math.floor(h * pr); cv.style.width = `${w}px`; cv.style.height = `${h}px`;
        cam.aspect = w / h; cam.updateProjectionMatrix(); render(); if (dressRef.current) s?.ctx?.reframe();
      };
      fit(); ro = new ResizeObserver(fit); ro.observe(el);
      s = { THREE, scene, cam, ctl, content: null, render, ctx: null };
      return s;
    })().catch(e => { if (!dead) setErr(String(e)); return null; });
    return () => {
      dead = true; cancelAnimationFrame(raf); ro?.disconnect(); onGone(); stage.current = null;
      if (s) { s.ctl.dispose(); setContent(s, null); }
      if (cvGone) cvGone.width = cvGone.height = 0;   // its pixels go now, not whenever the garbage collector runs (iOS)
      if (renderer) dropRenderer();
    };
  }, [soft]);
  // the picture: a new size / body loads (from the page's cache when seen before) and replaces the old meshes
  useEffect(() => {
    let dead = false;
    const ready = stage.current, file = (k: string, c = centre) => k === c ? '_base' : k;
    const tee = overG ? { garment: overG, key: overK!, centre: overC!, bodyDir: overB! } : null, bodyDir = tee?.bodyDir ?? ownBody;
    // the two files of this body start at once (with the shared files); dropped if the body changes before they arrive
    const bodyF = wantBody(`${ROOT}/${bodyDir}`, file(tee?.key ?? bodyKey, tee?.centre)), garmentF = wantBody(garment, file(bodyKey)), teeF = tee && wantBody(tee.garment, file(tee.key, tee.centre));
    const bases = Promise.all([loadBase(`${ROOT}/${bodyDir}`), loadBase(garment)]);   // while three.js loads
    // the product's pictures and the body's skin start downloading as soon as their names are known (not after three.js)
    const early: string[] = [];
    bases.then(([b, g]) => {
      if (dead) return;
      const urls = [...new Set(g.base.parts.map(q => q.texture).filter(Boolean))].map(n => texUrl(g.dir, n!));
      if (b.base.parts[0].texture) urls.push(`${b.dir}/${b.base.parts[0].texture}`);
      for (const u of urls) { const v = prefetchTex(u); if (v) early.push(v); }
    }).catch(() => {});
    const heatP = heat ? once(`heat ${garment} ${bodyKey}`, () => gunzip(`${garment}/heat_${bodyKey}.bin.gz`)) : null; heatP?.catch(() => {});   // the fit map's numbers for this size and body
    const teeBase = tee && loadBase(tee.garment); teeBase?.catch(() => {});
    (async () => {
      const s = await ready; if (!s || dead) return;
      setErr(''); setHeatErr(false);   // the size before may have failed
      note(`picture ${garment.split('/').slice(-2).join('/')} on ${bodyKey}`);
      const THREE = s.THREE; if (top) prefetchLook(lookRef.current, THREE);
      const [bodyL, pantsL] = await bases;
      // the product's textures and the body's skin (always in the picture) start now; the body's other textures wait
      // until the framing is known (a part that is hidden or never in the picture is not downloaded)
      const alone = top && full && soft;   // the fitting room, a tee without pants
      const loopsP = belt && !tee ? loadLoops(garment) : Promise.resolve([]); let worn = 0;
      const pantsTP = loadTextures(THREE, pantsL); void loadTextures(THREE, bodyL, i => i === 0);
      const [bodyP, pantsP, teeP, teeL] = await Promise.all([bodyF.p, garmentF.p, teeF?.p, teeBase]);
      if (dead) return;
      const L = lookRef.current, hidden = new Set(L ? L.idx.hide_parts : []);
      // the body's basic layer is under the product; with a look, the body's own (men's) hair is not drawn
      const hide = (p: Part) => p.mesh === (top ? 'Top' : 'Pants') || (!!tee && p.mesh === 'Top') || hidden.has(p.mesh);
      // the body's shape is made once per body and shared by every size card (and kept for going back to it)
      const relax = HANDS && (top || (full && soft)) && !bodyDir.endsWith('_apose');
      const ease = HANDS && full && soft, held = bodyDir.endsWith('_apose');   // held: simulated with the arms far out (snug tees)
      const bodyD = shapeCached(`body ${bodyDir} ${tee?.key ?? bodyKey} ${top} ${!!tee} ${relax} ${full && soft ? `${garment} ${bodyKey} ${tee?.garment}` : full} ${[...hidden].join(',')}`, () => {
        const D = decode(bodyP);
        // relaxed hands (round 4: on; ?hands=0 shows them as simulated): arms-down bodies, body vertices past the knuckles only
        if (relax) relaxHands(partOf(bodyL, D.P, bodyL.base.parts[0].mesh)!, arraysOf(bodyL)[0].idx, heightM, soft ? 0.6 : 1.0, full ? 0.34 : 0.2);
        if (ease) easeArms(partOf(bodyL, D.P, bodyL.base.parts[0].mesh)!, arraysOf(bodyL)[0].idx, heightM, [[pantsP, pantsL], [teeP, teeL]].flatMap(([q, l]) => q && l ? [{ P: decode(q as ArrayBuffer).P, idx: wholeIdx(l as Loaded) }] : []), ...(held ? [HELD.bend, HELD.inward] as const : []));
        if (held && ease) relaxHands(partOf(bodyL, D.P, bodyL.base.parts[0].mesh)!, arraysOf(bodyL)[0].idx, heightM, 0.6, 0.34);   // the hands hang down only now
        if (ease) settleHands(partOf(bodyL, D.P, bodyL.base.parts[0].mesh)!, arraysOf(bodyL)[0].idx, heightM);
        return shapeOf(bodyL, D, hide);
      });
      // tee over pants: the tee moves out over the pants as one sheet and the waistband is pressed in under it, as the men's outfits
      const both = teeP && teeL ? shapeCached(`outfit ${garment} ${tee!.garment} ${tee!.key} ${bodyKey}`, () => {
        const T = decode(teeP), D = decode(pantsP), own = T.P.slice(); layerShirtOverPants([T.P], [D.P]); pushOutsideLegs(T.P, D.P); easeOver(own, T.P);
        let band = 0; for (let i = 1; i < D.P.length; i += 3) band = Math.max(band, D.P[i]);
        overSeat(T.P, band); keepSleeves(own, T.P, wholeIdx(teeL)); evenCloth(T.P, wholeIdx(teeL));
        return { tee: soften(teeL, shapeOf(teeL, T, () => false)), pants: shapeOf(pantsL, D, () => false), skin: uncoveredSkin(partAt(bodyL, bodyD.P, 0), arraysOf(bodyL)[0].idx, D.P) };
      }) : null;
      const gD = both?.pants ?? shapeCached(`garment ${garment} ${bodyDir} ${bodyKey} ${top} ${alone}`, () => {
        const D = decode(pantsP);
        // a top was simulated on the skin: it is moved out over the body's basic leggings (engine.ts pushOutside), or
        // they poke through its hem. Only the shirt moves: the leggings are painted on the skin, so pressing them in
        // under the hem (layerShirtOverPants' pressUnder, made for real jeans) sank them into the body and bare hip
        // skin showed below the hem (men's crew S/M/L, 14 Dec 2026)
        const legs = top ? partOf(bodyL, bodyD.P, 'Pants') : null;
        // and a long hem (mid-thigh) over the thighs below the crotch, which the hip-only push missed (16 Dec 2026)
        if (legs) { pushOutside(D.P, legs); pushOutsideLegs(D.P, legs); }
        if (alone) evenCloth(D.P, wholeIdx(pantsL));
        return alone ? soften(pantsL, shapeOf(pantsL, D, () => false)) : shapeOf(pantsL, D, () => false);
      });
      // the look's brows / lashes / eyes replace the body's own: those wait (hidden, no texture) for the look
      const own = (p: Part) => !!L && (p.mesh === L.idx.face.replaces || p.material === L.idx.face.replaces_material);
      // women's look: from just above the hair to just below the product's lowest point (the whole shirt shows), wide
      // enough for the sleeves when turned. One frame for every card on the page (17 Dec 2026 QA: the zoom changed from
      // size to size): each card reports its own lowest point and reach, and all use the page's lowest and widest;
      // arms-out width when any shown size is drawn arms-out. The page's frame is read when placing the camera
      // (view()), not as a picture dependency: a card reporting its reach used to rebuild every card ~3x (21 Dec 2026)
      let ext: { yTop: number; yBot: number; rMax: number } | null = null;
      if (top && L) {
        let yTop = -Infinity, yBot = Infinity, rMax = 0;
        const body = partOf(bodyL, bodyD.P, bodyL.base.parts[0].mesh)!;
        for (let i = 1; i < body.length; i += 3) yTop = Math.max(yTop, body[i]);
        for (let i = 0; i < gD.P.length; i += 3) { yBot = Math.min(yBot, gD.P[i + 1]); rMax = Math.max(rMax, Math.hypot(gD.P[i], gD.P[i + 2])); }
        ext = { yTop, yBot, rMax };
        reachRef.current?.(yBot, rMax);
      }
      const tvf = Math.tan((s.cam.fov * Math.PI) / 360);
      let headTop = heightM; if (full) { headTop = 0; const Q = partAt(bodyL, bodyD.P, 0); for (let i = 1; i < Q.length; i += 3) headTop = Math.max(headTop, Q[i]); }
      const view = () => {
        // pants: from the floor to just under the chin at every height (a head is about as tall on a
        // short body as on a tall one), with room under the shoes for the turn button
        if (full) { const yTop = headTop + 0.09, yBot = -0.09; return { ty: (yTop + yBot) / 2, dist: Math.max((yTop - yBot) / 2, 0.33 / s.cam.aspect) / tvf + 0.1 }; }
        if (!ext && !top) { const yTop = heightM - 0.235, yBot = -0.16; return { ty: (yTop + yBot) / 2, dist: (yTop - yBot) / 2 / tvf + 0.05 }; }
        if (!ext) return { ty: 0.6 * heightM, dist: 1.05 * heightM };
        const { fb, fr, fw } = frameRef.current;
        let yBot = ext.yBot, rMax = Math.max(ext.rMax, fr);
        if (fb != null) yBot = Math.min(yBot, fb);
        if (fw) rMax = Math.max(rMax, 0.27 * heightM);   // about an arms-out sleeve's reach
        const yTop = ext.yTop + 0.06; yBot -= 0.03;
        return { ty: (yTop + yBot) / 2, dist: Math.max(((yTop - yBot) / 2) / tvf, (rMax + 0.03) / (tvf * 0.75)) * 1.06 + 0.1 };
      };
      // a body part that can come into the picture: some vertex inside the camera's height of view when that vertex is
      // turned toward the camera (the orbit only turns round the upright axis; no zoom, no pan)
      const inPicture = (P: Float32Array, v: { ty: number; dist: number }) => {
        for (let i = 0; i < P.length; i += 3) { const d = v.dist - Math.hypot(P[i], P[i + 2]); if (d <= 0 || Math.abs(P[i + 1] - v.ty) < tvf * d) return true; }
        return false;
      };
      const v0 = view(), parts = bodyL.base.parts;
      const [bodyT, pantsT, teeT] = await Promise.all([loadTextures(THREE, bodyL, i => i === 0 || (!hide(parts[i]) && !own(parts[i]) && inPicture(partAt(bodyL, bodyD.P, i), v0))), pantsTP, teeL ? loadTextures(THREE, teeL) : null]);
      if (dead) return;
      const g = new THREE.Group();
      const bodyG = build(THREE, bodyL, bodyD, bodyT);
      const feetIn = (pos: Float32Array, nor: Float32Array) => {
        const shoes = parts.findIndex(p => p.mesh.startsWith('shoes')); if (shoes < 0) return;
        const S = partAt(bodyL, bodyD.P, shoes); let hi = 0; for (let i = 1; i < S.length; i += 3) hi = Math.max(hi, S[i]); tuckFeet(pos, nor, hi);
      };
      const topAt = top || tee ? -1 : parts.findIndex(p => p.mesh === 'Top');
      if (topAt >= 0 && parts[0].verts === SKIN_VERTS) {   // pants pages, women: her basic top with straight edges
        const band = bandOf(partAt(bodyL, bodyD.P, topAt)), of = (i: number) => bodyG.children.find(o => o.userData.part === i) as import('three').Mesh;
        // long enough to tuck into the pants (a sliver of skin showed above some waistbands), up to 6 cm lower than the patch
        let waist = 0; for (let i = 1; i < gD.P.length; i += 3) waist = Math.max(waist, gD.P[i]);
        band.lo = Math.min(band.lo, Math.max(waist - 0.04, band.lo - 0.06));
        const skin = of(0), topM = of(topAt), torso = torsoMask();
        paintBand(skin.material as import('three').MeshStandardMaterial, skin.geometry, new THREE.BufferAttribute(torso, 1), band, (topM.material as import('three').MeshStandardMaterial).color, full);
        // the skin itself becomes the fabric, evened out as a knit top is; the top's own layer copied every detail of the chest and hid parts of a close waistband
        const d = drapeTop(partAt(bodyL, bodyD.P, 0), arraysOf(bodyL)[0].idx, bodyD.N[0]!, torso, band, Math.max(band.lo, waist));
        feetIn(d.pos, d.nor);
        skin.geometry.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); skin.geometry.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
        topM.visible = false;
      }
      g.add(bodyG); const lower = build(THREE, pantsL, gD, pantsT, INSIDE[soft && top ? (full ? 'room' : 'shaded') : 'lit'], top ? OVER : 0, soft && !top ? SHEEN : 0, alone ? FOLDS : 0, soft && top ? sewn(pantsL, gD.P, alone) : null, alone ? hangs(gD.P, partAt(bodyL, bodyD.P, 0)) : 0); lower.name = alone ? 'tee' : 'pants'; g.add(lower);
      if (full && soft && !alone) {   // the women's fitting room
        let lo = Infinity, hi = -Infinity; for (let i = 1; i < gD.P.length; i += 3) { lo = Math.min(lo, gD.P[i]); hi = Math.max(hi, gD.P[i]); }
        lower.children.forEach(o => legFolds((o as import('three').Mesh).material as import('three').Material, lo, hi));
      }
      if (alone && heatP) {
        // no numbers for this size: the plain tee, and it is said (a missing file took the whole picture away)
        const file = await heatP.catch(() => null); if (dead) { disposeTree(g); return; }
        if (!file) setHeatErr(true);
        const h = file && shapeCached(`heat ${garment} ${bodyKey}`, () => heatOf(file, decode(pantsP).P, wholeIdx(pantsL), FIT_COLLISION_CM.jersey, i => (sewn(pantsL, gD.P, true).seams?.d[i * 3] ?? 1) < 0)); let vo = 0;
        if (h) pantsL.base.parts.forEach((p, i) => { const m = lower.children.find(o => o.userData.part === i) as import('three').Mesh | undefined; if (m) { m.geometry.setAttribute('heat', new THREE.BufferAttribute(h.slice(vo * 2, (vo + p.verts) * 2), 2)); heatLook(m.material as import('three').MeshStandardMaterial, FIT_LEGEND.map(q => q[0]), { ...FABRIC.jersey, collision: FIT_COLLISION_CM.jersey, contact: FIT_CONTACT_CM }); } vo += p.verts; });
      }
      if (alone) { dye(lower, colourRef.current); const skin = bodyG.children.find(o => o.userData.part === 0) as import('three').Mesh, pos = partAt(bodyL, bodyD.P, 0).slice(), nor = bodyD.N[0]!.slice(); feetIn(pos, nor); skin.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); skin.geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        const at = parts.findIndex(p => p.mesh === 'Pants'), legs = bodyG.children.find(o => o.userData.part === at) as import('three').Mesh | undefined;
        if (legs) { const Q = partAt(bodyL, bodyD.P, at).slice(), edge = levelAnkles(Q); legs.geometry.setAttribute('position', new THREE.BufferAttribute(Q, 3)); jerseyLegs(legs.material as import('three').MeshStandardMaterial, edge, 0.275 * heightM); }
      }
      if (both) {
        const T = build(THREE, teeL!, both.tee, teeT!, INSIDE[soft ? (full ? 'room' : 'shaded') : 'lit'], OVER, 0, FOLDS, sewn(teeL!, both.tee.P, full && soft), hangs(both.tee.P, partAt(bodyL, bodyD.P, 0))); T.name = 'tee'; dye(T, colourRef.current); g.add(T);
        const skin = bodyG.children.find(o => o.userData.part === 0) as import('three').Mesh; skin.geometry.setIndex(new THREE.BufferAttribute(both.skin, 1));
        const pos = partAt(bodyL, bodyD.P, 0).slice(); feetIn(pos, bodyD.N[0]!); skin.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));   // a copy: the body is shared
      }
      else if (belt) {
        const loops = await loopsP, cloth = lower.children.map(o => { const m = o as import('three').Mesh, geo = m.geometry; return { P: geo.getAttribute('position').array, uv: geo.getAttribute('uv').array, idx: geo.index!.array, mat: m.material as import('three').Material }; });
        const b = beltGroup(THREE, gD.P, cloth, loops); if (b) { g.add(b); worn = b.children.length; }
        if (dead) { disposeTree(g); return; }
      }
      if (full && soft) {   // fuller cheeks on a fuller body (a copy: the body is shared)
        const skin = bodyG.children.find(o => o.userData.part === 0) as import('three').Mesh, pos = Float32Array.from(skin.geometry.getAttribute('position').array);
        const own = partAt(bodyL, bodyD.P, 0); fullFace(own, heightM, fullness(own, heightM), pos); calmFace(pos, heightM); skin.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      }
      const turn = full && soft ? headTurn(partAt(bodyL, bodyD.P, 0), heightM) : null; if (turn) headTurned(THREE, [bodyG], turn);   // her hair is put on the straight head, then turned the same way
      if (full && soft) {
        const at = parts.findIndex(q => q.mesh.startsWith('shoes')), shoes = bodyG.children.find(o => o.userData.part === at) as import('three').Mesh | undefined;
        if (shoes) { shoes.geometry.setAttribute('shoe', new THREE.BufferAttribute(shoeAt(partAt(bodyL, bodyD.P, at)), 3)); trainers(shoes.material as import('three').MeshStandardMaterial); }
      }
      if (full && soft) {   // her legs closer together (stance.ts), with all that is on them; a tee hangs from the shoulders and stays
        const at = parts.findIndex(q => q.mesh.startsWith('shoes')), legs = partOf(bodyL, bodyD.P, 'Pants');
        const st = legs && at >= 0 ? shapeCached(`stance ${garment} ${bodyDir} ${bodyKey} ${tee?.key}`, () => stanceOf(legs, top ? [] : [gD.P], partAt(bodyL, bodyD.P, at), heightM)) : null;
        if (st) for (const o of [...bodyG.children, ...(top ? [] : lower.children)]) {
          const geo = (o as import('three').Mesh).geometry, q = leanIn(geo.getAttribute('position').array, geo.getAttribute('normal').array, st, heightM, o.parent === bodyG && o.userData.part === 0);
          geo.setAttribute('position', new THREE.BufferAttribute(q.P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(q.N, 3));
        }
      }
      if (full && soft) {   // parts moved into place (the belt's buckle) are left out: their points are not where they are seen
        const ms: import('three').Mesh[] = []; g.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh && m.visible && m.position.lengthSq() === 0 && m.geometry.index && m.geometry.getAttribute('normal')) ms.push(m); });
        shadeAll(THREE, ms, `${garment} ${bodyDir} ${bodyKey} ${tee ? `${tee.garment} ${tee.key}` : ''} ${belt} ${worn}`, both?.tee.P ?? null);
        const Ps = ms.map(m => m.geometry.getAttribute('position').array as Float32Array); let lo = Infinity; for (const P of Ps) for (let i = 1; i < P.length; i += 3) lo = Math.min(lo, P[i]);
        g.add(floorMesh(THREE, Ps, lo)); for (const m of ms) if (!m.name.startsWith('belt')) drawRound(THREE, m);
      }
      // shaders compiled (in parallel where the GPU driver can) before the swap: the first draw of a new product used
      // to stall the page while ~8 shader variants compiled on the main thread
      // bounded: on a context lost meanwhile, three's readiness poll never settles (the card would stay blank). That
      // poll keeps running in three until reload (a small leak, accepted: a lost context ends in the paused card's reload)
      if (gl && !gl.lost) await Promise.race([gl.r.compileAsync(g, s.cam, s.scene).catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
      if (dead) { disposeTree(g); return; }
      setContent(s, g);
      const skin = bodyG.children.find(o => o.userData.part === 0) as import('three').Mesh | undefined;
      const faceOwn = bodyG.children.filter(o => own(parts[o.userData.part])); for (const o of faceOwn) o.visible = false;
      // the camera at the page's current frame, keeping the way the card is turned; a body part the new frame brings
      // into the picture gets its texture then
      const aim = (ang: number) => {
        const v = view();
        s.cam.position.set(Math.sin(ang) * v.dist, v.ty, Math.cos(ang) * v.dist); s.ctl.target.set(0, v.ty, 0); s.ctl.update();
        for (const o of bodyG.children) {
          const m = o as import('three').Mesh, mat = m.material as import('three').MeshStandardMaterial, tn = m.userData.texture as string | null;
          if (!m.visible || !tn || mat.userData.tex || !inPicture(partAt(bodyL, bodyD.P, m.userData.part), v)) continue;
          void loadTex(THREE, `${bodyL.dir}/${tn}`).then(t => { if (t && !dead && !mat.userData.tex) { applyTex(mat, t); mat.needsUpdate = true; s.render(); } });
        }
        s.render();
      };
      const meshOf = (f: (q: Part) => boolean) => (bodyG.children.find(o => f(parts[o.userData.part])) as import('three').Mesh | undefined) ?? null;
      const eyesAt = parts.findIndex(q => /^eyes/i.test(q.material ?? ''));
      s.ctx = { head: full && skin ? { own: { skin, eyes: meshOf(q => /^eyes/i.test(q.material ?? '')), brow: meshOf(q => /eyebrow/i.test(q.mesh)), hair: null }, P: partAt(bodyL, bodyD.P, 0), E: eyesAt >= 0 ? partAt(bodyL, bodyD.P, eyesAt) : null, turn, cheeks: soft ? (Q => { const P = partAt(bodyL, bodyD.P, 0); fullFace(P, heightM, fullness(P, heightM), Q); }) : null } : null,
        bodyP: bodyD.P, bodyIdx: arraysOf(bodyL)[0].idx, garmentP: gD.P, shirtP: both?.tee.P ?? null, skin: (skin?.material as import('three').MeshStandardMaterial) ?? null, skinGeo: top ? skin?.geometry ?? null : null,
        faceOwn, ownTex: n => loadTex(THREE, `${bodyL.dir}/${n}`), look: null, lookKey: '', seq: 0,
        reframe: () => { if (dead) return; const o = s.cam.position.clone().sub(s.ctl.target); aim(Math.atan2(o.x, o.z)); } };
      aim(backRef.current ? Math.PI : 0);   // keeps a turn-around asked before the picture came
      await applyLook(s, L, () => !dead, dressRef.current);
      if (!dead) setLookErr(false);
    })().catch(e => { if (!dead) setErr(String(e)); });
    return () => {
      dead = true; bodyF.drop(); garmentF.drop(); teeF?.drop();
      // early pictures this picture never made: their bytes are let go (a later load downloads them again)
      for (const u of early) if (!cache.has(`tex ${u}`)) cache.delete(`texfile ${u}`);
    };
  }, [garment, top, bodyKey, centre, ownBody, heightM, soft, full, belt, overG, overK, overC, overB, heat]);
  // another colour on the same tee: only its fabric changes, she keeps her pose and her hair
  useEffect(() => { let live = true; stage.current?.then(s => { const T = s?.content?.getObjectByName('tee'); if (live && s && T) { dye(T, overColor); s.render(); } }).catch(() => {}); return () => { live = false; }; }, [overColor]);
  // the page's shared frame changed (another card reported its reach): only the camera moves
  useEffect(() => { stage.current?.then(s => s?.ctx?.reframe()).catch(() => {}); }, [fb, fr, fw]);
  // a new look on the same picture: only the hair / skin change
  const lookOn = !!look, dressKey = dress?.key, hair = look?.hair, skinId = look?.skin, hairColor = look?.hairColor;
  useEffect(() => {
    if (!lookOn) return;
    let dead = false;
    stage.current?.then(s => (s ? applyLook(s, lookRef.current, () => !dead, dressRef.current) : undefined))
      // a hairstyle that did not arrive is said in a corner (the picture itself is fine), until one that does
      .then(() => { if (!dead) setLookErr(false); }, () => { if (!dead) setLookErr(true); });
    return () => { dead = true; };
  }, [lookOn, hair, skinId, hairColor, dressKey]);
  // turn the model half way round (front <-> back), for shoppers who do not find drag-to-turn
  const turnMe = useCallback(async () => {
    backRef.current = !backRef.current;
    const s = await stage.current; if (!s) return;
    const o = s.cam.position.clone().sub(s.ctl.target); o.set(-o.x, o.y, -o.z);
    s.cam.position.copy(s.ctl.target).add(o); s.ctl.update(); s.render();
  }, []);
  // women's pages: one button turns every card, so two sizes are always compared from the same side (26 Dec 2026 review: a
  // new body left one card at the back and the other at the front)
  const sideBack = side?.back;
  useEffect(() => { if (sideBack !== undefined && sideBack !== backRef.current) void turnMe(); }, [sideBack, turnMe]);
  const turn = side ? side.turn : turnMe;
  return <div className={full ? 'absolute inset-0' : 'relative'}>
    <div ref={ref} className={full ? 'h-full w-full' : 'w-full'} style={full ? { overflow: 'hidden' } : { aspectRatio: '3 / 4', background: '#f4efe7', borderRadius: 16, overflow: 'hidden' }}></div>
    {err && <p role="alert" className="absolute inset-0 flex items-center justify-center rounded-2xl p-6 text-center text-xs" style={{ background: '#f4efe7', color: '#b91c1c' }}>This picture could not be loaded. Check your connection and try again.</p>}
    {!err && lookErr && <p role="status" className="absolute left-2 top-2 rounded-lg px-2 py-1 text-[11px]" style={{ background: 'rgba(255,255,255,.92)', color: '#b91c1c' }}>That look could not be loaded. Try again.</p>}
    {!err && heatErr && heat && <p role="status" className="absolute left-1/2 top-16 -translate-x-1/2 rounded-lg px-2 py-1 text-[11px]" style={{ background: 'rgba(255,255,255,.92)', color: '#b91c1c' }}>The fit map is not available for this size. Shown as fabric.</p>}
    {!err && <button type="button" onClick={turn} aria-label={side ? 'Turn every size around' : `Turn size ${garment.split('/').pop()} around`} className="absolute bottom-2 right-2 rounded-full px-2.5 py-1 text-xs before:absolute before:-inset-2.5 before:content-['']"
      style={{ background: 'rgba(255,255,255,.85)', boxShadow: '0 1px 3px rgba(0,0,0,.15)' }}>↻{/* phone, women's page: the words covered the hem and a shoe */}<span className={bodyDir.includes('women') ? 'hidden sm:inline' : ''}> Turn around</span></button>}
    {paused && <button type="button" onClick={reloadLighter} className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm"
      style={{ background: 'rgba(244,239,231,.92)', borderRadius: 16, color: '#1c1917' }}>Your phone paused the 3D picture to save memory. Tap to show it again.</button>}
  </div>;
}
