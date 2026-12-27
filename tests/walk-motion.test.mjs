// The catwalk: every recorded garment plays the same loop as the body, the loop has no jump, his feet stay put on the moving floor,
// and he stands upright. Numbers come from the files the page plays.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const url = (file, engine) => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } })
  .outputText.replaceAll("'./engine'", JSON.stringify(engine))).toString('base64')}`;
const engine = url('app/fit-lab/engine.ts'), E = await import(engine), { walkMoment } = await import(url('app/fit-lab/walkMotion.ts', engine));
const root = 'public/models/fitlab';
const read = p => JSON.parse(readFileSync(p, 'utf8'));
const dirs = ['brands/tnt_co/gon_tee/walk', 'brands/tnt_co/xin_jeans/walk', 'brands/tnt_co/xin_jeans/smooth/walk', 'brands/tnt_co/ns_matrix_white/walk'];
const body = read(`${root}/bodies/walk/walk_body.json`);
function track(bin, info, part = info) {
  const buf = E.unpackWalk(Uint8Array.from(gunzipSync(readFileSync(bin))).buffer, info), { n, min, scale } = part, q = new Int16Array(buf, part.offset ?? 0, n * 3 * info.frames);
  return { n, frames: info.frames, at: (f, v) => [0, 1, 2].map(k => min[k] + (q[(f * n + v) * 3 + k] + 32768) * scale[k]) };
}
const p95 = a => a.sort((x, y) => x - y)[Math.floor(a.length * .95)];
const step = (t, a, b) => { const d = []; for (let v = 0; v < t.n; v += 3) d.push(Math.hypot(...t.at(a, v).map((x, k) => x - t.at(b, v)[k]))); return p95(d); };
const smoothLoop = (name, t) => {
  const usual = [step(t, 1, 0), step(t, t.frames - 1, t.frames - 2)];      // the steps on either side of the join, not the biggest one of the walk
  const seam = step(t, 0, t.frames - 1); assert.ok(seam < 1.5 * Math.max(...usual), `${name} jumps ${(seam * 100).toFixed(1)} cm where the loop starts again`);
};
const B = `${root}/bodies/walk/walk_body.bin.gz`;

test('the body walks in a loop without a jump', () => {
  assert.ok(body.loop?.speed > .9 && body.loop.speed < 1.5, 'an ordinary walking speed');
  smoothLoop('body', track(B, body, body.objects.WalkBody));
});

const plantedFeet = (B, body, dip) => {
  const feet = ['WalkShoe_L', 'WalkShoe_R'].map(n => track(B, body, body.objects[n])), slips = [], move = body.loop.speed / body.fps;
  for (let f = 0; f < body.frames; f++) {
    const g = (f + 1) % body.frames; let floor = 9, slip = 9;
    for (const t of feet) {
      let z = 9; for (let v = 0; v < t.n; v++) z = Math.min(z, t.at(f, v)[2]);
      floor = Math.min(floor, z); if (z > body.loop.floor + .014) continue;                 // this foot is in the air
      const d = []; for (let v = 0; v < t.n; v++) { const a = t.at(f, v); if (a[2] > z + .008) continue; const b = t.at(g, v); d.push(Math.hypot(b[0] - a[0], b[1] - a[1] - move)); }
      slip = Math.min(slip, d.sort((x, y) => x - y)[d.length >> 1]);                        // half of the sole's contact points; while both feet touch, one is leaving
    }
    assert.ok(Math.abs(floor - body.loop.floor) < dip, `sole ${((floor - body.loop.floor) * 100).toFixed(1)} cm off the floor at frame ${f}`); slips.push(slip);
  }
  assert.ok(Math.max(...slips) < .01, `the foot slides ${(Math.max(...slips) * 100).toFixed(1)} cm in one frame`);
};
test('a planted foot stays where it is on the moving floor, at floor height', () => plantedFeet(B, body, .006));

test('he walks upright: his face is not far in front of his waist', () => {     // the old walk: up to 22 cm (chest and neck bent forward)
  const brow = track(B, body, body.objects.WalkEyebrow), pants = track(B, body, body.objects.WalkPants);
  for (let f = 0; f < body.frames; f += 3) {
    const mean = (t, lo) => { let x = 0, y = 0, c = 0; for (let v = 0; v < t.n; v++) { const p = t.at(f, v); if (p[2] > lo) { x += p[0]; y += p[1]; c++; } } return [x / c, y / c]; };
    const a = mean(brow, 0), b = mean(pants, .92), d = Math.hypot(a[0] - b[0], a[1] - b[1]); assert.ok(d < .19, `face ${(d * 100).toFixed(0)} cm ahead of the waist at frame ${f}`);
  }
});

for (const d of dirs) test(`${d} plays the same loop as the body`, () => {
  for (const j of readdirSync(`${root}/${d}`).filter(x => x.endsWith('.json'))) {
    const info = read(`${root}/${d}/${j}`), stem = j.slice(0, -5), bin = [`${stem}.bin.gz`, `${stem.replace('walk_', 'walk_shirt_')}.bin.gz`].map(x => `${root}/${d}/${x}`).find(existsSync);
    assert.deepEqual([info.fps, info.first, info.frames], [body.fps, body.first, body.frames], j);
    assert.deepEqual(info.loop, body.loop, j); assert.ok(bin, `${j} has no motion file`); smoothLoop(`${d}/${j}`, track(bin, info));
  }
});

test('the drawn picture is mixed from the two nearest recorded frames, and the last runs into the first', () => {
  assert.deepEqual(walkMoment(0, 24, 54), { a: 0, b: 1, k: 0 });
  const end = walkMoment(53.5 / 24, 24, 54); assert.equal(end.a, 53); assert.equal(end.b, 0); assert.ok(Math.abs(end.k - .5) < 1e-9);
  for (let i = 0; i < 500; i++) { const m = walkMoment(i * .137, 24, 54); assert.ok(m.a >= 0 && m.a < 54 && m.b < 54 && m.k >= 0 && m.k < 1); }
});

test('pants that finish downloading while he walks join in (their pictures were not made yet)', async () => {
  const stub = 'data:text/javascript,' + encodeURIComponent("export const applyFrame=()=>{},pushOutside=applyFrame,layerShirtOverPants=applyFrame,refreshWalkNormals=applyFrame,joinParts=l=>l[0];");
  const { playWalk } = await import(url('app/fit-lab/walkMotion.ts', stub));
  const part = () => ({ mesh: { geometry: { attributes: { position: { array: new Float32Array(9) }, normal: { array: new Float32Array(9) } } } } });
  const W = { fps: 24, frames: 4, size: 'M', mode: 'fabric', loop: { speed: 1 }, body: [part()], group: { position: {} }, shirts: { M: { tracks: [part()], root: { visible: true } } }, jeansSize: 'L', jeans: {} };
  playWalk(W, 0); W.jeans.L = { tracks: [part(), part()] };
  assert.doesNotThrow(() => playWalk(W, 0.01));
});

// her walk: the files are local until a brand with public women's clothes joins, so a clean checkout skips it
const W = `${root}/bodies/women_walk/walk_body`, tees = ['crew_neck_tee', 'airism_oversized_tee'].map(x => `${root}/brands/uniqlo/${x}/women`);
test('her walk: loop, feet, and every listed tee size plays it', { skip: !existsSync(`${W}.json`) }, () => {
  const her = read(`${W}.json`), bin = `${W}.bin.gz`;
  smoothLoop('her body', track(bin, her, her.objects.WalkBody)); plantedFeet(bin, her, .009);   // her toe dips 8 mm as it pushes off
  for (const d of tees.filter(existsSync)) for (const z of read(`${d}/product.json`).walk.sizes) {
    const info = read(`${d}/walk/walk_${z}.json`);
    assert.deepEqual([info.fps, info.first, info.frames, info.loop], [her.fps, her.first, her.frames, her.loop], `${d} ${z}`);
    smoothLoop(`${d} ${z}`, track(`${d}/walk/walk_shirt_${z}.bin.gz`, info));
  }
});
