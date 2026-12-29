// app/fit-lab/jeansFit.ts
// The jeans verdict for one body, shared by pages that show the Fit Lab jeans (/fit-lab-profile; /fit-lab has the
// same rules inline): which simulation to show (nothing holding them up / belt), whether they can be worn at all,
// whether this body + waist / belly was really simulated, and the fit label in cm.
// Hide unsupported/failed simulations. A size-chart deficit alone does not establish physical inability to wear.
import { solveBody, blend, VARIANTS, jeansVarWeights, elasticFit, type ProductWalk, type GridMeta, type JeansSim, type JeansBody, type Tape, type Variant } from './engine';

export type PantsData = { walk?: ProductWalk; name: string; sizes: Record<string, JeansSim>; drop?: Record<string, JeansSim>; belt?: Record<string, JeansSim>;
  elasticStretch?: number | null };   // elastic waist: stretches up to this x relaxed
export type JeansVariant = 'held' | 'drop' | 'belt';
// Rigid-waist pants (jeans, chinos): the most fabric stretch (95th percentile of the change in fabric area vs the flat
// pattern, %) a simulation may show and still be drawn. Normal results sit at 3-5 % (folds and weave shear count a
// little); every result above ~7.5 % looked broken when checked by eye on 6 Nov 2026 (crumpled thighs, white flaps
// at the hem: output/qa/review/tiles_fin), while real denim stretches ~0-3 % (rigid) to ~10-25 % (comfort stretch)
// only under heavy load. Elastic-waist pants (shorts, joggers) are other fabrics: no limit until measured.
export const RIGID_STRETCH_LIMIT = 7.5;
// a contributing simulation counts only when it carries at least this share of the blend (a 5 % share of a broken
// neighbour barely shows, and would otherwise hide the pants over a wide band of the sliders)
const STRETCH_SHARE = 0.15;
// the shopper's own tape measurements (cm, all the way round / crotch to floor), when they gave them: the fit advice
// uses these instead of the 3D body's (estimated from height + chest, ~3-4 cm off at the waist for many people)
export type TapeMeasures = { waist?: number | null; hip?: number | null; inseam?: number | null;
  /** women: read the waist room where the band really sits (sitsBelow); the approved men's advice stays as it is */ atBand?: boolean;
  /** women: exactly this simulated body (her own waist x hips, outside the height x chest grid: GridMeta.body.by_tape) */ body?: string };
// a tape measure is ~1-2 cm off (self-measured waist / hips read ~1 cm small): a fit this close to the limit is
// called borderline rather than certain
export const TAPE_ERROR = 2;
export interface JeansNow {
  chart: JeansSim['chart']; waistEase: number; hipEase: number; hem: number; drop: number; extra: number;
  basis: 'tape' | 'body';   // the waist / hips the advice is about: the shopper's tape, or the 3D body's
  borderline: boolean;      // within a tape measure's error of the next fit band
  waistMatched?: boolean;   // slip + hem numbers come from simulations on bodies with the shopper's own (tape) waist
  below: number;            // cm the waistband sits under her natural waist (sitsBelow); the waist room is read there
  bodyWaist: number; bodyHip: number; elasticExtension: number | null; elasticLimit: number | null; relaxedWaist: number; lengthFit: 'pooling' | 'short' | 'neutral'; label: string; tone: 'red' | 'amber' | 'green' | 'blue';
}
export interface JeansState {
  /** the elastic is over 4 cm bigger than her waist: it would slip down */ looseElastic: boolean;
  variant: JeansVariant; tooSmall: boolean; cantPullOn: boolean; noSim: boolean; /** women: down round her ankles without a belt: words, no picture */ fallsDown: boolean; /** women: never simulated on her, but the size chart has room */ roomByChart: boolean; hide: boolean;
  lock: boolean;           // waist / belly sliders cannot be used with these pants (not simulated on those versions)
  now: JeansNow | null;
  reason: string | null;   // why the jeans are not drawn, in plain words
  qualityIssues: string[]; // internal audit reasons, never physical wearability claims
  herFills?: boolean; // elastic: no picture only because the drawn body is slimmer than her tape waist
  elastic: boolean;        // elastic waist: no belt
  tightThigh?: boolean;    // women: her thigh is wider than the leg of the pants
}

// a value of the jeans on this body: grid blend, plus the waist / belly versions' change on the centre body
export function jeansVal(meta: GridMeta, J: JeansSim, w: Record<string, number>, vw: Record<Variant, number>, f: (b: JeansBody) => number) {
  const ks = Object.entries(w).filter(([k, v]) => v > 1e-6 && J.bodies[k]), tot = ks.reduce((a, [, v]) => a + v, 0);
  const c = J.bodies[meta.centre], V = J.variants;
  return ks.reduce((a, [k, v]) => a + v * f(J.bodies[k]), 0) / (tot || 1)
    + (c && V ? Object.entries(jeansVarWeights(vw, n => !!V[n])).reduce((a, [n, x]) => a + x * (f(V[n]) - f(c)), 0) : 0);
}

