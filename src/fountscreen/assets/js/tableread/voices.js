// Which installed voice reads which part. Plain ES module: no DOM, no globals, no I/O.
//
// Voice names differ from machine to machine and are never assumed: a voice is only a position
// in the sorted list of the local English voices.

import { characterKey } from '../fountain/model.js';

/**
 * The rate and pitch variants of one voice; the first is the plain voice. Whether pitch can be
 * heard on real voices is unconfirmed: if it cannot, set every pitch here to 1.0.
 */
export const COMBOS = Object.freeze([
  Object.freeze({ rate: 1.0, pitch: 1.0 }),
  Object.freeze({ rate: 1.1, pitch: 0.8 }),
  Object.freeze({ rate: 0.92, pitch: 1.25 }),
]);

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const identity = (v) => `${v.voiceURI ?? ''}\n${v.name ?? ''}\n${v.lang ?? ''}`;

/**
 * The voices the app may use: local (`localService === true`) and English, each once, sorted by
 * name so that the order of the engine's list does not matter.
 * @param {ArrayLike<SpeechSynthesisVoice>|null|undefined} all
 * @returns {SpeechSynthesisVoice[]}
 */
export function pickVoices(all) {
  const found = new Map();
  for (const voice of Array.from(all || [])) {
    if (voice && voice.localService === true && /^en(?![a-z])/i.test(voice.lang || '')) found.set(identity(voice), voice);
  }
  return [...found].sort((a, b) => compare(String(a[1].name), String(b[1].name)) || compare(a[0], b[0]))
    .map(([, voice]) => voice);
}

/** 32-bit FNV-1a of the UTF-8 bytes of a string. */
export function fnv1a(text) {
  let hash = 0x811c9dc5;
  const byte = (b) => { hash = Math.imul(hash ^ b, 0x01000193) >>> 0; };
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c < 0x80) byte(c);
    else if (c < 0x800) { byte(0xc0 | (c >> 6)); byte(0x80 | (c & 63)); }
    else if (c < 0x10000) { byte(0xe0 | (c >> 12)); byte(0x80 | ((c >> 6) & 63)); byte(0x80 | (c & 63)); }
    else { byte(0xf0 | (c >> 18)); byte(0x80 | ((c >> 12) & 63)); byte(0x80 | ((c >> 6) & 63)); byte(0x80 | (c & 63)); }
  }
  return hash;
}

/** The narrator: the first voice, plain. Null without voices. */
export function narratorCombo(voices) {
  return voices.length ? { voice: voices[0], ...COMBOS[0] } : null;
}

/** How many characters can sound different from the narrator and from each other. */
export function comboCount(voices) {
  return voices.length ? voices.length * COMBOS.length - 1 : 0;
}

/**
 * A voice, rate and pitch for every character. Characters come in order of first appearance;
 * each takes the combination its name hashes to, or the next free one. A character who first
 * appears after the others therefore never changes theirs (an earlier one may). Beyond
 * `comboCount` speakers the combinations are used again in turn.
 * @param {Iterable<string|{name: string}>} characters names, or objects with a name
 * @param {SpeechSynthesisVoice[]} voices from `pickVoices`
 * @returns {Map<string, {voice: SpeechSynthesisVoice, rate: number, pitch: number}>}
 *   keyed by `characterKey(name)`; empty without voices
 */
export function assign(characters, voices) {
  const result = new Map();
  if (!voices.length) return result;
  // every voice with every variant, without the narrator's
  const combos = voices.flatMap((voice) => COMBOS.map((c) => ({ voice, ...c }))).slice(1);
  const size = combos.length;
  // `next[i]` leads to a free slot at or after i (path halving), so probing stays near linear
  const next = combos.map((_, i) => i);
  const free = (i) => {
    while (next[i] !== i) { next[i] = next[next[i]]; i = next[i]; }
    return i;
  };
  let used = 0;
  for (const item of characters) {
    const key = characterKey(typeof item === 'string' ? item : item.name);
    if (!key || result.has(key)) continue;
    let slot;
    if (used < size) {
      slot = free(fnv1a(key) % size);
      next[slot] = (slot + 1) % size;
    } else slot = (used - size) % size;
    used++;
    result.set(key, combos[slot]);
  }
  return result;
}
