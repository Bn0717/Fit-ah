// app/fit-lab/WomenPants.tsx
// Women's pants in the fitting room. They were simulated on their own set of bodies (waist x hips pairs, not the height x
// bust grid her tees use): the pants view shows one real simulated body, head to floor, in the shop page's viewer, laid over
// the room's own 3D. A tee worn with them is the one made for her height and bust, laid over the pants (outfit.ts); which tees
// can is in a second local list (widget/women_tops.json). The list (widget/women_pants.json) is a local file: a site without it
// simply has no bottoms for women.
'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import type { GridMeta } from './engine';
import { atLargest, herHem, hemText, hipText, waistAndHips, herTone, jeansState, suggestPants, type PantsData } from './jeansFit';
import { fit, json } from './download';
import { bodyCloseness, pickPantsBody, type PantsWant } from './pantsBody';
import { lookFor, type LabLook } from './look3d';
import { hexToLinear, toneHex, TEXTURE_AVG, warmer, type SkinToneId } from './skinTone';
import type { LabItem } from './Wardrobe';
import type { LookIndex } from '../fit-widget/look';
import { KNIT_STRETCH_MAX, teeAlone, teeBody } from '../fit-widget/outfit';
import { ROOT, View, type Dress, type Over } from '../fit-widget/viewer';

type Row = { id: string; product: string; front: string; back: string };
type Info = { name: string; brand: string; sizes: string[]; body: string; meta: string };
type Loaded = { info: Info; meta: GridMeta; pants: PantsData; hasDrop: boolean };
const TONE: Record<string, string> = { green: '#15803d', amber: '#b45309', red: '#b91c1c', blue: '#1d4ed8' };
/** The bottoms she can choose from (empty for men, or when the list is not on this site). */
export function useWomenBottoms(women: boolean) {
  const [list, setList] = useState<{ row: Row; info: Info; item: LabItem }[]>([]);
  useEffect(() => {
    if (!women) return;
    let live = true;
    json(`${ROOT}/women_pants.json`).then((rows: Row[]) => Promise.all(rows.map(async row => {
      try { const info: Info = await json(`${ROOT}/${row.product}/info.json`);
        return { row, info, item: { id: row.id, brand: info.brand, name: info.name, frontUrl: row.front, backUrl: row.back, builtin: true } as LabItem }; } catch { return null; }
    }))).then(l => { if (live) setList(l.filter(x => x !== null)); }).catch(() => {});
    return () => { live = false; };
  }, [women]);
  return list;
}

/** The tees that can be worn over her pants: shirt product id -> its light files (null while the list loads). */
export function useWomenTees(women: boolean) {
  const [map, setMap] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!women) return;
    let live = true; json(`${ROOT}/women_tops.json`).then(m => { if (live) setMap(m); }).catch(() => { if (live) setMap({}); });
    return () => { live = false; };
  }, [women]);
  return map;
}
type Tee = { dir: string; size: string; color: string | null } | null;
/** Her tee over these pants. on = the tee made for her height and bust (off = how far that bust is from hers, cm); loading keeps the
 *  last tee in the picture; small = the knit would have to stretch too far to go on; none = never simulated; failed = no connection. */
