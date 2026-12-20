// Seeded random-text fuzz for the Fountain parser. The seed is printed on failure; set
// FOUNTAIN_FUZZ_SEED=<n> to replay a failing run and FOUNTAIN_FUZZ_ROUNDS=<n> to change its size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFountain, PARSER_CODES } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { listFixtures, loadFixture } from './helpers/fixtures.js';

const SEED = Number(process.env.FOUNTAIN_FUZZ_SEED) || 20261219;
const ROUNDS = Number(process.env.FOUNTAIN_FUZZ_ROUNDS) || 1500;

// mulberry32: small, fast, good enough for test input.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOKENS = ['INT. ', 'EXT. ', 'EST. ', 'I/E ', 'INT ', 'MARA', 'DEV', 'JOE (V.O.)', 'JOE (O.S.', "(cont'd)", 'Hello there.', 'He waits.', 'CUT TO:', 'FADE OUT.',
  ' - DAY', ' #1A#', '*', '**', '***', '_', '\\*', '\\', '^', '@', '!', '.', '..', '#', '##', '=', '===', '~', '>', '<', '> ', '(', ')', '(beat)', '[[', ']]', '/*', '*/',
  'Title:', 'Author: A', 'Note: x', 'Draft date 2026', '    ', '\t', '\u0020\u0020', ' ', 'é', '😀', '\f', '\u0001', '\uFEFF', 'R2D2', 'The door SLAMS.', 'BANG!', ': ', '"', '\u2028', '\u2029', '\u0085'];
const GLUE = ['', '', '', ' ', ''];
const BREAKS = ['\n', '\n', '\n\n', '\n\n', '\r\n', '\r', '\n\u0020\u0020\n', '\n'];

function randomText(rand) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  let out = '';
  const pieces = 1 + Math.floor(rand() * 40);
  for (let i = 0; i < pieces; i++) {
    out += pick(TOKENS) + pick(GLUE);
    if (rand() < 0.35) out += pick(BREAKS);
  }
  return out;
}

function mutate(text, rand) {
  let s = text;
  const edits = 1 + Math.floor(rand() * 4);
  for (let i = 0; i < edits; i++) {
    const at = Math.floor(rand() * (s.length + 1));
    const r = rand();
    if (r < 0.4) s = s.slice(0, at) + s.slice(at + 1 + Math.floor(rand() * 3));
    else if (r < 0.8) s = s.slice(0, at) + TOKENS[Math.floor(rand() * TOKENS.length)] + s.slice(at);
    else s = s.slice(0, at) + BREAKS[Math.floor(rand() * BREAKS.length)] + s.slice(at);
  }
  return s;
}

const CONTROL_ALL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
const normalised = (t) => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(CONTROL_ALL, ' ');
const known = new Set(PARSER_CODES);

