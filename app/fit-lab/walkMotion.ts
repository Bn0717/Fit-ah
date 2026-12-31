// app/fit-lab/walkMotion.ts
// Plays the catwalk. The simulated walk is a loop of whole strides, walked on the spot: its last frame runs straight into its first,
// so he can walk for ever. The floor moves under him at the speed he walks, so a planted foot stays put on it.
// The recording has 24 pictures a second; every drawn picture is mixed from the two nearest ones, so the cloth moves smoothly.
import { applyFrame, joinParts, layerShirtOverPants, pushOutside, refreshWalkNormals, type WalkTrack } from './engine';

export interface WalkLoop { speed: number; stride: number; strides: number; floor?: number }   // m/s, m, count, sole height (m)

/** The two recorded frames around a moment, and how far it is between them. */
export function walkMoment(seconds: number, fps: number, frames: number): { a: number; b: number; k: number } {
  const x = (((seconds * fps) % frames) + frames) % frames, a = Math.min(frames - 1, Math.floor(x));
  return { a, b: (a + 1) % frames, k: x - a };
}

interface Shot { pos: Float32Array; nrm: Int8Array; col?: Float32Array }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
interface Shots { key: string; frames: (Shot[] | undefined)[] }

function shoot(t: WalkTrack, colour: boolean): Shot {
  const g = t.mesh.geometry.attributes, n = g.normal.array as Float32Array, nrm = new Int8Array(n.length);
  for (let i = 0; i < n.length; i++) nrm[i] = Math.round(n[i] * 127);
  return { pos: (g.position.array as Float32Array).slice(), nrm, col: colour && g.color ? (g.color.array as Float32Array).slice() : undefined };
}

function mix(t: WalkTrack, a: Shot, b: Shot, k: number) {
  const g = t.mesh.geometry.attributes, p = g.position.array as Float32Array, n = g.normal.array as Float32Array, j = 1 - k;
  for (let i = 0; i < p.length; i++) { p[i] = a.pos[i] * j + b.pos[i] * k; n[i] = (a.nrm[i] * j + b.nrm[i] * k) / 127; }
  g.position.needsUpdate = g.normal.needsUpdate = true;
  if (a.col && b.col && g.color) {
    const c = g.color.array as Float32Array;
    for (let i = 0; i < c.length; i++) c[i] = a.col[i] * j + b.col[i] * k;
    g.color.needsUpdate = true;
  }
}

/** One recorded frame of the clothes: pants first, then the shirt over them. */
function dress(W: Any, f: number) {
  const fit = W.mode === 'fit', J = W.jeansSize && W.jeans?.[W.jeansSize], pants: WalkTrack[] = J ? J.tracks : [], shirts: WalkTrack[] = W.shirts[W.size].tracks;
  for (const t of pants) applyFrame(t, f, fit, 'denim');
  // a shirt walked over these pants in the simulation already rests on them; others are pushed out over them
  const layered = W.size.includes('_j'), at = (t: WalkTrack) => t.mesh.geometry.attributes.position.array as Float32Array;
  const all = J ? joinParts(pants.map(at)) : null;
  for (const t of shirts) applyFrame(t, f, fit, 'jersey', all && !layered && !W.productPants ? (a => { pushOutside(a, all); }) : undefined);
  const press = W.shirts[W.size].press;   // her tee: the crinkled sewn edges evened out (fit-widget/stitch.ts)
  if (press) { press(shirts.map(at)); for (const t of shirts) refreshWalkNormals(t); }
  // Unpaired product walks need both steps: move the shirt out, then press residual pants folds underneath it.
  if (J && W.productPants && !layered && W.shirts[W.size].root.visible) {
    layerShirtOverPants(shirts.map(at), pants.map(at));
    for (const t of [...shirts, ...pants]) refreshWalkNormals(t);
  }
}

// every frame is worked out once, then kept while the same clothes are walking
function shots(W: Any, name: string, key: string): Shots {
  if (W[name]?.key !== key) W[name] = { key, frames: new Array(W.frames) };
  return W[name];
}

export function playWalk(W: Any, now: number) {
  if (W.t0 === undefined) W.t0 = now;
  const time = now - W.t0, { a, b, k } = walkMoment(time, W.fps, W.frames), J = W.jeansSize && W.jeans?.[W.jeansSize];
  const clothes: WalkTrack[] = [...(J ? J.tracks : []), ...W.shirts[W.size].tracks], fit = W.mode === 'fit';
  const body = shots(W, 'bodyShots', 'body'), worn = shots(W, 'clothesShots', [W.size, W.jeansSize, W.mode, W.shirts[W.size].root.visible, clothes.length].join('|'));   // clothes.length: pants still downloading are not in yet
  for (const f of [a, b]) {
    body.frames[f] ??= W.body.map((t: WalkTrack) => { applyFrame(t, f, false); return shoot(t, false); });
    if (!worn.frames[f]) { dress(W, f); worn.frames[f] = clothes.map(t => shoot(t, fit)); }
  }
  W.body.forEach((t: WalkTrack, i: number) => mix(t, body.frames[a]![i], body.frames[b]![i], k));
  clothes.forEach((t, i) => mix(t, worn.frames[a]![i], worn.frames[b]![i], k));
  W.afterBody?.();   // whatever rides on the body (hair, glasses) follows it
  W.group.position.y = -(W.loop.floor ?? 0);
  if (W.runway) W.runway.offset.y = -((time * W.loop.speed) / TILE) % 1;
}

const TILE = 0.7;      // m
/** The floor while he walks: large pale tiles, so you can see him move forward. */
export function makeRunway(THREE: Any, diameter: number) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#d9cfbf'; x.fillRect(0, 0, 256, 3); x.fillRect(0, 0, 3, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.repeat.set(diameter / TILE, diameter / TILE); t.offset.x = 0.5 - ((diameter / TILE / 2) % 1);
  return t;
}
