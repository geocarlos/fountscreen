// Regression tests: emphasis around notes, and linear time on long whitespace runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';

const P = (...ls) => parseFountain(ls.join('\n'));
const codes = (r) => r.problems.map((p) => p.code);
const runsOf = (r, type = 'action') => r.elements.find((e) => e.type === type).runs;
/** Runs as [text, start, marks]: `i`, `b`, `u` for the styles, `n` for a note. */
const shape = (runs) => runs.map((x) => [x.text, x.start,
  x.note ? 'n' : `${x.italic ? 'i' : ''}${x.bold ? 'b' : ''}${x.underline ? 'u' : ''}`]);
/** Every run must be the source text at its columns (no escapes in these cases). */
const atSource = (src, runs) => {
  const lines = src.split('\n');
  for (const x of runs) assert.equal(lines[x.line - 1].slice(x.start, x.end), x.text);
};

// ---- emphasis around notes ----------------------------------------------------
test('emphasis closes around a note inside it, with source columns', () => {
  const src = 'Hello *there [[n]] you*';
  const r = P(src);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)), [['Hello ', 0, ''], ['there ', 7, 'i'], ['[[n]]', 13, 'n'], [' you', 18, 'i']]);
  atSource(src, runsOf(r));
  assert.equal(r.notes[0].text, 'n');
});

test('emphasis markers may touch a note: the space rule reads the source text', () => {
  const cases = {
    '*[[n]] word*': [['[[n]]', 1, 'n'], [' word', 6, 'i']],
    '*word [[n]]*': [['word ', 1, 'i'], ['[[n]]', 6, 'n']],
    '**[[a]][[b]]**': [['[[a]]', 2, 'n'], ['[[b]]', 7, 'n']],
  };
  for (const [line, want] of Object.entries(cases)) {
    const r = P(line);
    assert.deepEqual(codes(r), [], line);
    assert.deepEqual(shape(runsOf(r)), want, line);
  }
});

test('a space beside a marker still counts when a note is near it', () => {
  assert.deepEqual(codes(P('*word [[n]] *')), ['EMPH_UNCLOSED', 'EMPH_ACCIDENTAL']);
  assert.deepEqual(codes(P('* [[n]] word*')), ['EMPH_ACCIDENTAL', 'EMPH_UNCLOSED']);
});

test('a note does not hide accidental emphasis around numbers', () => {
  for (const line of ['*5*', '*5[[n]]*', '*[[n]]5*', '*[[n]] 5 x 6*']) assert.deepEqual(codes(P(line)), ['EMPH_ACCIDENTAL'], line);
});

test('a note is not a letter or digit, so emphasis may start or end beside it', () => {
  const r = P('foo [[n]]_bar_[[m]] baz');
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)).filter((x) => x[2] === 'u'), [['bar', 10, 'u']]);
});

test('nested bold, italic and underline around notes', () => {
  const src = '_a **b *c [[n]] d* e** f_';
  const r = P(src);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)), [['a ', 1, 'u'], ['b ', 5, 'bu'], ['c ', 8, 'ibu'], ['[[n]]', 10, 'n'],
    [' d', 15, 'ibu'], [' e', 18, 'bu'], [' f', 22, 'u']]);
  atSource(src, runsOf(r));
});

test('markers inside a note neither open nor close emphasis outside it', () => {
  const src = '*a [[ * _ ** ]] b* _c [[_]] d_';
  const r = P(src);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)).map((x) => x[2]), ['i', 'n', 'i', '', 'u', 'n', 'u']);
  atSource(src, runsOf(r));
  assert.deepEqual(codes(P('*a [[b* c]]')), ['EMPH_UNCLOSED']);
  assert.deepEqual(codes(P('[[*a]] b*')), ['EMPH_UNCLOSED']);
});

test('escaped markers next to notes stay literal', () => {
  const r = P('\\*[[n]] *a [[n]] \\* b*');
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)).map((x) => [x[0], x[2]]),
    [['*', ''], ['[[n]]', 'n'], [' ', ''], ['a ', 'i'], ['[[n]]', 'n'], [' * b', 'i']]);
});