// body tape at this slider position, including the slim / full waist and belly versions
export function tapeAt(meta: GridMeta, m: keyof Tape, w: Record<string, number>, vw: Record<Variant, number>) {
  return blend(w, k => meta.body[k][m] ?? 0)
    + VARIANTS.reduce((a, v) => a + (vw[v] ? vw[v] * blend(w, k => meta.shape?.[k]?.[v]?.[m] ?? 0) : 0), 0);
}

/** Pants whose crotch-to-waist length is too short for her sit below her natural waist (simulated so since 25 Dec 2026):
 *  how far below (cm), and how much wider she is there than at her waist. The sims' usual 0.5 cm under the waist is
 *  "at the waist": 0 / 0. A band is ~3.5 cm deep, so even there it lies where she is 0-2 cm wider than her tape waist (up
 *  to 7 on the fullest bodies): `atWaist` is her size there, and only what a lower band adds to it counts. Otherwise a size
 *  sitting 1 cm lower lost 2 cm of room. Read from the pants as put on, not after sliding down without a belt. */
export function sitsBelow(b: JeansBody | undefined, waist: number | undefined, atWaist = waist): { below: number; wider: number } {
  const d = b ? b.natural_waist_height_cm - b.waistband_height_cm - 0.5 : 0;
  if (!b || !(d > 0) || !((b.body_girth_at_waistband_cm ?? 0) > 0) || !waist) return { below: 0, wider: 0 };
  return { below: d, wider: Math.max(0, b.body_girth_at_waistband_cm! - Math.max(waist, atWaist ?? waist)) };
}

// Keep pants on their natural waist/belly body. The requested waist is retained by the caller,
// so removing the pants restores shirt-only adjustments without changing saved measurements.
export function wornBody(meta: GridMeta, pants: PantsData | null, size: string | null,
  height: number, chest: number, shoulder: number | null, waist: number | null, belly: number) {
  if (!pants || !size || !pants.sizes[size]) return { waist, belly, lock: false, snap: false };
  return { waist: null, belly: 0, lock: true, snap: false };
}

/** body waist (cm) from which elastic pants may sit with the inseam tops up to 9 cm above the perineum */
const FULL_FRONT_WAIST = 98;

