'use client';
// Women's measurement inputs for tops (v1, 16 Dec 2026 persona round): height, bra size (or bust in cm), a body-shape
// picture that pre-fills waist + hips, and optional waist / hips sliders. Only height + bust pick the simulated body
// (the grid's waist and hips are locked to its bust); waist and hips are used for honest notes, never to change the
// verdict. Saved only in this browser (localStorage), never sent.
import { useState, type ReactNode } from 'react';
import { bustFromBra, type GridMeta } from '../fit-lab/engine';

export type Shape = 'straight' | 'pear' | 'hourglass' | 'apple' | 'inverted';
export type WomenIn = {
  h: number; unit: 'cm' | 'ft'; mode: 'bra' | 'cm'; sys: 'EU' | 'US' | 'UK'; band: number; cup: string; bust: number;
  shape: Shape | null; waist: number | null; hip: number | null; done: boolean;
  shoulders?: 'narrow' | 'broad' | null;   // optional; null = average
};
export type Ranges = { h: [number, number]; b: [number, number]; w: [number, number]; hp: [number, number] };

const KEY = 'fitah.women.inputs.v1';
export const DEFAULT_IN: WomenIn = { h: 160, unit: 'cm', mode: 'bra', sys: 'EU', band: 70, cup: 'B', bust: 84, shape: null, waist: null, hip: null, done: false };
export function readIn(): WomenIn {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (j && typeof j === 'object' && typeof j.h === 'number') {
      const v: WomenIn = { ...DEFAULT_IN, ...j };
      // an old or damaged save must not make the summary line ("bust 124 cm") disagree with what picks the body
      // (bustOf reads anything but 'cm' as a bra size): fall back field by field
      if (v.mode !== 'cm' && v.mode !== 'bra') v.mode = 'bra';
      if (v.unit !== 'cm' && v.unit !== 'ft') v.unit = 'cm';
      if (typeof v.bust !== 'number' || !isFinite(v.bust)) v.bust = DEFAULT_IN.bust;
      if (typeof v.band !== 'number' || !isFinite(v.band)) v.band = DEFAULT_IN.band;
      return v;
    }
  } catch { /* no storage */ }
  return DEFAULT_IN;
}
export function saveIn(v: WomenIn) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* no storage */ }
}

// the slider ranges = what the women's grid covers (heights, busts, and the waists / hips of its bodies)
export function rangesOf(m: GridMeta): Ranges {
  const bs = Object.values(m.body), mm = (a: number[]): [number, number] => [Math.floor(Math.min(...a)), Math.ceil(Math.max(...a))];
  return { h: mm(m.heights), b: mm(m.chests), w: mm(bs.map(b => b.waist ?? 0).filter(x => x > 0)), hp: mm(bs.map(b => b.hip ?? 0).filter(x => x > 0)) };
}
// what she can enter: her real numbers, wider than the simulated bodies (the page says when she is outside them)
export const INPUT: Ranges = { h: [140, 195], b: [70, 140], w: [55, 130], hp: [80, 150] };
const clamp = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, Math.round(x)));
// a number box that lets her type freely (no jump to the minimum while typing "1" of "165"); a value in range is used
function NumBox({ value, range, onCommit, label, w }: { value: number; range: [number, number]; onCommit: (n: number) => void; label: string; w: number }) {
  const [t, setT] = useState<string | null>(null);
  return <input type="number" inputMode="numeric" min={range[0]} max={range[1]} value={t ?? value} aria-label={label}
    onChange={e => { setT(e.target.value); const n = +e.target.value; if (e.target.value !== '' && n >= range[0] && n <= range[1]) onCommit(Math.round(n)); }}
    onBlur={() => setT(null)} className="rounded-lg border bg-white px-2 py-1" style={{ width: w }} />;
}

const BANDS = { EU: [60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110], US: [28, 30, 32, 34, 36, 38, 40, 42, 44, 46], UK: [28, 30, 32, 34, 36, 38, 40, 42, 44, 46] };
const CUPS = { EU: ['AA', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], US: ['AA', 'A', 'B', 'C', 'D', 'DD', 'DDD', 'G', 'H'], UK: ['AA', 'A', 'B', 'C', 'D', 'DD', 'E', 'F', 'FF', 'G'] };
// the bust in cm: from the bra size (engine.ts bustFromBra; brands vary, so it is a range) or typed in cm
export function bustOf(v: WomenIn) {
  if (v.mode === 'cm') return { bust: v.bust, low: v.bust, high: v.bust };
  return bustFromBra(`${v.band}${v.cup}`);
}

