import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyCloseness, guessTape, pickPantsBody } from '../app/fit-lab/pantsBody.ts';

const body = (height, chest, waist, hip, by_tape) => ({ height, chest, waist, hip, ...(by_tape && { by_tape }) });
const meta = { body: { grid94: body(160, 94, 78, 101), grid106: body(160, 106, 90, 107), slim: body(160, 90, 66, 96, true), curvy: body(160, 94, 72, 106, true), tall: body(170, 94, 72, 106, true) } };
const keys = Object.keys(meta.body);
const her = (o) => ({ height: 160, bust: 94, waist: null, hip: null, ...o });

test('without her waist and hips, height and bust pick the body', () => {
  assert.equal(pickPantsBody(meta, keys, her()), 'grid94');
  assert.equal(pickPantsBody(meta, keys, her({ bust: 105 })), 'grid106');
});
test('a waist x hips body is used only when her hips are known', () => {
  assert.equal(pickPantsBody(meta, keys, her({ waist: 72 })), 'grid94');
  assert.equal(pickPantsBody(meta, keys, her({ waist: 72, hip: 106 })), 'curvy');
  assert.equal(pickPantsBody(meta, keys, her({ waist: 66, hip: 96 })), 'slim');
});
test('her height counts', () => assert.equal(pickPantsBody(meta, keys, her({ height: 171, waist: 72, hip: 106 })), 'tall'));
test('only bodies these pants were simulated on', () => {
  assert.equal(pickPantsBody(meta, ['grid106', 'unknown'], her({ waist: 72, hip: 106 })), 'grid106');
  assert.equal(pickPantsBody(meta, [], her()), null);
});
test('a number she did not give is a typical one', () => {
  const g = { body: { ...meta.body, grid80: body(160, 80, 64, 87), tallgrid: body(170, 80, 66, 89) } };
  assert.deepEqual(guessTape(g, her({ bust: 87 })), { waist: 71, hip: 94 });
  assert.deepEqual(guessTape(g, her({ waist: 71 })), { waist: 71, hip: 94 });   // from her waist, not her 94 bust
  assert.deepEqual(guessTape(g, her({ hip: 94 })), { waist: 71, hip: 94 });
  assert.deepEqual(guessTape(g, her({ waist: 66, hip: 96 })), { waist: 66, hip: 96 });
  assert.deepEqual(guessTape(g, her({ bust: 60 })), { waist: 64, hip: 87 });    // slimmer than the slimmest: that one
  assert.deepEqual(guessTape(g, her({ height: 175, bust: 80 })), { waist: 66, hip: 89 });
  assert.equal(guessTape({ body: { slim: meta.body.slim } }, her()), null);
});
test('the picture is called close only when it is', () => {
  const b = meta.body.curvy;
  assert.equal(bodyCloseness(b, her({ waist: 74, hip: 104 })), 'match');
  assert.equal(bodyCloseness(b, her({ waist: 77, hip: 106 })), 'near');
  assert.equal(bodyCloseness(b, her({ waist: 72, hip: 113 })), 'far');
  assert.equal(bodyCloseness(b, her({ height: 175, waist: 72, hip: 106 })), 'far');
});