export function jeansState(meta: GridMeta, pants: PantsData | null, size: string | null, belt: boolean,
  height: number, chest: number, shoulder: number | null, waist: number | null, belly: number, tape: TapeMeasures = {}): JeansState | null {
  if (!pants || !size || !pants.sizes[size]) return null;
  const hasVar = !!(pants.belt?.[size]?.variants && pants.drop?.[size]?.variants);
  const lock = !hasVar;
  const bl = lock ? 0 : belly, wt = lock ? null : waist;
  const own = tape.body && meta.body[tape.body] ? tape.body : null, sb = solveBody(meta, height, chest, shoulder, wt, bl);
  const w = own ? { [own]: 1 } : sb.w, vw = sb.vw;
  // elastic waist (shorts, joggers): the relaxed elastic stretches round the waist and holds them up (no belt, no
  // "drop" result: the held simulation is the worn one); too small only past the elastic's stretch
  const ew = pants.sizes[size].chart.elastic_waist, elastic = !!ew, stretch = pants.elasticStretch ?? 1.3;
  const bodyW = tapeAt(meta, 'waist', w, vw);
  const tW = tape.waist && tape.waist > 0 ? tape.waist : null, tH = tape.hip && tape.hip > 0 ? tape.hip : null;
  const tI = tape.inseam && tape.inseam > 0 ? tape.inseam : null;
  // Elastic assets are held at the natural waist. Below the relaxed band size they
  // would need a separate slipping simulation; pinned geometry cannot establish that fit.
  const looseElastic = elastic && bodyW < 2 * ew! - 4; // existing loose-fit band; held pose cannot model large slip
  // loose only on the drawn body: her own tape waist fills the band. Still no picture (it would slip on the model), but
  // she is graded on her waist and told why the picture is missing (20 Dec 2026: waist 108 in a 3XL, relaxed 99, was
  // told "Loose elastic waist" / "larger than your waist" from the 90 cm model)
  const herFills = looseElastic && tW !== null && tW >= 2 * ew! - 4;
  const variant: JeansVariant = elastic ? (pants.belt ? 'belt' : 'held') : pants.drop && pants.belt ? (belt ? 'belt' : 'drop') : 'held';
  const J = variant === 'held' ? pants.sizes[size] : pants[variant]?.[size];
  if (!J) return null;
  // at the edge of the bodies these pants were simulated on, the blend can lean a few % on a neighbour body they
  // were not (chest 92 exactly: 4 % on chest 84). Under 10 % in all, that neighbour is dropped and the rest
  // re-weighted; more than that and the body is really outside the simulated range ("not available")
  const all = Object.fromEntries(Object.entries(w).filter(([, v]) => v > 1e-6));
  const missing = Object.entries(all).filter(([k]) => !J.bodies[k]).reduce((t, [, v]) => t + v, 0);
  const jw = missing > 0 && missing < 0.1
    ? Object.fromEntries(Object.entries(all).filter(([k]) => J.bodies[k]).map(([k, v]) => [k, v / (1 - missing)])) : all;
  const simulated = Object.keys(jw).every(k => J.bodies[k]);
  // women (atBand): the waistband has to close where it sits, not at her natural waist
  const worn = pants.belt?.[size] ?? J, sit = Object.entries(jw).map(([k, v]) => ({ v, ...sitsBelow(tape.atBand ? worn.bodies[k] : undefined, meta.body[k]?.waist, meta.body[k]?.waist_band) }));
  const below = sit.reduce((a, x) => a + x.v * x.below, 0), wider = sit.reduce((a, x) => a + x.v * x.wider, 0);
  // Only the configured elastic range has an explicit capacity here. Rigid denim has no
  // validated closure limit: the old -2 cm cutoff falsely hid otherwise available simulations.
  const tooSmall = elastic ? bodyW + wider > 2 * ew! * stretch + 1e-6 : false;
  // Validate every contributing simulation BEFORE interpolation. A failed corner cannot
  // become a valid preview by averaging its boolean flag or collapsing measurements.
  const qualityIssues: string[] = [];
  for (const key of Object.keys(jw)) {
    const sample = J.bodies[key];
    if (!sample) continue;
    const body = meta.body[key];
    const report = (reason: string) => qualityIssues.push(`${key}: ${reason}`);
    if (!body) { report('missing body measurements'); continue; }
    if (sample.put_on_failed) report('dressing failed');
    if ((sample.seam_gap_mean_cm ?? 0) > 0.25) report('seam separation');
    if (!elastic && (jw[key] ?? 0) >= STRETCH_SHARE && (sample.stretch_p95 ?? 0) > RIGID_STRETCH_LIMIT) report('over-stretched fabric');
    if (![sample.waistband_height_cm, sample.hem_lowest_cm, sample.crotch_drop_cm].every(Number.isFinite)) report('invalid measurements');
    if (J.chart.length >= 80) {
      // elastic pants on a full front: the rise wraps the belly and the inseam tops sit 5-8 cm above the perineum
      // with no cloth inside the body (all 48 plus sweat sims checked, 20 Dec 2026). Real faults read -17 to -24.
      // Rigid jeans keep -5: not checked on full bodies
      if (sample.crotch_drop_cm < (elastic && body.waist >= FULL_FRONT_WAIST ? -9 : -5)) report('crotch above body');
      if (sample.hem_lowest_cm > J.chart.rise) report('legs did not dress');
    }
    // a rigid waistband can only slide down past body parts smaller than it: below the waist it must be bigger than
    // the waist, far down (past the seat) bigger than the hips too. The cloth sim sometimes lets a too-small band
    // pass through the body (27inch on 160 cm / chest 132 fell 27 cm to the thighs): that result is not real
    const dropped = variant === 'drop' ? sample.drop_cm ?? 0 : 0, band = 2 * J.chart.waist;
    if ((dropped > 5 && band < body.waist - 2) || (dropped > 15 && band < body.hip - 2)) report('undersized waistband passed through body');
    if (variant === 'drop' && dropped > 30 && !((sample.body_girth_at_waistband_cm ?? 0) > 0)) report('waistband left valid torso region');
  }
  // a rigid waistband more than 5 cm (~6 %) smaller than your waist cannot be buttoned at all (belt or not): the sim then
  // squashes the band into layers. Too small, not drawn
  if (!elastic && 2 * J.chart.waist < (tW ?? bodyW) + wider - 5) qualityIssues.push('body: undersized waistband passed through body');
  // women: men's pants run out of room at the thighs before the waist or hips (Stallion M is 57 cm round, her thigh 59 at hips
  // 106). Rigid cloth cannot stretch round them: the legs stay stuck half way up, whatever the simulation drew (27 Dec 2026)
  const tightThigh = !elastic && !!tape.atBand && simulated && !!J.chart.thigh && Object.keys(jw).every(k => meta.body[k]?.thigh)
    && 2 * J.chart.thigh < blend(jw, k => meta.body[k].thigh!);
  if (tightThigh) qualityIssues.push('body: thighs wider than the legs');
  const cantPullOn = qualityIssues.length > 0;
  // a waistband smaller than the body is the fit itself, not a simulation fault: say "too small", not "unavailable".
  // When the band cannot be buttoned at all (the 'body:' entry), whatever else went wrong in the simulation (legs
  // stuck, over-stretched) is a consequence of forcing it on (size M on a 190 cm / chest 132 body, 13 Nov 2026)
  const undersized = cantPullOn && (qualityIssues.includes('body: undersized waistband passed through body')
    || qualityIssues.every(q => q.endsWith('undersized waistband passed through body')));
  // over-stretched denim on a body the waistband is (nearly) too small for = really too tight; on a looser fit the
  // stretch is a simulation fault (a glitch), not the fit: "unavailable", never "too tight". A dressing failure is
  // never turned into a fit claim either (tests/fit-map.test.mjs "solver failures remain unavailable")
  const tightEase = 2 * J.chart.waist - (tW ?? bodyW) - wider;
  const overTight = cantPullOn && !undersized && tightEase < 2
    && qualityIssues.every(q => q.endsWith('over-stretched fabric') || q.endsWith('undersized waistband passed through body'));
  // waist / belly versions exist for the centre body only: elsewhere a changed waist or belly would be a guess
  const moved = (['w70', 'w86', 'bm', 'bp'] as Variant[]).some(v => vw[v] > 0.05);
  const noSim = looseElastic || !simulated || (!lock && moved && (w[meta.centre] ?? 0) < 0.5);
  let fallsDown = false; // women: pants round the ankles would show her undressed, so words instead of a picture
  let now: JeansNow | null = null;
  if (simulated) {
    const bw = (tW ?? tapeAt(meta, 'waist', jw, vw)) + wider, bh = tH ?? tapeAt(meta, 'hip', jw, vw);
    const e = 2 * J.chart.waist - bw, eh = 2 * J.chart.hip - bh;
    // The shopper's own waist (tape) can differ a lot from the 3D body's at this height + chest (a 172 cm / chest 94
    // man: body 74 cm, his tape 82). How far the pants slip and where the hem ends then come from the simulations on
    // bodies with HIS waist (same height, the chest whose body has that waist), not from the slimmer / fuller picture
    // body: on a tester's own body the waist-matched numbers agreed (slip 0 vs 0, hem 9 vs 10 cm) where the picture
    // body's said "slides 6 cm" (15 Nov 2026, docs/plans/HANDOFF.md). The picture itself still shows the slider body.
    let tw: Record<string, number> | null = null;
    if (!own && !elastic && tW !== null && Math.abs(bodyW - tW) > 2 && Object.values(vw).every(v => !(v > 0.05))) {   // (not with the waist / belly sliders moved)
      const cs = meta.chests, lo = Math.min(...cs), hi = Math.max(...cs); let best: [number, number] | null = null;
      for (let c2 = lo; c2 <= hi + 1e-6; c2 += 0.5) {
        const w2 = solveBody(meta, height, c2, shoulder, null, 0).w, d = Math.abs(tapeAt(meta, 'waist', w2, vw) - tW);
        if (!best || d < best[0] - 1e-6 || (Math.abs(d - best[0]) <= 1e-6 && Math.abs(c2 - chest) < Math.abs(best[1] - chest))) best = [d, c2];
      }
      if (best && best[0] <= 1.5) {
        const w2 = Object.fromEntries(Object.entries(solveBody(meta, height, best[1], shoulder, null, 0).w).filter(([, v]) => v > 1e-6));
        // only when every one of those simulations exists and dressed properly
        if (Object.keys(w2).every(k => J.bodies[k] && !J.bodies[k].put_on_failed)) tw = w2;
      }
    }
    const jv = (f: (b: JeansBody) => number) => jeansVal(meta, J, tw ?? jw, vw, f);
    const drop = variant === 'drop' ? jv(b => b.drop_cm ?? 0) : 0;
    fallsDown = !!tape.atBand && drop > 15;
    const extra = J.chart.length - (jv(b => b.waistband_height_cm) - jv(b => b.floor_cm ?? -1.7));
    let label: string, tone: JeansNow['tone'];
    const rel = elastic ? 2 * ew! : 0, st = elastic ? (bw - rel) / rel : 0;
    if (undersized) { label = 'Too small at the waist: try a larger size'; tone = 'red'; }
    else if (tightThigh) { label = J.chart.thigh_est ? 'May be too tight at the thighs: a larger size is safer' : 'Too tight at the thighs: try a larger size'; tone = 'red'; }
    else if (overTight) { label = 'Too tight: try a larger size'; tone = 'red'; }
    else if (cantPullOn) { label = 'Simulation unavailable for this size and body'; tone = 'red'; }
    else if (elastic && tooSmall) { label = 'Outside the simulated elastic range: try a larger size'; tone = 'red'; }
    else if (elastic && noSim && !(herFills && simulated)) { label = looseElastic ? 'Loose elastic waist: preview unavailable' : 'Not simulated for this body yet'; tone = looseElastic ? 'blue' : 'amber'; }
    else if (elastic && bw < rel - 4) { label = `Loose: the elastic is ${(rel - bw).toFixed(0)} cm bigger than your waist and may slide down`; tone = 'blue'; }
    else if (elastic) {
      const grade = elasticFit(st, stretch - 1);
      label = grade === 'unknown' ? 'Elastic fit unavailable' : grade === 'too tight' ? 'Very tight at the elastic waist: try a larger size'
        : grade === 'tight' ? 'Tight at the elastic waist'
        : grade === 'snug' ? 'Snug at the elastic waist' : st < 0 ? 'Roomy at the elastic waist' : 'Comfortable at the elastic waist';
      tone = grade === 'unknown' ? 'amber' : st < 0 ? 'blue' : grade === 'too tight' ? 'red' : grade === 'tight' || grade === 'snug' ? 'amber' : 'green';
    }
    else if (noSim) { label = 'Not simulated for this body yet'; tone = 'amber'; }
    else if (e < 0) { label = e > -TAPE_ERROR ? 'Tight at the waist (borderline: under 2 cm): a larger size is safer' : 'Tight at the waist: try a larger size'; tone = 'red'; }
    // hips only judged on the shopper's own tape (the 3D bodies' hips are estimated): rigid denim cannot stretch round them
    else if (tH !== null && J.chart.hip && eh < 0) { label = eh > -TAPE_ERROR ? 'Tight at the hips (borderline: under 2 cm): a larger size is safer' : 'Tight at the hips: try a larger size'; tone = 'red'; }
    else if (drop > 30 || fallsDown) { label = 'Too big: falls down without a belt'; tone = 'red'; }
    // a waistband that is not loose but still slides has slipped under a belly, not fallen off loose hips
    else if (drop > 4) { label = e < 6 && tape.atBand ? `Slides ${drop.toFixed(0)} cm down onto the hips (try the belt)` : e < 6 ? `Slides ${drop.toFixed(0)} cm down under the belly (try the belt)` : `Too big at the waist: slides ${drop.toFixed(0)} cm down onto the hips (try the belt)`; tone = 'blue'; }
    // women: 8 cm or more gathered is a loose fit, not a good one (27 + 28 Dec 2026 customer reviews: 10 cm still read as a good fit)
    else if (tape.atBand && variant === 'belt' && e >= 8) { label = `Loose: only the belt holds it up (${+e.toFixed(1)} cm of waistband gathered)`; tone = 'blue'; }
    else if (variant === 'belt' && e >= 6) { label = `Held up by the belt (${tape.atBand ? +e.toFixed(1) : e.toFixed(0)} cm of waistband gathered)`; tone = 'green'; }
    else if (e < 2) { label = 'Snug at the waist'; tone = 'amber'; }
    else if (e < 6) { label = 'Comfortable at the waist'; tone = 'green'; }
    else { label = 'Loose at the waist (needs a belt)'; tone = 'blue'; }
    // length: the shopper's inside leg against the chart's when both are known (crotch to floor vs crotch to hem),
    // else what the simulation shows
    const tapeExtra = tI !== null && J.chart.inseam ? J.chart.inseam - tI : null;
    const lengthFit: JeansNow['lengthFit'] = tapeExtra !== null ? (tapeExtra > 4 ? 'pooling' : !elastic && tapeExtra < -6 ? 'short' : 'neutral')
      : extra > 4 && jv(b => b.hem_lowest_cm) <= 0.5 ? 'pooling' : !elastic && extra <= 4 && jv(b => b.hem_lowest_cm) > 6 ? 'short' : 'neutral';
    const borderline = !elastic && (Math.abs(e) < TAPE_ERROR || (tH !== null && !!J.chart.hip && Math.abs(eh) < TAPE_ERROR));
    now = { chart: J.chart, waistEase: elastic ? rel - bw : e, elasticExtension: elastic ? st : null, elasticLimit: elastic ? stretch - 1 : null, relaxedWaist: elastic ? rel : 2 * J.chart.waist, lengthFit, hipEase: eh, hem: tapeExtra !== null ? -tapeExtra : jv(b => b.hem_lowest_cm), drop, extra: tapeExtra ?? extra, below, bodyWaist: bw, bodyHip: bh, label, tone,
      basis: tW !== null || tH !== null ? 'tape' : 'body', borderline, waistMatched: !!tw };
  }
  const chartRoom = tape.atBand && !elastic && J.chart.hip ? { waist: 2 * J.chart.waist - (tW ?? bodyW), hip: 2 * J.chart.hip - (tH ?? tapeAt(meta, 'hip', w, vw)) } : null;
  const hide = cantPullOn || tooSmall || noSim || fallsDown;
  // short, plain words for shoppers
  const reason = undersized ? `Too small to close at the waist. Try a larger size.`
    : tightThigh ? (J.chart.thigh_est ? `May be too tight at the thighs. The brand does not give this width, so we measured it on their photo. A larger size is safer.`
      : `Too tight at the thighs: the legs would not go all the way up. Try a larger size.`)
    : overTight ? `Too tight on your body: the fabric would have to stretch more than ${tape.atBand ? 'it' : 'denim'} can. Try a larger size.`
    // women: say what is known instead of a dead end
    : cantPullOn && tape.atBand && now ? `No picture we trust yet for this size on your body. ${now.waistEase >= 0 && now.hipEase >= 0
      ? `By the size chart it has about ${now.waistEase.toFixed(0)} cm of room at your waist and ${now.hipEase.toFixed(0)} cm at your hips.`
      : `By the size chart it is too small at your ${now.waistEase < 0 ? 'waist' : 'hips'}.`}`
    : cantPullOn ? `Simulation unavailable for this size and body. Try another size.`
    : elastic && tooSmall ? `Outside the simulated elastic range. Try a larger size.`
    : herFills && simulated ? 'No picture yet: the model shown is slimmer than you at the waist.'
    : looseElastic ? `Too loose: the elastic is ${Math.round(2 * ew! - bodyW)} cm bigger than your waist, so it would slip down. No picture of that.`
    // women: never simulated on her body, but the size chart alone says why it would not work, or how much room it has
    : noSim && !simulated && chartRoom ? (chartRoom.waist < -5 ? 'Too small to close at the waist. Try a larger size.'
      : chartRoom.waist < 0 || chartRoom.hip < 0 ? `By the size chart it is too small at your ${chartRoom.waist < 0 ? 'waist' : 'hips'}. Try a larger size.`
      : `No picture for this size on your body yet. By the size chart it has about ${chartRoom.waist.toFixed(0)} cm of room at your waist and ${chartRoom.hip.toFixed(0)} cm at your hips.`)
    : noSim ? (simulated ? 'Not available for your exact shape yet: we have tried these on bodies with your height, but not yet with your waist / belly. Tap below to see them with a natural waist and belly.' : 'Not available for your body size yet.')
    : fallsDown ? 'Far too big: without a belt they fall right down, so there is no picture. Try a smaller size, or see them with a belt.'
    : null;
  return { variant, tooSmall, tightThigh, looseElastic: looseElastic && !(herFills && simulated), cantPullOn, noSim, fallsDown, roomByChart: noSim && !simulated && !!chartRoom && chartRoom.waist >= 0 && chartRoom.hip >= 0, hide, lock, now, reason, elastic, qualityIssues, herFills: herFills && simulated && !cantPullOn && !tooSmall };
}

