import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, COMBOS, comboCount, fnv1a, narratorCombo, pickVoices } from '../../src/fountscreen/assets/js/tableread/voices.js';
import { voice } from './fake-speech.js';

const [a, b, c] = [voice('Aster'), voice('Birch', 'en-GB'), voice('Cedar', 'en_AU')];
// The combinations three voices give a character, in probing order (the narrator's left out):
const SLOTS = [[a, 1], [a, 2], [b, 0], [b, 1], [b, 2], [c, 0], [c, 1], [c, 2]].map(([v, i]) => ({ voice: v, ...COMBOS[i] }));
const table = (names, voices = [a, b, c]) => Object.fromEntries(assign(names, voices));

test('pickVoices: local English voices only, once each, sorted by name', () => {
  const all = [c, voice('Dona', 'pt-BR'), voice('Cloud', 'en-US', false), a, voice('Odd', 'eno'), b, { ...a }, null];
  assert.deepEqual(pickVoices(all), [a, b, c]);
  assert.deepEqual(pickVoices([...all].reverse().filter(Boolean)).map((v) => v.name), ['Aster', 'Birch', 'Cedar']);
  assert.deepEqual(pickVoices([voice('Dona', 'pt-BR')]), []);
  assert.deepEqual(pickVoices(null), []);
});

test('fnv1a matches the published vectors', () => {
  assert.equal(fnv1a(''), 0x811c9dc5);
  assert.equal(fnv1a('a'), 0xe40c292c);
  assert.equal(fnv1a('foobar'), 0xbf9cf968);
});

// Slots computed outside this code (Python, FNV-1a of the UTF-8 name, modulo 8):
// MARTA 4, OTTO 3, PRIYA 0, SAM 4, CONSTRUCTOR 7, __PROTO__ 5, ЖАННА 3, 李雷 7.
test('golden assignment; a later newcomer changes nothing, an earlier one may displace', () => {
  const base = { MARTA: SLOTS[4], OTTO: SLOTS[3], PRIYA: SLOTS[0] };
  assert.deepEqual(table(['Marta', 'OTTO', 'Priya']), base);
  assert.deepEqual(table(['MARTA', 'marta ', 'OTTO', 'PRIYA']), base);
  assert.deepEqual(table(['MARTA', 'OTTO', 'PRIYA', 'SAM']), { ...base, SAM: SLOTS[5] });
  assert.deepEqual(table(['SAM', 'MARTA', 'OTTO', 'PRIYA']), { ...base, SAM: SLOTS[4], MARTA: SLOTS[5] });
  assert.deepEqual(table([{ name: 'Constructor' }, '__proto__', 'Жанна', '李雷']),
    { CONSTRUCTOR: SLOTS[7], ['__PROTO__']: SLOTS[5], ЖАННА: SLOTS[3], 李雷: SLOTS[0] });
  assert.deepEqual(narratorCombo([a, b, c]), { voice: a, rate: 1, pitch: 1 });
});

test('one voice, no voices, more speakers than combinations', () => {
  assert.equal(narratorCombo([]), null);
  assert.equal(assign(['MARTA'], []).size, 0);
  assert.equal(comboCount([]), 0);
  assert.equal(comboCount([a]), 2);
  // MARTA and PRIYA hash to the first of the two, OTTO and SAM to the second; reuse is in turn
  const [one, two] = [{ voice: a, ...COMBOS[1] }, { voice: a, ...COMBOS[2] }];
  assert.deepEqual(table(['MARTA', 'OTTO', 'PRIYA', 'SAM'], [a]), { MARTA: one, OTTO: two, PRIYA: one, SAM: two });
});

test('scale: thousands of speakers', () => {
  const names = Array.from({ length: 100000 }, (_, i) => `N${i}`);
  const many = Array.from({ length: 2000 }, (_, i) => voice(`V${String(i).padStart(4, '0')}`));
  const at = performance.now();
  assert.equal(assign(names, many).size, names.length);
  assert.equal(new Set([...assign(names.slice(0, 5999), many).values()].map((v) => `${v.voice.name}/${v.rate}`)).size, 5999);
  assert.ok(performance.now() - at < 5000);
});