/** Every invariant of a parse of `text`; throws a message that names the case. */
function check(text, label) {
  const fail = (msg) => assert.fail(`${msg}\n  seed=${SEED} ${label}\n  text=${JSON.stringify(text)}`);
  const r = parseFountain(text);
  const norm = normalised(text);
  const lineStarts = [0];
  for (let i = 0; i < norm.length; i++) if (norm[i] === '\n') lineStarts.push(i + 1);
  if (r.lineCount !== lineStarts.length) fail(`lineCount ${r.lineCount} != ${lineStarts.length}`);

  const okPos = (p, what) => {
    if (!p || !Number.isInteger(p.line) || !Number.isInteger(p.col) || !Number.isInteger(p.offset)) fail(`${what}: bad position ${JSON.stringify(p)}`);
    if (p.line < 1 || p.line > lineStarts.length) fail(`${what}: line out of range`);
    if (p.offset !== lineStarts[p.line - 1] + p.col) fail(`${what}: offset ${p.offset} != line ${p.line} start + col ${p.col}`);
    if (p.col < 0 || p.offset > norm.length) fail(`${what}: out of text`);
    const lineEnd = p.line < lineStarts.length ? lineStarts[p.line] - 1 : norm.length;
    if (p.offset > lineEnd) fail(`${what}: col beyond line end`);
  };
  const okRange = (loc, what) => {
    okPos(loc.start, `${what} start`); okPos(loc.end, `${what} end`);
    if (loc.start.offset > loc.end.offset) fail(`${what}: start after end`);
  };

  const spans = [];
  let prev = -1;
  for (const e of r.elements) {
    okRange(e.loc, `element ${e.type}`);
    if (e.loc.start.offset < prev) fail(`element ${e.type} out of order`);
    prev = e.loc.start.offset;
    spans.push([e.loc.start.offset, e.loc.end.offset]);
    if (e.runs) {
      let last = -1;
      for (const run of e.runs) {
        if (run.line < e.loc.start.line || run.line > e.loc.end.line) fail(`run line outside its element (${e.type})`);
        if (run.line < last) fail(`runs out of order (${e.type})`);
        last = run.line;
        if (!(run.start <= run.end)) fail(`run start after end (${e.type})`);
      }
    }
  }
  for (const rec of [...r.notes, ...r.boneyards]) { okRange(rec.loc, rec.type); spans.push([rec.loc.start.offset, rec.loc.end.offset]); }

  // Element ranges plus the gaps between them cover the text: every visible character lies in an
  // element, note or boneyard range; everything outside them is whitespace.
  const covered = new Uint8Array(norm.length);
  for (const [s, e] of spans) covered.fill(1, s, e);
  for (let i = 0; i < norm.length; i++) {
    if (!covered[i] && /\S/.test(norm[i])) fail(`uncovered character ${JSON.stringify(norm[i])} at offset ${i}`);
  }

  let lastLine = 0;
  for (const p of r.problems) {
    if (!known.has(p.code)) fail(`unknown code ${p.code}`);
    if (p.code === 'PARSER_INTERNAL') fail(`PARSER_INTERNAL: ${p.message}`);
    if (!['error', 'warning', 'info'].includes(p.level)) fail(`bad level ${p.level}`);
    if (!Number.isInteger(p.line) || p.line < 1 || p.line > lineStarts.length) fail(`problem line ${p.line}`);
    if (p.line < lastLine) fail('problems not sorted by line');
    lastLine = p.line;
    if (p.col !== undefined && (!Number.isInteger(p.col) || p.col < 0)) fail(`problem col ${p.col}`);
    if (typeof p.message !== 'string' || !p.message) fail('problem without message');
  }
  if (r.titlePage && !r.elements.includes(r.titlePage)) fail('titlePage is not one of the elements');

  // Twins: the CRLF and BOM+CRLF readings of the same text equal the LF reading.
  const lfText = text.replace(/^\uFEFF+/, '').replace(/\r\n?/g, '\n');
  const expected = parseFountain(lfText);
  assert.deepEqual(parseFountain(lfText.replace(/\n/g, '\r\n')), expected, `${label}: CRLF twin differs (seed=${SEED})`);
  assert.deepEqual(parseFountain(`\uFEFF${lfText.replace(/\n/g, '\r\n')}`), expected, `${label}: BOM+CRLF twin differs (seed=${SEED})`);
  return r;
}

test(`fuzz: random text is parsed totally with sane positions (seed ${SEED}, ${ROUNDS} rounds)`, () => {
  const rand = rng(SEED);
  for (let i = 0; i < ROUNDS; i++) check(randomText(rand), `round ${i}`);
});

test(`fuzz: mutated fixtures keep every invariant (seed ${SEED})`, () => {
  const rand = rng(SEED + 1);
  const names = [...listFixtures(''), ...listFixtures('conformance')];
  for (const name of names) {
    const base = loadFixture(name).lf;
    check(base, `fixture ${name}`);
    for (let i = 0; i < 40; i++) check(mutate(base, rand), `fixture ${name} mutation ${i}`);
  }
});

test('fuzz: every prefix of every fixture parses (cut-off typing)', () => {
  for (const name of listFixtures('')) {
    const base = loadFixture(name).lf;
    for (let n = 0; n <= base.length; n += 3) check(base.slice(0, n), `fixture ${name} prefix ${n}`);
  }
});

test('fuzz: the same text always gives the same result', () => {
  const rand = rng(SEED + 2);
  for (let i = 0; i < 100; i++) {
    const t = randomText(rand);
    assert.deepEqual(parseFountain(t), parseFountain(t), `seed=${SEED} round ${i}`);
  }
});