type Judged = Pick<JeansState, 'hide' | 'cantPullOn' | 'looseElastic' | 'now' | 'tightThigh'> & { fallsDown?: boolean } | null;
/** Index of the size to show as hers, smallest size first; -1 = none. Smallest size that is drawn and not tight. If no
 *  size passes (20 Dec 2026: tape waist 108 got "M, very tight" while the 3XL elastic stretches 9 cm round her): of the
 *  sizes not too tight, with or without a picture, the one with the least room, else the one nearest to having room.
 *  Never one whose elastic would slip down (22 Dec 2026: 145 cm / bust 106 got that when the XXL picture had failed).
 *  Every judged size too small: the largest. Else the first drawn size, else the first that closes by the numbers. */
export function suggestPants(all: Judged[], comfortable = false): number {
  // too tight at her thighs: that size and every smaller one are out (never men: the check is women's only)
  const thigh = all.reduce((n, s, k) => (s?.tightThigh ? k : n), -1);
  if (thigh >= 0) all = all.map((s, k) => (k <= thigh ? null : s));
  all = all.map(s => (s?.fallsDown ? null : s));   // a size that falls down is never hers (women only: men's is always false)
  // women (25 Dec 2026 reviews): "suggested: Snug" stood beside a "Comfortable" size. A size that says comfortable wins
  if (comfortable) {
    const c = all.findIndex(s => s && !s.hide && !s.looseElastic && s.now?.tone === 'green' && /^Comfortable/.test(s.now.label));
    if (c >= 0) return c;
  }
  const first = all.findIndex(s => s && !s.hide && s.now && s.now.waistEase >= 0 && s.now.tone !== 'red');
  if (first >= 0) return first;
  const ok = all.map((s, k) => ({ k, s })).filter(x => x.s?.now && x.s.now.tone !== 'red' && !x.s.cantPullOn && !x.s.looseElastic)
    .map(x => ({ k: x.k, ease: x.s!.now!.waistEase }));
  const room = ok.filter(x => x.ease >= 0);
  if (room.length) return room.reduce((a, b) => (b.ease < a.ease ? b : a)).k;
  if (ok.length) return ok.reduce((a, b) => (b.ease > a.ease ? b : a)).k;
  const judged = all.map((s, k) => ({ k, s })).filter(x => x.s?.now);
  if (judged.length && judged.every(x => x.s!.now!.waistEase < 0)) return judged[judged.length - 1].k;
  const drawn = all.findIndex(s => s && !s.hide);
  if (drawn >= 0) return drawn;
  // no picture at all: the size that fits by the numbers (145 cm / bust 106 barrel jeans showed 22inch, the 32inch closes)
  return judged.find(x => x.s!.now!.waistEase >= 0 && !x.s!.looseElastic)?.k ?? -1;
}