test('a note over several lines: emphasis works on each side but not across lines', () => {
  const src = '*a [[one\ntwo]] b* then *c [[three\nfour]] d';
  const r = P('*x* [[one', 'two]] *y [[z]] w*');
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r)), [['x', 1, 'i'], [' ', 3, ''], ['[[one', 4, 'n'], ['two]]', 0, 'n'], [' ', 5, ''],
    ['y ', 7, 'i'], ['[[z]]', 9, 'n'], [' w', 14, 'i']]);
  assert.deepEqual(parseFountain(src).problems.map((p) => [p.code, p.line, p.col]), [['EMPH_UNCLOSED', 1, 0], ['EMPH_UNCLOSED', 2, 7]]);
});

test('an unclosed note is plain text, so its markers still count', () => {
  const r = P('*a [[b* c');
  assert.deepEqual(codes(r), ['NOTE_UNCLOSED']);
  assert.deepEqual(shape(runsOf(r)), [['a [[b', 1, 'i'], [' c', 7, '']]);
});

test('emphasis around a note in dialogue, lyric and centered lines', () => {
  const r = P('JOE', '  *Go [[n]] now*', '', '~ *la [[n]] la*', '', '> _THE [[n]] END_ <');
  assert.deepEqual(codes(r), []);
  assert.deepEqual(shape(runsOf(r, 'dialogue')), [['Go ', 3, 'i'], ['[[n]]', 6, 'n'], [' now', 11, 'i']]);
  assert.deepEqual(shape(runsOf(r, 'lyric')).map((x) => x[2]), ['i', 'n', 'i']);
  assert.deepEqual(shape(runsOf(r, 'centered')).map((x) => x[2]), ['u', 'n', 'u']);
});

test('EMPH_ACCIDENTAL still fires around a note', () => {
  assert.deepEqual(codes(P('a*b [[n]] c*d')), ['EMPH_ACCIDENTAL']);
  assert.deepEqual(codes(P('a [[n]] * b')), ['EMPH_ACCIDENTAL']);
});

// ---- long whitespace runs -----------------------------------------------------
// Each case took seconds with a quadratic pattern and takes a few milliseconds when linear, so
// the generous bound is far from both.
test('long runs of spaces parse in linear time on every line type', () => {
  const N = 60000;
  const sp = ' '.repeat(N);
  const cases = {
    heading: `INT. A${sp}B\n\nx`,
    'heading with a half scene number': `INT. A${sp}#${'a'.repeat(N)}\n\nx`,
    cue: `JOE${sp}X\nhi`,
    'dual cue': `JOE${sp}^\nhi`,
    'cue extensions': `JOE${sp}(V.O.)${sp}(O.S.)\nhi`,
    'cue with no-break spaces': `JOE${'\u00a0'.repeat(N)}X\nhi`,
    'cue with tabs': `JOE${'\t'.repeat(N)}X\nhi`,
    'forced cue': `@joe${sp}x\nhi`,
    'name shape inside action': `a\nJOE (A)${sp}(B)${sp}x)\nhi`,
    transition: `CUT${sp}TO:`,
    'title key without colon': `Title${sp}x\n\n`,
    'title page second line': `Title: a\nfoo${sp}b`,
    'title-like lines without colons': `Title a${sp}b\nAuthor${sp}x`,
    note: `a [[${sp}x]] b`,
    'control characters': `a${'\u0001'.repeat(N)}b`,
  };
  for (const [name, text] of Object.entries(cases)) {
    const t0 = performance.now();
    const r = parseFountain(text);
    const ms = performance.now() - t0;
    assert.ok(!codes(r).includes('PARSER_INTERNAL'), name);
    assert.ok(ms < 1000, `${name}: ${ms.toFixed(0)} ms`);
  }
});

test('long spaces leave scene numbers, dual cues and title keys unchanged', () => {
  const sp = ' '.repeat(5000);
  const r = P(`Title${sp}:${sp}A`, '', `INT. A${sp}#1A#${sp}`, '', 'ANN', 'hi', '', `BOB${sp}^`, 'yo');
  assert.equal(r.titlePage.entries[0].key, 'Title');
  assert.equal(r.titlePage.entries[0].values[0].text, 'A');
  const h = r.elements.find((e) => e.type === 'scene_heading');
  assert.deepEqual([h.text, h.sceneNumber], ['INT. A', '1A']);
  const bob = r.elements.filter((e) => e.type === 'character')[1];
  assert.deepEqual([bob.text, bob.name, bob.dual], ['BOB', 'BOB', 'right']);
});
