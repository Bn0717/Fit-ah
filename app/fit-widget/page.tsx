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
import { useEffect, useMemo, useRef, useState } from 'react';
import { atLargest, noLarger, herHem, hemText, hipText, waistAndHips, herTone, typicalWaist, jeansState, suggestPants, type PantsData, brandPantsSize, nearTape } from '../fit-lab/jeansFit';
import { backHigher, bustFromBra, frontBackWords, chartTooSmall, lengthWords, ridesUp, suggestTop, type GridMeta } from '../fit-lab/engine';
import { guessTape, pickPantsBody } from '../fit-lab/pantsBody';
import { startGuard } from './crashGuard';
import { fit, json } from '../fit-lab/download';
import { legAsk, pantsAsk } from './pantsInput';
import WomenInputs, { INPUT, bustOf, rangesOf, readIn, saveIn, waistHipOf, type WomenIn } from './WomenInputs';
import { HAIR_COLOURS, readLook, saveLook, type LookChoice, type LookIndex } from './look';
import { DEBUG, DebugBox, LOOK, ROOT, TOUCH, View, loadLookIndex, prefetchLook } from './viewer';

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
const KEPT = 'fitah.widget.kept';
const MEN_META = '/models/fitlab/bodies/grid/meta.json';
const TONE: Record<string, string> = { green: '#15803d', amber: '#b45309', red: '#b91c1c', blue: '#1d4ed8' };

