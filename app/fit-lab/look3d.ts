// app/fit-lab/look3d.ts
// The look of the 3D person in the fitting room: hairstyle, hair colour, glasses (skin tone: skinTone.ts). The same
// choices for the men's and the women's body. Looks only: no body, garment or size number ever changes.
// Hair comes from the shop widget's look packs (public/models/fitlab/widget/look, app/fit-widget/look.ts): each hair is
// stored relative to 64 skull points, and every body (men, women, arms up or down) has the same points, so one file fits all.
import { headFrame, HAIR_COLOURS, hairShade, nearHair, paintHairline, pushHairOut, scalpColour, browColour, lashColour, type LookIndex, strandHair } from '../fit-widget/look';
import { packMeshes, scalpShell, fadeShell, thinEdge, type LookPack } from '../fit-widget/lookMesh';
import { livingSkin } from '../fit-widget/skin';
import { type Hairs, hairlineHairs, hairsMesh, coils, wisps, looseHairs, paintedFlow } from '../fit-widget/strands';
import { cpuMorphed } from './engine';
import { SKIN_TONES } from './skinTone';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type LabLook = { hair: string; hairColor: string; beard: string; glasses: string; hearing: string };
export const LOOK_DIR = '/models/fitlab/widget/look';

// 'own' = the hair the body file came with; 'buzz' and 'none' need no hair mesh (skin shading only / nothing)
export type HairStyle = { id: string; label: string; pack?: string; thumb?: string; push?: boolean };
export function hairStyles(ix: LookIndex | null, women: boolean): HairStyle[] {
  const packs: HairStyle[] = (ix?.styles ?? []).map(s => ({ ...s, label: s.id === 'short02' ? 'Short' : s.id === 'afro01' ? 'Afro' : s.id === 'ponytail01' ? 'Tied back' : s.label, thumb: `${LOOK_DIR}/${s.thumb}` }));
  const bare: HairStyle[] = [{ id: 'buzz', label: 'Buzz cut' }, { id: 'none', label: 'No hair' }];
  if (women) return [...packs, ...bare];
  const short = packs.filter(p => p.id === 'short02' || p.id === 'afro01');
  return [{ id: 'own', label: 'Classic' }, ...short, ...bare, ...packs.filter(p => !short.includes(p))];
}
export const GLASSES = [{ id: 'none', label: 'None' }, { id: 'round', label: 'Round' }, { id: 'square', label: 'Square' }];

export const BEARDS = [{ id: 'none', label: 'None' }, { id: 'stubble', label: 'Stubble' }, { id: 'beard', label: 'Short beard' }];
export const HEARING = [{ id: 'none', label: 'None', hex: '' }, { id: 'beige', label: 'Beige', hex: '#cfae8d' }, { id: 'silver', label: 'Silver', hex: '#b9bdc2' }, { id: 'blue', label: 'Blue', hex: '#2f66c4' }];

// remembered on this device, separately for the two bodies; women start with the look they chose on a shop page
const key = (women: boolean) => `fitah.lab.look.v1.${women ? 'women' : 'men'}`;
export function readLabLook(ix: LookIndex, women: boolean): LabLook {
  const get = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') ?? {}; } catch { return {}; } };
  const c = get(key(women)), shop = women && !c.hair ? get('fitah.look.v1') : {}, ids = hairStyles(ix, women).map(s => s.id);
  const hair = [c.hair, shop.hair, women ? ix.default.hair : 'own'].find(h => ids.includes(h));
  return { hair: hair ?? ids[0], hairColor: [c.hairColor, shop.hairColor].find(h => HAIR_COLOURS.some(x => x.id === h)) ?? 'natural',
    beard: !women && BEARDS.some(b => b.id === c.beard) ? c.beard : 'none', glasses: GLASSES.some(g => g.id === c.glasses) ? c.glasses : 'none',
    hearing: HEARING.some(h => h.id === c.hearing) ? c.hearing : 'none' };
}
export function saveLabLook(c: LabLook, women: boolean) { try { localStorage.setItem(key(women), JSON.stringify(c)); } catch { /* storage blocked */ } }