/** A typical waist (cm) for this height and bust, read from the whole body list (nearest height, straight line between
 *  busts, the last body past either end); null = no body has one. For pants simulated on fewer bodies than the list holds:
 *  bust 114 was sized on the bust 106 model's 90 cm waist, so jeans that cannot close were "suggested" (25 Dec 2026). */
export function typicalWaist(meta: Pick<GridMeta, 'body'>, height: number, bust: number): number | null {
  const bs = Object.values(meta.body).filter(b => (b.waist ?? 0) > 0);
  if (!bs.length || !(height > 0) || !(bust > 0)) return null;
  const near = Math.min(...bs.map(b => Math.abs(b.height - height)));
  const row = bs.filter(b => Math.abs(Math.abs(b.height - height) - near) < 1e-6).sort((a, b) => a.chest - b.chest);
  const hi = row.find(b => b.chest >= bust) ?? row[row.length - 1], lo = [...row].reverse().find(b => b.chest <= bust) ?? row[0];
  const t = hi.chest > lo.chest ? (bust - lo.chest) / (hi.chest - lo.chest) : 0;
  return lo.waist! + t * (hi.waist! - lo.waist!);
}

/** No size is big enough: "try a larger size" would send her to one that is too small as well. */
export const noLarger = (text: string) => text.replace(/[:.] ?(try a larger size|a larger size is safer)\.?/i, '.');
/** The largest size has no larger one to try: say so instead. */
export const atLargest = (text: string) => text.replace(/[:.] ?(try a larger size|a larger size is safer)\.?/i, '. This is the largest size.');

