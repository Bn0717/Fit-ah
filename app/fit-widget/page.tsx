'use client';
// Shop widget prototype ("level 0", 16 Nov 2026): the honest "see your size" picture for ONE pants product, light
// enough for a shop page. Picture for look, numbers for size: two sizes side by side on the grid body nearest to the
// shopper, with the room at the waist, the hem and the slip under each.
//  - Light: the triangles + textures are downloaded once, then one small file per size for that one body
//    (scripts/fitlab/split_bodies.mjs; about 1.1 MB for the first picture instead of 30+ MB).
//  - No mixing: the single nearest simulated body is shown as it was simulated (no blend between bodies).
//  - By waist: when the shopper gives a waist, the body is chosen by height + waist (pants fit at the waist), else by
//    height + chest.
//  - Private: the numbers typed here stay in this page; only the nearest body's file name is requested.
//  - Kill switch: /models/fitlab/widget/<product>/off.json present = the widget shows nothing for that product.
//  - Any product: /fit-widget?p=<folder> reads /models/fitlab/widget/<folder>/info.json (name, brand, sizes, and which
//    body set: men's grid by default, or the women's grid: body "body_women" + its meta), so a brand's product needs
//    no code change (16 Nov 2026, women's bodies).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atLargest, noLarger, hemForHeight, typicalWaist, jeansState, suggestPants, type PantsData, brandPantsSize, nearTape } from '../fit-lab/jeansFit';
import { backHigher, bustFromBra, frontBackWords, chartTooSmall, lengthWords, pushOutside, pushOutsideLegs, ridesUp, suggestTop, type GridMeta } from '../fit-lab/engine';
import { crashedBefore, lastCrash, note, reloadLighter, startGuard } from './crashGuard';
import { SKIN_VERTS, bandOf, drapeTop, paintBand, torsoMask, tuckFeet } from './bandeau';
import WomenInputs, { INPUT, bustOf, rangesOf, readIn, saveIn, waistHipOf, type WomenIn } from './WomenInputs';
import { browColour, HAIR_COLOURS, hairAttributes, hairMaterial, hairShade, nearHair, paintHairline, headFrame, lashColour, pushHairOut, readLook, readPart, relaxHands, saveLook, scalpColour, setHairShade, type LookChoice, type LookIndex, type PackPart } from './look';

const ROOT = '/models/fitlab/widget';
type Info = { name: string; brand: string; sizes: string[]; body?: string; meta?: string; women?: boolean; kind?: 'top' | 'pants'; intended_fit?: string | null;
  body_size?: Record<string, { chest?: [number, number]; waist?: [number, number] }> | null; material?: string | null; sheer?: string | null };
// a top's simulated numbers on each grid body (blender/build_shirt_meta.py, via scripts/fitlab/widget_product.mjs --top)
// pose 'apose': this size was simulated with the arms out (a snug sleeve cannot follow the arm down), so it is drawn
// on the arms-out body, <body dir>_apose (blender/armsdown_apose_pairs.py)
type TopNums = { chest_cm: number; length_cm: number; shoulder_cm: number; hem_cm: number; stretch_p95: number; pose?: 'apose';
  hem_front_cm?: number; hem_back_cm?: number; crotch_cm?: number };