let index: Promise<LookIndex> | null = null;
export const loadLooks = () => (index ??= fetch(`${LOOK_DIR}/index.json`).then(r => { if (!r.ok) throw new Error(`looks ${r.status}`); return r.json(); }).catch(e => { index = null; throw e; }));
type Loaded = { pk: LookPack; tex: Map<string, any>; dir: string; strandFile: string | null; strands?: Promise<any> };
const packs = new Map<string, Promise<Loaded>>();
/** The 3D scene is going away: its picture memory is given back (the pictures themselves stay for the next scene). */
export function releaseLook(S: any) {
  for (const g of [S.look, S.walk?.look]) if (g) { g.removeFromParent(); dispose(g); }
  S.look = null; if (S.walk) S.walk.look = null;
  for (const p of packs.values()) p.then(({ tex, strands }) => { tex.forEach(t => t.dispose()); return strands?.then(t => t?.dispose()); }).catch(() => {});
}
// the old look goes a moment after the new one is on screen, so the drawing programs they share are not rebuilt
const retire = (g: any) => { g.removeFromParent(); setTimeout(() => dispose(g), 500); };
function loadPack(THREE: any, id: string): Promise<Loaded> {
  let p = packs.get(id);
  if (!p) {
    const dir = `${LOOK_DIR}/${id}`;
    p = (async () => {
      const [j, bin] = await Promise.all([fetch(`${dir}/pack.json`).then(r => r.json()),
        fetch(`${dir}/mesh.bin.gz`).then(r => { if (!r.ok || !r.body) throw new Error(`hair ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })]);
      const names = [...new Set<string>(j.parts.map((q: any) => q.texture).filter(Boolean))];
      const tex = new Map(await Promise.all(names.map(async n => {
        const t = await new THREE.TextureLoader().loadAsync(`${dir}/${n}`); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
        return [n, t] as const;
      })));
      return { pk: { base: { parts: j.parts }, bin, dir, scalp: j.scalp ?? [], scalpColor: j.scalp_color ?? null }, tex, dir, strandFile: j.strands ?? null };
    })();
    p.catch(() => packs.delete(id)); packs.set(id, p);
  }
  return p;
}

const dispose = (g: any) => g.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
const matName = (o: any): string => (Array.isArray(o.material) ? '' : o.material?.name ?? '');

// glasses, drawn by us: two rims round the real eye centres, a bridge and two arms back over the ears
function glassesMesh(THREE: any, kind: string, eyes: Float32Array, body: Float32Array) {
  const mid = [0, 0].map((_, k) => { const c = [0, 0, 0]; let n = 0, z = -Infinity;
    for (let i = 0; i < eyes.length; i += 3) if ((eyes[i] > 0) === (k === 1)) { c[0] += eyes[i]; c[1] += eyes[i + 1]; z = Math.max(z, eyes[i + 2]); n++; }
    return [c[0] / n, c[1] / n, z]; });
  const cx = (mid[0][0] + mid[1][0]) / 2, half = (mid[1][0] - mid[0][0]) / 2, y = (mid[0][1] + mid[1][1]) / 2 - 0.003;
  // in front of everything the rims pass (brows, cheeks); the arms run outside the temples
  const rx = kind === 'round' ? 0.0225 : 0.0255, ry = kind === 'round' ? 0.0215 : 0.018, z0 = Math.max(mid[0][2], mid[1][2]);
  let front = z0, side = 0;
  for (let i = 0; i < body.length; i += 3) {
    const dx = Math.abs(body[i] - cx), dy = body[i + 1] - y; if (Math.abs(dy) > ry + 0.004) continue;
    if (Math.abs(dx - half) < rx + 0.003 && dx > 0.011) front = Math.max(front, body[i + 2]);
    if (dy > 0 && dy < 0.016 && body[i + 2] < z0 - 0.02 && body[i + 2] > z0 - 0.065) side = Math.max(side, dx);   // the temples, before the ears
  }
  const z = front + 0.002, back = z0 - 0.088, g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: kind === 'round' ? 0x3a2a1e : 0x161616, roughness: 0.35, metalness: kind === 'round' ? 0.4 : 0.05 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.05, depthWrite: false });
  const r = kind === 'round' ? 0.0011 : 0.0019, tube = (pts: number[][], closed = false) => {
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), closed);
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, closed ? 64 : 32, r, 8, closed), frame); m.castShadow = true; g.add(m); };
  const pow = kind === 'round' ? 1 : 0.45, sg = (v: number) => Math.sign(v) * Math.abs(v) ** pow;
  for (const s of [-1, 1]) {
    const c = cx + s * Math.max(half, rx + 0.007);
    // the lenses follow the face a little: the outer edge sits back
    const rim = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI, dx = rx * sg(Math.cos(a));
      return [c + dx, y + ry * sg(Math.sin(a)), z - Math.max(0, s * dx) * 0.12]; });
    tube(rim, true);
    const shape = new THREE.Shape(rim.map(p => new THREE.Vector2(p[0], p[1]))), lg = new THREE.ShapeGeometry(shape); lg.translate(0, 0, z - 0.0005); g.add(new THREE.Mesh(lg, lens));
    const ox = c + s * rx, wx = cx + s * (side + 0.002);
    tube([[ox, y + ry * 0.45, z - rx * 0.12], [ox + s * 0.0035, y + ry * 0.45, z - 0.009], [(ox + 2 * wx) / 3, y + ry * 0.45, z - 0.035], [wx, y + ry * 0.45, (z + back) / 2], [wx + s * 0.002, y + ry * 0.4, back], [wx, y - 0.012, back - 0.016]]);
  }
  const b = Math.max(half, rx + 0.007) - rx;
  tube([[cx - b, y + 0.003, z], [cx, y + 0.007, z + 0.0015], [cx + b, y + 0.003, z]]);
  return g;
}

// hearing aids, drawn by us (behind-the-ear, both ears): a small curved case behind the ear and a thin clear tube into it
function hearingAids(THREE: any, hex: string, eyes: Float32Array, body: Float32Array) {
  let ey = 0, z0 = -Infinity; for (let i = 0; i < eyes.length; i += 3) { ey += eyes[i + 1] / (eyes.length / 3); z0 = Math.max(z0, eyes[i + 2]); }
  const g = new THREE.Group(), shell = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.1 }), clear = new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.2, transparent: true, opacity: 0.75 });
  for (const s of [-1, 1]) {
    let temple = 0, xE = 0, zb = 0, yt = -1;      // the head's side in front of the ear, the ear's outermost point, back edge and top
    for (let i = 0; i < body.length; i += 3) { const x = body[i] * s, y = body[i + 1] - ey, z = body[i + 2] - z0; if (x < 0 || Math.abs(y) > 0.03) continue; if (z < -0.02 && z > -0.065 && y > 0) temple = Math.max(temple, x); if (z < -0.065 && z > -0.13) xE = Math.max(xE, x); }
    for (let i = 0; i < body.length; i += 3) { const x = body[i] * s, y = body[i + 1] - ey, z = body[i + 2] - z0; if (x < temple + (xE - temple) * 0.55 || Math.abs(y) > 0.05 || z > -0.06) continue; zb = Math.min(zb, z); yt = Math.max(yt, y); }
    const v = (x: number, y: number, z: number) => new THREE.Vector3(s * (temple + x), ey + y, z0 + z), d = xE - temple;
    const body3 = new THREE.CatmullRomCurve3([v(d * 0.45, yt + 0.001, zb + 0.022), v(d * 0.5, yt + 0.003, zb + 0.012), v(d * 0.5, yt - 0.006, zb - 0.0005), v(d * 0.45, yt - 0.02, zb - 0.004), v(d * 0.35, yt - 0.034, zb - 0.002)]);
    const tube = new THREE.TubeGeometry(body3, 28, 0.0034, 12), pos = tube.attributes.position, c = new THREE.Vector3();
    for (let i = 0; i <= 28; i++) { body3.getPointAt(i / 28, c); const k = Math.min(1, 0.45 + 1.3 * Math.sin(Math.PI * Math.min(0.97, 0.12 + i / 28 * 0.85)));   // thin at the top, full behind the ear, rounded end
      for (let j = 0; j <= 12; j++) { const n = i * 13 + j; pos.setXYZ(n, c.x + (pos.getX(n) - c.x) * k, c.y + (pos.getY(n) - c.y) * k, c.z + (pos.getZ(n) - c.z) * k); } }
    tube.computeVertexNormals();
    const thin = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(d * 0.45, yt + 0.001, zb + 0.022), v(d * 0.75, yt - 0.004, zb + 0.032), v(d * 0.8, yt - 0.016, zb + 0.035), v(d * 0.35, yt - 0.026, zb + 0.03)]), 24, 0.0008, 6);
    g.add(new THREE.Mesh(tube, shell), new THREE.Mesh(thin, clear));
  }
  return g;
}

// the average colour (linear) of a hair picture where it is hair: a chosen colour is a change from that
function meanColour(m: any): number[] {
  if (m.userData.mean) return m.userData.mean;
  const im = m.map?.image, cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d', { willReadFrequently: true }); if (!im || !x) return [0.05, 0.03, 0.02];
  x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data, s = [0, 0, 0]; let n = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 0.3) continue; for (let k = 0; k < 3; k++) s[k] += a * (d[i + k] / 255) ** 2.2; n += a; }
  return (m.userData.mean = s.map(v => Math.max(v / Math.max(n, 1e-3), 0.003)));
}

// a buzz cut: how much hair (0..1) at each skin point, from a drawn hairline round the head: height above the eyes (in
// eye-to-crown units) by the angle from the front: forehead, a small recess at the temple, sideburn, over the ear, nape
const HAIRLINE: [number, number][] = [[0, 0.62], [28, 0.63], [42, 0.56], [56, 0.4], [66, 0.08], [78, -0.02], [86, 0.2], [104, 0.24], [118, 0.0], [130, -0.42], [150, -0.6], [180, -0.62]];
function buzzMask(P: Float32Array, eyes: Float32Array, head: { o: number[]; s: number[] }, drop = 0): Float32Array {   // drop: the line this much lower
  let ey = 0, top = -Infinity; for (let i = 1; i < eyes.length; i += 3) ey += eyes[i]; ey /= eyes.length / 3;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const H = top - ey, out = new Float32Array(P.length / 3);
  for (let i = 0; i < out.length; i++) {
    const y = (P[i * 3 + 1] - ey) / H; if (y < -0.75) continue;
    const dx = P[i * 3] - head.o[0], dz = P[i * 3 + 2] - head.o[2], a = Math.abs(Math.atan2(dx, dz)) * 180 / Math.PI;
    let k = 1; while (k < HAIRLINE.length - 1 && HAIRLINE[k][0] < a) k++;
    const [a0, h0] = HAIRLINE[k - 1], [a1, h1] = HAIRLINE[k], line = h0 + (h1 - h0) * Math.min(1, (a - a0) / (a1 - a0));
    out[i] = Math.min(1.25, Math.max(0, (y - line + drop * (a > 85 ? 2.2 : 1)) / 0.09 + 0.4));   // above 1 = full cover (look.ts paintHairline)
  }
  return out;
}

// at the nape the strands painted between hair and skin read as an orange fringe: fainter there
function softNape(a: Float32Array, P: Float32Array, o: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] && P[i * 3 + 2] < o[2] && P[i * 3 + 1] < o[1]) a[i] *= 0.45;
  return a;
}

// the plain skin colour of the skin picture (linear): its average over the middle of the forehead
function foreheadSkin(m: any, uv: ArrayLike<number>, P: Float32Array, eyes: Float32Array): number[] {
  if (m.userData.bare) return m.userData.bare;
  const im = m.map?.image, cv = document.createElement('canvas'), N = 512; cv.width = cv.height = N;
  const x = cv.getContext('2d', { willReadFrequently: true }); if (!im || !x) return [0.6, 0.4, 0.3];
  x.drawImage(im, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data, s = [0, 0, 0]; let n = 0, ey = 0, top = -Infinity, z0 = -Infinity;
  for (let i = 0; i < eyes.length; i += 3) { ey += eyes[i + 1] / (eyes.length / 3); z0 = Math.max(z0, eyes[i + 2]); }
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  for (let i = 0; i < P.length / 3; i++) {
    const h = (P[i * 3 + 1] - ey) / (top - ey); if (h < 0.28 || h > 0.45 || Math.abs(P[i * 3]) > 0.035 || P[i * 3 + 2] < z0 - 0.03) continue;
    const u = Math.min(N - 1, Math.floor(uv[i * 2] * N)), v = Math.min(N - 1, Math.floor((m.map.flipY ? 1 - uv[i * 2 + 1] : uv[i * 2 + 1]) * N)), q = (v * N + u) * 4;
    for (let k = 0; k < 3; k++) s[k] += (d[q + k] / 255) ** 2.2; n++;
  }
  return (m.userData.bare = n ? s.map(v => v / n) : [0.6, 0.4, 0.3]);
}

// his own hair in a chosen colour: the colour with the picture's strands kept as light and dark (tinting alone left it streaky)
function recolourOwn(m: any, tint: readonly number[] | null) {
  if (!m.userData.tint) {
    m.userData.tint = { value: [0, 0, 0, 0] };
    m.onBeforeCompile = (sh: any) => { sh.uniforms.ownTint = m.userData.tint;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 ownTint;').replace('#include <map_fragment>', `#include <map_fragment>
\tif (ownTint.w > 0.0) diffuseColor.rgb = ownTint.rgb * clamp( pow( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / ownTint.w, 0.35 ), 0.55, 1.45 );`); };
    m.customProgramCacheKey = () => 'fitah-own-hair'; m.needsUpdate = true;
  }
  const c = tint && meanColour(m);
  m.userData.tint.value = c ? [...tint, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]] : [0, 0, 0, 0];
}

// a beard shadow: how much (0..1) at each skin point; upper lip, round the mouth, chin and jaw up to the sideburns. Heights in
// eye-to-crown units below the eyes, measured on the men's head (nose base -0.47, lips -0.55 to -0.77, chin -1.0)
function beardMask(P: Float32Array, eyes: Float32Array, full: number): Float32Array {
  let ey = 0, top = -Infinity, z0 = -Infinity; for (let i = 0; i < eyes.length; i += 3) { ey += eyes[i + 1] / (eyes.length / 3); z0 = Math.max(z0, eyes[i + 2]); }
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const H = top - ey, out = new Float32Array(P.length / 3), s = (v: number) => { const c = Math.min(1, Math.max(0, v)); return c * c * (3 - 2 * c); };
  for (let i = 0; i < out.length; i++) {
    const x = Math.abs(P[i * 3]), h = (P[i * 3 + 1] - ey) / H, back = z0 + 0.015 - P[i * 3 + 2];
    if (h > 0.05 || h < -1.2 || back > 0.1 || x > 0.074) continue;
    const u = Math.min(1, Math.max(0, (back - 0.012) / 0.07));                                 // 0 at the mouth .. 1 at the ear
    const side = s((x - 0.02) / 0.008) * s((0.044 - x) / 0.01) * s((-0.47 - h) / 0.08) * s((h + 1) / 0.1) * (back < 0.04 ? 1 : 0);   // joins the moustache to the beard
    const jaw = s((-0.66 + 0.6 * u * u - h) / 0.24 + 0.5) * s((h - (-1.14 + 0.3 * u)) / 0.2) * s((x - 0.022) / 0.014 + (h < -0.76 ? 3 : 0));
    const lip = s((-0.45 - h) / 0.05 + 0.3) * s((h + 0.575) / 0.03 + 0.5) * s((0.04 - x) / 0.014) * (back < 0.03 ? 1 : 0);
    out[i] = full * Math.max(jaw, lip, side);
  }
  return out;
}

type Head = Record<'skin' | 'eyes' | 'brow' | 'hair', any>;
function headMeshes(meshes: any[]): Head {
  const own: Head = { skin: null, eyes: null, brow: null, hair: null };
  for (const m of meshes) {
    const n = matName(m);
    if (/^Human\.body/i.test(n)) own.skin = m; else if (/^eyes/i.test(n)) own.eyes = m; else if (/eyebrow/i.test(n)) own.brow = m; else if (/hair/i.test(n)) own.hair = m;
  }
  return own;
}

// the single hairs of a style (only her room draws them); without the picture the hair is as painted
const strandsOf = (THREE: any, l: Loaded) => (l.strands ??= !l.strandFile ? Promise.resolve(null)
  : new THREE.TextureLoader().loadAsync(`${l.dir}/${l.strandFile}`).then((t: any) => { t.flipY = false; t.anisotropy = 8; return t; }, () => { l.strands = undefined; return null; }));

// what a look needs, downloaded
async function lookParts(THREE: any, L: LabLook, women: boolean) {
  const ix = await loadLooks(), style = hairStyles(ix, women).find(s => s.id === L.hair);
  const [hp, fp] = await Promise.all([style?.pack ? loadPack(THREE, style.pack) : style?.id === 'buzz' ? loadPack(THREE, 'hair_short02') : null,
    loadPack(THREE, ix.face.pack).catch(() => null)]);
  return { ix, style, hp, fp, strands: women && hp ? await strandsOf(THREE, hp) : null };
}

// the hairs last made (8 sets): a new hair colour, skin tone or pair of glasses changes none of them, and 14000 take 0.1 s and more
const made = new Map<string, Hairs>();
function hairsOnce(what: string, from: ArrayLike<number>[], make: () => Hairs): Hairs {
  let h = 2166136261; for (const a of from) for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 1e5), 16777619);
  const k = `${what} ${from.map(a => a.length)} ${h}`, was = made.get(k), H = was ?? make(); made.delete(k); made.set(k, H);
  if (made.size > 8) made.delete(made.keys().next().value!);
  return H;
}
// single fine hairs over the cards and along the hairline (strands.ts), in the hair's own colour
const flows = new WeakMap<object, ReturnType<typeof paintedFlow> & { mean: number[] }>(), FLOW = 512;
// 14000 = the whole head in single hairs (0.2 s once): the painted sheets read as a helmet. Not the long bob (a tiny fringe grew) or the short cut (patchy).
function looseOn(THREE: any, hp: Loaded, hair: any, skin: any, P: Float32Array, I: ArrayLike<number>, fr: { o: number[] }, root: readonly number[], colour: readonly number[] | null, shade: ReturnType<typeof hairShade>, id: string) {
  const out: any[] = [], c = fr.o as [number, number, number], seen = new Set<unknown>();
  let top: [number, number, number] = [0, -Infinity, 0]; for (const v of hp.pk.scalp) if (P[v * 3 + 1] > top[1]) top = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  hair.traverse((o: any) => {
    const t = o.isMesh && o.material.userData.hair && o.material.map, im = t?.image; if (!im || seen.has(o.geometry)) return; seen.add(o.geometry);
    let f = flows.get(t);
    if (!f) { const cv = document.createElement('canvas'); cv.width = cv.height = FLOW; const x = cv.getContext('2d', { willReadFrequently: true }); if (!x) return; x.drawImage(im, 0, 0, FLOW, FLOW); 
      const px = x.getImageData(0, 0, FLOW, FLOW).data, mean = [0, 0, 0]; let n = 0; for (let i = 0; i < px.length; i += 52) if (px[i + 3] > 230) { n++; for (let k = 0; k < 3; k++) mean[k] += (px[i + k] / 255) ** 2.2; }
      flows.set(t, f = { ...paintedFlow(px, FLOW), mean: mean.map(v => v / Math.max(1, n)) }); }
    out.push(hairsMesh(THREE, hairsOnce(`loose ${id}`, [o.geometry.attributes.position.array, c, top], () => looseHairs(o.geometry.attributes.position.array, o.geometry.attributes.uv.array, o.geometry.index.array, f!, FLOW, c, top, ['bob02', 'ponytail01', 'braid01'].includes(id) ? 14000 : 1500, 7, id === 'lob01' || id === 'bob02' ? 2500 : 0)), c, colour || shade.recolour ? shade.base : f.mean));
  });
  const near = skin.userData.near;
  if (near) out.push(hairsMesh(THREE, hairlineHairs(P, I, near, c, c[1] - (id === 'ponytail01' ? 0.02 : 0), top[1] - (id === 'ponytail01' ? 0.02 : 0.042), id === 'ponytail01' ? 2200 : 700), c, root));
  if (near && id === 'bob02') out.push(hairsMesh(THREE, wisps(P, I, near, c, c[1], 0.035), c, colour || shade.recolour ? shade.base : root));   // the only one with a straight edge on the forehead
  return out;
}
/** The look as meshes for a body whose skin points are P and eye points E; own = that body's own head parts, hidden or tinted. */
function dressHead(THREE: any, own: Head, P: Float32Array, E: Float32Array | null, L: LabLook, women: boolean, tone: string | null, shirt: Float32Array | null,
  { ix, style, hp, fp, strands }: Awaited<ReturnType<typeof lookParts>>) {
  const I = own.skin.geometry.index.array, fr = headFrame(P, ix.head_frame.indices);
  const toneIx = Math.max(0, SKIN_TONES.findIndex(t => t.id === tone)), toneT = tone ? toneIx / (SKIN_TONES.length - 1) : 0.3;
  // a natural buzz cut is as dark as his classic hair
  const colour = HAIR_COLOURS.find(h => h.id === (!style?.pack && L.hairColor === 'natural' && (L.hair === 'buzz' || L.beard !== 'none') ? 'black' : L.hairColor))?.lin ?? null;
  const g = new THREE.Group(); g.name = 'look';
  const applyTex = (m: any, t: any) => { m.map = t; };
  if (style?.pack && hp) {
    const h = packMeshes(THREE, style.pack, hp.pk, hp.tex, applyTex, fr, shirt && style.push !== false ? (Q: Float32Array) => { pushHairOut(Q, shirt); } : null, { bodyP: P, toneT, colour });
    if (strands) strandHair(h, strands);
    if (women && strands && style.id === 'ponytail01') { const done = new Map<unknown, unknown>(); h.traverse((o: any) => { if (!o.isMesh || !o.material.userData.hair) return; const A = o.geometry.attributes; if (!done.has(A.position)) done.set(A.position, new THREE.BufferAttribute(thinEdge(A.position.array, o.geometry.index.array, 0.036, (x, y, z) => z > fr.o[2] - 0.01 && Math.abs(x - fr.o[0]) > 0.03 && y > fr.o[1] - 0.09), 1)); o.geometry.setAttribute('hairThin', done.get(A.position)); }); }
    const shell = scalpShell(THREE, style.pack, hp.pk, { bodyP: P, bodyIdx: I }, fr, toneT, colour); h.add(women ? fadeShell(THREE, shell) : shell); g.add(h);
  }
  // painted on the skin: the soft hairline round the hair's roots, or the whole scalp for a buzz cut, and a beard
  const skin = own.skin.userData, beard = L.beard !== 'none' && !!E, buzz = L.hair === 'buzz' && !!E, near = hp && style && !buzz ? style.id : '';
  const put = (name: string, a: Float32Array) => own.skin.geometry.setAttribute(name, new THREE.BufferAttribute(a, 1));
  if ((skin.nearKey ?? '') !== near) {
    skin.nearKey = near; const a = !near ? new Float32Array(P.length / 3) : softNape(nearHair(P, I, hp!.pk.scalp), P, fr.o);
    skin.near = a; put('nearHair', women ? a.map(v => v > 1 ? v : v ** 2.4) : a);   // hers: a narrow shade; the wide one was a flat brown band at the temples (31 Dec 2026)
  }
  // short hairs drawn on the skin: a beard and a buzz cut
  const shortKey = `${beard ? L.beard : ''}|${buzz}`;
  if ((skin.shortKey ?? '|false') !== shortKey) {
    const a = beard ? beardMask(P, E!, L.beard === 'stubble' ? 0.42 : 0.95) : new Float32Array(P.length / 3);
    if (buzz) buzzMask(P, E!, fr).forEach((v, i) => { a[i] = Math.max(a[i], Math.min(1, v) * 0.92); });
    skin.shortKey = shortKey; put('beard', a);
  }
  const bare = L.hair !== 'own' && !!E;
  if (!!skin.bald !== bare) { skin.bald = bare; 
    const a = bare ? buzzMask(P, E!, fr, 0.16) : new Float32Array(P.length / 3);
    if (women) for (let i = 0; i < a.length; i++) if (a[i] && P[i * 3 + 2] < fr.o[2]) a[i] = Math.min(1, a[i]) * Math.min(1, Math.max(0, (P[i * 3 + 1] - fr.o[1] + 0.03) / 0.05));   // forehead skin on her nape was a pale patch
    put('bald', a);
    if (women) {   // a dark curve stayed on her forehead below the plain skin, like the edge of a mask; not beside or behind the eyes (it bleached her ears)
      const w = bare ? buzzMask(P, E!, fr, 0.34) : new Float32Array(P.length / 3);
      for (let i = 0; i < w.length; i++) w[i] = Math.min(1, w[i]) * 0.9 * Math.min(1, Math.max(0, (80 - Math.abs(Math.atan2(P[i * 3] - fr.o[0], P[i * 3 + 2] - fr.o[2])) * 180 / Math.PI) / 20));
      put('stubble', w);
    }
  }
  const root = scalpColour(hairShade(style?.pack ?? 'hair_short02', hp?.pk.scalpColor ?? null, toneT, 0, colour), !!colour);
  if (women && hp && style?.pack && style.id !== 'afro01') g.add(...looseOn(THREE, hp, g, own.skin, P, I, fr, root, colour, hairShade(style.pack, hp.pk.scalpColor ?? null, toneT, 0, colour), style.id));
  if (women && hp && style?.id === 'afro01') {
    const c = fr.o as [number, number, number], sh = hairShade(style.pack!, hp.pk.scalpColor ?? null, toneT, 0, colour), seen = new Set<unknown>(), at: any[] = [];
    g.traverse((o: any) => { if (o.isMesh && o.material.userData.hair && !seen.has(o.geometry)) { seen.add(o.geometry); at.push(o.geometry); } });
    for (const q of at) g.add(hairsMesh(THREE, hairsOnce('coils', [q.attributes.position.array, c], () => coils(q.attributes.position.array, q.index.array, c, Math.round(12000 / at.length))), c, sh.base));
    // and along her hairline, on the skin: there the hair ended like a cut edge
    const near = skin.near as Float32Array | undefined, rim: number[] = [];
    if (near) for (let t = 0; t < I.length; t += 3) { const q = [0, 1, 2].map(k => near[I[t + k]]); if (Math.max(...q) > 0.7 && Math.min(...q) < 0.98 && Math.min(...q) > 0.45) rim.push(I[t], I[t + 1], I[t + 2]); }
    if (rim.length) g.add(hairsMesh(THREE, coils(P, rim, c, 1500), c, sh.base));
    // her temples and forehead: there the cards stop in a straight cut a finger from the scalp's border
    const side: number[] = []; if (near) for (let t = 0; t < I.length; t += 3) { const q = [0, 1, 2].map(k => near[I[t + k]]), x = Math.abs(P[I[t] * 3] - c[0]), y = P[I[t] * 3 + 1] - c[1], z = P[I[t] * 3 + 2] - c[2]; if (Math.max(...q) > (x < 0.016 ? 0.08 : 0.35) && Math.min(...q) < 0.98 && z > 0 && y > (x > 0.045 ? -0.03 : 0.02)) side.push(I[t], I[t + 1], I[t + 2]); }
    if (side.length) g.add(hairsMesh(THREE, coils(P, side, c, 2200, 37), c, sh.base));
  }
  if (hp || beard || buzz || bare) paintHairline(own.skin.material, L.hair === 'buzz' && colour ? colour : root, E ? foreheadSkin(own.skin.material, own.skin.geometry.attributes.uv.array, P, E) : undefined);
  if (own.hair) {
    own.hair.visible = L.hair === 'own';
    recolourOwn(own.hair.material, L.hairColor === 'natural' ? null : colour);
  }
  if (own.brow) own.brow.visible = !fp;
  if (own.eyes) own.eyes.visible = !fp;
  if (fp) {
    const f = packMeshes(THREE, ix.face.pack, fp.pk, fp.tex, applyTex, fr, null), b: any = f.children[0], l: any = f.getObjectByName('eyelashes');
    if (b) { b.material.alphaTest = 0.04; const lift = L.hairColor === 'natural' || !colour ? 1 : 1 + 1.6 * Math.min(1, colour[1] / 0.25);   // light hair: lighter brows
      b.material.color.setRGB(...(browColour(toneIx, SKIN_TONES.length, colour ? [...colour] : hp?.pk.scalpColor ?? null).map((v, k) => v * lift * (women ? [0.2, 0.135, 0.095][k] * (lift / 2.1) * (1 - 0.72 * toneT) : 1)) as [number, number, number]));
      if (women) {   // the picture is nearly black: whatever its colour was multiplied with, it stayed black, and thin black over skin is grey. Only its shape is used
        b.material.onBeforeCompile = (sh: any) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'float browA = texture2D( map, vMapUv ).a; diffuseColor.rgb *= 1.25 - 0.45 * browA; diffuseColor.a *= browA;'); };
        b.material.customProgramCacheKey = () => 'fitah-brow'; b.material.needsUpdate = true;
      }
    }
    if (l && women) l.material.color.setRGB(...lashColour(toneT)); else if (l) l.visible = false;   // on him the lash cards read as mascara
    const eye: any = f.getObjectByName('eyes'); if (eye?.material.userData.alive) eye.material.userData.alive.value = women ? 1 - 0.75 * Math.max(0, (toneT - 0.4) / 0.6) : 0;   // on deep skin the lightened irises glowed
    g.add(f);
  }
  if (L.glasses !== 'none' && E) g.add(glassesMesh(THREE, L.glasses, E, P));
  const aid = HEARING.find(a => a.id === L.hearing)?.hex; if (aid && E) g.add(hearingAids(THREE, aid, E, P));
  return g;
}
/** The look for a body drawn by another view (the pants view of the fitting room): its own head parts are given. */
export async function lookFor(THREE: any, own: Head, P: Float32Array, E: Float32Array | null, L: LabLook, women: boolean, tone: string | null, still: () => boolean, shirt: Float32Array | null = null) {
  const parts = await lookParts(THREE, L, women);
  if (!still()) return null;
  const g = dressHead(THREE, own, P, E, L, women, tone, shirt, parts); if (women) livingSkin(own.skin.material);
  return g;
}
const basePos = (m: any): Float32Array => (m.userData.basePos ??= (m.geometry.attributes.position.array as Float32Array).slice());

/** Put the look on the body now shown (S.bodyRoot). Safe to call after every body, garment or look change: a newer
 *  call wins over an older one still downloading. shirt = the worn shirt's points (long hair rests on it). */
export async function applyLabLook(S: any, L: LabLook, women: boolean, shirt: Float32Array | null) {
  const root = S.bodyRoot, THREE = S.THREE; if (!root || !THREE) return;
  const seq = (S.lookSeq = (S.lookSeq ?? 0) + 1), parts = await lookParts(THREE, L, women), own = headMeshes(S.bodyMeshes ?? []);
  if (S.lookSeq !== seq || S.bodyRoot !== root || !own.skin) return;
  const P = cpuMorphed(own.skin, basePos(own.skin)), g = dressHead(THREE, own, P, own.eyes && cpuMorphed(own.eyes, basePos(own.eyes)), L, women, S.skinTone, shirt, parts);
  if (S.look) retire(S.look);
  g.userData = { made: P, ids: parts.ix.head_frame.indices }; g.matrixAutoUpdate = false;
  S.look = g; root.add(g);   // on the body: hidden with it (catwalk), and gone when the other pose's body takes over
}

/** While the body is changing (a slider moves): the look made for the body before goes along with the head. */
export function followHead(S: any) {
  const g = S.look, skin = S.bodyMeshes && headMeshes(S.bodyMeshes).skin; if (!g || !skin) return;
  if (g.parent !== S.bodyRoot) S.bodyRoot.add(g);   // the body of the other arm pose has taken over
  headMove(g.userData.made, cpuMorphed(skin, basePos(skin)), g.userData.ids, g.matrix.elements); g.matrixWorldNeedsUpdate = true;
}

/** The same look on the walking body. It is made on the standing body the walk was recorded with (the grid's centre
 *  body: same points, head upright), then moved with the head: a skull does not bend, so one turn + shift per picture. */
export async function applyWalkLook(S: any, L: LabLook, women: boolean, shirt: Float32Array | null) {
  const W = S.walk, THREE = S.THREE; if (!W?.body || !THREE) return;
  const seq = (W.lookSeq = (W.lookSeq ?? 0) + 1), parts = await lookParts(THREE, L, women);
  const own = headMeshes(W.body.map((t: any) => t.mesh)), still = headMeshes(S.bodyMeshes ?? []);
  if (W.lookSeq !== seq || S.walk !== W || !own.skin || !still.skin) return;
  const P = basePos(still.skin), g = dressHead(THREE, own, P, still.eyes && basePos(still.eyes), L, women, S.skinTone, shirt, parts), skin = own.skin;
  if (women && !skin.material.userData.living && P.length === skin.geometry.attributes.position.array.length) {   // the same skin as standing; her walking body is slim (bust 84): no fuller face
    skin.geometry.setAttribute('headRest', new THREE.BufferAttribute(P, 3)); skin.material.defines = { ...skin.material.defines, HEAD_REST: '' }; livingSkin(skin.material); skin.material.needsUpdate = true;
  }
  if (W.look) retire(W.look);
  W.look = g; g.matrixAutoUpdate = false; W.group.add(g);
  const ids = parts.ix.head_frame.indices, now = own.skin.geometry.attributes.position;
  W.afterBody = () => { headMove(P, now.array, ids, g.matrix.elements); g.matrixWorldNeedsUpdate = true; };
  W.afterBody();
}

/** The turn + shift that best carries the points ids of A onto B (Horn 1987, quaternions), written as a column-major 4x4. */
export function headMove(A: ArrayLike<number>, B: ArrayLike<number>, ids: number[], out: number[]) {
  const a = [0, 0, 0], b = [0, 0, 0], n = ids.length, M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const i of ids) for (let k = 0; k < 3; k++) { a[k] += A[i * 3 + k] / n; b[k] += B[i * 3 + k] / n; }
  for (const i of ids) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r][c] += (A[i * 3 + r] - a[r]) * (B[i * 3 + c] - b[c]);
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = M;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const s = Math.max(...N.map(r => r.reduce((t, v) => t + Math.abs(v), 0)));   // makes the wanted eigenvalue the largest one
  let q = [1, 0, 0, 0];
  for (let k = 0; k < 60; k++) { const v = N.map((r, i) => r.reduce((t, x, j) => t + x * q[j], s * q[i])), l = Math.hypot(...v); q = v.map(x => x / l); }
  const [w, x, y, z] = q, R = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
  for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) out[c * 4 + r] = R[c * 3 + r]; out[c * 4 + 3] = 0; }
  for (let r = 0; r < 3; r++) out[12 + r] = b[r] - (R[r] * a[0] + R[3 + r] * a[1] + R[6 + r] * a[2]);
  out[15] = 1;
}
