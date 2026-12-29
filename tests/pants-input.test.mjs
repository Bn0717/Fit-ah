import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const load = async f => import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(readFileSync(new URL(f, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 } }).outputText).toString('base64')}`);
const { pantsAsk, legAsk } = await load('../app/fit-widget/pantsInput.ts');
const { again, fit, Missing } = await load('../app/fit-lab/download.ts');

test('her inside leg: optional, never inches', () => {
  assert.deepEqual(legAsk(160, ''), { cm: null, say: null });
  assert.equal(legAsk(160, '74,5').cm, 74.5);
  for (const bad of ['30', '102', 'abc']) { assert.equal(legAsk(160, bad).cm, null); assert.match(legAsk(160, bad).say, /62 to 86 cm/); }
});
test('a size is read from her height with waist + hips, or with a bust', () => {
  assert.equal(pantsAsk(160, 0, '74', '100'), null);      // the bust is not needed
  assert.equal(pantsAsk(160, 84, '', ''), null);
  assert.equal(pantsAsk(160, 84, '66', ''), null);
});
test('a blank height, a blank bust with no tape, or inches give no size but ask', () => {
  assert.match(pantsAsk(0, 84, '66', '96'), /your height/);
  assert.match(pantsAsk(160, 0, '', ''), /your bust/);
  assert.match(pantsAsk(160, 0, '66', ''), /your bust/);
  assert.match(pantsAsk(160, 84, '26', ''), /your waist.*in cm/);
  assert.match(pantsAsk(NaN, 84, '', '38'), /your height.*your hips/);
});
test('a download is asked again after a failure, a missing file is an answer', async () => {
  let n = 0; assert.equal(await again(async () => { if (++n < 3) throw new Error('blip'); return 'ok'; }, [1, 1]), 'ok'); assert.equal(n, 3);
  n = 0; await assert.rejects(again(async () => { n++; throw new Missing('x'); }, [1, 1])); assert.equal(n, 1);
  const f = globalThis.fetch; globalThis.fetch = async () => ({ status: 404, ok: false }); try { assert.equal(await fit('/x'), null); } finally { globalThis.fetch = f; }
});