export type TeeOver = { state: 'on'; over: Over; off: number; /** the hem all round, cm (chest width x 2: a straight tee) */ hem: number | null; size: string; /** the larger sizes with their hems */ larger: [string, number][] } | { state: 'loading' | 'small' | 'none' | 'failed'; over: Over | null } | null;
type TeeFit = { bodies: Record<string, { pose?: string; stretch_p95?: number }>; centre: string; body: string; hem: number | null; size: string; larger: [string, number][] };
export function useTeeOver(tee: Tee, p: WomenPants, bust: number): TeeOver {
  const [got, setGot] = useState<Record<string, TeeFit | 'none'>>({}), [failed, setFailed] = useState<string | null>(null);
  const id = tee && `${tee.dir}/${tee.size}`;
  useEffect(() => {
    if (!tee || !id || got[id]) return;
    let live = true;
    (async () => {
      setFailed(null);
      const [info, f] = await Promise.all([json(`${ROOT}/${tee.dir}/info.json`), fit(`${ROOT}/${id}/fit.json`)]), meta: GridMeta = await json(info.meta);
      const sizes = info.sizes as string[], up = sizes.slice(sizes.indexOf(tee.size) + 1), charts = await Promise.all(up.map(z => fit(`${ROOT}/${tee.dir}/${z}/fit.json`).catch(() => null)));
      const larger = up.flatMap((z, i): [string, number][] => (charts[i]?.chart?.chest ? [[z, 2 * charts[i].chart.chest]] : []));
      const v = f?.bodies ? { bodies: f.bodies as TeeFit['bodies'], centre: meta.centre, body: info.body as string, hem: f.chart?.chest ? 2 * f.chart.chest : null, size: tee.size, larger } : 'none' as const;
      if (live) setGot(g => ({ ...g, [id]: v }));
    })().catch(() => { if (live) setFailed(id); });
    return () => { live = false; };
  }, [tee, id, got]);
  const t = id ? got[id] : null, height = p.judged?.body.height ?? null, color = tee?.color ?? null;
  const now = useMemo<TeeOver>(() => {
    if (!id || height === null) return null;
    if (!t) return { state: failed === id ? 'failed' : 'loading', over: null };
    const at = t === 'none' ? null : teeBody(height, bust, Object.keys(t.bodies));
    if (t === 'none' || !at) return { state: 'none', over: null };
    if ((t.bodies[at.key].stretch_p95 ?? 0) > KNIT_STRETCH_MAX) return { state: 'small', over: null };
    return { state: 'on', off: at.off, hem: t.hem, size: t.size, larger: t.larger, over: { garment: `${ROOT}/${id}`, key: at.key, centre: t.centre, bodyDir: t.bodies[at.key].pose === 'apose' ? `${t.body}_apose` : t.body, color } };
  }, [t, height, bust, id, color, failed]);
  const [kept, setKept] = useState<Over | null>(null);
  if (now?.state === 'on' && now.over !== kept) setKept(now.over);
  return now?.state === 'loading' && kept?.key.startsWith(`h${height}_`) ? { state: 'loading', over: kept } : now;
}
/** A tee worn without pants, drawn by the same viewer as with them (30 Dec 2026: the room's main 3D showed another light, other seams, "another
 *  product"). null = not in light files, not simulated near her size, or too small to put on: the main 3D stays, with its own words. */
export type TeeAlone = { over: Over; height: number; bust: number } | null;
export function useTeeAlone(tee: Tee, height: number, bust: number): TeeAlone {
  const [got, setGot] = useState<Record<string, { bodies: TeeFit['bodies']; centre: string; body: string } | 'none'>>({}), id = tee && `${tee.dir}/${tee.size}`, dir = tee?.dir;
  useEffect(() => {
    if (!id || !dir || got[id]) return;
    let live = true;
    (async () => {
      const [info, f] = await Promise.all([json(`${ROOT}/${dir}/info.json`), fit(`${ROOT}/${id}/fit.json`)]), meta: GridMeta = await json(info.meta);
      if (live) setGot(g => ({ ...g, [id]: f?.bodies ? { bodies: f.bodies, centre: meta.centre, body: info.body } : 'none' }));
    })().catch(() => {});   // no connection: the main 3D stays
    return () => { live = false; };
  }, [id, dir, got]);
  const t = id ? got[id] : null, color = tee?.color ?? null;
  return useMemo(() => {
    if (!t || t === 'none') return null;
    const at = teeAlone(height, bust, Object.keys(t.bodies)); if (!at || (t.bodies[at.key].stretch_p95 ?? 0) > KNIT_STRETCH_MAX) return null;
    return { height: at.height, bust: at.bust, over: { garment: `${ROOT}/${id}`, key: at.key, centre: t.centre, bodyDir: t.bodies[at.key].pose === 'apose' ? `${t.body}_apose` : t.body, color } };
  }, [t, height, bust, id, color]);
}
export function WomenTeeView({ tee, looks, look, tone, height, bust, heat }: { heat: boolean; tee: NonNullable<TeeAlone>; looks: LookIndex; look: LabLook; tone: SkinToneId | null; height: number; bust: number }) {
  const dress = useMemo<Dress>(() => ({ key: JSON.stringify([look, tone]), tint: skinTint(looks, tone), put: (T, own, P, E, still, shirt) => lookFor(T, own, P, E, look, true, tone, still, shirt) }), [looks, look, tone]);
  const lookProp = useMemo(() => ({ idx: looks, hair: look.hair, hairColor: look.hairColor, skin: looks.default.skin }), [looks, look]), { over } = tee;
  return <><View key="tee" garment={over.garment} heat={heat} top color={over.color} dress={dress} look={lookProp} bodyKey={over.key} centre={over.centre} bodyDir={over.bodyDir} heightM={tee.height / 100} />
    {(tee.height !== Math.round(height) || Math.abs(tee.bust - bust) >= 2) && <p className="pointer-events-none absolute bottom-3 left-3 max-w-[60%] rounded-lg px-2 py-1.5 text-[10px] leading-snug shadow-sm sm:px-3 sm:py-2 sm:text-xs" style={{ background: '#fff', color: '#0B1957' }}>Shown on the nearest body: {tee.height} cm, bust {Math.round(tee.bust)}. You: {Math.round(height)} cm, bust {Math.round(bust)}.</p>}</>;
}
const TEE_NOTE = { loading: 'Putting the tee on…', small: 'This tee size is too small to put on, so the pants are shown with a basic top.',
  none: 'This tee was not simulated for the body you see, so the pants are shown with a basic top.', failed: 'The tee could not be loaded, so the pants are shown with a basic top. Check your connection, then tap another size and back.' };