// a shape picture's waist / hips as offsets from the bust: rough starting points the sliders fine-tune (the grid's own
// bodies are bust - 16 / bust + 7, between pear and hourglass)
const SHAPES: { id: Shape; label: string; w: number; hp: number; sil: [number, number, number, number] }[] = [
  { id: 'straight', label: 'Straight', w: -8, hp: 3, sil: [9.5, 9.5, 9, 9.5] },
  { id: 'pear', label: 'Pear', w: -14, hp: 14, sil: [7, 7.5, 6, 14.5] },
  { id: 'hourglass', label: 'Hourglass', w: -24, hp: 2, sil: [10.5, 12, 5, 12] },
  { id: 'apple', label: 'Apple', w: -3, hp: -1, sil: [9.5, 11, 13, 9] },
  { id: 'inverted', label: 'Inverted triangle', w: -14, hp: -10, sil: [14.5, 12, 7.5, 7] }, // FFIT: bust >= hips + 9 cm (was -6, a straight shape)
];
// waist / hips used for the notes: a slider value wins, else the shape's estimate, else unknown (null)
export function waistHipOf(v: WomenIn, bust: number) {
  const R = INPUT;
  const s = SHAPES.find(x => x.id === v.shape);
  return {
    waist: v.waist ?? (s ? clamp(bust + s.w, R.w) : null),
    hip: v.hip ?? (s ? clamp(bust + s.hp, R.hp) : null),
  };
}

// a small silhouette: shoulder / bust / waist / hip half-widths, smoothed (Catmull-Rom -> Bezier), plus a head
function Silhouette({ sil }: { sil: [number, number, number, number] }) {
  const [s, b, w, h] = sil, c = 20;
  const right: [number, number][] = [[c + 3, 7], [c + s, 11], [c + b, 19], [c + w, 29], [c + h, 39], [c + h - 2.5, 52]];
  const pts = [...right, ...right.slice().reverse().map(([x, y]) => [2 * c - x, y] as [number, number])];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    if (i === right.length - 1) { d += ` L${p2[0]},${p2[1]}`; continue; }   // flat bottom across the thighs
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return (
    <svg viewBox="0 0 40 54" width={36} height={49} aria-hidden="true">
      <circle cx={c} cy={3.2} r={3.2} fill="currentColor" />
      <path d={`${d} Z`} fill="currentColor" />
    </svg>
  );
}

const ft = (cm: number) => { const t = Math.round(cm / 2.54); return { f: Math.floor(t / 12), i: t % 12 }; };
const ftText = (cm: number) => { const { f, i } = ft(cm); return `${f}′${i}″`; };

// a touch-friendly slider: 44 px - / + buttons for exact steps of 1 cm, the value shown beside it
function Slider({ label, value, range, onChange, shown, extra }: { label: string; value: number; range: [number, number]; onChange: (n: number) => void; shown: string; extra?: ReactNode }) {
  const set = (n: number) => onChange(clamp(n, range));
  const btn = 'shrink-0 rounded-full border text-base leading-none';
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2"><span>{label}</span><span className="flex items-center gap-2 font-semibold tabular-nums">{extra}{shown}</span></div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`${label} minus 1`} onClick={() => set(value - 1)} className={btn} style={{ width: 36, height: 36 }}>−</button>
        <input type="range" min={range[0]} max={range[1]} step={1} value={value} onChange={e => set(+e.target.value)} aria-label={label}
          className="min-w-0 flex-1" style={{ height: 36, accentColor: '#1c1917' }} />
        <button type="button" aria-label={`${label} plus 1`} onClick={() => set(value + 1)} className={btn} style={{ width: 36, height: 36 }}>+</button>
      </div>
    </div>
  );
}

const seg = (on: boolean) => ({ background: on ? '#1c1917' : '#fff', color: on ? '#fff' : '#1c1917', borderColor: on ? '#1c1917' : '#d6d0c6' });

// the compact row once the numbers are in ("160 cm · 70B · Pear   Edit")
export function summaryOf(v: WomenIn) {
  const s = SHAPES.find(x => x.id === v.shape);
  return [v.unit === 'ft' ? ftText(v.h) : `${v.h} cm`, v.mode === 'bra' ? `${v.band}${v.cup}` : `bust ${v.bust} cm`, s?.label, v.shoulders && `${v.shoulders} shoulders`].filter(Boolean).join(' · ');
}