/** How far above the floor the hem ends on her when the model is another height (cm): the inside leg grows about 0.46 cm
 *  per cm of height (women's bodies 145-180 cm). A hem resting on the shoes stays "on the shoes" for anyone shorter.
 *  spare = for the waist x hips bodies: the cloth left over between waistband and floor. Their waistband rises 0.7 cm per cm
 *  of height, and a hem on the shoes lifts off only once the spare cloth is used up (28 Dec 2026: 174 pairs simulated at two
 *  heights 10 cm apart end 1.1 cm from this on average, 1.9 with the 0.46 rule). */
export const hemForHeight = (hem: number, modelCm: number, herCm: number, spare: number | null = null) => (hem <= 0.5 && herCm < modelCm ? hem
  : spare !== null ? Math.max(0, (hem > 1 ? hem : Math.min(hem, -spare)) + 0.7 * (herCm - modelCm)) : Math.max(0, hem + 0.46 * (herCm - modelCm)));

/** Where the hem ends, in words. spare (waist x hips bodies, on her own height: spareForHeight) = cloth longer than waistband to
 *  floor: from 6 cm it is said, else "rests on the shoes" hides that they need hemming (28 Dec 2026 shopper review); 3-5 cm is
 *  worn as it is by many, so it is said without the advice (29 Dec 2026 review). */
