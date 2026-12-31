// app/fit-lab/LookPicker.tsx
// Hairstyle, hair colour and glasses of the 3D person (look3d.ts): the same picker for the men's and women's body.
'use client';
import { HAIR_COLOURS, type LookIndex } from '../fit-widget/look';
import { BEARDS, GLASSES, hairStyles, HEARING, type LabLook } from './look3d';

const NAVY = '#0B1957', RING = `0 0 0 2px #fff, 0 0 0 4px ${NAVY}`;

export function LookPicker({ index, women, value, onChange }: { index: LookIndex; women: boolean; value: LabLook; onChange: (c: Partial<LabLook>) => void }) {
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Hairstyle">
        <span className="mb-1.5 block text-xs font-semibold" style={{ color: '#1f2a52' }}>Hair</span>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5">
          {hairStyles(index, women).map(s => (
            <button key={s.id} role="radio" aria-checked={value.hair === s.id} onClick={() => onChange({ hair: s.id })}
              className="flex min-h-[44px] flex-col items-center justify-end gap-0.5 rounded-lg p-1 text-[11px]"
              style={{ background: '#faf6ee', boxShadow: value.hair === s.id ? RING : 'inset 0 0 0 1px rgba(0,0,0,0.12)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.thumb ? <img src={s.thumb} alt="" loading="lazy" className="h-12 w-12 object-contain" /> : <HeadIcon id={s.id} />}
              <span className="leading-tight">{s.label}</span>
            </button>
          ))}
        </div>
      </div>
      {(value.hair !== 'none' || value.beard !== 'none') && <div role="radiogroup" aria-label="Hair colour">
        <span className="mb-1.5 block text-xs font-semibold" style={{ color: '#1f2a52' }}>Hair colour</span>
        <div className="flex flex-wrap items-center gap-2">
          <button role="radio" aria-checked={value.hairColor === 'natural'} onClick={() => onChange({ hairColor: 'natural' })}
            className="h-7 rounded-full px-2.5 text-[11px]" style={{ background: '#faf6ee', boxShadow: value.hairColor === 'natural' ? RING : 'inset 0 0 0 1px rgba(0,0,0,0.12)' }}>Natural</button>
          {HAIR_COLOURS.map(h => (
            <button key={h.id} role="radio" aria-checked={value.hairColor === h.id} aria-label={h.label} title={h.label} onClick={() => onChange({ hairColor: h.id })}
              className="h-7 w-7 rounded-full" style={{ background: h.swatch, boxShadow: value.hairColor === h.id ? RING : 'inset 0 0 0 1px rgba(0,0,0,0.12)' }} />
          ))}
        </div>
      </div>}
      {!women && <Choice label="Beard" list={BEARDS} value={value.beard} onPick={beard => onChange({ beard })} />}
      <Choice label="Glasses" list={GLASSES} value={value.glasses} onPick={glasses => onChange({ glasses })} />
      <Choice label="Hearing aids" list={HEARING} value={value.hearing} onPick={hearing => onChange({ hearing })} />
      <p className="text-[10px]" style={{ color: '#6b7280' }}>Only changes how your 3D body looks, not the fit.</p>
    </div>
  );
}

// the choices without a picture: a plain head, with the hair area drawn
function HeadIcon({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12" aria-hidden>
      <ellipse cx="24" cy="26" rx="12" ry="15" fill="#d8b698" />
      {id !== 'none' && <path d={id === 'own' ? 'M11 25c-2-12 5-18 14-18s15 6 12 18c-2-7-5-9-9-10-6 1-13 1-17 10z' : 'M12 23c0-8 5-12.5 12-12.5S36 15 36 23c-2-4-6-6-12-6s-10 2-12 6z'} fill="#3b281d" opacity={id === 'buzz' ? 0.55 : 1} />}
    </svg>
  );
}

function Choice({ label, list, value, onPick }: { label: string; list: { id: string; label: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <span className="mb-1.5 block text-xs font-semibold" style={{ color: '#1f2a52' }}>{label}</span>
      <div className="flex gap-2">
        {list.map(o => (
          <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)}
            className="min-h-[36px] flex-1 rounded-lg px-1 text-xs" style={{ background: '#faf6ee', boxShadow: value === o.id ? RING : 'inset 0 0 0 1px rgba(0,0,0,0.12)' }}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}
