import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { buildModel } from '../../src/fountscreen/assets/js/fountain/model.js';
import { MAX_UTTERANCE, scriptToTurns } from '../../src/fountscreen/assets/js/tableread/turns.js';
import { locate, pageIndex, pageRanges, turnRanges } from '../../src/fountscreen/assets/js/tableread/highlight.js';
import { twins } from './helpers/fixtures.js';

const model = (source) => buildModel(parseFountain(source));
const read = (source, options) => scriptToTurns(model(source), { source, ...options });
const texts = (turns) => turns.map((t) => `${t.speaker ?? '-'}: ${t.text}`);

/** The source text under a spoken word of a turn. */
function typed(source, turn, word, length = word.length) {
  const at = turn.text.indexOf(word);
  assert.ok(at >= 0, `${word} in ${turn.text}`);
  const r = locate(turn, at, length);
  return source.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '').split('\n')[r.line - 1].slice(r.col, r.col + r.length);
}

const SCRIPT = [
  'Title: The Lantern Shop',
  'Author: R. Vale',
  'Draft date: 1 May',
  '',
  'The street is quiet.',
  '',
  'INT. LANTERN SHOP - NIGHT #4A#',
  '',
  'MARTA lifts a *brass* lamp. [[check the lamp]]',
  '',
  '# Act one',
  '',
  '= She finds it.',
  '',
  'MARTA',
  '(softly)',
  'It still works.',
  '\u0020\u0020',
  'Look at that.',
  '',
  'OTTO (O.S.)',
  'Put it down.',
  '',
  'MARTA ^',
  'No.',
  '',
  '/* cut',
  'all of this */',
  '',
  'CUT TO:',
  '',
  '> THE END <',
].join('\n');

test('turns: order, roles, the spoken headings and what is left out', () => {
  assert.deepEqual(texts(read(SCRIPT)), [
    '-: The Lantern Shop. By R. Vale.',
    '-: The street is quiet.',
    '-: Interior. LANTERN SHOP Night.',
    '-: MARTA lifts a brass lamp.',
    'MARTA: It still works. Look at that.',
    'OTTO: Put it down.',
    'MARTA: No.',
    '-: THE END',
  ]);
  const turns = read(SCRIPT);
  assert.deepEqual(turns.map((t) => t.role).slice(3, 5), ['narrator', 'character']);
  assert.deepEqual(turns.slice(5, 7).map((t) => t.dual), ['left', 'right']);
  assert.deepEqual(turns.map((t) => t.id), turns.map((_, i) => `t${i}`));
  assert.equal(read(SCRIPT, { readTransitions: true }).at(-2).text, 'CUT TO:');
  assert.ok(!read(SCRIPT, { readHeadings: false }).some((t) => t.text.startsWith('Interior')));
  assert.deepEqual(texts(read(SCRIPT, { narrator: false })),
    ['MARTA: It still works. Look at that.', 'OTTO: Put it down.', 'MARTA: No.']);
});

test('turns: LF, CRLF and BOM twins are identical; the input is not changed', () => {
  const all = Object.values(twins(SCRIPT)).map((source) => read(source));
  assert.deepEqual(all[1], all[0]);
  assert.deepEqual(all[2], all[0]);
  const script = model(SCRIPT);
  const before = structuredClone(script);
  scriptToTurns(script, { source: SCRIPT });
  assert.deepEqual(script, before);
  assert.throws(() => scriptToTurns(script, {}), TypeError);
});

test('turns: preamble, scripts without headings and empty scripts', () => {
  assert.deepEqual(texts(read('Rain.\n\nADA\nHello.')), ['-: Rain.', 'ADA: Hello.']);
  assert.deepEqual(read(''), []);
  assert.deepEqual(read('[[only a note]]\n\n# only a section'), []);
});

test('turns: a lyric inside a speech never costs a line of it', () => {
  const marta = ['MARTA: Hello. la la More.'];
  for (const gap of ['\u0020\u0020', '[[n]]', '/* n */', '/*\n\n*/']) {
    assert.deepEqual(texts(read(`MARTA\nHello.\n${gap}\n~la la\nMore.`)), marta, gap);
  }
  const noted = 'MARTA\n[[n]]\n~la la\nMore.';
  assert.deepEqual(texts(read(noted, { narrator: false })), ['MARTA: la la More.']);
  assert.deepEqual(texts(read('MARTA\nHello.\n[[n]]\nMore.')), ['MARTA: Hello. More.']);
  assert.deepEqual(texts(read('MARTA\nHello.\n/* n */\nMore.')), ['MARTA: Hello. More.']);
  // after a truly empty line the lyric is no longer the speech's
  assert.deepEqual(texts(read('MARTA\nHello.\n\n~la la')), ['MARTA: Hello.', '-: la la']);
  assert.deepEqual(texts(read('MARTA\nHello.\n\n~la la', { narrator: false })), ['MARTA: Hello.']);
});