type TopFit = { chart: { chest: number; length: number; shoulder: number } | null; bodies: Record<string, TopNums> };
const PRODUCTS: Record<string, Info> = {
  xin: { name: '"Xin" Denim Biker Pants', brand: 'TNT CO', sizes: ['M', 'L', 'XL', '2XL'] },
};
const MEN_META = '/models/fitlab/bodies/grid/meta.json';
const TONE: Record<string, string> = { green: '#15803d', amber: '#b45309', red: '#b91c1c', blue: '#1d4ed8' };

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
const once = <T,>(k: string, f: () => Promise<T>) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k) as Promise<T>; };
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
// only the textures of the parts that are drawn and can come into the picture (want; default: all): e.g. the women's
// body never downloads its men's hair (hidden by the look) or, for a top framed chin to hips, its shoes
const loadTextures = async (THREE: typeof import('three'), L: { base: { parts: { texture: string | null }[] }; dir: string }, want: (i: number) => boolean = () => true) => {
  const names = [...new Set(L.base.parts.flatMap((p, i) => (p.texture && want(i) ? [p.texture] : [])))];
  return new Map(await Promise.all(names.map(async n => [n, await loadTex(THREE, `${L.dir}/${n}`)] as const)));
};
// women's look packs (./look.ts, blender/hair_pack.py): the list once, a hair / face pack only when it is shown
const LOOK = `${ROOT}/look`;
const HANDS = typeof window === 'undefined' || new URLSearchParams(window.location.search).get('hands') !== '0';   // relaxed hands: on (?hands=0 = as simulated)
const loadLookIndex = () => once('look index', async (): Promise<LookIndex> => {
  const r = await fetch(`${LOOK}/index.json`); if (!r.ok) throw new Error(`look: ${r.status}`); return r.json();
});
type Pack = { base: { parts: PackPart[] }; bin: ArrayBuffer; dir: string; scalp: number[]; scalpColor: number[] | null };
const loadPack = (id: string) => once(`pack ${id}`, async (): Promise<Pack> => {
  const dir = `${LOOK}/${id}`;   // the list and the mesh side by side (no second round trip)
  const [j, bin] = await Promise.all([fetch(`${dir}/pack.json`).then(r => r.json()), gunzip(`${dir}/mesh.bin.gz`)]);
  return { base: { parts: j.parts }, bin, dir, scalp: j.scalp ?? [], scalpColor: j.scalp_color ?? null };
});
// the chosen look's packs (+ their textures, once three.js is here) start downloading beside the body, not after it
function prefetchLook(L: LookProp | null, THREE?: typeof import('three')) {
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
const INSIDE = { lit: { glow: 0.55, shade: 1 }, shaded: { glow: 0, shade: 0.62 } };
const OVER = 0.005;   // 5 mm: the leggings were up to 4 mm outside (XS on 145 cm / bust 80); 3 mm left specks
function build(THREE: typeof import('three'), L: Loaded, sh: Shape, tex: Map<string, Tex | null>, inside: { glow: number; shade: number } | null = null, overM = 0) {
  const { P, N } = sh, arrays = arraysOf(L);
  const group = new THREE.Group(); let vo = 0;
  L.base.parts.forEach((p, pi) => {
    const Np = N[pi];
    if (Np) {
      const g = new THREE.BufferGeometry(), { idx, uv } = arrays[pi];
      g.setAttribute('position', new THREE.BufferAttribute(P.subarray(vo * 3, (vo + p.verts) * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(Np, 3));
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide, color: p.color ? new THREE.Color(p.color[0], p.color[1], p.color[2]) : 0xffffff });
      const t = p.texture ? tex.get(p.texture) : null; if (t) applyTex(mat, t);
      if (inside) {
        mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n\tif (!gl_FrontFacing) { diffuseColor.rgb *= ${inside.shade.toFixed(2)}; totalEmissiveRadiance += diffuseColor.rgb * ${inside.glow.toFixed(2)}; }`);
          if (overM) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
\tvec4 nearer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${overM.toFixed(4)}, 0.0));
\tgl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
        };
        mat.customProgramCacheKey = () => `fitah-inside ${inside.glow} ${inside.shade} ${overM}`;
      }
      const m = new THREE.Mesh(g, mat); m.name = p.mesh; m.userData.part = pi; m.userData.material = p.material; m.userData.texture = p.texture;
      group.add(m);
    }
    vo += p.verts;
  });
  return group;
}

// ONE WebGL renderer for the whole page, off screen: each view draws its scene into it and copies the picture into its
// own plain 2D canvas (a phone allows only a few WebGL contexts; ?all=1 had 8, each with its own copy of every texture).
// Kept while any view is on the page.
type Three = typeof import('three');
let gl: { r: import('three').WebGLRenderer; users: number; lost: boolean } | null = null;
const drawSize = { x: 0, y: 0 };   // the shared renderer's size (it only grows)
const TOUCH = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const KEPT = 'fitah.widget.kept';
const DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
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
function DebugBox() {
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
  ctx: { bodyP: Float32Array; bodyIdx: ArrayLike<number>; garmentP: Float32Array; skin: import('three').MeshStandardMaterial | null; skinGeo: import('three').BufferGeometry | null; faceOwn: import('three').Object3D[]; ownTex: (name: string) => Promise<Tex | null>; look: import('three').Group | null; lookKey: string; seq: number; reframe: () => void } | null;
};
type LookProp = { idx: LookIndex; hair: string; skin: string; hairColor: string };
const disposeTree = (g: import('three').Object3D) => g.traverse(o => {
  const m = o as import('three').Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as import('three').Material).dispose(); }
});
// one look pack placed on a body by its head frame (shared textures; hair cards cut out by their alpha)
// hair: the hair shading (look.ts hairMaterial) on the body's scalp; null = brows / lashes / eyes
async function packGroup(s: Stage, id: string, fr: { o: number[]; s: number[] }, push: ((P: Float32Array) => void) | null,
  hair: { bodyP: Float32Array; toneT: number; colour: readonly number[] | null } | null = null) {
  const THREE = s.THREE, pk = await loadPack(id), tex = await loadTextures(THREE, pk);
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
      mat.alphaTest = 0.4;
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D( map, vMapUv ).a;'); };
      mat.customProgramCacheKey = () => 'fitah-lash';
    }
    if (p.name === 'eyes' && real && mat instanceof THREE.MeshStandardMaterial) {
      // round 6: brighter whites (a glow from their own texture was tried: it lit the brown irises red)
      // and the texture's red-brown irises (they read as red on a phone) turned to a warm brown
      mat.color.setRGB(0.88, 0.85, 0.81);
      mat.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
	vec4 eTex = texture2D( map, vMapUv );
	float eM = max( eTex.r, max( eTex.g, eTex.b ) ), eL = dot( eTex.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float eS = ( eM - min( eTex.r, min( eTex.g, eTex.b ) ) ) / max( eM, 1e-3 );   // saturation: the whites have little
	eTex.rgb = mix( eTex.rgb, eL * vec3( 1.5, 1.0, 0.6 ), smoothstep( 0.25, 0.6, eS ) );
	diffuseColor *= eTex;`);
      };
      mat.customProgramCacheKey = () => 'fitah-eyes';
    }
    const m = new THREE.Mesh(geo, mat); m.name = p.name; g.add(m);
  }
  return g;
}
// a hair-coloured scalp under the hair cards (the pack lists the body's head vertices it covers), 1.5 mm out from
// the skin, so light skin does not show through the gaps between cards or along a jagged hairline
async function scalpMesh(s: Stage, id: string, c: NonNullable<Stage['ctx']>, fr: { o: number[] }, toneT: number, colour: readonly number[] | null) {
  const THREE = s.THREE, pk = await loadPack(id), on = new Set(pk.scalp), tri: number[] = [];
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
async function applyLook(s: Stage, L: LookProp | null, alive: () => boolean) {
  const c = s.ctx; if (!c || !L) return;
  const seq = ++c.seq;   // a newer choice made while this one downloads wins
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
// look (women): hair / brows / skin tone on the body, and the picture framed from the hair down to below the hem
// phones only, one above the cards: stacks them full width ("Bigger pictures") or back side by side; shown while any
// card has a picture, and always while on (so it can be turned off when new numbers hide every picture)
function BigToggle({ big, setBig, show }: { big: boolean; setBig: (f: (b: boolean) => boolean) => void; show: boolean }) {
  if (!show && !big) return null;
  return <div className="flex justify-end sm:hidden"><button type="button" onClick={() => setBig(b => !b)} className="-my-1.5 px-2 py-1.5 text-xs underline" style={{ color: '#57534e' }}>{big ? 'Side by side' : 'Bigger pictures'}</button></div>;
}
function View({ garment, top, bodyKey, centre, bodyDir, heightM, look, frame, side, onReach }: { side?: { back: boolean; turn: () => void }; garment: string; top: boolean; bodyKey: string; centre: string; bodyDir: string; heightM: number; look?: LookProp | null; frame?: { bot?: number; r?: number; wide: boolean } | null; onReach?: (bot: number, r: number) => void }) {
  const ref = useRef<HTMLDivElement>(null); const [err, setErr] = useState('');
  const stage = useRef<Promise<Stage | null> | null>(null);
  const lookRef = useRef<LookProp | null>(null);
  const backRef = useRef(!!side?.back);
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
  useEffect(() => { lookRef.current = look ?? null; reachRef.current = onReach; frameRef.current = { fb, fr, fw }; });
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
      const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0xb8afa2, 1.1));
      const cam = new THREE.PerspectiveCamera(28, 3 / 4, 0.1, 20); scene.add(cam);
      for (const [c, i, x, y, z] of [[soft ? 0xfffaf5 : 0xfff4e8, soft ? 1.4 : 2.1, 1.6, soft ? 1.4 : 2.2, 2.6], [soft ? 0xf4f3f2 : 0xe6eeff, soft ? 1.0 : 0.7, -2.4, soft ? -0.3 : 0.6, 1.8], [0xffffff, soft ? 1.2 : 1.5, -0.8, 2.4, -3]] as const) {
        const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.target.position.set(0, 0, -3); cam.add(l, l.target);
      }
      const ctl = new OrbitControls(cam, cv); ctl.enablePan = false; ctl.enableZoom = false;
      ctl.minPolarAngle = ctl.maxPolarAngle = Math.PI / 2 - 0.02;
      // one frame; with damping on, ctl.update() asks for the next frame (via 'change') only while the view still moves
      const frame = () => { raf = 0; if (dead) return; if (ctl.enableDamping) ctl.update(); drawView(r, scene, cam, to); };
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
        cam.aspect = w / h; cam.updateProjectionMatrix(); render();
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
    const ready = stage.current, file = (k: string) => k === centre ? '_base' : k;
    // the two files of this body start at once (with the shared files); dropped if the body changes before they arrive
    const bodyF = wantBody(`${ROOT}/${bodyDir}`, file(bodyKey)), garmentF = wantBody(garment, file(bodyKey));
    const bases = Promise.all([loadBase(`${ROOT}/${bodyDir}`), loadBase(garment)]);   // while three.js loads
    // the product's pictures and the body's skin start downloading as soon as their names are known (not after three.js)
    const early: string[] = [];
    bases.then(([b, g]) => {
      if (dead) return;
      const urls = [...new Set(g.base.parts.map(q => q.texture).filter(Boolean))].map(n => `${g.dir}/${n}`);
      if (b.base.parts[0].texture) urls.push(`${b.dir}/${b.base.parts[0].texture}`);
      for (const u of urls) { const v = prefetchTex(u); if (v) early.push(v); }
    }).catch(() => {});
    (async () => {
      const s = await ready; if (!s || dead) return;
      note(`picture ${garment.split('/').slice(-2).join('/')} on ${bodyKey}`);
      const THREE = s.THREE; if (top) prefetchLook(lookRef.current, THREE);
      const [bodyL, pantsL] = await bases;
      // the product's textures and the body's skin (always in the picture) start now; the body's other textures wait
      // until the framing is known (a part that is hidden or never in the picture is not downloaded)
      const pantsTP = loadTextures(THREE, pantsL); void loadTextures(THREE, bodyL, i => i === 0);
      const [bodyP, pantsP] = await Promise.all([bodyF.p, garmentF.p]);
      if (dead) return;
      const L = lookRef.current, hidden = new Set(L ? L.idx.hide_parts : []);
      // the body's basic layer is under the product; with a look, the body's own (men's) hair is not drawn
      const hide = (p: Part) => p.mesh === (top ? 'Top' : 'Pants') || hidden.has(p.mesh);
      // the body's shape is made once per body and shared by every size card (and kept for going back to it)
      const relax = HANDS && top && !bodyDir.endsWith('_apose');
      const bodyD = shapeCached(`body ${bodyDir} ${bodyKey} ${top} ${relax} ${[...hidden].join(',')}`, () => {
        const D = decode(bodyP);
        // relaxed hands (round 4: on; ?hands=0 shows them as simulated): arms-down bodies, body vertices past the knuckles only
        if (relax) relaxHands(partOf(bodyL, D.P, bodyL.base.parts[0].mesh)!, arraysOf(bodyL)[0].idx, heightM, soft ? 0.6 : 1.0);
        return shapeOf(bodyL, D, hide);
      });
      const gD = shapeCached(`garment ${garment} ${bodyDir} ${bodyKey} ${top}`, () => {
        const D = decode(pantsP);
        // a top was simulated on the skin: it is moved out over the body's basic leggings (engine.ts pushOutside), or
        // they poke through its hem. Only the shirt moves: the leggings are painted on the skin, so pressing them in
        // under the hem (layerShirtOverPants' pressUnder, made for real jeans) sank them into the body and bare hip
        // skin showed below the hem (men's crew S/M/L, 14 Dec 2026)
        const legs = top ? partOf(bodyL, bodyD.P, 'Pants') : null;
        // and a long hem (mid-thigh) over the thighs below the crotch, which the hip-only push missed (16 Dec 2026)
        if (legs) { pushOutside(D.P, legs); pushOutsideLegs(D.P, legs); }
        return shapeOf(pantsL, D, () => false);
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
      const view = () => {
        // pants: from the floor to just under the chin at every height (a head is about as tall on a
        // short body as on a tall one), with room under the shoes for the turn button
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
      const [bodyT, pantsT] = await Promise.all([loadTextures(THREE, bodyL, i => i === 0 || (!hide(parts[i]) && !own(parts[i]) && inPicture(partAt(bodyL, bodyD.P, i), v0))), pantsTP]);
      if (dead) return;
      const g = new THREE.Group();
      const bodyG = build(THREE, bodyL, bodyD, bodyT);
      const topAt = top ? -1 : parts.findIndex(p => p.mesh === 'Top');
      if (topAt >= 0 && parts[0].verts === SKIN_VERTS) {   // pants pages, women: her basic top with straight edges
        const band = bandOf(partAt(bodyL, bodyD.P, topAt)), of = (i: number) => bodyG.children.find(o => o.userData.part === i) as import('three').Mesh;
        // long enough to tuck into the pants (a sliver of skin showed above some waistbands), up to 6 cm lower than the patch
        let waist = 0; for (let i = 1; i < gD.P.length; i += 3) waist = Math.max(waist, gD.P[i]);
        band.lo = Math.min(band.lo, Math.max(waist - 0.04, band.lo - 0.06));
        const skin = of(0), topM = of(topAt), torso = torsoMask();
        paintBand(skin.material as import('three').MeshStandardMaterial, skin.geometry, new THREE.BufferAttribute(torso, 1), band, (topM.material as import('three').MeshStandardMaterial).color);
        // the skin itself becomes the fabric, evened out as a knit top is; the top's own layer copied every detail of the chest and hid parts of a close waistband
        const d = drapeTop(partAt(bodyL, bodyD.P, 0), arraysOf(bodyL)[0].idx, bodyD.N[0]!, torso, band, Math.max(band.lo, waist));
        const shoes = parts.findIndex(p => p.mesh.startsWith('shoes'));
        if (shoes >= 0) { const S = partAt(bodyL, bodyD.P, shoes); let hi = 0; for (let i = 1; i < S.length; i += 3) hi = Math.max(hi, S[i]); tuckFeet(d.pos, d.nor, hi); }
        skin.geometry.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); skin.geometry.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
        topM.visible = false;
      }
      g.add(bodyG); g.add(build(THREE, pantsL, gD, pantsT, INSIDE[soft && top ? 'shaded' : 'lit'], top ? OVER : 0));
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
      s.ctx = { bodyP: bodyD.P, bodyIdx: arraysOf(bodyL)[0].idx, garmentP: gD.P, skin: (skin?.material as import('three').MeshStandardMaterial) ?? null, skinGeo: top ? skin?.geometry ?? null : null,
        faceOwn, ownTex: n => loadTex(THREE, `${bodyL.dir}/${n}`), look: null, lookKey: '', seq: 0,
        reframe: () => { if (dead) return; const o = s.cam.position.clone().sub(s.ctl.target); aim(Math.atan2(o.x, o.z)); } };
      aim(backRef.current ? Math.PI : 0);   // keeps a turn-around asked before the picture came
      await applyLook(s, L, () => !dead);
    })().catch(e => { if (!dead) setErr(String(e)); });
    return () => {
      dead = true; bodyF.drop(); garmentF.drop();
      // early pictures this picture never made: their bytes are let go (a later load downloads them again)
      for (const u of early) if (!cache.has(`tex ${u}`)) cache.delete(`texfile ${u}`);
    };
  }, [garment, top, bodyKey, centre, bodyDir, heightM, soft]);
  // the page's shared frame changed (another card reported its reach): only the camera moves
  useEffect(() => { stage.current?.then(s => s?.ctx?.reframe()).catch(() => {}); }, [fb, fr, fw]);
  // a new look on the same picture: only the hair / skin change
  const lookOn = !!look, hair = look?.hair, skinId = look?.skin, hairColor = look?.hairColor;
  useEffect(() => {
    if (!lookOn) return;
    let dead = false;
    stage.current?.then(s => (s ? applyLook(s, lookRef.current, () => !dead) : undefined)).catch(e => { if (!dead) setErr(String(e)); });
    return () => { dead = true; };
  }, [lookOn, hair, skinId, hairColor]);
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
  return <div className="relative">
    <div ref={ref} className="w-full" style={{ aspectRatio: '3 / 4', background: '#f4efe7', borderRadius: 16, overflow: 'hidden' }}>{err && <p className="p-3 text-xs" style={{ color: '#b91c1c' }}>{err}</p>}</div>
    {!err && <button type="button" onClick={turn} aria-label={side ? 'Turn every size around' : `Turn size ${garment.split('/').pop()} around`} className="absolute bottom-2 right-2 rounded-full px-2.5 py-1 text-xs before:absolute before:-inset-2.5 before:content-['']"
      style={{ background: 'rgba(255,255,255,.85)', boxShadow: '0 1px 3px rgba(0,0,0,.15)' }}>↻{/* phone, women's page: the words covered the hem and a shoe */}<span className={bodyDir.includes('women') ? 'hidden sm:inline' : ''}> Turn around</span></button>}
    {paused && <button type="button" onClick={reloadLighter} className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm"
      style={{ background: 'rgba(244,239,231,.92)', borderRadius: 16, color: '#1c1917' }}>Your phone paused the 3D picture to save memory. Tap to show it again.</button>}
  </div>;
}


// a value that follows v once v has stopped changing for ms; the first change after a quiet spell is taken at once, and
// a new `reset` (the product's inputs have just loaded) takes v at once
function useSettled<T>(v: T, ms: number, reset: string): T {
  const [settled, setSettled] = useState(v), [seen, setSeen] = useState(reset);
  const last = useRef(-Infinity), key = JSON.stringify(v), cur = useRef(v), first = useRef(true);
  if (seen !== reset) { setSeen(reset); setSettled(v); }
  useEffect(() => { cur.current = v; });
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const now = performance.now(), quiet = now - last.current > ms; last.current = now;
    // a phone waits for the finger to rest (300 ms, no instant first step): a drag's first value is stale at once, and
    // each new body on a phone is ~0.1-0.3 s of work that made the slider stutter
    const t = setTimeout(() => setSettled(cur.current), TOUCH ? 2 * ms : quiet ? 0 : ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return seen !== reset ? v : settled;
}

export default function FitWidget() {
  useEffect(() => startGuard(), []);   // notices an out-of-memory kill on the next load (crashGuard.ts)
  // the product folder from ?p= (letters, digits, - and _ only: it becomes part of a file path)
  // (read once on the client; the server renders nothing until the product's info has loaded, so no mismatch)
  const [product] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('p') ?? 'xin';
    return /^[a-z0-9_-]{1,64}$/i.test(p) ? p : 'xin';
  });
  // ?all=1: every size of a top side by side (QA / merchant review), not only the suggested one and its neighbour
  const [showAll] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('all') === '1');
  // the size shown beside the suggestion when she picks one to compare, for the body it was picked on (another body =
  // the widget's own choice again; null = the widget's choice)
  const [cmpPick, setCmpPick] = useState<{ key: string; z: string } | null>(null);
  // phones: one picture full width on request (two side by side are about 165 px wide at 375)
  // phones: two cards side by side are ~165 px wide; 'Bigger' stacks them full width (one mode for every card)
  const [big, setBig] = useState(false);
  const [back, setBack] = useState(false), side = useMemo(() => ({ back, turn: () => setBack(b => !b) }), [back]);   // front / back of every card (women)
  // each shown card's own lowest point and reach (metres), keyed product|body|size: the shared frame (View)
  const [reach, setReach] = useState<Record<string, { bot: number; r: number }>>({});
  const [info, setInfo] = useState<Info | null>(null);
  const [meta, setMeta] = useState<GridMeta | null>(null); const [pants, setPants] = useState<PantsData | null>(null);
  const [off, setOff] = useState(false);
  // what was typed before a "paused" card's reload comes back (women's inputs are kept on the device anyway)
  const [kept] = useState(() => {
    try { const v = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null'); sessionStorage.removeItem(KEPT); return v; } catch { return null; }
  });
  const [height, setHeight] = useState<number>(kept?.height ?? 175), [chest, setChest] = useState<number>(kept?.chest ?? 101);
  const [waist, setWaist] = useState<string>(kept?.waist ?? ''), [hip, setHip] = useState<string>(kept?.hip ?? ''), [belt, setBelt] = useState<boolean>(kept?.belt ?? true);
  const keptRef = useRef({ height, chest, waist, hip, belt });
  useEffect(() => { keptRef.current = { height, chest, waist, hip, belt }; });
  useEffect(() => {
    const save = () => { try { sessionStorage.setItem(KEPT, JSON.stringify(keptRef.current)); } catch { /* private mode */ } };
    addEventListener('fitah-before-reload', save); return () => removeEventListener('fitah-before-reload', save);
  }, []);
  const [bra, setBra] = useState('');   // optional bra size: estimates the bust for women who do not know it in cm
  useEffect(() => {
    if (!product) return;
    const use = (j: Info | null) => {
      setInfo(j);
      // women's pants start from the numbers she gave on a shirt page (none saved: 160 cm, 70B); after a reload of a
      // paused card, from what was typed here
      if (j?.women && j.kind !== 'top' && !kept) {
        const v = readIn();
        setHeight(v.h); setChest(Math.round(bustOf(v)?.bust ?? v.bust)); setWaist(v.waist ? `${v.waist}` : ''); setHip(v.hip ? `${v.hip}` : '');
      }
    };
    fetch(`${ROOT}/${product}/info.json`).then(r => (r.ok ? r.json() : null)).then((j: Info | null) => use(j ?? PRODUCTS[product] ?? null))
      .catch(() => use(PRODUCTS[product] ?? null));
  }, [product, kept]);
  const women = !!info?.women, isTop = info?.kind === 'top';
  // women's tops: height + bra size (or bust) pick the body; shape / waist / hips only feed the honest notes (WomenInputs.tsx)
  const wIn = women && isTop;
  const [wi, setWi] = useState<WomenIn>(readIn);
  // the shirt's length in her units (inches beside cm once she picked ft/in)
  const lenTxt = (cm: number) => wIn && wi.unit === 'ft' ? `${cm.toFixed(0)} cm / ${(cm / 2.54).toFixed(0)} in` : `${cm.toFixed(0)} cm`;
  // saved on this device at most every 0.3 s (a slider drag changes it many times a second), and when she leaves
  const saveT = useRef<{ t: ReturnType<typeof setTimeout> | null; v: WomenIn | null }>({ t: null, v: null });
  const flushSave = () => { const q = saveT.current; if (q.t) clearTimeout(q.t); q.t = null; if (q.v) saveIn(q.v); q.v = null; };
  const changeWi = (v: WomenIn) => { setWi(v); const q = saveT.current; q.v = v; if (!q.t) q.t = setTimeout(flushSave, 300); };
  useEffect(() => { addEventListener('pagehide', flushSave); return () => { removeEventListener('pagehide', flushSave); flushSave(); }; }, []);
  const wBust = bustOf(wi)?.bust ?? wi.bust;
  // the body + sizes follow her numbers once they settle (0.15 s after the last change): a slider drag crosses many
  // bodies and each one would be downloaded and built; the slider itself moves at once
  const rawIn = [wIn ? wi.h : height, wIn ? wBust : chest, waist, hip] as const;
  const [hUse, cUse, waistUse, hipUse] = useSettled(rawIn, 150, `${!!info} ${wIn}`);
  // a phone waits for the finger to rest (useSettled): a small note says the change was seen
  const pendingIn = TOUCH && JSON.stringify(rawIn) !== JSON.stringify([hUse, cUse, waistUse, hipUse]);
  // women's look (hair, skin tone): the list loads with the product; the choice is remembered on this device. The
  // pictures wait for the list (else the body's men's hair would flash), but a list that fails is simply not used
  const [lookIdx, setLookIdx] = useState<LookIndex | null>(null), [lookDone, setLookDone] = useState(false);
  const [look, setLook] = useState<LookChoice | null>(null), [lookOpen, setLookOpen] = useState(false);
  useEffect(() => {
    if (!women) return;   // pants are framed chest down: her skin tone only
    loadLookIndex().then(ix => { setLookIdx(ix); setLook(readLook(ix)); }, () => {}).finally(() => setLookDone(true));
  }, [women]);
  const choose = (c: Partial<LookChoice>) => setLook(l => { if (!l) return l; const n = { ...l, ...c }; saveLook(n); return n; });
  const lookProp = useMemo(() => (women && lookIdx && look ? { idx: lookIdx, ...look } : null), [women, lookIdx, look]);
  useEffect(() => { if (isTop) prefetchLook(lookProp); }, [isTop, lookProp]);
  const [tops, setTops] = useState<Record<string, TopFit> | null>(null);
  const [hasDrop, setHasDrop] = useState(true);
  useEffect(() => {
    if (!product || !info) return;
    fetch(`${ROOT}/${product}/off.json`).then(r => setOff(r.ok)).catch(() => {});
    (async () => {
      // the body list and every size's numbers at the same time (they waited on each other: one round trip more)
      const mP: Promise<GridMeta> = fetch(info.meta ?? MEN_META).then(r => r.json());
      if (info.kind === 'top') {
        const [m, t] = await Promise.all([mP, Promise.all(info.sizes.map(async z => [z, await (await fetch(`${ROOT}/${product}/${z}/fit.json`)).json()]))]);
        setMeta(m); setTops(Object.fromEntries(t)); return;
      }
      const ld = async (mode: string) => Object.fromEntries(await Promise.all(info.sizes.map(async z => {
        const r = await fetch(`${ROOT}/${product}/${mode}/${z}/fit.json`); return [z, r.ok ? await r.json() : null];
      })));
      // elastic-waist pants are simulated once (the elastic holds them up): no "without a belt" version
      const [m, b, d0] = await Promise.all([mP, ld('belt'), ld('drop')]), noDrop = Object.values(d0).every(v => !v);
      setHasDrop(!noDrop);
      setMeta(m); setPants({ name: info.name, sizes: b, belt: b, drop: noDrop ? b : d0 } as PantsData);
    })().catch(() => {});
  }, [product, info]);

  // the nearest simulated body: by height + the tape numbers given (waist and / or hips: pants fit there), else
  // height + chest (bust)
  // a top's bodies: every body simulated in ANY size (the plus-size rows are simulated in the large sizes only)
  const topKeys = useMemo(() => tops && info ? [...new Set(info.sizes.flatMap(z => Object.keys(tops[z]?.bodies ?? {})))] : [], [tops, info]);
  // pants too: the plus-size bodies are simulated in the sizes that can reach their waist only (stage 7, 20 Dec 2026)
  const pantsKeys = useMemo(() => pants && info ? [...new Set(info.sizes.flatMap(z => Object.keys(pants.sizes[z]?.bodies ?? {})))] : [], [pants, info]);
  // women's pants, no waist typed, bust past the bodies these pants were simulated on: a typical waist for her height + bust
  // sizes them, not the slimmer model's (jeansFit.ts typicalWaist)
  const guessW = useMemo(() => {
    if (!women || isTop || !meta || !pantsKeys.length || +waistUse > 0) return null;
    return cUse > Math.max(...pantsKeys.map(k => meta.body[k]?.chest ?? 0)) + 3 ? typicalWaist(meta, hUse, cUse) : null;
  }, [women, isTop, meta, pantsKeys, waistUse, hUse, cUse]);
  const waistFor = +waistUse > 0 ? +waistUse : guessW;
  const pick = useMemo(() => {
    if (!meta || !info || !(isTop ? tops : pants)) return null;
    // a top fits at the chest: the tape waist / hips are not used for it
    const keys = isTop ? topKeys : pantsKeys;
    const w = !isTop ? waistFor : null, hp = !isTop && +hipUse > 0 ? +hipUse : null;
    let best: { k: string; d: number } | null = null;
    for (const k of keys) {
      const b = meta.body[k]; if (!b) continue;
      const d = Math.abs(b.height - hUse) / 5 + (w === null && hp === null ? Math.abs(b.chest - cUse) / 5
        : (w !== null ? Math.abs((b.waist ?? 0) - w) / 4 : 0) + (hp !== null ? Math.abs((b.hip ?? 0) - hp) / 4 : 0));
      if (!best || d < best.d) best = { k, d };
    }
    return best && { key: best.k, body: meta.body[best.k], byTape: +waistUse > 0 && !isTop || hp !== null };
  }, [meta, pants, tops, isTop, hUse, cUse, waistUse, waistFor, hipUse, info, topKeys, pantsKeys]);

  const rows = useMemo(() => {
    if (!meta || !pants || !pick || !info) return [];
    const st = (z: string) => jeansState(meta, pants, z, belt, pick.body.height, pick.body.chest, null, null, 0, { waist: waistFor, hip: +hipUse > 0 ? +hipUse : null, atBand: women });
    const all = info.sizes.map(z => ({ z, st: st(z) }));
    // "your size" (jeansFit.ts suggestPants), shown with the next size up (or down at the top)
    const i = suggestPants(all.map(r => r.st), women);
    if (i < 0) return all.slice(0, 2).map(r => ({ ...r, yours: false }));
    const judged = all.map((r, k) => ({ k, n: r.st?.now })).filter(x => x.n);
    // beside it: the next size up, unless that one was never judged (no numbers) and i is the largest judged size
    const c = women && cmpPick && cmpPick.key === pick.key ? info.sizes.indexOf(cmpPick.z) : -1;   // the size she chose to compare
    // women: the next size up has no picture but the one below has: show that one, not an empty box
    const below = women && !!all[i + 1]?.st?.hide && !!all[i - 1]?.st && !all[i - 1].st!.hide;
    const br = women ? brandPantsSize(info.body_size, info.sizes, waistFor ?? pick.body.waist ?? null) : -1;   // the brand's own size for her: the one worth comparing
    const j = c >= 0 && c !== i ? c : br >= 0 && br !== i && all[br].st && !all[br].st!.hide ? br : below ? i - 1 : i + 1 < all.length && (all[i + 1].st?.now || !judged.length || i !== judged[judged.length - 1].k) ? i + 1 : i - 1;
    // no "suggested" on a size that does not fit her (every size too small: the largest is shown, said in a note)
    const ok = !!all[i].st?.now && all[i].st!.now!.tone !== 'red' && !all[i].st!.looseElastic;
    return [{ ...all[i], yours: ok }, ...(j >= 0 ? [{ ...all[j], yours: false }] : [])].sort((a, b) => info.sizes.indexOf(a.z) - info.sizes.indexOf(b.z));
  }, [meta, pants, pick, belt, waistFor, hipUse, info, women, cmpPick]);

  // a top: chest room on this body -> the fit tier (engine.ts fitTier, the same words as the fitting room); suggested =
  // the brand's size for this chest (its body size chart, info.body_size), or the next size up if that one is stretched
  // on this body; with no chart, the smallest size that reaches the fit the brand designed it for (intended_fit) and is
  // not stretched (engine.ts suggestTop); shown with the next size up
  const topRows = useMemo(() => {
    if (!isTop || !tops || !pick || !info) return [];
    // with the size's chart girth: a sim girth far off it (an arms-out sim, a failed drape) is not trusted (engine.ts)
    const nums = info.sizes.map(z => { const n = tops[z]?.bodies[pick.key]; return n ? { ...n, chart_cm: tops[z]?.chart ? tops[z]!.chart!.chest * 2 : undefined } : null; });
    // women too, bust read on the brand's chart: these Uniqlo tees are unisex and "follow men's sizing"; women's reviews
    // (6 Dec 2026: 171 cm / 60 kg -> S, 175 / 63 -> M, ~157 -> S) match the chart, the simulation rule was 1-2 sizes big
    const ranges = info.body_size ? info.sizes.map(z => info.body_size?.[z]?.chest ?? null) : null;
    // the room is measured on her own bust once it is more than 3 cm from the drawn body's (a bust of 125 read on the 106
    // body would read 19 cm too roomy); closer, the drawn body's keeps the room numbers matching the picture. The brand's
    // chart always reads her own bust (112 is XXL, not the 106 body's XL; 17 Dec 2026 accuracy review)
    const her = cUse ?? pick.body.chest;
    // the room now comes from the brand chart (garment chest), so it is always measured on her own bust (17 Dec 2026
    // review: within 3 cm the drawn body's bust was used, off by up to 3 cm right at the 6 cm "tight in places" line)
    const bc = nums.some(n => n?.chart_cm != null) || Math.abs(her - pick.body.chest) > 3 ? her : pick.body.chest;
    const sg = suggestTop(nums, bc, info.intended_fit ?? 'Regular', ranges, her);
    const all = info.sizes.map((z, k) => {
      const r = sg.rows[k];
      return r ? { z, n: nums[k], ease: r.ease, label: (r.pulls ? `${r.label}; may feel close at the shoulders or sleeves` : r.label)
        // the picture far off the brand's measurements (an arms-out sim, a failed drape): the words follow the brand, and
        // say the picture does not (17 Dec 2026 review: "6 cm too small" beside a shirt drawn 36 cm roomy)
        + (r.fromChart && !r.tooSmall && nums[k] ? (nums[k]!.chest_cm > nums[k]!.chart_cm! ? '. It fits snugger than the picture shows' : '. It fits looser than the picture shows') : ''), tier: r.tier, color: r.color, tight: r.tight, tooSmall: r.tooSmall, onChart: !!ranges?.[k] && her >= ranges[k]![0] && her <= ranges[k]![1], closer: null as { z: string; ease: number; label: string } | null, noSim: null as ReturnType<typeof chartTooSmall> }
        : { z, n: null, ease: 0, label: '', tier: '', color: '', tight: false, tooSmall: false, onChart: false, closer: null, noSim: women ? chartTooSmall(tops[z]?.chart ? tops[z]!.chart!.chest * 2 : null, her) : null };
    });
    const i = sg.index;
    // the size below the suggestion when it also reaches the intended fit on this body (not tight): said beside the
    // suggestion, so a shopper who sees it called "Regular" knows why the brand's size is still the pick
    const lo = i > 0 ? all[i - 1] : null;
    const TN = ['compression', 'slim', 'regular', 'relaxed', 'oversized'], want = TN.indexOf((info.intended_fit ?? 'Regular').toLowerCase());
    const closer = lo && lo.n && !lo.tight && TN.indexOf(lo.tier.toLowerCase()) >= want && !lo.label.startsWith('Between Slim') ? { z: lo.z, ease: lo.ease, label: lo.label } : null;
    if (i >= 0) all[i] = { ...all[i], closer };
    if (showAll) return all.map((r, k) => ({ ...r, yours: k === i }));
    if (i < 0) return all.slice(0, 2).map(r => ({ ...r, yours: false }));
    // beside it: the brand's other size when the chest is between two (e.g. bust 88 = S or M), else the next size up
    const c = cmpPick && cmpPick.key === pick.key ? info.sizes.indexOf(cmpPick.z) : -1;
    const j = c >= 0 && c !== i ? c : sg.alt >= 0 ? sg.alt : i + 1 < all.length ? i + 1 : i - 1;
    return [{ ...all[i], yours: true }, ...(j >= 0 ? [{ ...all[j], yours: false }] : [])].sort((a, b) => info.sizes.indexOf(a.z) - info.sizes.indexOf(b.z));
  }, [isTop, tops, pick, info, showAll, cUse, cmpPick, women]);

  // women's tops: her waist / hips (shape estimate or slider) against the body drawn. The body's waist and hips are
  // locked to its bust, so a gap over 3 cm is said in words; the hem room uses the brand's chest width (the brand gives
  // no hem width; a straight tee's hem is about as wide as its chest)
  // what this product's simulated bodies cover (the shared meta may list bodies other products have no sims on)
  const subB = meta ? topKeys.map(k => meta.body[k]).filter(Boolean) : [];
  const G = meta && isTop ? rangesOf(subB.length ? { ...meta, body: Object.fromEntries(topKeys.filter(k => meta.body[k]).map(k => [k, meta.body[k]])), heights: subB.map(b => b.height), chests: subB.map(b => b.chest) } : meta) : null;
  const wh = wIn ? waistHipOf(wi, wBust) : null;
  const dW = wh?.waist != null && pick?.body.waist ? Math.round(wh.waist - pick.body.waist) : 0;
  const dH = wh?.hip != null && pick?.body.hip ? Math.round(wh.hip - pick.body.hip) : 0;
  const notes: string[] = [];
  // outside the simulated bodies: the nearest one is shown, said kindly and short (one line each)
  const out = (x: number | null | undefined, r: [number, number] | undefined) => (x == null || !r ? 0 : x > r[1] ? 1 : x < r[0] ? -1 : 0);
  // men's tops too (20 Dec 2026: 195 cm / chest 140 was drawn on the 190 / 132 model with no word said)
  // (men's boxes hold the raw typed number: "1" of "195" or an empty box is not a height, so only values a shopper could
  // mean are judged, as the women's boxes commit only those)
  const real = (x: number, r: [number, number]) => (x >= r[0] && x <= r[1] ? x : null);
  const oH = out(wIn ? wi.h : isTop ? real(hUse, INPUT.h) : null, G?.h), oB = out(wIn ? wBust : isTop && cUse != null ? real(cUse, INPUT.b) : null, G?.b), bw_ = women ? 'Bust' : 'Chest';
  if (pick && oH) notes.push(`Shown on our closest model (${pick.body.height.toFixed(0)} cm). On you the tee will sit a little ${oH > 0 ? 'shorter' : 'longer'}.`);
  if (pick && oB) notes.push(`${bw_} ${oB > 0 ? 'fuller' : 'slimmer'} than our bodies so far: shown on the closest (${pick.body.chest.toFixed(0)}). Sizes are read from your ${bw_.toLowerCase()}; it will be ${oB > 0 ? 'closer' : 'roomier'} than drawn.`);
  // waist / hips, per size under each picture: the grid's waist and hips follow its bust, so her own are said in words.
  // Hem room = the brand's chest width x 2 - her hips (the brand gives no hem width; a straight tee's hem is about as wide)
  const usedChart = wh?.hip != null && Math.abs(dH) > 3 && topRows.some(r => !!tops?.[r.z]?.chart?.chest);
  const shapeLines = (z: string, n: TopNums) => {
    const L: string[] = [];
    if (!pick || !wh) return L;
    if (wh.hip != null && Math.abs(dH) > 3) {
      const c = tops?.[z]?.chart?.chest, cropped = n.hem_front_cm != null && n.crotch_cm != null && (n.hem_front_cm - n.crotch_cm) / pick.body.height * 100 >= 9;
      if (cropped) L.push('Hips: it ends above them.');
      else if (c) {
        const r = Math.round(c * 2 - wh.hip);
        L.push(r < 0 ? `Hips: ${-r} cm more than the hem; it may ride up.` : r < 4 ? `Hips: ${r} cm of room at the hem; it may sit close.`
          : `Hips: ${r} cm of room at the hem, ${dH > 0 ? 'closer' : 'looser'} than drawn.`);
      } else L.push(`Hips: ${dH > 0 ? 'closer' : 'looser'} on you than shown.`);
    } else if (tops?.[z]?.chart?.chest && !(n.hem_front_cm != null && n.crotch_cm != null && (n.hem_front_cm - n.crotch_cm) / pick.body.height * 100 >= 9)) {
      const r = Math.round(tops[z]!.chart!.chest * 2 - (wh.hip ?? pick.body.hip ?? 0));   // a hem narrower than her hips is said even when drawn right
      if (r < 0) L.push(`Hips: ${-r} cm more than the hem; it may ride up.`);
    }
    if (wh.waist != null && Math.abs(dW) > 3) L.push(`Waist: ${dW > 0 ? 'closer' : 'looser'} on you than shown.`);
    // shoulders (optional): about 3 cm broader or narrower than the drawn body (1.5 SD of women's shoulder width), so each
    // shoulder seam sits about 1.5 cm nearer the neck / further down the arm than drawn
    if (wi.shoulders === 'broad') L.push('Shoulders: the seam sits about 1.5 cm nearer your neck than drawn, a little closer across the back.');
    else if (wi.shoulders === 'narrow') L.push('Shoulders: the seam sits about 1.5 cm further down your arm than drawn.');
    return L;
  };
  // why this size, in one line from the numbers: the room at her bust and how it compares with the cut the brand designed
  const intended = (info?.intended_fit ?? 'Regular').toLowerCase();
  const why = (z: string, ease: number, tier: string, onChart: boolean, label: string, closer?: { z: string; ease: number; label: string } | null) => {
    const t = tier.toLowerCase(), k = ['compression', 'slim', 'regular', 'relaxed', 'oversized'];
    const btw = /^Between (\w+) and (\w+)/.exec(label);
    const look = btw ? `between ${btw[1].toLowerCase()} and ${btw[2].toLowerCase()}, a little ${btw[2].toLowerCase() === t ? 'closer' : 'roomier'} than ${t}` : t === intended ? `the ${t} fit this tee is designed for`
      : onChart && k.indexOf(t) > k.indexOf(intended) ? `a ${t} fit on you` : k.indexOf(t) > k.indexOf(intended) ? `a ${t} fit, roomier than its ${intended} cut` : `a ${t} fit, closer than its ${intended} cut`;
    const alsoFits = closer ? ` ${closer.z} also fits you (${Math.round(closer.ease)} cm, ${closer.label.toLowerCase()}) if you like it a little closer.` : '';
    return `${onChart ? `${info?.brand ?? 'The brand'}'s size for your bust. ` : ''}${Math.round(ease)} cm of room at the bust: ${look}.${alsoFits}`;
  };
  if (off || !product || !info) return null;
  const rideUp = (z: string) => {
    const r = ridesUp(z, info.sizes, y => { const L = tops?.[y]?.chart?.length, n = pick && tops?.[y]?.bodies[pick.key]; return L && n ? L - n.length_cm : null; });
    if (!r) return null;
    // her hips differ from the drawn body's: what is seen is the model's, and the line about her own hips says the rest
    if (Math.abs(dH) > 3) return `On this model it rides up about ${lenTxt(Math.round(r.cm))}.`;
    return `Rides up about ${lenTxt(Math.round(r.cm))}: the hem is snug around the hips.${r.straight ? ` ${r.straight} hangs to its full length.` : ''}`;
  };
  // one shown size drawn arms-out (snug: blender/armsdown_apose_pairs.py) beside an arms-down one: the arms-out one looks
  // wider than it is, so it says why (scripts/fitlab/widget_pose_check.mjs lists the bodies where this happens)
  const shownPoses = topRows.filter(r => r.n && !r.tooSmall).map(r => r.n!.pose === 'apose');
  // one frame for all the shown cards: down to the lowest hem shown (m), arms-out width if any is drawn arms-out
  const shownN = topRows.filter(r => r.n && !r.tooSmall).map(r => r.n!);
  const shownZ = topRows.filter(r => r.n && !r.tooSmall).map(r => r.z);
  const reached = shownZ.map(z => reach[`${product}|${pick?.key}|${z}`]).filter((x): x is { bot: number; r: number } => !!x);
  const topFrame = shownN.length ? { bot: reached.length ? Math.min(...reached.map(x => x.bot)) : undefined,
    r: reached.length ? Math.max(...reached.map(x => x.r)) : undefined, wide: shownPoses.includes(true) } : null;
  const mixedPose = shownPoses.includes(true) && shownPoses.includes(false);
  const mode = belt || !hasDrop ? 'belt' : 'drop', bodyDir = info.body ?? 'body', bustWord = women ? 'Bust' : 'Chest';
  // pants: her numbers past the bodies these pants were simulated on (the shared body list also holds plus-size
  // bodies that only the tops have sims on): the closest is drawn, said plainly, with what makes the size hers
  const pB = !isTop && pants && meta ? pantsKeys.map(k => meta.body[k]).filter(Boolean) : [];
  const maxW = pB.length ? Math.max(...pB.map(b => b.waist ?? 0)) : 0, maxC = pB.length ? Math.max(...pB.map(b => b.chest)) : 0;
  const tapeW = +waistUse > 0 ? +waistUse : null;
  const drawn = isTop || !women || rows.some(r => r.st && !r.st.hide);   // women: no words about a model when no size has a picture
  const pantsNote = !pB.length ? null
    : guessW !== null ? `Sizes are read from a typical waist for your height and bust, about ${guessW.toFixed(0)} cm. Add your own waist to be sure.${drawn ? ' The closest model is shown.' : ''}`
    : tapeW !== null && tapeW > maxW + 3 ? `Your waist is fuller than the models these were simulated on (up to ${maxW.toFixed(0)} cm): the closest is shown, and sizes are read from your waist.`
    : tapeW === null && cUse > maxC + 3 ? `Your ${bustWord.toLowerCase()} is fuller than the models these were simulated on (up to ${maxC.toFixed(0)} cm). Add your waist for a size read from you.`
    : null;
  // women's pants: the brand's own size for her waist beside ours (ours = the smallest comfortable one)
  const herW = waistFor ?? pick?.body.waist ?? null, brandIx = women && !isTop ? brandPantsSize(info.body_size, info.sizes, herW) : -1;
  const oursIx = info.sizes.indexOf(rows.find(r => r.yours)?.z ?? ''), brandNm = info.brand ?? 'The brand';
  const brandNote = brandIx < 0 || oursIx < 0 || herW === null ? null
    : brandIx === oursIx ? `${brandNm}'s own size chart gives the same size for a ${herW.toFixed(0)} cm waist.`
    : `${brandNm}'s own size chart gives ${info.sizes[brandIx]} for a ${herW.toFixed(0)} cm waist: ${brandIx > oursIx ? 'a looser fit' : 'a closer fit'} than our suggestion.`;
  // every size shown is short of room at the waist (the largest are shown): one note says it all
  const noneFits = !isTop && rows.some(r => r.st?.now) && !rows.some(r => r.yours) && rows.every(r => !r.st?.now || r.st.now.waistEase < 0);
  // the closest model is 3+ cm taller or shorter than her (heights in between, e.g. 175): said plainly (women, 25 Dec 2026
  // review); pants hems are then worked out for her height, a tee's hem moves with her torso (about a third of the gap)
  const offH = women && pick && Math.abs(hUse - pick.body.height) >= 3 && hUse >= INPUT.h[0] && hUse <= INPUT.h[1] ? Math.round(hUse - pick.body.height) : 0;
  const heightNote = !offH || oH ? null : `The closest model is ${Math.abs(offH)} cm ${offH > 0 ? 'shorter' : 'taller'} than you. `
    + (isTop ? `On you the hem sits about ${Math.max(1, Math.round(Math.abs(offH) * 0.35))} cm ${offH > 0 ? 'higher' : 'lower'}.` : 'The hem below is worked out for your height.');
  const last = (z: string) => (women && z === info.sizes[info.sizes.length - 1] ? atLargest : women && noneFits ? noLarger : (t: string) => t);
  const hr = meta ? [meta.heights[0], meta.heights[meta.heights.length - 1]] : [155, 195];
  return (
    <main className={`mx-auto ${showAll ? 'max-w-6xl' : 'max-w-2xl'} p-4 space-y-3`} style={{ color: '#1c1917' }}>
      {DEBUG && <DebugBox />}
      {pendingIn && <div role="status" className="pointer-events-none fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full px-3 py-1 text-xs"
        style={{ background: 'rgba(28,25,23,.85)', color: '#fff' }}>Updating…</div>}
      <header>
        <div className="text-xs uppercase tracking-wide" style={{ opacity: 0.6 }}>{info.brand}</div>
        <h1 className="text-lg font-semibold">{info.name}: see your size</h1>
      </header>
      {wIn && <WomenInputs value={wi} onChange={changeWi} shownWaist={pick?.body.waist ?? null} shownHip={pick?.body.hip ?? null} />}
      {!wIn && <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-sm">
        <label className="flex flex-col gap-1">Height (cm)<input type="number" min={hr[0] - 5} max={hr[1] + 5} value={height} onChange={e => setHeight(+e.target.value)} className="rounded-lg border px-2 py-1" /></label>
        <label className="flex flex-col gap-1">{bustWord} (cm)<input type="number" min={70} max={136} value={chest} onChange={e => setChest(+e.target.value)} className="rounded-lg border px-2 py-1" /></label>
        {!isTop && <><label className="flex flex-col gap-1">Waist (cm, optional)<input type="number" min={55} max={125} value={waist} onChange={e => setWaist(e.target.value)} placeholder="tape" className="rounded-lg border px-2 py-1" /></label>
        <label className="flex flex-col gap-1">Hips (cm, optional)<input type="number" min={70} max={140} value={hip} onChange={e => setHip(e.target.value)} placeholder="tape" className="rounded-lg border px-2 py-1" /></label>
        {hasDrop && <label className="flex items-end gap-2 pb-1"><input type="checkbox" checked={belt} onChange={e => setBelt(e.target.checked)} />with a belt</label>}</>}
      </div>}
      {women && !isTop && (b => <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <label className="flex items-center gap-2">Don&apos;t know your bust? Bra size<input value={bra} onChange={e => setBra(e.target.value)} placeholder="e.g. 75B or 34C" aria-label="Bra size" className="w-28 rounded-lg border px-2 py-1" /></label>
        {bra.trim() && (b
          ? <><span>bust about {b.low === b.high ? b.bust : `${Math.round(b.low)}-${Math.round(b.high)}`} cm (bra sizes vary by brand; a tape measure is exact)</span>
            {b.bust !== chest && <button type="button" onClick={() => setChest(b.bust)} className="rounded-lg border px-2 py-1">Use {b.bust} cm</button>}</>
          : <span style={{ color: '#b91c1c' }}>Write it as band + cup, e.g. 75B or 34C</span>)}
      </div>)(bustFromBra(bra))}
      {pick && drawn && <p className="text-xs" style={{ opacity: 0.7 }}>Model: {pick.body.height.toFixed(0)} cm, {bustWord.toLowerCase()} {pick.body.chest.toFixed(0)}, hips {(pick.body.hip ?? 0).toFixed(0)}, waist {(pick.body.waist ?? 0).toFixed(0)} cm{pick.byTape ? (women && !nearTape(pick.body, waistFor, +hipUse > 0 ? +hipUse : null) ? ' (the closest model we have; the numbers below use your own tape)' : ' (matched to your tape numbers)') : ''}. {wIn ? ' Picked by your height and bust.' : ' Your numbers stay on this page.'}</p>}
      {brandNote && !noneFits && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{brandNote}</p>}
      {noneFits && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>None of these sizes is big enough at the waist{waistFor !== null ? ' for you' : ''}. {drawn ? 'Shown: the largest,' : 'The largest are'} {rows.map(r => r.z).join(' and ')}.</p>}
      {pantsNote && (!noneFits || guessW !== null) && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{pantsNote}</p>}
      {heightNote && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{heightNote}</p>}
      {isTop && notes.length > 0 && <div className="space-y-1 rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{notes.map(t => <p key={t}>{t}</p>)}</div>}
      {lookProp && drawn && <div className="text-xs">
        <button type="button" onClick={() => setLookOpen(o => !o)} aria-expanded={lookOpen} aria-controls="look-picker"
          className="rounded-full border px-3 py-1" style={{ background: lookOpen ? '#1c1917' : '#fff', color: lookOpen ? '#fff' : '#1c1917' }}>{isTop ? 'Edit look' : 'Edit skin tone'}</button>
        {lookOpen && <div id="look-picker" className="mt-2 space-y-2 rounded-xl border p-3" style={{ background: '#fbf8f3' }}>
          {isTop && <div role="radiogroup" aria-label="Hair" className="flex flex-wrap gap-2">
            {lookProp.idx.styles.map(st => (
              <button key={st.id} type="button" role="radio" aria-checked={lookProp.hair === st.id} onClick={() => choose({ hair: st.id })}
                className="flex flex-col items-center gap-0.5 rounded-lg border p-1" style={{ width: 56, borderColor: lookProp.hair === st.id ? '#1c1917' : '#e7e1d8', borderWidth: lookProp.hair === st.id ? 2 : 1 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${LOOK}/${st.thumb}`} alt="" width={40} height={40} className="rounded" style={{ width: 40, height: 40, objectFit: 'cover' }} />
                <span className="leading-tight">{st.label}</span>
              </button>))}
          </div>}
          <div role="radiogroup" aria-label="Skin tone" className="flex flex-wrap items-center gap-2">
            <span aria-hidden style={{ width: 32, opacity: 0.7 }}>Skin</span>
            {lookProp.idx.skins.map(k => (
              <button key={k.id} type="button" role="radio" aria-checked={lookProp.skin === k.id} aria-label={k.label} title={k.label} onClick={() => choose({ skin: k.id })}
                className="rounded-full" style={{ width: 28, height: 28, background: k.swatch, boxShadow: lookProp.skin === k.id ? '0 0 0 2px #fff, 0 0 0 4px #1c1917' : 'inset 0 0 0 1px rgba(0,0,0,.15)' }} />))}
          </div>
          {/* hair colour: 'Natural' = the style as it comes (a half-and-half swatch of dark and brown), then five shades */}
          {isTop && <div role="radiogroup" aria-label="Hair colour" className="flex flex-wrap items-center gap-2">
            <span aria-hidden style={{ width: 32, opacity: 0.7 }}>Hair</span>
            {[{ id: 'natural', label: 'Natural (as the style comes)', swatch: 'linear-gradient(135deg, #2a1f19 50%, #7a5537 50%)' }, ...HAIR_COLOURS].map(h => (
              <button key={h.id} type="button" role="radio" aria-checked={lookProp.hairColor === h.id} aria-label={h.label} title={h.label} onClick={() => choose({ hairColor: h.id })}
                className="rounded-full" style={{ width: 28, height: 28, background: h.swatch, boxShadow: lookProp.hairColor === h.id ? '0 0 0 2px #fff, 0 0 0 4px #1c1917' : 'inset 0 0 0 1px rgba(0,0,0,.15)' }} />))}
          </div>}
          <p style={{ opacity: 0.6 }}>Only changes how the model looks, not the fit.</p>
        </div>}
      </div>}
      {(isTop ? (!women || lookDone) && !showAll && topRows.some(r => r.yours) : women && rows.some(r => r.yours)) && ((shown: { z: string; yours: boolean }[]) => <div className="flex flex-wrap items-center gap-1.5 text-xs" role="radiogroup" aria-label="Compare with another size">
        <span style={{ opacity: 0.7 }}>Compare with:</span>
        {info.sizes.filter(z => !shown.find(r => r.yours && r.z === z)).map(z => {
          const on = shown.some(r => !r.yours && r.z === z);
          return <button key={z} type="button" role="radio" aria-checked={on} onClick={() => setCmpPick(on || !pick ? null : { key: pick.key, z })} className="rounded-full border px-2.5 py-0.5"
            style={on ? { background: '#1c1917', color: '#fff', borderColor: '#1c1917' } : { borderColor: '#d6cfc4' }}>{z}</button>;
        })}
      </div>)(isTop ? topRows : rows)}
      {isTop && (!women || lookDone) && !showAll && <BigToggle big={big} setBig={setBig} show={!!pick && topRows.some(r => r.n && !r.tooSmall)} />}
      {isTop && (!women || lookDone) && <div className={`grid ${showAll ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'} gap-3`}>
        {topRows.map(({ z, n, ease, label, tier, color, yours, tooSmall, onChart, closer, noSim }) => (
          <section key={z} className={`space-y-1 ${big && !showAll ? 'col-span-2 sm:col-span-1' : ''}`}>
            <div className="flex items-baseline gap-2"><span className="font-semibold">{z}</span>{yours && <span className="text-xs rounded-full px-2" style={{ background: '#1c1917', color: '#fff' }}>suggested</span>}
              </div>
            {!n || !pick || tooSmall ? <div className={`w-full flex items-center justify-center p-3 text-center text-sm ${big ? 'aspect-[2/1]' : 'aspect-[3/4]'} sm:aspect-[3/4]`} style={{ background: '#f4efe7', borderRadius: 16, color: '#b91c1c' }}>{(n && tooSmall) || noSim?.cannotWear ? 'Too small to put on' : noSim ? 'Too tight: no picture for this size' : 'Not ready for this size yet'}</div>
              : <View garment={`${ROOT}/${product}/${z}`} side={women ? side : undefined} top frame={topFrame} onReach={(bot, r) => { const k = `${product}|${pick.key}|${z}`; setReach(m => m[k] && Math.abs(m[k].bot - bot) < 1e-3 && Math.abs(m[k].r - r) < 1e-3 ? m : { ...m, [k]: { bot, r } }); }} bodyKey={pick.key} centre={meta!.centre} bodyDir={n.pose === 'apose' ? `${bodyDir}_apose` : bodyDir} heightM={pick.body.height / 100} look={lookProp} />}
            {!n && noSim && <div className="text-xs space-y-0.5">
              <div className="font-semibold" style={{ color: '#b91c1c' }}>{noSim.cannotWear ? 'Too small to put on: try a bigger size' : 'Tight: try a bigger size'}</div>
              <div>{bustWord}: {noSim.cm} cm too small</div>
            </div>}
            {n && <div className="text-xs space-y-0.5">
              <div className="font-semibold" style={{ color }}>{onChart ? label.replace('Very loose: a regular tee sized up', 'Very loose on you') : label}</div>
              {wIn && yours && !tooSmall && <div style={{ opacity: 0.8 }}>{why(z, ease, tier, onChart, label, closer)}</div>}
              {n.pose === 'apose' && mixedPose && !tooSmall && <div style={{ opacity: 0.7 }}>Arms out in this view: it fits a little slimmer than it looks.</div>}
              {!(wIn && yours && !tooSmall) && <div>{bustWord}: {ease >= 0 ? `${ease.toFixed(0)} cm of room` : `${(-ease).toFixed(0)} cm too small`}</div>}
              {wIn && shapeLines(z, n).map(t => <div key={t} style={{ color: '#92400e' }}>{t}</div>)}
              <div>Length: {n.hem_front_cm != null && n.crotch_cm != null && pick ? `${frontBackWords(n.hem_front_cm, n.hem_back_cm, n.crotch_cm, pick.body.height) ?? lengthWords(n.hem_front_cm, n.crotch_cm, pick.body.height)} (${lenTxt(n.length_cm)}${women ? ' from the shoulder' : ''})` : `${lenTxt(n.length_cm)}${women ? ' from the shoulder' : ''}`}</div>
              {!tooSmall && (t => t && <div style={{ opacity: 0.8 }}>{t}</div>)(rideUp(z))}
              {/* not when the length line already names both ends */}{!tooSmall && !(n.crotch_cm != null && pick && n.hem_front_cm != null && frontBackWords(n.hem_front_cm, n.hem_back_cm, n.crotch_cm, pick.body.height)) && (cm => cm && <div style={{ opacity: 0.8 }}>{Math.abs(dH) > 3 ? 'On this model the' : 'The'} back sits about {lenTxt(cm)} higher than the front.</div>)(backHigher(n.hem_front_cm, n.hem_back_cm))}
            </div>}
          </section>
        ))}
      </div>}
      {!isTop && <BigToggle big={big} setBig={setBig} show={!!pick && rows.some(r => r.st && !r.st.hide)} />}
      {!isTop && (!women || lookDone) && <div className="grid grid-cols-2 gap-3">
        {rows.map(({ z, st, yours }) => {
          const n = st?.now, hidden = !st || st.hide;
          // no picture only because the drawn model is slimmer than her at the waist: still give her numbers
          const herFuller = !!(hidden && st?.herFills);
          return (
            <section key={z} className={`space-y-1 ${big ? 'col-span-2 sm:col-span-1' : ''}`}>
              <div className="flex items-baseline gap-2"><span className="font-semibold">{z}</span>{yours && <span className="text-xs rounded-full px-2" style={{ background: '#1c1917', color: '#fff' }}>suggested</span>}
</div>
              {hidden || !pick ? <div className={`w-full flex items-center justify-center p-3 text-center text-sm ${big ? 'aspect-[2/1]' : 'aspect-[3/4]'} sm:aspect-[3/4]`} style={{ background: '#f4efe7', borderRadius: 16, color: herFuller ? '#57534e' : '#b91c1c' }}>{last(z)(st?.reason ?? 'Not available for this body')}</div>
                : <View garment={`${ROOT}/${product}/${mode}/${z}`} side={women ? side : undefined} top={false} look={lookProp} bodyKey={pick.key} centre={meta!.centre} bodyDir={bodyDir} heightM={pick.body.height / 100} />}
              {n && (!hidden || herFuller) && <div className="text-xs space-y-0.5">
                <div className="font-semibold" style={{ color: TONE[n.tone] }}>{last(z)(n.label)}</div>
                <div>Waist: {n.waistEase >= 0 ? `${n.waistEase.toFixed(1)} cm of room`
                  // an elastic band within its stretch is not "too small": it stretches round her
                  : n.elasticExtension != null && n.tone !== 'red' ? `the elastic stretches ${(-n.waistEase).toFixed(1)} cm to fit`
                  : `${(-n.waistEase).toFixed(1)} cm too small`}</div>
                {n.below >= 1 && n.drop <= 1 && <div>Sits about {n.below.toFixed(0)} cm below your natural waist</div>}
                {/* the hips the advice is about: her tape, or the drawn body's */}{women && !!n.chart.hip && <div>Hips: {n.hipEase >= 0 ? `${n.hipEase.toFixed(0)} cm of room` : `${(-n.hipEase).toFixed(0)} cm too small`}</div>}
                <div>Hem: {(h => h <= 0.5 ? 'rests on the shoes' : `${h.toFixed(0)} cm above the floor${women && h >= 15 ? ' (short on you)' : ''}`)(offH ? hemForHeight(n.hem, pick!.body.height, hUse) : n.hem)}</div>
                {yours && n.tone === 'amber' && n.waistEase >= 0 && (o => o && <div style={{ opacity: 0.8 }}>The smallest size that closes on you. {o.z} gives {(o.st!.now!.waistEase - n.waistEase).toFixed(1)} cm more room.</div>)(rows.find(r => !r.yours && r.st?.now?.tone === 'green' && r.st.now.waistEase > n.waistEase))}
                {n.drop > 1 && <div>Slips {n.drop.toFixed(0)} cm without a belt</div>}
              </div>}
            </section>
          );
        })}
      </div>}
      {isTop && (info.material || info.sheer) && <p className="text-xs" style={{ opacity: 0.8 }}>Fabric: {[info.material, info.sheer && (/\bnot\b/i.test(info.sheer) ? 'not see-through' : info.sheer.toLowerCase())].filter(Boolean).join(' · ')}</p>}
      <p className="text-xs" style={{ opacity: 0.55 }}>A cloth simulation of this garment on a body close to yours, not a photo. Drag to turn.{usedChart ? ' Hem room uses the brand’s chest width.' : ''}</p>
    </main>
  );
}