/** The chosen pants with every size judged on the body nearest to hers. */
export function useWomenPants(list: ReturnType<typeof useWomenBottoms>, id: string | null, belt: boolean, want: PantsWant) {
  const [data, setData] = useState<Record<string, Loaded>>({}), [failed, setFailed] = useState<string | null>(null);
  const row = list.find(x => x.row.id === id) ?? null;
  useEffect(() => {
    if (!row || data[row.row.id]) return;
    let live = true; const { info, row: { id: key, product } } = row;
    (async () => {
      setFailed(null);
      const load = async (mode: string) => Object.fromEntries(await Promise.all(info.sizes.map(async z => [z, await fit(`${ROOT}/${product}/${mode}/${z}/fit.json`)])));
      const [meta, on, off] = await Promise.all([json(info.meta) as Promise<GridMeta>, load('belt'), load('drop')]);
      const hasDrop = Object.values(off).some(v => v);
      if (live) setData(d => ({ ...d, [key]: { info, meta, hasDrop, pants: { name: info.name, sizes: on, belt: on, drop: hasDrop ? off : on } as PantsData } }));
    })().catch(() => { if (live) setFailed(key); });
    return () => { live = false; };
  }, [row, data]);
  const got = row ? data[row.row.id] ?? null : null, { height, bust, waist, hip } = want;
  const judged = useMemo(() => {
    if (!got) return null;
    const { info, meta, pants } = got, w = { height, bust, waist, hip };
    const key = pickPantsBody(meta, new Set(info.sizes.flatMap(z => Object.keys(pants.sizes[z]?.bodies ?? {}))), w);
    if (!key) return null;
    const body = meta.body[key];
    const states = info.sizes.map(z => jeansState(meta, pants, z, belt || !got.hasDrop, body.height, body.chest, null, null, 0, { waist, hip, atBand: true, body: body.by_tape ? key : undefined }));
    const i = suggestPants(states, true), n = i >= 0 ? states[i]?.now : null;
    return { key, body, states, close: bodyCloseness(body, w), shapeFar: bodyCloseness(body, { ...w, height: body.height }) === 'far', suggested: n && n.tone !== 'red' ? info.sizes[i] : null };
  }, [got, belt, height, bust, waist, hip]);
  return { item: row?.item ?? null, info: row?.info ?? null, product: row?.row.product ?? null, meta: got?.meta ?? null, hasDrop: got?.hasDrop ?? true, judged, failed: failed === id && !got };
}
export type WomenPants = ReturnType<typeof useWomenPants>;

// her skin in this viewer's light: the shop page's six tones were matched by eye to their swatches here; the room's ten
// tones take the same correction (how much lighter / darker the picture must be than plain swatch / skin picture)
export function skinTint(ix: LookIndex, tone: SkinToneId | null): [number, number, number] {
  const hex = toneHex(tone); if (!hex) return [1, 1, 1];
  const c = hexToLinear(hex), lum = (v: readonly number[]) => Math.log(0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]);
  const pts = ix.skins.map(k => { const l = hexToLinear(k.swatch); return { x: lum(l), f: l.map((v, i) => k.tint[i] / (v / TEXTURE_AVG[i])) }; }).sort((a, b) => a.x - b.x);
  const x = lum(c), hi = Math.max(1, pts.findIndex(p => p.x >= x) < 0 ? pts.length - 1 : pts.findIndex(p => p.x >= x)), a = pts[hi - 1], b = pts[hi];
  const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
  return warmer(c.map((v, i) => (v / TEXTURE_AVG[i]) * (a.f[i] + t * (b.f[i] - a.f[i]))));
}

