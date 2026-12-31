// app/fit-widget/heat.ts
// The fit map on the light women's tees (31 Dec 2026): how much the cloth is stretched and how much room is under it, measured in the
// simulation of the size and body on screen (scripts/fitlab/fit_colours.mjs). Same limits and colours as the main 3D (engine.ts fitColor).

export type HeatLimits = { snug: number; tight: number; tooTight: number; collision: number; contact: number };

/** The file's numbers per point: stretch (0.02 = 2 %) and free room (cm, the simulation's own 0.7 cm taken off). Not known = touching, unstretched.
 *  Each is the mean of the cloth close by: one thread's stretch is not a tight tee (it showed as two small spots on the bust). */
export function heatOf(file: ArrayBuffer, P: ArrayLike<number>, idx: ArrayLike<number>, collision: number, sleeve: (i: number) => boolean = () => false, passes: [number, number, number] = [14, 8, 60]): Float32Array {
  const n = P.length / 3, q = new Int16Array(file); if (q.length !== n * 2) throw new Error('fit map: another tee');
  const at = new Map<string, number>(), same = new Int32Array(n), near = new Uint16Array(n), pairs: number[] = [], seen = new Set<number>();
  for (let i = 0; i < n; i++) { const k = `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)}`, j = at.get(k) ?? i; at.set(k, j); same[i] = j; }
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = same[idx[t + e]], b = same[idx[t + (e + 1) % 3]], k = Math.min(a, b) * n + Math.max(a, b); if (a === b || seen.has(k)) continue;
    seen.add(k); pairs.push(a, b); near[a]++; near[b]++;
  }
  const out = new Float32Array(n * 2), sum = new Float32Array(n), f = new Float32Array(n);
  const even = (times: number) => { for (let r = 0; r < times; r++) {
    sum.fill(0); for (let e = 0; e < pairs.length; e += 2) { const v = f[pairs[e + 1]] - f[pairs[e]]; sum[pairs[e]] += v; sum[pairs[e + 1]] -= v; }
    for (let i = 0; i < n; i++) if (near[i]) f[i] += (0.6 * sum[i]) / near[i];
  } };
  for (let i = 0; i < n; i++) f[i] = Math.max(0, q[n + i] / 100 - collision);
  even(passes[1]); for (let i = 0; i < n; i++) out[i * 2 + 1] = f[same[i]];
  // held or only resting? Cloth with slack somewhere round the body at the same height can move there: what it is stretched by is its own
  // weight (over the bust of a wide tee), not a tight size; 0.4 cm of air all round is 2.5 cm of slack. Rings of 1 cm (evened over 5 cm up
  // and down), the body and each sleeve on its own; above the armpits the tee hangs from the shoulders, there the ring under them counts too
  const rings = new Map<string, number[]>(), own = (i: number) => sleeve(i) ? (P[i * 3] > 0 ? 'l' : 'r') : 'b', high = (i: number) => Math.floor(P[i * 3 + 1] * 100);
  for (let i = 0; i < n; i++) { const k = own(i) + high(i), l = rings.get(k); if (l) l.push(out[i * 2 + 1]); else rings.set(k, [out[i * 2 + 1]]); }
  const middle = new Map([...rings].map(([k, l]) => [k, l.sort((a, b) => a - b)[l.length >> 1]])), free = new Map<string, number>();
  const slack = (who: string, y: number) => {
    let s = free.get(who + y); if (s !== undefined) return s;
    let a = 0, w = 0; for (let d = -5; d <= 5; d++) { const v = middle.get(who + (y + d)); if (v !== undefined) { a += v * (6 - Math.abs(d)); w += 6 - Math.abs(d); } }
    free.set(who + y, s = w ? a / w : 0); return s;
  };
  let pit = Infinity; for (let e = 0; e < pairs.length; e += 2) if (own(pairs[e]) !== own(pairs[e + 1])) pit = Math.min(pit, high(pairs[e]));
  for (let i = 0; i < n; i++) {
    const s = Math.max(slack(own(i), high(i)), high(i) > pit - 3 ? slack(own(i), pit - 3) : 0);
    f[i] = q[n + i] < 0 ? 0 : (q[i] / 10000) * (1 - Math.min(1, Math.max(0, (s - 0.1) / 0.3)));
  }
  even(passes[0]); for (let i = 0; i < n; i++) out[i * 2] = f[same[i]];
  // the room shown = that of a hand's width of cloth (reviews: single points where a loose tee rests on her read as stains);
  // where the cloth is stretched it stays as measured: a tight place is never averaged away
  for (let i = 0; i < n; i++) f[i] = out[i * 2 + 1];
  even(passes[2]); for (let i = 0; i < n; i++) { const held = Math.min(1, out[i * 2] / 0.01), g = f[same[i]]; out[i * 2 + 1] = g + (Math.min(g, out[i * 2 + 1]) - g) * held; }
  return out;
}