test('mapping: forced markers, inside a word, several lines', () => {
  const source = '.ROOF - DAY\n\n> [[n]]  FADE OUT\n\n@A\nLANTERN\nlight';
  const [heading, transition, speech] = read(source, { readTransitions: true });
  assert.equal(heading.text, 'ROOF Day.');
  assert.equal(typed(source, heading, 'ROOF'), 'ROOF');
  assert.equal(typed(source, transition, 'FADE'), 'FADE');
  assert.deepEqual(locate(speech, 2, 3), { line: 6, col: 2, length: 3, elementIndex: 3 });
  assert.deepEqual(locate(speech, 2, 11), { line: 6, col: 2, length: 5, elementIndex: 3 });
});

test('page positions: the title page is page 0; tab cells are not highlighted for other words', () => {
  const tab = { text: '    ', line: 1, col: 1 };
  const index = pageIndex({
    titlePage: { rows: [{ row: 16, runs: [{ text: 'ASH', line: 9, col: 7 }] }] },
    pages: [{ number: 1, rows: [{ row: 0, runs: [{ text: 'a', line: 1, col: 0 }, tab, { text: 'b cc dd', line: 1, col: 2 }] }] }],
  });
  assert.deepEqual(pageRanges(index, { line: 9, col: 7, length: 3 }), [{ page: 0, row: 16, from: 0, to: 3 }]);
  assert.deepEqual(pageRanges(index, { line: 1, col: 4, length: 2 }), [{ page: 1, row: 0, from: 7, to: 9 }]);
  assert.deepEqual(pageRanges(index, { line: 1, col: 0, length: 3 }), [{ page: 1, row: 0, from: 0, to: 6 }]);
});

test('turns: headings', () => {
  const spoken = (line) => read(`${line}\n\nx.`)[0].text;
  assert.equal(spoken('EXT. PIER - DAY'), 'Exterior. PIER Day.');
  assert.equal(spoken('int./ext. CAR - MOMENTS LATER'), 'Interior and exterior. CAR Moments later.');
  assert.equal(spoken('I/E TRAIN'), 'Interior and exterior. TRAIN');
  assert.equal(spoken('EST. HARBOUR - DAWN.'), 'Establishing. HARBOUR Dawn.');
  assert.equal(spoken('INT. HOUSE - KITCHEN'), 'Interior. HOUSE - KITCHEN');
  assert.equal(spoken('.ROOFTOP - NIGHT'), 'ROOFTOP Night.');
  assert.equal(spoken('.INTERVAL'), 'INTERVAL');
});

test('mapping: a substituted heading highlights the whole heading, other words exactly', () => {
  const source = 'INT. LANTERN SHOP - NIGHT #4A#\n\nx.';
  const [heading] = read(source);
  assert.equal(typed(source, heading, 'Interior.'), 'INT. LANTERN SHOP - NIGHT');
  assert.equal(typed(source, heading, 'terior', 3), 'INT. LANTERN SHOP - NIGHT');
  assert.equal(typed(source, heading, 'LANTERN'), 'LANTERN');
  assert.equal(typed(source, heading, 'SHOP'), 'SHOP');
  assert.equal(typed(source, heading, 'Night.'), 'INT. LANTERN SHOP - NIGHT');
  const forced = '  . [[n]] **ROOF** - DAY\n\nx.';
  const [roof] = read(forced);
  assert.equal(typed(forced, roof, 'ROOF'), 'ROOF');
});

test('mapping: emphasis, escapes, notes, boneyard, forced markers, tabs, lines, emoji', () => {
  const source = [
    '!\tINT. is \\*not\\* a **big** [[aside]] head\\_ing /* gone */ here',
    'and\tthen un*believ*able.',
    '',
    '@McAda',
    'Fire \u{1F525} and  ice.',
    '\u0020\u0020',
    '   More _words_ here.',
    '~la la',
    '',
    '>  MIDDLE  <',
  ].join('\n');
  const turns = read(source);
  const [action, speech, centred] = turns;
  assert.equal(action.text, 'INT. is *not* a big head_ing here and then unbelievable.');
  for (const word of ['INT.', 'is', 'a', 'big', 'here', 'and', 'then']) assert.equal(typed(source, action, word), word);
  assert.equal(typed(source, action, '*not*'), '\\*not\\*');
  assert.equal(typed(source, action, 'head_ing'), 'head\\_ing');
  assert.equal(typed(source, action, 'unbelievable.'), 'un*believ*able.');
  assert.equal(speech.speaker, 'McAda');
  assert.equal(speech.text, 'Fire \u{1F525} and ice. More words here. la la');
  assert.equal(typed(source, speech, '\u{1F525}'), '\u{1F525}');
  assert.equal(typed(source, speech, 'ice.'), 'ice.');
  assert.equal(typed(source, speech, 'More'), 'More');
  assert.equal(typed(source, speech, 'words'), 'words');
  assert.equal(typed(source, speech, 'la'), 'la');
  assert.equal(typed(source, centred, 'MIDDLE'), 'MIDDLE');
  assert.deepEqual(turnRanges(speech).map((r) => r.line), [5, 7, 8]);
});