/** The picture: her body in this size, over the room's own 3D. */
export function WomenPantsView({ tee, p, size, belt, looks, look, noLooks, tone, height, leg }: { tee: TeeOver; noLooks: boolean; height: number; leg: number | null; p: WomenPants; size: string; belt: boolean; looks: LookIndex | null; look: LabLook | null; tone: SkinToneId | null }) {
  // her hair or the list of looks could not be downloaded: the pants are shown the shop page's way, from the chin down
  const [lost, setLost] = useState<string | null>(null), lookKey = JSON.stringify([look, tone]), bare = noLooks || lost === lookKey;
  const dress = useMemo<Dress | null>(() => looks && look && !bare ? { key: lookKey, tint: skinTint(looks, tone),
    put: (T, own, P, E, still, shirt) => lookFor(T, own, P, E, look, true, tone, still, shirt).catch(e => { if (still()) setLost(lookKey); throw e; }) } : null, [looks, look, tone, lookKey, bare]);
  const lookProp = useMemo(() => looks && look ? { idx: looks, hair: look.hair, hairColor: look.hairColor, skin: looks.default.skin } : null, [looks, look]);
  const j = p.judged, st = j && p.info ? j.states[p.info.sizes.indexOf(size)] : null;
  if (p.failed) return <Note text="These pants could not be loaded. Check your connection and try again." />;
  if (p.meta && !j) return <Note text="Not simulated for a body like yours yet, so it is not shown." />;
  if (!j || !p.info || !p.meta || !(dress || bare) || !p.info.sizes.includes(size)) return <Note text="Putting them on…" />;
  if (!st || st.hide) return <Note text={last(p, size)(st?.reason ?? 'Not simulated for a body like yours yet, so it is not shown.')} />;
  if (tee?.state === 'loading' && !tee.over) return <Note text="Putting the tee on…" />;
  // she is taller or shorter than the body shown: said on the picture, not only in the words beside it
  const her = st.now ? herHem(st.now, j.body, height, leg) : null;
  const picture = <View key={bare ? 'card' : 'room'} garment={`${ROOT}/${p.product}/${belt || !p.hasDrop ? 'belt' : 'drop'}/${size}`} top={false} over={tee?.over ?? null} belt={belt && p.hasDrop} dress={dress} look={lookProp} bodyKey={j.key} centre={p.meta.centre} bodyDir={p.info.body} heightM={j.body.height / 100} />;
  return <>{bare ? <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#F8F3EA' }}><div className="aspect-[3/4] h-full max-w-full">{picture}</div></div> : picture}
    {her?.how && <p className="absolute left-3 top-3 max-w-[calc(50%-4.5rem)] rounded-lg px-2 py-1.5 text-[10px] leading-snug shadow-sm sm:px-3 sm:py-2 sm:text-xs" style={{ background: '#fff', color: '#0B1957' }}>Shown on a {j.body.height} cm body. On you ({height} cm{her.how === 'legs' && `, inside leg ${leg} cm`}): {hemWords(her.hem, her.spare)}.</p>}</>;
}
// the tee's hem against her hips. Simulated on ten waist x hips bodies (29 Dec 2026): 6 cm too narrow stayed caught 6 cm higher even when
// pulled down; with 0 cm of room it came down when pulled, and sat 5 to 12 cm higher when not. With 4 cm of room or more nothing is said
const rideUp = (room: number, size: string, next: string | null) => (room <= -4
  ? `Tee ${size} is ${-room} cm narrower than your hips. It will likely catch there and sit about 6 cm higher than drawn.`
  : room < 0 ? `Tee ${size} is ${-room} cm narrower than your hips. It is drawn pulled down; it may catch there and sit 5 cm or more higher.`
  : `Tee ${size} has ${room === 0 ? 'no room' : `only ${room} cm of room`} at your hips. It is drawn pulled down; if it rides up, it sits 5 cm or more higher.`)
  + (next ? ` Try tee ${next} for more room at the hips.` : '');
// a size too small at her hips: measured, or by the chart alone when it was never simulated on her
const tightHips = (st: ReturnType<typeof jeansState> | undefined) => !!st && (!!st.now && !!st.now.chart.hip && st.now.hipEase < 0 || /too small at your hips/.test(st.reason ?? ''));
const hemWords = (hem: number, spare: number | null = null) => `hem ${hemText(hem, spare)}`;
// no "try a larger size" on the largest one
const last = (p: WomenPants, z: string | null) => (z === p.info?.sizes.at(-1) ? atLargest : (t: string) => t);
const Note = ({ text }: { text: string }) => <div role="status" className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm" style={{ background: '#F8F3EA', color: '#57534e' }}><p className="max-w-xs">{text}</p></div>;

/** Sizes, belt, her waist and hips, and the fit in words. */
export function WomenPantsPanel({ tee, p, size, onSize, belt, onBelt, want, given, onTape }: {
  tee: TeeOver; p: WomenPants; size: string | null; onSize: (z: string | null) => void; belt: boolean; onBelt: (b: boolean) => void;
  want: PantsWant; given: { waist: number | null; hip: number | null; inseam: number | null }; onTape: (t: { waist?: number | null; hip?: number | null; inseam?: number | null }) => void;
}) {
  const NAVY = '#0B1957', CREAM = '#faf6ee', j = p.judged, sizes = p.info?.sizes ?? [];
  const n = j && size ? j.states[sizes.indexOf(size)]?.now : null, st = j && size ? j.states[sizes.indexOf(size)] : null;
  // the hem on her: the body shown may be shorter or taller than she is
  const her = n && j ? herHem(n, j.body, want.height, given.inseam) : null, hem = her?.hem ?? 0, legMid = Math.round(want.height * 0.464);
  const bigger = j ? sizes.filter((_, i) => j.states[i]?.roomByChart).map(z => z.replace('inch', '"')).slice(0, 2) : [];   // never simulated on her, but the chart has room
  const room = tee?.state === 'on' && tee.hem !== null && want.hip !== null ? Math.round(tee.hem - want.hip) : null;   // the tee's hem at her hips
  const on = !!p.item && !!size, est = given.waist === null || given.hip === null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 items-end gap-2">
        <TapeBox label="Your waist" value={given.waist} guess={want.waist} min={50} max={160} onChange={waist => onTape({ waist })} />
        <TapeBox label="Your hips" value={given.hip} guess={want.hip} min={60} max={170} onChange={hip => onTape({ hip })} />
        <div className="col-span-2"><TapeBox label="Your inside leg, crotch to floor" value={given.inseam} guess={legMid} min={Math.round(want.height * 0.39)} max={Math.round(want.height * 0.54)} onChange={inseam => onTape({ inseam })} /></div>
      </div>
      <p className="text-[11px]" style={{ opacity: 0.65 }}>{est ? 'Grey numbers are our guess from your height and bust. Pants fit at the waist and hips, so measure yourself for a size you can trust.' : 'Used for the size and for the body you see.'}</p>
      {!on ? <p className="text-sm" style={{ opacity: 0.7 }}>Tap a pair of pants above to try it on.</p> : <>
        <div className="grid grid-cols-5 gap-2">
          <button onClick={() => onSize(null)} className="min-h-[40px] rounded-lg text-xs font-semibold" style={{ background: CREAM }}>Take off</button>
          {sizes.map(z => (
            <button key={z} onClick={() => onSize(z)} aria-pressed={z === size} className="min-h-[40px] rounded-lg px-0.5 text-xs font-semibold leading-tight" style={z === size ? { background: NAVY, color: '#fff' } : { background: CREAM }}>
              {z.replace('inch', '"')}{j?.suggested === z && <span className="block text-[9px] font-medium">{est ? 'our guess' : 'suggested'}</span>}
            </button>
          ))}
        </div>
        {p.hasDrop && <button onClick={() => onBelt(!belt)} aria-pressed={belt} className="min-h-[40px] w-full rounded-lg text-xs font-semibold" style={belt ? { background: NAVY, color: '#fff' } : { background: CREAM }}>{belt ? 'Belt on: it holds the waistband at your waist' : 'Add a belt'}</button>}
        {j && !j.suggested && <p className="text-sm" style={{ color: '#b91c1c' }}>{bigger.length ? `None of the sizes we have a picture for fits you well. By the size chart, ${bigger.join(' or ')} may.` : 'No size of these pants fits you well.'}</p>}
        {n && <div className="space-y-1 text-sm">
          <div>Fit: <span className="font-semibold" style={{ color: TONE[herTone(n)] }}>{last(p, size)(waistAndHips(n))}</span></div>
          {j?.suggested === size && herTone(n) === 'blue' && tightHips(j.states[sizes.indexOf(size!) - 1]) && <div className="text-xs">Suggested for your hips: {sizes[sizes.indexOf(size!) - 1].replace('inch', '"')} is too tight there.</div>}
          <div className="text-xs" style={{ opacity: 0.75 }}>
            Waist {n.waistEase >= 0 ? `${+n.waistEase.toFixed(1)} cm of room` : `${(-n.waistEase).toFixed(1)} cm too small`}
            {!!n.chart.hip && <> · hips {hipText(n.hipEase)}</>}
            {!st?.hide && her && <> · {hemWords(hem, her.spare)}{her.how && ` (worked out for your ${her.how === 'legs' ? 'inside leg' : 'height'})`}</>}
          </div>
        </div>}
        {j && !st?.hide && <p className="rounded-lg px-3 py-2 text-xs" style={{ background: j.close === 'far' ? '#fffbeb' : CREAM, color: j.close === 'far' ? '#92400e' : undefined }}>
          {j.close === 'match' ? est ? 'The body you see matches our guess of your measurements' : 'The body you see matches your numbers' : j.close === 'near' ? 'The body you see is close to yours' : Math.abs(j.body.height - want.height) > 5
            ? `You are ${want.height} cm tall. These pants are only simulated on a ${j.body.height} cm body so far, so the picture is not your length: on you the hem ${hem > 0.5 ? 'ends ' : ''}${hemText(hem)}${j.shapeFar ? '. Its waist or hips are also over 6 cm from yours: trust the size advice more than the picture' : ''}`
            : 'We have no body closer to yours yet. Trust the size advice more than the picture'}. Shown: {j.body.height} cm tall, waist {j.body.waist?.toFixed(0)}, hips {j.body.hip?.toFixed(0)} cm.
        </p>}
        {n && !st?.hide && tee?.state === 'on' && room !== null && room < 4 && <p className="rounded-lg px-3 py-2 text-xs" style={{ background: '#fffbeb', color: '#92400e' }}>{rideUp(room, tee.size, tee.larger.find(([, hem]) => hem - want.hip! >= 4)?.[0] ?? null)}</p>}
        {n && !st?.hide && <p className="text-[11px]" style={{ opacity: 0.6 }}>{!tee ? 'Shown with a basic top. Tap a tee to see them together.' : tee.state !== 'on' ? TEE_NOTE[tee.state]
          : `The tee was simulated for ${Math.abs(tee.off) > 3 ? `a bust ${Math.abs(tee.off).toFixed(0)} cm ${tee.off > 0 ? 'bigger' : 'smaller'} than yours, the closest we have,` : Math.abs(tee.off) > 1 ? 'a bust close to yours' : 'your bust'} and laid over the pants.${room !== null && room < 4 ? '' : ' On you its hem may sit 2 to 3 cm higher or lower.'}`}</p>}
      </>}
    </div>
  );
}

// her own number, or our guess in grey until she types one
function TapeBox({ label, value, guess, min, max, onChange }: { label: string; value: number | null; guess: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null), [bad, setBad] = useState(false), errId = useId();
  const done = () => {
    if (text === null) return;
    const t = text.trim().replace(',', '.'), v = parseFloat(t);
    if (t && !(v >= min && v <= max)) { setBad(true); return; }
    setBad(false); setText(null); onChange(t ? Math.round(v * 2) / 2 : null);
  };
  return <label className="block text-xs font-semibold">{label} (cm)
    <input inputMode="decimal" value={text ?? (value === null ? '' : String(value))} aria-describedby={bad ? errId : undefined} placeholder={guess === null ? '' : `about ${guess.toFixed(0)}`} onChange={e => setText(e.target.value)} onBlur={done}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-invalid={bad} className="mt-1 h-11 w-full rounded-lg border px-3 text-base font-normal" style={{ borderColor: bad ? '#b91c1c' : '#e7e1d8' }} />
    {bad && <span id={errId} role="alert" className="mt-0.5 block text-[10px] font-normal" style={{ color: '#b91c1c' }}>Between {min} and {max} cm, please.</span>}
  </label>;
}
