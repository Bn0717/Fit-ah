import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync(new URL('../app/fit-widget/look.ts', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText;
const { readLook, saveLook, hairShade, scalpColour, HAIR_COLOURS } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const ix = { styles: [{ id: 'braid01' }, { id: 'short02' }], skins: [{ id: 'tone1' }, { id: 'tone3' }], default: { hair: 'braid01', skin: 'tone3' } };

test('a look saved before hair colours existed reads as the natural colour', () => {
  store.set('fitah.look.v1', JSON.stringify({ hair: 'short02', skin: 'tone1' }));
  assert.deepEqual(readLook(ix), { hair: 'short02', skin: 'tone1', hairColor: 'natural' });
  store.set('fitah.look.v1', JSON.stringify({ hair: 'short02', skin: 'tone1', hairColor: 'purple' }));
  assert.equal(readLook(ix).hairColor, 'natural');
  store.clear();
  assert.deepEqual(readLook(ix), { hair: 'braid01', skin: 'tone3', hairColor: 'natural' });
});
test('a chosen colour is remembered', () => {
  saveLook({ hair: 'braid01', skin: 'tone1', hairColor: 'auburn' });
  assert.equal(readLook(ix).hairColor, 'auburn');
});
test('natural keeps the style as it was; a chosen colour re-colours every pack', () => {
  const brown = [0.0475, 0.0256, 0.0158], black = [0.0019, 0.0005, 0.0005];
  assert.equal(hairShade('hair_short02', brown, 0, 0.35).recolour, 0);
  assert.deepEqual(hairShade('hair_short02', brown, 0, 0.35).base, brown);
  assert.equal(hairShade('hair_afro01', black, 0, 0.35).recolour, 1);
  for (const h of HAIR_COLOURS) for (const m of [brown, black]) {
    const s = hairShade('hair_short02', m, 0.5, 0.35, h.lin);
    assert.equal(s.recolour, 1); assert.deepEqual(s.base, h.lin);
    assert.ok(s.root > 0.5 && s.root <= 0.72, `${h.id} root ${s.root}`);
    // warm, never grey or green: red > green > blue
    assert.ok(h.lin[0] > h.lin[1] && h.lin[1] > h.lin[2], h.id);
    // the scalp is a little darker than the hair (its roots)
    scalpColour(s, true).forEach((v, k) => assert.ok(v < s.base[k]));
  }
  // light colours get deeper roots than dark ones
  const by = id => hairShade('x', brown, 0, 0.35, HAIR_COLOURS.find(h => h.id === id).lin).root;
  assert.ok(by('blonde') < by('black'));
});