// phones only, one above the cards: stacks them full width ("Bigger pictures") or back side by side; shown while any
// card has a picture, and always while on (so it can be turned off when new numbers hide every picture)
function BigToggle({ big, setBig, show }: { big: boolean; setBig: (f: (b: boolean) => boolean) => void; show: boolean }) {
  if (!show && !big) return null;
  return <div className="flex justify-end sm:hidden"><button type="button" onClick={() => setBig(b => !b)} className="-my-1.5 px-2 py-1.5 text-xs underline" style={{ color: '#57534e' }}>{big ? 'Side by side' : 'Bigger pictures'}</button></div>;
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
  const [waist, setWaist] = useState<string>(kept?.waist ?? ''), [hip, setHip] = useState<string>(kept?.hip ?? ''), [belt, setBelt] = useState<boolean>(kept?.belt ?? true), [leg, setLeg] = useState<string>(kept?.leg ?? '');
  const keptRef = useRef({ height, chest, waist, hip, belt, leg });
  useEffect(() => { keptRef.current = { height, chest, waist, hip, belt, leg }; });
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
  const [hasDrop, setHasDrop] = useState(true), [failed, setFailed] = useState(false), [tryNo, setTryNo] = useState(0);
  useEffect(() => {
    if (!product || !info) return;
    let live = true;
    fetch(`${ROOT}/${product}/off.json`).then(r => setOff(r.ok)).catch(() => {});
    (async () => {
      // the body list and every size's numbers at the same time (they waited on each other: one round trip more)
      const mP: Promise<GridMeta> = json(info.meta ?? MEN_META);
      if (info.kind === 'top') {
        const [m, t] = await Promise.all([mP, Promise.all(info.sizes.map(async z => [z, await fit(`${ROOT}/${product}/${z}/fit.json`)]))]);
        if (live) { setMeta(m); setTops(Object.fromEntries(t)); } return;
      }
      const ld = async (mode: string) => Object.fromEntries(await Promise.all(info.sizes.map(async z => [z, await fit(`${ROOT}/${product}/${mode}/${z}/fit.json`)])));
      // elastic-waist pants are simulated once (the elastic holds them up): no "without a belt" version
      const [m, b, d0] = await Promise.all([mP, ld('belt'), ld('drop')]), noDrop = Object.values(d0).every(v => !v);
      if (!live) return;
      setHasDrop(!noDrop);
      setMeta(m); setPants({ name: info.name, sizes: b, belt: b, drop: noDrop ? b : d0 } as PantsData);
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [product, info, tryNo]);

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
  // pants simulated on waist x hips bodies: a number she left empty is a typical one, never the 94 bust model's (28 Dec 2026
  // review: a 66 cm waist without hips was sized on the 78 cm waist model, one to three sizes too big)
  const typical = useMemo(() => {
    if (!women || isTop || !meta || (+waistUse > 0 && +hipUse > 0) || !pantsKeys.some(k => meta.body[k]?.by_tape)) return null;
    const g = guessTape(meta, { height: hUse, bust: cUse, waist: +waistUse > 0 ? +waistUse : null, hip: +hipUse > 0 ? +hipUse : null });
    return g && { waist: Math.round(g.waist), hip: Math.round(g.hip) };
  }, [women, isTop, meta, pantsKeys, waistUse, hipUse, hUse, cUse]);
  const waistFor = +waistUse > 0 ? +waistUse : typical?.waist ?? guessW, hipFor = +hipUse > 0 ? +hipUse : typical?.hip ?? null;
  const ask = women && !isTop ? pantsAsk(hUse, cUse, waistUse, hipUse) : null;   // no size from a blank or impossible number
  const legs = women && !isTop && !ask ? legAsk(hUse, leg) : { cm: null, say: null };   // optional: moves the hem line only
  const pick = useMemo(() => {
    if (ask || !meta || !info || !(isTop ? tops : pants)) return null;
    // a top fits at the chest: the tape waist / hips are not used for it
    const keys = isTop ? topKeys : pantsKeys;
    const w = !isTop ? waistFor : null, hp = !isTop ? hipFor : null;
    const key = pickPantsBody(meta, keys, { height: hUse, bust: cUse, waist: w, hip: hp });
    return key ? { key, body: meta.body[key], byTape: !isTop && (+waistUse > 0 || +hipUse > 0) } : null;
  }, [meta, pants, tops, isTop, hUse, cUse, waistUse, waistFor, hipUse, hipFor, info, topKeys, pantsKeys, ask]);

  const all = useMemo(() => {
    if (!meta || !pants || !pick || !info) return [];
    const st = (z: string) => jeansState(meta, pants, z, belt, pick.body.height, pick.body.chest, null, null, 0, { waist: waistFor, hip: hipFor, atBand: women, body: pick.body.by_tape ? pick.key : undefined });
    return info.sizes.map(z => ({ z, st: st(z) }));
  }, [meta, pants, pick, belt, waistFor, hipFor, info, women]);
  const rows = useMemo(() => {
    if (!pick || !info || !all.length) return [];
    // "your size" (jeansFit.ts suggestPants), shown with the next size up (or down at the top)
    const i = suggestPants(all.map(r => r.st), women);
    // no size to suggest: women see the two largest (the smaller ones are tighter still)
    if (i < 0) { const n = women ? all.filter(r => r.st?.now) : []; return (n.length ? n.slice(-2) : all.slice(0, 2)).map(r => ({ ...r, yours: false })); }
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
  }, [all, pick, waistFor, info, women, cmpPick]);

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
        // 917 simulated tees (28 Dec 2026): over ~12 cm of room the hem hangs free, under ~9 cm it sits about 4 cm higher
        L.push(r < 0 ? `Hips: ${-r} cm more than the hem; it will likely catch on your hips and ride up.` : r < 4 ? `Hips: ${r === 0 ? 'no room' : `only ${r} cm of room`} at the hem; it may catch on your hips and ride up.`
          : r < 9 ? `Hips: ${r} cm of room at the hem; it sits close and may end a little higher${dH > 0 ? ' than drawn' : ''}.`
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
  const pantsNote = !pB.length || ask ? null
    : typical ? `Sizes are read from a typical ${+waistUse > 0 ? `hip size for your waist, about ${typical.hip} cm. Add your own hips` : +hipUse > 0 ? `waist for your hips, about ${typical.waist} cm. Add your own waist` : `waist and hips for your height and bust, about ${typical.waist} and ${typical.hip} cm. Add your own`} to be sure.`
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
  // women: no size with a picture fits, but one never simulated on her has room by the size chart (the fitting room says the same)
  const byChart = women && !isTop && rows.length > 0 && !rows.some(r => r.yours) ? all.filter(r => r.st?.roomByChart).map(r => r.z).slice(0, 2) : [];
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
      {!wIn && <div className="grid grid-cols-2 items-end gap-2 text-sm sm:grid-cols-5">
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
      {women && !isTop && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <label className="flex items-center gap-2">Inside leg (cm, optional)<input inputMode="decimal" value={leg} onChange={e => setLeg(e.target.value)} placeholder="crotch to floor" aria-describedby="leg-help" aria-invalid={!!legs.say} className="w-32 rounded-lg border px-2 py-1" /></label>
        <span id="leg-help" role={legs.say ? 'alert' : undefined} style={legs.say ? { color: '#b91c1c' } : { opacity: 0.8 }}>{legs.say ?? 'Barefoot. Tells you where the hem ends on your own legs.'}</span>
      </div>}
      {pick && drawn && <p className="text-xs" style={{ opacity: 0.7 }}>Model: {pick.body.height.toFixed(0)} cm, {bustWord.toLowerCase()} {pick.body.chest.toFixed(0)}, hips {(pick.body.hip ?? 0).toFixed(0)}, waist {(pick.body.waist ?? 0).toFixed(0)} cm{pick.byTape ? (women && !nearTape(pick.body, waistFor, hipFor) ? ' (the closest model we have; the numbers below use your own tape)' : (women && +hipUse > 0 && +waistUse > 0 ? (Math.abs(pick.body.chest - cUse) > 2 ? " (waist and hips matched to your tape; the bust is the model's own and does not change how pants fit)" : ' (matched to your tape numbers)') : ' (matched to your tape numbers)')) : ''}. {wIn ? ' Picked by your height and bust.' : ' Your numbers stay on this page.'}</p>}
      {brandNote && !noneFits && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{brandNote}</p>}
      {ask && <p role="status" className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{ask}</p>}
      {failed && <p role="alert" className="flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>The sizes could not be loaded. Check your connection.
        <button type="button" onClick={() => { setFailed(false); setTryNo(n => n + 1); }} className="rounded-lg border px-2 py-1">Try again</button></p>}
      {byChart.length > 0 && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>None of the sizes we have a picture for fits you well. By the size chart, {byChart.join(' or ')} may.</p>}
      {noneFits && !byChart.length && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>None of these sizes is big enough at the waist{waistFor !== null ? ' for you' : ''}. {drawn ? 'Shown: the largest,' : 'The largest are'} {rows.map(r => r.z).join(' and ')}.</p>}
      {pantsNote && (!noneFits || guessW !== null || typical) && <p className="rounded-xl px-3 py-2 text-xs" style={{ background: '#fdf6e7', color: '#78350f' }}>{pantsNote}</p>}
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
              {hidden || !pick ? <div className={`w-full flex items-center justify-center p-3 text-center text-sm ${big ? 'aspect-[2/1]' : 'aspect-[3/4]'} sm:aspect-[3/4]`} style={{ background: '#f4efe7', borderRadius: 16, color: herFuller || /^No picture/.test(st?.reason ?? '') ? '#57534e' : '#b91c1c' }}>{last(z)(st?.reason ?? 'Not available for this body')}</div>
                : <div className="relative"><View garment={`${ROOT}/${product}/${mode}/${z}`} side={women ? side : undefined} top={false} belt={women && belt && hasDrop} look={lookProp} bodyKey={pick.key} centre={meta!.centre} bodyDir={bodyDir} heightM={pick.body.height / 100} />
                  {/* on the picture too: the hem drawn is the model's, not hers */}{!!offH && Math.abs(offH) > 5 && <span className="pointer-events-none absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px]" style={{ background: 'rgba(255,255,255,.9)', color: '#57534e' }}>Shown on a {pick.body.height.toFixed(0)} cm body</span>}</div>}
              {n && (!hidden || herFuller) && <div className="text-xs space-y-0.5">
                <div className="font-semibold" style={{ color: TONE[women ? herTone(n) : n.tone] }}>{last(z)(women ? waistAndHips(n) : n.label)}</div>
                <div>Waist: {n.waistEase >= 0 ? `${n.waistEase.toFixed(1)} cm of room`
                  // an elastic band within its stretch is not "too small": it stretches round her
                  : n.elasticExtension != null && n.tone !== 'red' ? `the elastic stretches ${(-n.waistEase).toFixed(1)} cm to fit`
                  : `${(-n.waistEase).toFixed(1)} cm too small`}</div>
                {n.below >= 1 && n.drop <= 1 && <div>Sits about {n.below.toFixed(0)} cm below your natural waist</div>}
                {/* the hips the advice is about: her tape, or the drawn body's */}{women && !!n.chart.hip && <div>Hips: {hipText(n.hipEase)}</div>}
                {(h => <div>Hem{h.how === 'legs' && ' on your legs'}: {hemText(h.hem, h.spare)}{women && h.hem >= 15 && ' (short on you)'}{h.how === 'legs' && '. The picture shows the usual leg length.'}</div>)(herHem(n, pick!.body, women ? hUse : pick!.body.height, legs.cm))}
                {yours && n.tone === 'amber' && n.waistEase >= 0 && (o => o && <div style={{ opacity: 0.8 }}>The smallest size that closes on you. {o.z} gives {(o.st!.now!.waistEase - n.waistEase).toFixed(1)} cm more room.</div>)(rows.find(r => !r.yours && r.st?.now?.tone === 'green' && r.st.now.waistEase > n.waistEase))}
                {/* women: not again when the line above already says how far it slides */}{n.drop > 1 && !(women && /slides \d/i.test(n.label)) && <div>Slips {n.drop.toFixed(0)} cm without a belt</div>}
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