export default function WomenInputs({ value: v, onChange, shownWaist, shownHip }: { value: WomenIn; onChange: (v: WomenIn) => void; shownWaist: number | null; shownHip: number | null }) {
  const set = (p: Partial<WomenIn>) => onChange({ ...v, ...p });
  const [tune, setTune] = useState(v.waist !== null || v.hip !== null);
  const R = INPUT, b = bustOf(v), bust = b?.bust ?? v.bust, wh = waistHipOf(v, bust);
  if (v.done) return (
    <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm" style={{ background: '#fbf8f3', borderColor: '#e7e1d8' }}>
      <span className="min-w-0 truncate">{summaryOf(v)}</span>
      <button type="button" onClick={() => set({ done: false })} className="shrink-0 rounded-full border px-3 py-1 text-xs" style={{ minHeight: 32 }}>Edit</button>
    </div>
  );
  const sysBtn = (s: WomenIn['sys']) => {
    // switching system keeps the nearest band (cm <-> inches) and the cup when the new system has it
    const toInch = s !== 'EU', fromInch = v.sys !== 'EU', band = toInch === fromInch ? v.band : toInch ? Math.round(((v.band + 13) / 2.54) / 2) * 2 : Math.round((v.band * 2.54 - 13) / 5) * 5;
    const bands = BANDS[s], nb = bands.reduce((a, x) => (Math.abs(x - band) < Math.abs(a - band) ? x : a), bands[0]);
    set({ sys: s, band: nb, cup: CUPS[s].includes(v.cup) ? v.cup : 'B' });
  };
  const sel = 'rounded-lg border px-2 bg-white';
  return (
    <div className="space-y-4 rounded-xl border p-3 text-sm" style={{ background: '#fbf8f3', borderColor: '#e7e1d8' }}>
      <Slider label="Height" value={v.h} range={R.h} onChange={h => set({ h })} shown={v.unit === 'ft' ? ftText(v.h) : `${v.h} cm`}
        extra={<span className="flex overflow-hidden rounded-full border text-xs font-normal" role="radiogroup" aria-label="Height unit">
          {(['cm', 'ft'] as const).map(u => <button key={u} type="button" role="radio" aria-checked={v.unit === u} onClick={() => set({ unit: u })} className="px-2 py-0.5" style={seg(v.unit === u)}>{u === 'cm' ? 'cm' : 'ft/in'}</button>)}
        </span>} />
      <div className="-mt-2 flex items-center gap-1 text-xs" style={{ opacity: 0.8 }}>
        {v.unit === 'cm'
          ? <label className="flex items-center gap-1">or type<NumBox value={v.h} range={R.h} onCommit={h => set({ h })} label="Height in cm" w={64} />cm</label>
          : <span className="flex items-center gap-1">or type
            <input type="number" inputMode="numeric" min={4} max={6} value={ft(v.h).f} onChange={e => set({ h: clamp((+e.target.value * 12 + ft(v.h).i) * 2.54, R.h) })} className={`${sel} w-12 py-1`} aria-label="Height feet" />ft
            <input type="number" inputMode="numeric" min={0} max={11} value={ft(v.h).i} onChange={e => set({ h: clamp((ft(v.h).f * 12 + +e.target.value) * 2.54, R.h) })} className={`${sel} w-12 py-1`} aria-label="Height inches" />in</span>}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span>{v.mode === 'bra' ? 'Bra size' : 'Bust'}</span>
          <button type="button" onClick={() => set(v.mode === 'bra' ? { mode: 'cm', bust: clamp(bust, R.b) } : { mode: 'bra' })} className="text-xs underline" style={{ opacity: 0.75 }}>
            {v.mode === 'bra' ? 'Use bust in cm instead' : 'Use bra size instead'}</button>
        </div>
        {v.mode === 'bra' ? <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex overflow-hidden rounded-full border text-xs" role="radiogroup" aria-label="Bra size system">
              {(['EU', 'US', 'UK'] as const).map(s => <button key={s} type="button" role="radio" aria-checked={v.sys === s} onClick={() => sysBtn(s)} className="px-3" style={{ ...seg(v.sys === s), minHeight: 36 }}>{s}</button>)}
            </span>
            <select value={v.band} onChange={e => set({ band: +e.target.value })} aria-label="Band" className={sel} style={{ minHeight: 36 }}>
              {BANDS[v.sys].map(x => <option key={x} value={x}>{x}</option>)}</select>
            <select value={v.cup} onChange={e => set({ cup: e.target.value })} aria-label="Cup" className={sel} style={{ minHeight: 36 }}>
              {CUPS[v.sys].map(x => <option key={x} value={x}>{x}</option>)}</select>
          </div>
          <p className="text-xs" style={{ opacity: 0.7 }}>{b ? <>Bust about {b.low === b.high ? b.bust : `${Math.round(b.low)}–${Math.round(b.high)}`} cm. Your size is worked out from your bust; the body shows a typical cup for it.</> : 'This band + cup is not on our chart: try bust in cm.'}</p>
        </> : <Slider label="Bust (fullest part)" value={clamp(v.bust, R.b)} range={R.b} onChange={x => set({ bust: x })} shown={`${clamp(v.bust, R.b)} cm`} />}
      </div>

      <div className="space-y-2">
        <span>Body shape <span className="text-xs" style={{ opacity: 0.6 }}>(optional, fills in waist and hips)</span></span>
        <div role="radiogroup" aria-label="Body shape" className="grid max-w-md grid-cols-5 gap-1">
          {SHAPES.map(s => {
            const on = v.shape === s.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => set({ shape: on ? null : s.id, waist: null, hip: null })}
                className="flex flex-col items-center gap-0.5 rounded-lg border px-0.5 py-1 text-xs leading-tight" style={{ borderColor: on ? '#1c1917' : '#e7e1d8', borderWidth: on ? 2 : 1, background: on ? '#f4efe7' : '#fff', color: on ? '#1c1917' : '#a8a29e' }}>
                <Silhouette sil={s.sil} /><span className="text-center" style={{ fontSize: 11 }}>{s.id === 'inverted' ? <>Inverted<br />triangle</> : s.label}</span>
              </button>);
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span>Shoulders <span className="text-xs" style={{ opacity: 0.6 }}>(optional)</span></span>
        <span className="flex overflow-hidden rounded-full border text-xs" role="radiogroup" aria-label="Shoulders">
          {([['narrow', 'Narrow'], [null, 'Average'], ['broad', 'Broad']] as const).map(([id, label]) => {
            const on = (v.shoulders ?? null) === id;
            return <button key={label} type="button" role="radio" aria-checked={on} onClick={() => set({ shoulders: id })} className="px-2.5 py-0.5" style={seg(on)}>{label}</button>;
          })}
        </span>
      </div>

      <div className="space-y-3">
        <button type="button" onClick={() => setTune(t => !t)} aria-expanded={tune} className="text-xs underline" style={{ opacity: 0.75 }}>{tune ? 'Hide waist and hips' : 'Know your waist and hips? Fine-tune them'}</button>
        {tune && <>
          <Slider label="Waist (narrowest part)" value={wh.waist ?? clamp(shownWaist ?? bust - 16, R.w)} range={R.w} onChange={waist => set({ waist })} shown={wh.waist === null ? 'not set' : `${wh.waist} cm`} />
          <Slider label="Hips (fullest part)" value={wh.hip ?? clamp(shownHip ?? bust + 7, R.hp)} range={R.hp} onChange={hip => set({ hip })} shown={wh.hip === null ? 'not set' : `${wh.hip} cm`} />
          {(v.waist !== null || v.hip !== null) && <button type="button" onClick={() => set({ waist: null, hip: null })} className="text-xs underline" style={{ opacity: 0.75 }}>{v.shape ? 'Back to the shape’s estimate' : 'Clear'}</button>}
        </>}
      </div>

      {/* sticky while editing: "Show my size" stays in reach on a phone however far down the form she is */}
      <div className="sticky bottom-0 -mx-3 -mb-3 flex items-center justify-between gap-2 rounded-b-xl border-t px-3 py-2" style={{ background: '#fbf8f3', borderColor: '#e7e1d8' }}>
        <p className="min-w-0 text-xs" style={{ opacity: 0.6 }}>Saved only on this device, never sent.</p>
        <button type="button" onClick={() => set({ done: true })} className="shrink-0 rounded-full px-4 py-2 text-sm" style={{ background: '#1c1917', color: '#fff', minHeight: 40 }}>Show my size</button>
      </div>
    </div>
  );
}
