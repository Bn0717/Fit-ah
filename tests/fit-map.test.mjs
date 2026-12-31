import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { BufferGeometry, BufferAttribute, Mesh } from 'three';
const source = readFileSync(new URL('../app/fit-lab/engine.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const engineUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
const { fitColor, blendFitAttribute, applyFrame, makeTrack, elasticFit, elasticBandColor, VARIANTS } = await import(engineUrl);
const red = [0.93, 0.18, 0.18], white = [1, 1, 1], pale = [0.86, 0.92, 1], blue = [0.3, 0.52, 0.98];
const shape = Object.fromEntries(VARIANTS.map(v => [v, 0]));
const attr = (...values) => ({ array: Float32Array.from(values) });

test('oversized hanging denim is roomy despite local stretch; contact can still be tight', () => {
  assert.deepEqual(fitColor(.1, 3, 'denim'), blue);
  assert.deepEqual(fitColor(.1, .49, 'denim'), red);
  assert.deepEqual(fitColor(.1, .51, 'denim'), pale);
});
test('static shirts account for their larger baked collider envelope', () => {
  assert.deepEqual(fitColor(.1, .84, 'jersey'), red);
  assert.deepEqual(fitColor(.1, .86, 'jersey'), pale);
  assert.deepEqual(fitColor(0, .7, 'jersey'), white);
});
test('walking shirts use the approved walking envelope, not static shirt spacing', () => {
  assert.deepEqual(fitColor(.1, .49, 'jersey', .35), red);
  assert.deepEqual(fitColor(.1, .51, 'jersey', .35), pale);
});
test('invalid gaps do not manufacture a tight or loose reading', () => {
  for (const gap of [NaN, Infinity, -Infinity, -1]) assert.deepEqual(fitColor(.12, gap, 'denim'), white);
  assert.deepEqual(fitColor(.12, 0, 'denim', NaN), white);
});
test('missing strain preserves known room and cannot manufacture tightness', () => {
  assert.deepEqual(fitColor(NaN, .3, 'denim'), white);
  assert.deepEqual(fitColor(NaN, 3, 'denim'), blue);
  assert.deepEqual(fitColor(-.1, .3, 'denim'), white);
});
test('material strain bands retain yellow, orange, red within contact', () => {
  assert.deepEqual(fitColor(.035, .35, 'denim'), [1, .86, .3]);
  assert.deepEqual(fitColor(.05, .35, 'denim'), [1, .55, .15]);
  assert.deepEqual(fitColor(.07, .35, 'denim'), red);
  assert.deepEqual(fitColor(.05, .7, 'jersey'), [1, .55, .15]);
});
test('clearance produces increasing blue bands independent of tensile strain', () => {
  for (const strain of [0, .03, .1, .5]) {
    assert.deepEqual(fitColor(strain, 1, 'denim'), pale);
    assert.deepEqual(fitColor(strain, 2, 'denim'), [.62, .78, 1]);
    assert.deepEqual(fitColor(strain, 3, 'denim'), blue);
  }
});
test('body interpolation and per-body shape deltas agree with geometry weights', () => {
  const attrs = { _G_a: attr(1, 2), _g_b: attr(3, 4), _G_a_w70: attr(2, 3), _G_b_w70: attr(5, 6) };
  assert.deepEqual(Array.from(blendFitAttribute(attrs, 'G', 2, {a:.25, b:.75}, {...shape,w70:.5}, 'a', false)), [3.375,4.375]);
});
test('missing body/active shape measurements invalidate the sample rather than assuming zero', () => {
  const attrs = { _G_a: attr(1, 2) };
  for (const values of [blendFitAttribute(attrs,'G',2,{a:.5,b:.5},shape,'a',false), blendFitAttribute(attrs,'G',2,{a:1},{...shape,w70:1},'a',false), blendFitAttribute(attrs,'G',3,{a:1},shape,'a',false)]) assert.ok(Array.from(values).every(Number.isNaN));
  assert.deepEqual(Array.from(blendFitAttribute(attrs,'G',2,{a:1,b:0},shape,'a',false)),[1,2]);
});
function track(strain, gap) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9),3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(9),3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(.93),3));
  g.setIndex([0,1,2]);
  return { mesh:new Mesh(g), vid:Int32Array.of(0,1,2), q:new Int16Array(9), info:{n:3,min:[0,0,0],scale:[.001,.001,.001],frames:1},acc:new Float32Array(9),strain,gap };
}
test('catwalk missing measurements clear stale colours instead of claiming room', () => {
  for (const t of [track(undefined,undefined),track(Int8Array.of(100,100,100),undefined)]) {
    applyFrame(t,0,true,'denim');
    assert.ok(Array.from(t.mesh.geometry.attributes.color.array).every(x=>x===1));
  }
});
test('catwalk uses the same contact rule and converts packed mm/strain units correctly', () => {
  const t=track(Int8Array.of(100,100,100),Uint8Array.of(4,6,30));
  applyFrame(t,0,true,'jersey');
  const colours=t.mesh.geometry.attributes.color.array;
  for (let i=0;i<3;i++) {
    const want=fitColor(.1,[.4,.6,3][i],'jersey',.35);
    for(let j=0;j<3;j++) assert.ok(Math.abs(colours[i*3+j]-want[j])<1e-6);
  }
});