/** The same numbers for a tee walked in: the mean of every point over the whole walk, so the map stays still on the moving cloth.
 *  A track = one part of the tee as the catwalk plays it (stretch in 0.1 %, room in mm, per frame and cloth point; vid = that point for each mesh point). */
export function walkHeat(tracks: { vid: ArrayLike<number>; strain?: ArrayLike<number>; gap?: ArrayLike<number>; info: { n: number; frames: number } }[]): ArrayBuffer {
  const n = tracks.reduce((t, q) => t + q.vid.length, 0), out = new Int16Array(n * 2); let vo = 0;
  for (const { vid, strain, gap, info } of tracks) {
    for (let i = 0; i < vid.length; i++) {
      let s = 0, g = 0; if (strain && gap) for (let f = 0; f < info.frames; f++) { s += strain[f * info.n + vid[i]]; g += gap[f * info.n + vid[i]]; }
      out[vo + i] = Math.round((s / info.frames) * 10); out[n + vo + i] = strain && gap ? Math.round((g / info.frames) * 10) : -1;
    }
    vo += vid.length;
  }
  return out.buffer;
}

/** The colours of the legend instead of the tee's own; its seams, folds and shade stay. */
export function heatLook(mat: import('three').MeshStandardMaterial, legend: readonly string[], L: HeatLimits) {
  const lin = (h: string) => `vec3(${[1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(4); }).join(', ')})`;
  const [tooTight, tight, snug, touching, regular, loose, very] = legend.map(lin), before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 heat;\nvarying vec2 vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvHeat = heat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHeat;\nfloat heatStep(float a, float v) { float w = max(fwidth(v), 0.22 * a);   // soft edges: a limit is not a line on the cloth\n\treturn smoothstep(a - w, a + w, v); }').replace('#include <color_fragment>', `
	vec3 hot = mix(mix(mix(${touching}, ${snug}, heatStep(${L.snug.toFixed(4)}, vHeat.x)), ${tight}, heatStep(${L.tight.toFixed(4)}, vHeat.x)), ${tooTight}, heatStep(${L.tooTight.toFixed(4)}, vHeat.x));
	diffuseColor.rgb = mix(mix(mix(hot, ${regular}, heatStep(${L.contact.toFixed(4)}, vHeat.y)), ${loose}, heatStep(1.5, vHeat.y)), ${very}, heatStep(2.5, vHeat.y));
${sh.fragmentShader.includes('float seen =') ? '\n\tdiffuseColor.rgb *= 1.0 - 0.3 * seen;   // the hem\'s stitch line (clothLook), drawn again over the colours' : ''}
	vec3 legendOwn = diffuseColor.rgb;
	#include <color_fragment>
	diffuseColor.rgb = mix(legendOwn, diffuseColor.rgb, 0.4);   // a map's colours must be found in the legend: in full shade 'touching' was a grey that is not in it`)
      .replace('#include <opaque_fragment>', `
	outgoingLight = mix(outgoingLight, legendOwn * 0.92, 0.45);   // the same for the light: enough stays to see the folds
	#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `${key} heat`;
}
