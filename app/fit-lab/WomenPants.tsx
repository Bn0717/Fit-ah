// app/fit-lab/WomenPants.tsx
// Women's pants in the fitting room. They were simulated on their own set of bodies (waist x hips pairs, not the height x
// bust grid her tees use): the pants view shows one real simulated body, head to floor, in the shop page's viewer, laid over
// the room's own 3D. A tee worn with them is the one made for her height and bust, laid over the pants (outfit.ts); which tees
// can is in a second local list (widget/women_tops.json). The list (widget/women_pants.json) is a local file: a site without it
// simply has no bottoms for women.
'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import type { GridMeta } from './engine';
import { atLargest, herHem, hemText, hipText, jeansState, suggestPants, type PantsData } from './jeansFit';
import { fit, json } from './download';
import { bodyCloseness, pickPantsBody, type PantsWant } from './pantsBody';
import { lookFor, type LabLook } from './look3d';
import { hexToLinear, toneHex, TEXTURE_AVG, type SkinToneId } from './skinTone';
import type { LabItem } from './Wardrobe';
import type { LookIndex } from '../fit-widget/look';
import { teeBody } from '../fit-widget/outfit';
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
/** Her tee over these pants: the picture's tee, 'none' when this size was not simulated for her height and bust, null = loading or no tee. */
export function useTeeOver(tee: Tee, p: WomenPants): Over | 'none' | null {
  const [got, setGot] = useState<Record<string, { bodies: Record<string, { pose?: string } | undefined>; centre: string; body: string } | 'none'>>({});
  const id = tee && `${tee.dir}/${tee.size}`;
  useEffect(() => {
    if (!tee || !id || got[id]) return;
    let live = true;
    (async () => {
      const [info, f] = await Promise.all([json(`${ROOT}/${tee.dir}/info.json`), fit(`${ROOT}/${id}/fit.json`)]), meta: GridMeta = await json(info.meta);
      return f?.bodies ? { bodies: f.bodies as Record<string, { pose?: string }>, centre: meta.centre, body: info.body as string } : 'none' as const;
    })().catch(() => 'none' as const).then(v => { if (live) setGot(g => ({ ...g, [id]: v })); });
    return () => { live = false; };
  }, [tee, id, got]);
  const t = id ? got[id] : null, body = p.judged?.body, color = tee?.color ?? null;
  return useMemo(() => {
    if (!t || !body) return null;
    const key = t === 'none' ? null : teeBody(body, k => !!t.bodies[k]);
    return t === 'none' || !key ? 'none' : { garment: `${ROOT}/${id}`, key, centre: t.centre, bodyDir: t.bodies[key]!.pose === 'apose' ? `${t.body}_apose` : t.body, color };
  }, [t, body, id, color]);
}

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
function skinTint(ix: LookIndex, tone: SkinToneId | null): [number, number, number] {
  const hex = toneHex(tone); if (!hex) return [1, 1, 1];
  const c = hexToLinear(hex), lum = (v: readonly number[]) => Math.log(0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]);
  const pts = ix.skins.map(k => { const l = hexToLinear(k.swatch); return { x: lum(l), f: l.map((v, i) => k.tint[i] / (v / TEXTURE_AVG[i])) }; }).sort((a, b) => a.x - b.x);
  const x = lum(c), hi = Math.max(1, pts.findIndex(p => p.x >= x) < 0 ? pts.length - 1 : pts.findIndex(p => p.x >= x)), a = pts[hi - 1], b = pts[hi];
  const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
  return c.map((v, i) => (v / TEXTURE_AVG[i]) * (a.f[i] + t * (b.f[i] - a.f[i]))) as [number, number, number];
}