export const spareForHeight = (spare: number, modelCm: number, herCm: number) => spare - 0.7 * (herCm - modelCm);
export const hemText = (hem: number, spare: number | null = null) => (hem > 0.5 ? `${hem.toFixed(0)} cm above the floor`
  : `rests on the shoes${spare === null || spare < 3 ? '' : spare < 6 ? `, about ${spare.toFixed(0)} cm long for you` : `, about ${spare.toFixed(0)} cm too long for you (hem or cuff them)`}`);

/** Room at the hips, in words. Under 2 cm is snug in cloth that hardly stretches: never rounded up (0.5 read as "1 cm of room"). */
/** The waist's verdict, with the hips in it when they are the tight spot (a green word above "0.5 cm at the hips" misled, 29 Dec 2026). */
export const waistAndHips = (n: { label: string; hipEase: number; chart: { hip?: number | null } }) =>
  n.chart.hip && n.hipEase >= 0 && n.hipEase < 1 && n.label === 'Comfortable at the waist' ? 'Comfortable at the waist, snug at the hips'
    : n.label.replace(/^Held up by the belt \((.+?) cm of waistband gathered\)/, 'Loose at the waist: the belt gathers $1 cm');
/** Women: a waist only a belt holds up is said in blue (loose), not in green as good news (29 Dec 2026 review). The size advice keeps its own order. */
export const herTone = <T extends string>(n: { label: string; tone: T }) => (/^Held up by the belt/.test(n.label) ? 'blue' as const : n.tone);
export const hipText = (ease: number) => {
  const cm = +Math.abs(ease).toFixed(Math.abs(ease) < 2 ? 1 : 0);
  return cm === 0 ? 'no room, snug at the hips' : ease < 0 ? `${cm} cm too small` : ease < 2 ? `only ${cm} cm of room, snug` : `${cm} cm of room`;
};

