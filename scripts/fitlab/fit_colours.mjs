// Fit map numbers for the light women's tees (31 Dec 2026): WRITE=1 node scripts/fitlab/fit_colours.mjs <folder with shirt_<size>.glb> <light dir> <size>
// Per size and body: heat_<body>.bin.gz = int16 stretch (0.01 %) of every point, then int16 room to the body (0.01 cm; -1 = not known),
// taken from the simulation file the light files were made from, point by point at the same place on the same body.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
const [, , product, light, size] = process.argv, dir = `${light}/${size}`;
const base = JSON.parse(readFileSync(`${dir}/base.json`)), total = base.parts.reduce((s, p) => s + p.verts, 0);
function sim(file) {
  if (!existsSync(file)) return null;
  const raw = readFileSync(file), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl), fq = j.asset.extras?.fq ?? { pos: 1, _s_: 1, _g_: 1 };
  const read = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], k = a.type === 'VEC3' ? 3 : 1, f = a.componentType === 5126, w = f ? 4 : 2, step = v.byteStride ?? w * k, o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float64Array(a.count * k);
    if (!f && a.componentType !== 5122) throw new Error(`number type ${a.componentType}`);
    for (let n = 0; n < a.count; n++) for (let c = 0; c < k; c++) out[n * k + c] = f ? bin.readFloatLE(o + n * step + c * 4) : a.normalized ? Math.max(-1, bin.readInt16LE(o + n * step + c * 2) / 32767) : bin.readInt16LE(o + n * step + c * 2);
    return out;
  };
  const parts = j.meshes[0].primitives, names = j.meshes[0].extras.targetNames, P0 = parts.map(p => read(p.attributes.POSITION));
  const join = l => { const o = new Float64Array(l.reduce((s, x) => s + x.length, 0)); let n = 0; for (const x of l) { o.set(x, n); n += x.length; } return o; };
  const centre = Object.keys(parts[0].attributes).filter(a => a.startsWith('_S_')).map(a => a.slice(3).toLowerCase()).find(k => !names.includes(k));   // the file's own shape
  return Object.assign(body => {
    const t = names.indexOf(body), K = body.toUpperCase(); if (!parts.every(p => `_S_${K}` in p.attributes && `_G_${K}` in p.attributes)) return null;
    return { P: join(parts.map((p, i) => { if (t < 0) return P0[i]; const d = read(p.targets[t].POSITION); return P0[i].map((v, q) => v + d[q] * fq.pos); })),
      S: join(parts.map(p => read(p.attributes[`_S_${K}`]).map(v => v * fq._s_))), G: join(parts.map(p => read(p.attributes[`_G_${K}`]).map(v => v * fq._g_))) };
  }, { centre });
}
const sims = [sim(`${product}/shirt_${size}.glb`)].filter(Boolean), C = 0.004;
let worst = 0, made = 0; const missing = [];
for (const key of [...base.keys, sims[0].centre]) {
  const file = `${dir}/${key === sims[0].centre ? '_base' : key}.bin.gz`; if (!existsSync(file)) continue;
  const b = gunzipSync(readFileSync(file)), h = i => b.readFloatLE(i * 4), L = new Float64Array(total * 3); for (let i = 0; i < L.length; i++) L[i] = b.readUInt16LE(24 + i * 2) * h(3 + i % 3) + h(i % 3);
  let best = null;
  for (const f of sims) {
    const s = f(key); if (!s) continue;
    const cells = new Map(), id = (x, y, z) => `${x},${y},${z}`, q = v => Math.floor(v / C);
    for (let i = 0; i < s.S.length; i++) { const k = id(q(s.P[i * 3]), q(s.P[i * 3 + 1]), q(s.P[i * 3 + 2])), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
    const at = new Int32Array(total); let sum = 0, far = 0;
    for (let i = 0; i < total; i++) {
      const [x, y, z] = [0, 1, 2].map(c => q(L[i * 3 + c])); let d = Infinity, n = -1;
      for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) for (let c = -1; c <= 1; c++) for (const k of cells.get(id(x + a, y + e, z + c)) ?? []) { const m = Math.hypot(L[i * 3] - s.P[k * 3], L[i * 3 + 1] - s.P[k * 3 + 1], L[i * 3 + 2] - s.P[k * 3 + 2]); if (m < d) { d = m; n = k; } }
      at[i] = n; const m = Math.min(d, C); sum += m; far = Math.max(far, m);
    }
    if (!best || sum < best.sum) best = { sum, far, at, s };
  }
  if (!best || best.sum / total > 0.0005) { missing.push(`${key}${best ? ` ${(best.sum / total * 1000).toFixed(2)} mm` : ''}`); continue; }
  worst = Math.max(worst, best.sum / total * 1000); const out = new Int16Array(total * 2).fill(0), I = v => Math.max(-32768, Math.min(32767, Math.round(v)));
  for (let i = 0; i < total; i++) { const k = best.at[i]; out[i] = k < 0 ? 0 : I(best.s.S[k] * 10000); out[total + i] = k < 0 || !(best.s.G[k] >= 0) ? -1 : I(best.s.G[k] * 100); }
  if (process.env.WRITE) writeFileSync(`${dir}/heat_${key}.bin.gz`, gzipSync(Buffer.from(out.buffer), { level: 9 })); made++;
}
console.log(size, 'made', made, '| mean distance at worst', worst.toFixed(3), 'mm | not made', missing.join(', ') || 'none');