/** The picture: her body in this size, over the room's own 3D. */
export function WomenPantsView({ over, p, size, belt, looks, look, noLooks, tone, height, leg }: { over: Over | 'none' | null; noLooks: boolean; height: number; leg: number | null; p: WomenPants; size: string; belt: boolean; looks: LookIndex | null; look: LabLook | null; tone: SkinToneId | null }) {
  // her hair or the list of looks could not be downloaded: the pants are shown the shop page's way, from the chin down
  const [lost, setLost] = useState<string | null>(null), lookKey = JSON.stringify([look, tone]), bare = noLooks || lost === lookKey;
  const dress = useMemo<Dress | null>(() => looks && look && !bare ? { key: lookKey, tint: skinTint(looks, tone),
    put: (T, own, P, E, still) => lookFor(T, own, P, E, look, true, tone, still).catch(e => { if (still()) setLost(lookKey); throw e; }) } : null, [looks, look, tone, lookKey, bare]);
  const lookProp = useMemo(() => looks && look ? { idx: looks, hair: look.hair, hairColor: look.hairColor, skin: looks.default.skin } : null, [looks, look]);
  const j = p.judged, st = j && p.info ? j.states[p.info.sizes.indexOf(size)] : null;
  if (p.failed) return <Note text="These pants could not be loaded. Check your connection and try again." />;
  if (p.meta && !j) return <Note text="Not simulated for a body like yours yet, so it is not shown." />;
  if (!j || !p.info || !p.meta || !(dress || bare) || !p.info.sizes.includes(size)) return <Note text="Putting them on…" />;
  if (!st || st.hide) return <Note text={last(p, size)(st?.reason ?? 'Not simulated for a body like yours yet, so it is not shown.')} />;
  // she is taller or shorter than the body shown: said on the picture, not only in the words beside it
  const her = st.now ? herHem(st.now, j.body, height, leg) : null;
  const picture = <View key={bare ? 'card' : 'room'} garment={`${ROOT}/${p.product}/${belt || !p.hasDrop ? 'belt' : 'drop'}/${size}`} top={false} over={over === 'none' ? null : over} belt={belt && p.hasDrop} dress={dress} look={lookProp} bodyKey={j.key} centre={p.meta.centre} bodyDir={p.info.body} heightM={j.body.height / 100} />;
  return <>{bare ? <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#F8F3EA' }}><div className="aspect-[3/4] h-full max-w-full">{picture}</div></div> : picture}
    {her?.how && <p className="absolute left-3 top-3 max-w-[calc(50%-4.5rem)] rounded-lg px-2 py-1.5 text-[10px] leading-snug shadow-sm sm:px-3 sm:py-2 sm:text-xs" style={{ background: '#fff', color: '#0B1957' }}>Shown on a {j.body.height} cm body. On you ({height} cm{her.how === 'legs' && `, inside leg ${leg} cm`}): {hemWords(her.hem, her.spare)}.</p>}</>;
}
const hemWords = (hem: number, spare: number | null = null) => `hem ${hemText(hem, spare)}`;
// no "try a larger size" on the largest one
const last = (p: WomenPants, z: string | null) => (z === p.info?.sizes.at(-1) ? atLargest : (t: string) => t);
const Note = ({ text }: { text: string }) => <div role="status" className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm" style={{ background: '#F8F3EA', color: '#57534e' }}><p className="max-w-xs">{text}</p></div>;

/** Sizes, belt, her waist and hips, and the fit in words. */
export function WomenPantsPanel({ over, p, size, onSize, belt, onBelt, want, given, onTape }: {
  over: Over | 'none' | null; p: WomenPants; size: string | null; onSize: (z: string | null) => void; belt: boolean; onBelt: (b: boolean) => void;
  want: PantsWant; given: { waist: number | null; hip: number | null; inseam: number | null }; onTape: (t: { waist?: number | null; hip?: number | null; inseam?: number | null }) => void;
}) {
  const NAVY = '#0B1957', CREAM = '#faf6ee', j = p.judged, sizes = p.info?.sizes ?? [];
  const n = j && size ? j.states[sizes.indexOf(size)]?.now : null, st = j && size ? j.states[sizes.indexOf(size)] : null;
  // the hem on her: the body shown may be shorter or taller than she is
  const her = n && j ? herHem(n, j.body, want.height, given.inseam) : null, hem = her?.hem ?? 0, legMid = Math.round(want.height * 0.464);
  const bigger = j ? sizes.filter((_, i) => j.states[i]?.roomByChart).map(z => z.replace('inch', '"')).slice(0, 2) : [];   // never simulated on her, but the chart has room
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
          <div>Fit: <span className="font-semibold" style={{ color: TONE[n.tone] }}>{last(p, size)(n.label)}</span></div>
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
        {n && !st?.hide && <p className="text-[11px]" style={{ opacity: 0.6 }}>{over === 'none' ? 'This tee was not simulated for the body you see, so the pants are shown with a basic top.'
          : over ? 'The tee is the one made for this height and bust, laid over the pants. Its hem can be up to about 3 cm off when your hips are slim or full for your bust.' : 'Shown with a basic top. Tap a tee to see them together.'}</p>}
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