/** Her inside leg (crotch to floor, barefoot) against the usual one at her height, cm: + = longer legs. 0 when not given. */
export const legDiff = (body: { height: number; inseam?: number | null }, herCm: number, inseam: number | null | undefined) =>
  (inseam && body.inseam ? inseam - (body.inseam + 0.46 * (herCm - body.height)) : 0);

/** The hem on HER: moved for her height when the body shown is 3 cm or more off, then for her own legs when they are 2 cm or more
 *  from the usual at her height (nearer is within a tape measure's error). Pants hang from the waist, so legs d cm longer lift the
 *  hem about d cm, once the cloth lying on the shoes is used up. */
export function herHem(n: { hem: number; extra: number }, body: { height: number; inseam?: number | null; by_tape?: boolean }, herCm: number, inseam: number | null = null) {
  const tall = Math.abs(herCm - body.height) >= 3, d = legDiff(body, herCm, inseam), legs = Math.abs(d) >= 2;
  const hem = tall ? hemForHeight(n.hem, body.height, herCm, body.by_tape ? n.extra : null) : n.hem, left = spareForHeight(n.extra, body.height, herCm);
  return { hem: !legs ? hem : hem > 0.5 ? Math.max(0, hem + d) : Math.max(0, d - Math.max(0, left)),
    spare: body.by_tape ? left - (legs ? d : 0) : null, how: legs ? 'legs' as const : tall ? 'height' as const : null };
}

/** The brand's own size for this waist (its body size chart, cm ranges; a single number is [w, w]); -1 = no chart, or she is
 *  outside it. In two ranges: the one whose middle is nearest. Checked 26 Dec 2026: our elastic pants suggestion equals the
 *  brand's on 54 of 63 women's bodies; for baggy jeans the brand goes 1-3 sizes looser, so the page names both. */
export function brandPantsSize(chart: Record<string, { waist?: number[] }> | null | undefined, sizes: string[], waist: number | null): number {
  if (!chart || !waist) return -1;
  const rs = sizes.map((z, i) => ({ i, r: chart[z]?.waist })).filter((x): x is { i: number; r: number[] } => x.r?.length === 2);
  if (!rs.length) return -1;
  const off = (r: number[]) => Math.max(r[0] - waist, waist - r[1], 0), mid = (r: number[]) => Math.abs((r[0] + r[1]) / 2 - waist);
  const best = rs.reduce((a, b) => (off(b.r) < off(a.r) || (off(b.r) === off(a.r) && mid(b.r) < mid(a.r)) ? b : a));
  return off(best.r) <= 2 ? best.i : -1;   // 2 cm: a tape measure's error, and the gap between single-number sizes (2.5-5.5 cm)
}

/** The drawn body really has her tape numbers (within 3 cm of each one she gave). */
export const nearTape = (b: { waist?: number; hip?: number }, waist: number | null, hip: number | null) =>
  (waist === null || Math.abs((b.waist ?? 0) - waist) <= 3) && (hip === null || Math.abs((b.hip ?? 0) - hip) <= 3);