test('mapping: offsets out of range, no length, inside a surrogate pair', () => {
  const source = '@A\nGo \u{1F525}\u{1F525} now';
  const [turn] = read(source);
  for (const bad of [-1, turn.text.length, 1.5, NaN, undefined]) assert.equal(locate(turn, bad, 2), null);
  assert.deepEqual(locate(turn, 0), { line: 2, col: 0, length: 2, elementIndex: 1 });
  assert.deepEqual(locate(turn, 0, 0), locate(turn, 0));
  assert.equal(locate(turn, 4, 1).col, 3); // the low half snaps back
  assert.equal(locate(turn, 3, 1).length, 2);
  assert.equal(locate(turn, 2).length, 1); // a space
  assert.equal(locate(turn, 8, 999).length, 3); // clamped
});

test('title page: only title and author', () => {
  const spoken = (page) => read(`${page}\n\nx.`)[0].text;
  assert.equal(spoken('Title: _**NIGHT BUS**_\nCredit: written by\nAuthors: A. Poe'), 'NIGHT BUS. By A. Poe.');
  assert.equal(spoken('Title:\n   Who?\nAuthor: by Jo Lin'), 'Who? by Jo Lin.');
  assert.equal(spoken('Title: Ash'), 'Ash.');
  const source = 'Title: Ash\nAuthor: Jo Lin\n\nx.';
  const [turn] = read(source);
  assert.equal(typed(source, turn, 'Ash'), 'Ash');
  assert.equal(typed(source, turn, 'By'), 'Jo Lin');
});

test('long narrator text is split at sentence ends; speeches are not', () => {
  const sentence = 'Dr. Hale and J. Moss walk past the old mill and do not say one word to each other. ';
  const long = sentence.repeat(12).trim();
  const source = `${long}\n\n@HALE\n${long}`;
  const turns = read(source);
  const parts = turns.filter((t) => t.role === 'narrator');
  assert.equal(turns.length - parts.length, 1);
  assert.equal(parts.map((t) => t.text).join(' '), long);
  assert.ok(parts.length > 4);
  for (const part of parts) {
    assert.ok(part.text.length <= MAX_UTTERANCE);
    assert.match(part.text, /^Dr\. Hale .*other\.$/);
    assert.equal(typed(source, part, 'mill'), 'mill');
  }
  // one enormous sentence: cut at spaces; no spaces: cut anywhere but inside a pair
  const run = read('word '.repeat(200));
  assert.ok(run.every((t) => t.text.length <= MAX_UTTERANCE && /^word( word)*$/.test(t.text)));
  const emoji = read(`x${'\u{1F525}'.repeat(300)}`);
  assert.equal(emoji.map((t) => t.text).join(''), `x${'\u{1F525}'.repeat(300)}`);
  for (const t of emoji) assert.ok(t.text.length <= MAX_UTTERANCE && t.text.isWellFormed());
});

test('page positions: source ranges found in the rows of a page model', () => {
  const page = {
    titlePage: null,
    pages: [{ number: 1, rows: [
      { row: 0, runs: [{ text: 'It ', line: 2, col: 0 }, { text: 'still', line: 2, col: 4, italic: true }] },
      { row: 1, runs: [{ text: '(MORE)' }] },
    ] }, { number: 2, rows: [{ row: 0, runs: [{ text: '  ' }, { text: 'works.', line: 2, col: 11 }] }] }],
  };
  const index = pageIndex(page);
  assert.deepEqual(pageRanges(index, { line: 2, col: 4, length: 5 }), [{ page: 1, row: 0, from: 3, to: 8 }]);
  assert.deepEqual(pageRanges(index, { line: 2, col: 0, length: 17 }),
    [{ page: 1, row: 0, from: 0, to: 8 }, { page: 2, row: 0, from: 2, to: 8 }]);
  assert.deepEqual(pageRanges(index, { line: 9, col: 0, length: 3 }), []);
});

test('scale: turns grow linearly on hostile input', () => {
  const cases = {
    'long action': (n) => 'Go now. '.repeat(n),
    'no spaces': (n) => 'abcdefgh'.repeat(n),
    'one speech': (n) => `@A\n${'a \\* **b**\n'.repeat(n)}`,
    'many speeches': (n) => '@A\nhi\n\n'.repeat(n),
    'many notes': (n) => `@A\n${'x [[n]] '.repeat(n)}`,
    abbreviations: (n) => 'Dr. '.repeat(2 * n),
  };
  const best = (script, source) => {
    let low = Infinity;
    for (let i = 0; i < 3; i++) {
      const at = performance.now();
      const turns = scriptToTurns(script, { source });
      for (const t of turns) locate(t, t.text.length - 1, 1);
      low = Math.min(low, performance.now() - at);
    }
    return low;
  };
  for (const [name, make] of Object.entries(cases)) {
    const [a, b] = [make(3000), make(12000)];
    const small = best(model(a), a);
    const large = best(model(b), b);
    assert.ok(large < 10 * Math.max(small, 25), `${name}: ${Math.round(small)} ms, then ${Math.round(large)} ms at 4n`);
  }
});