test('active pants geometry with absent shape measurements cannot silently keep base colours', () => {
  const values=blendFitAttribute({_G_a:attr(1,2)},'G',2,{a:1},{...shape,w70:1},'a',true,{w70:0});
  assert.ok(Array.from(values).every(Number.isNaN));
});

const sizingSource = readFileSync(new URL('../app/fit-lab/jeansFit.ts', import.meta.url), 'utf8');
const sizingCompiled = ts.transpileModule(sizingSource, {compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText.replaceAll("'./engine'", JSON.stringify(engineUrl)).replaceAll('"./engine"',JSON.stringify(engineUrl));
const {jeansState}=await import(`data:text/javascript;base64,${Buffer.from(sizingCompiled).toString('base64')}`);
const meta=JSON.parse(readFileSync(new URL('../public/models/fitlab/bodies/grid/meta.json',import.meta.url),'utf8'));
test('a clean synthetic simulation is not hidden by an arbitrary 2cm waistband deficit',()=>{
  const clean=structuredClone(meta.jeans);
  for(const sample of Object.values(clean.belt.M.bodies)){sample.put_on_failed=false;sample.seam_gap_mean_cm=0;sample.stretch_p95=4;sample.crotch_drop_cm=Math.max(-2,sample.crotch_drop_cm);sample.hem_lowest_cm=Math.min(15,sample.hem_lowest_cm);}
  for(const chest of [101,102,103,104]){
    const state=jeansState(meta,clean,'M',true,183,chest,48,null,0);
    assert.equal(state.hide,false,`unexpected hidden jeans at chest ${chest}`);
    assert.equal(state.tooSmall,false);
    if(state.now.waistEase<0){assert.match(state.now.label,/Tight at the waist/);assert.equal(state.now.tone,'red');}
  }
});
test('solver failures remain unavailable and are not presented as proof of real-world closure failure',()=>{
  const failed=structuredClone(meta.jeans);
  for(const body of Object.values(failed.belt.M.bodies))body.put_on_failed=true;
  const state=jeansState(meta,failed,'M',true,183,103,48,null,0);
  assert.equal(state.hide,true);assert.match(state.reason,/Simulation unavailable/);assert.doesNotMatch(state.reason,/cannot close|cannot be worn/);
});
test('directional fields blend independently of legacy area strain',()=>{
  const result=blendFitAttribute({_D_a:attr(.1),_D_b:attr(.2),_S_a:attr(0),_S_b:attr(0)},'D',1,{a:.5,b:.5},shape,'a',true);
  assert.ok(Math.abs(result[0]-.15)<1e-6);
});

const shortsProduct=JSON.parse(readFileSync(new URL('../public/models/fitlab/brands/tnt_co/ns_matrix_white/product.json',import.meta.url),'utf8'));
const shorts={name:shortsProduct.name,sizes:shortsProduct.belt,belt:shortsProduct.belt,drop:shortsProduct.drop,elasticStretch:shortsProduct.elastic_stretch};
test('actual 183/102 interpolation cannot dilute its known failed corner',()=>{
 const state=jeansState(meta,meta.jeans,'M',true,183,102,48,null,0);
 assert.equal(state.hide,true);assert.ok(state.qualityIssues.some(r=>r.startsWith('h185_c110:')));
 assert.match(state.reason,/Simulation unavailable/);
});
test('undersized Xin M falling through body is too small / unavailable, never labelled too big',()=>{
 const state=jeansState(meta,meta.jeans,'M',false,184,115,53,null,0);
 // the waistband is 5+ cm smaller than this waist: "too small" (the fit), not "unavailable" (a simulation fault), 13 Nov 2026
 assert.equal(state.hide,true);assert.match(state.now.label,/Too small at the waist|unavailable/);assert.doesNotMatch(state.now.label,/Too big|falls down/);
 assert.ok(state.qualityIssues.some(r=>/passed through body|valid torso/.test(r)));
});
test('over-stretched denim: too tight on a body the waistband barely fits, a fault (not a fit) on a looser one',()=>{
 // Xin M drop at 165 / chest 116: 8.8 % stretch (was 165 / chest 110 at 19 %, crumpled, until the 9 Nov 2026
 // feet-free re-run brought that body down to 5.8 %: output/qa/review/tiles_fin/xin_drop_M_h165_c110.png)
 const tight=jeansState(meta,meta.jeans,'M',false,165,116,null,null,0);
 assert.equal(tight.hide,true);assert.ok(tight.qualityIssues.some(r=>r==='h165_c116: over-stretched fabric'));
 // the same broken result on a body the waistband fits loosely is never called "too tight"
 const loose=structuredClone(meta.jeans);loose.drop.M.chart={...loose.drop.M.chart,waist:loose.drop.M.chart.waist+6};
 const s2=jeansState(meta,loose,'M',false,165,116,null,null,0);
 assert.equal(s2.hide,true);assert.doesNotMatch(s2.now.label,/Too tight/);assert.match(s2.now.label,/unavailable/);
 // a clean result next to it stays drawn: Xin M drop at 175 / chest 101 (4.3 %)
 assert.equal(jeansState(meta,meta.jeans,'M',false,175,101,null,null,0).hide,false);
 // a broken neighbour with a small share of the blend does not hide the pants
 const near=jeansState(meta,meta.jeans,'M',false,175,102,null,null,0);
 assert.ok(!near.qualityIssues.some(r=>r.endsWith('over-stretched fabric')));
});
test('tape measurements: the advice uses the shopper\'s own waist, hips and inside leg when given',()=>{
 const body=jeansState(meta,meta.jeans,'L',false,175,101,null,null,0);
 assert.equal(body.now.basis,'body');
 // the same body, but a tape waist 1 cm over the L waistband: tight, and called borderline
 const L=2*meta.jeans.drop.L.chart.waist;
 const t1=jeansState(meta,meta.jeans,'L',false,175,101,null,null,0,{waist:L+1});
 assert.equal(t1.now.basis,'tape');assert.match(t1.now.label,/Tight at the waist \(borderline/);assert.equal(t1.now.borderline,true);
 // 4 cm over: plainly tight; 8 cm over: too small to close (not drawn)
 assert.match(jeansState(meta,meta.jeans,'L',false,175,101,null,null,0,{waist:L+4}).now.label,/^Tight at the waist: try a larger size/);
 const t3=jeansState(meta,meta.jeans,'L',false,175,101,null,null,0,{waist:L+8});assert.equal(t3.hide,true);assert.match(t3.reason,/Too small/);
 // hips bigger than the chart's: tight at the hips (only judged from a tape)
 const H=2*meta.jeans.drop.L.chart.hip;
 assert.match(jeansState(meta,meta.jeans,'L',false,175,101,null,null,0,{waist:L-4,hip:H+5}).now.label,/Tight at the hips/);
 // inside leg 10 cm shorter than the pants' inseam: they pile up on the shoes
 const I=meta.jeans.drop.L.chart.inseam, t5=jeansState(meta,meta.jeans,'L',false,175,101,null,null,0,{inseam:I-10});
 assert.equal(t5.now.lengthFit,'pooling');assert.equal(Math.round(t5.now.extra),10);
});
test('elastic-waist shorts are not judged by the denim stretch limit',()=>{
 for(const [h,c] of [[176,101],[160,92]])assert.ok(!jeansState(meta,shorts,'S',false,h,c,null,null,0).qualityIssues.some(r=>r.endsWith('over-stretched fabric')));
});
test('Xin L on the same body retains a tight-waist preview when its source simulations are sound',()=>{
 const state=jeansState(meta,meta.jeans,'L',false,184,115,53,null,0);
 assert.equal(state.hide,false);assert.match(state.now.label,/Tight at the waist/);
});
test('shorts S 190/116 uses elastic extension for both label and contact colour',()=>{
 const state=jeansState(meta,shorts,'S',false,190,116,49.5,null,0);
 assert.equal(state.hide,false);assert.ok(state.now.elasticExtension>.24&&state.now.elasticExtension<.28);
 assert.match(state.now.label,/Tight at the elastic waist/);
 assert.deepEqual(elasticBandColor(state.now.elasticExtension,.35,state.now.elasticLimit),[1,.55,.15]);
 assert.equal(state.now.relaxedWaist,2*shorts.sizes.S.chart.elastic_waist);
});
test('elastic bands grade toward the configured limit without using rigid-denim thresholds',()=>{
 assert.equal(elasticFit(.1,.3),'comfortable');assert.equal(elasticFit(.18,.3),'snug');assert.equal(elasticFit(.26,.3),'tight');assert.equal(elasticFit(.29,.3),'too tight');
 assert.deepEqual(elasticBandColor(.29,.35,.3),red);assert.deepEqual(elasticBandColor(.26,3,.3),blue);
 assert.equal(elasticFit(.2,NaN),'unknown');assert.deepEqual(elasticBandColor(.2,.35,NaN),white);
});
test('failed corner cannot become valid at a small interpolation weight',()=>{
 assert.equal(jeansState(meta,shorts,'S',false,176,101,null,null,0).hide,false,'the repaired real simulation is available');
 const damaged=structuredClone(shorts);
 damaged.sizes.S.bodies.h185_c101.seam_gap_mean_cm=1;
 const state=jeansState(meta,damaged,'S',false,176,101,null,null,0);
 assert.equal(state.hide,true);assert.ok(state.qualityIssues.some(r=>r.startsWith('h185_c101:')));
});
test('catwalk elastic colours apply only to original waistband vertex IDs',()=>{
 const t=track(Int8Array.of(0,100,0),Uint8Array.of(4,4,4));
 t.info.elastic_band={indices:[0],relaxed_cm:69,max_stretch:1.3,body_girth_cm:87};t.elasticBand=Uint8Array.of(1,0,0);
 applyFrame(t,0,true,'denim');
 const c=t.mesh.geometry.attributes.color.array;
 assert.ok(Math.abs(c[1]-.55)<1e-6); // waistband orange despite gathered cloth strain being zero
 assert.ok(Math.abs(c[4]-.18)<1e-6); // leg retains its own denim/cloth strain rather than elastic policy
 assert.equal(c[6],1);assert.equal(c[7],1);assert.equal(c[8],1);
});

test('track loading preserves elastic material membership and baked collider metadata',()=>{
 const t=track(undefined,undefined),g=t.mesh.geometry;
 g.setAttribute('_VID',new BufferAttribute(Float32Array.of(0,1,2),1));
 const info={...t.info,fit_collision_cm:.55,elastic_band:{indices:[1],relaxed_cm:69,max_stretch:1.3,body_girth_cm:87}};
 const loaded=makeTrack(t.mesh,new ArrayBuffer(18),0,info);
 assert.deepEqual(Array.from(loaded.elasticBand),[0,1,0]);
 assert.equal(loaded.info.elastic_band.body_girth_cm,87);
 assert.equal(loaded.info.fit_collision_cm,.55);
});

test('catwalk cloth and elastic contact use their own baked collider envelope',()=>{
 const t=track(Int8Array.of(0,100,0),Uint8Array.of(6,6,6));
 t.info.fit_collision_cm=.55;
 t.info.elastic_band={indices:[0],relaxed_cm:69,max_stretch:1.3,body_girth_cm:87};
 t.elasticBand=Uint8Array.of(1,0,0);
 applyFrame(t,0,true,'denim');
 const c=t.mesh.geometry.attributes.color.array;
 assert.ok(Math.abs(c[1]-.55)<1e-6); // elastic waist remains in contact after its own collision margin
 assert.ok(Math.abs(c[4]-.18)<1e-6); // strained leg also remains in contact
 assert.deepEqual(Array.from(c.slice(6)),white);
 assert.deepEqual(fitColor(.1,.6,'denim',.35),pale); // legacy margin would falsely add room
});

test('an elastic band larger than the body cannot use an artificially pinned held preview',()=>{
 const state=jeansState(meta,shorts,'2XL',false,160,92,null,null,0);
 assert.equal(state.hide,true);assert.equal(state.noSim,true);assert.match(state.reason,/Too loose: the elastic is \d+ cm bigger/);assert.doesNotMatch(state.now.label,/Comfortable|holds them up/);
});
test('a tape waist that fills a band loose on the drawn body gets the elastic grade, not "loose" (no picture still)',()=>{
 const rel=2*shorts.sizes['2XL'].chart.elastic_waist, state=jeansState(meta,shorts,'2XL',false,160,92,null,null,0,{waist:rel+5});
 assert.equal(state.hide,true);assert.equal(state.noSim,true);
 assert.doesNotMatch(state.now.label,/Loose/);assert.match(state.now.label,/elastic waist/);assert.equal(state.now.basis,'tape');
 assert.equal(state.herFills,true);assert.match(state.reason,/slimmer than you/);
});
test('tape waist far from the 3D body: slip and hem come from the simulations on bodies with that waist',()=>{
 // 175 cm / chest 92: the 3D body's waist is ~74 cm. A shopper who measures 84 cm is judged on the waist-84 bodies
 const plain=jeansState(meta,meta.jeans,'L',false,175,92,null,null,0);
 const taped=jeansState(meta,meta.jeans,'L',false,175,92,null,null,0,{waist:84});
 assert.ok(!plain.now.waistMatched);assert.equal(taped.now.waistMatched,true);
 const at110=jeansState(meta,meta.jeans,'L',false,175,110,null,null,0);
 assert.ok(Math.abs(taped.now.drop-at110.now.drop)<1.0,'slip follows the waist-matched bodies');
 // a tape waist close to the body's changes nothing
 assert.ok(!jeansState(meta,meta.jeans,'L',false,175,92,null,null,0,{waist:plain.now.bodyWaist+1}).now.waistMatched);
});
test('crotch-above-body allows the higher inseam of elastic pants on a full front, still catches real faults',()=>{
  const J=structuredClone(meta.jeans);
  for(const s of Object.values(J.belt.XL.bodies)){s.put_on_failed=false;s.seam_gap_mean_cm=0;s.stretch_p95=4;s.hem_lowest_cm=Math.min(15,s.hem_lowest_cm);s.crotch_drop_cm=-7;}
  for(const c of [124,132])J.belt.XL.bodies[`h175_c${c}`]={...J.belt.XL.bodies.h175_c116};
  const M=structuredClone(meta);for(const c of [116,124,132])M.body[`h175_c${c}`].waist=Math.max(100,M.body[`h175_c${c}`].waist);
  const E=structuredClone(J);E.sizes.XL.chart.elastic_waist=50;   // elastic version: relaxed 100 cm
  const has=(P,chest)=>jeansState(M,P,'XL',true,175,chest,48,null,0).qualityIssues.some(q=>q.endsWith('crotch above body'));
  assert.equal(has(E,92),true,'slim body (waist 74): -7 cm is a fault');
  assert.equal(has(E,124),false,'full body (waist 112), elastic: -7 cm is the rise wrapping the belly');
  assert.equal(has(J,124),true,'rigid jeans keep the -5 cm limit on any body');
  const set=v=>{for(const s of Object.values(E.belt.XL.bodies))s.crotch_drop_cm=v;};
  set(-8.9);assert.equal(has(E,124),false,'just inside the full-front limit');
  set(-9.1);assert.equal(has(E,124),true,'just past the full-front limit');
  set(-20);assert.equal(has(E,124),true,'-20 cm stays a fault on any body');
});
