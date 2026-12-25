import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { buildModel } from '../../src/fountscreen/assets/js/fountain/model.js';
import { LINES_PER_PAGE } from '../../src/fountscreen/assets/js/page/layout.js';
import { paginate } from '../../src/fountscreen/assets/js/page/paginate.js';
import { createLine, formatEstimate, rowsForLine, sliceRuns, validatePageModel, wrap } from '../../src/fountscreen/assets/js/page/page-model.js';
import { twins } from './helpers/fixtures.js';

const PAGES = new URL('../fixtures/pages/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, PAGES), 'utf8');

const scriptOf = (text) => buildModel(parseFountain(text));
const pages = (text, options) => {
  const model = paginate(scriptOf(text), options);
  assert.deepEqual(validatePageModel(model), []);
  return model;
};
const lines = (...list) => list.join('\n');
const rowsOf = (model) => model.pages.flatMap((p) => p.rows).filter((r) => r.kind !== 'page_number');
const texts = (text, options) => rowsOf(pages(text, options)).map((r) => r.text);
const placed = (text, options) => rowsOf(pages(text, options)).map((r) => [r.row, r.col, r.text]);
const speech = (name, ...said) => [name, ...said, ''];

test('golden page models', () => {
  for (const name of ['one-page-scene', 'dual-dialogue', 'title-page', 'long-script']) {
    const golden = JSON.parse(read(`${name}.json`));
    assert.deepEqual(validatePageModel(golden), [], name);
    for (const [ending, text] of Object.entries(twins(read(`${name}.fountain`)))) {
      const model = paginate(scriptOf(text));
      assert.deepEqual(model, golden, `${name} ${ending}`);
      assert.deepEqual(JSON.parse(JSON.stringify(model)), model, `${name} is plain JSON`);
    }
  }
});

test('golden columns and rows follow the layout', () => {
  const golden = JSON.parse(read('one-page-scene.json'));
  assert.deepEqual(golden.pages[0].rows.map((r) => [r.row, r.kind, r.col]), [
    [0, 'scene_heading', 9], [2, 'action', 15], [3, 'action', 15], [4, 'action', 15],
    [6, 'character', 37], [7, 'parenthetical', 31], [8, 'parenthetical', 32], [9, 'parenthetical', 32],
    [10, 'dialogue', 25], [11, 'dialogue', 25], [12, 'dialogue', 25], [14, 'dialogue', 25],
    [16, 'action', 15], [18, 'character', 37], [19, 'dialogue', 25],
    [21, 'transition', 71], [22, 'transition', 71], [24, 'lyric', 25], [26, 'centered', 37],
  ]);
  const long = JSON.parse(read('long-script.json'));
  assert.deepEqual(long.pages.map((p) => p.rows.filter((r) => r.kind === 'scene_heading').length), [7, 7, 2]);
  assert.deepEqual(long.pages.map((p) => p.rows.at(-1).row), [LINES_PER_PAGE - 1, LINES_PER_PAGE - 1, 13]);
  assert.deepEqual(long.stats, { pageCount: 3, lastPageRows: 14, pages: 2.3, minutes: 2.3, rowsTotal: 122 });
  assert.deepEqual(long.pages[1].rows[0],
    { row: -3, kind: 'page_number', col: 75, align: 'right', text: '2.', runs: [{ text: '2.' }], src: null, flags: [] });
});

test('deterministic, and the script is not changed', () => {
  const script = scriptOf(read('one-page-scene.fountain'));
  const copy = structuredClone(script);
  assert.deepEqual(paginate(script), paginate(script));
  assert.deepEqual(script, copy);
});

test('text before the first heading and scripts without headings are printed', () => {
  assert.deepEqual(texts('A cold open.\n\nINT. HALL - DAY\n\nDust.'), ['A cold open.', 'INT. HALL - DAY', 'Dust.']);
  assert.deepEqual(texts('Only this.'), ['Only this.']);
  const empty = pages('');
  assert.deepEqual([empty.pages, empty.titlePage, empty.stats.pageCount, empty.stats.pages], [[], null, 0, 0]);
});

test('notes and boneyard are left off before the first heading too', () => {
  assert.deepEqual(texts('> CUT /* x */ TO:\n\nMARA [[n]] (V.O.)\nHi /* y */ there.'),
    ['CUT TO:', 'MARA (V.O.)', 'Hi there.']);
});

test('extra blank lines in action are not kept; a two-space line is', () => {
  assert.deepEqual(placed('One.\n\n\n\n\nTwo.'), [[0, 15, 'One.'], [2, 15, 'Two.']]);
  assert.deepEqual(placed(lines('One.', '\u0020\u0020', 'Two.')), [[0, 15, 'One.'], [2, 15, 'Two.']]);
});

test('elements that print nothing take no row and no spacing', () => {
  const plain = placed('One.\n\nTwo.');
  for (const between of ['# Act', '= summary', '[[a note]]', '/* gone */', '!', '[[a\nb]] [[c]]', '@', '>']) {
    assert.deepEqual(placed(`One.\n\n${between}\n\nTwo.`), plain, between);
  }
});

test('masked notes and boneyard leave no double space, and columns stay those of the source', () => {
  const one = (text) => rowsOf(pages(text))[0];
  for (const [source, printed] of [
    ['A [[n]] b.', 'A b.'], ['A [[n]][[m]] b.', 'A b.'], ['A [[x]] [[y]] b.', 'A b.'], ['[[n]] Start.', 'Start.'],
    ['End. [[n]]', 'End.'], ['A[[n]]b.', 'Ab.'], ['A /* x */ b.', 'A b.'], ['**[[n]]** b.', 'b.'],
    ['  [[n]] in', '  in'], ['A  b.', 'A  b.'],
  ]) assert.equal(one(source).text, printed, source);
  assert.deepEqual(one('A [[n]] b.').runs, [{ text: 'A ', line: 1, col: 0 }, { text: 'b.', line: 1, col: 8 }]);
  assert.deepEqual(one('A /* x */ b.').runs, [{ text: 'A ', line: 1, col: 0 }, { text: 'b.', line: 1, col: 10 }]);
  // a note over two lines, and a line that holds only a note
  assert.deepEqual(texts('One [[a\nb]] two.\n[[only]]\nThree.'), ['One ', 'two.', 'Three.'].map((t) => t.trimEnd()));
  assert.deepEqual(texts('INT. A /* x */ HALL - DAY\n\n> CUT [[n]] TO:'), ['INT. A HALL - DAY', 'CUT TO:']);
  assert.deepEqual(texts('MARA /* x */ (V.O.)\n(low [[n]] voice)\nHi.'), ['MARA (V.O.)', '(low voice)', 'Hi.']);
});

test('escapes, tabs, emphasis and forced markers keep their source columns', () => {
  const runs = (text) => rowsOf(pages(text)).map((r) => r.runs);
  assert.deepEqual(runs('a \\*b\\* c'), [[{ text: 'a ', line: 1, col: 0 }, { text: '*b', line: 1, col: 3 },
    { text: '* c', line: 1, col: 6 }]]);
  assert.deepEqual(runs('!\tGo'), [[{ text: '    ', line: 1, col: 1 }, { text: 'Go', line: 1, col: 2 }]]);
  assert.deepEqual(runs('!**BANG** now'), [[{ text: 'BANG', line: 1, col: 3, bold: true }, { text: ' now', line: 1, col: 9 }]]);
  assert.deepEqual(runs('@mara\nHi.')[0], [{ text: 'mara', line: 1, col: 1 }]);
  assert.deepEqual(runs('.ROOF')[0], [{ text: 'ROOF', line: 1, col: 1 }]);
  assert.deepEqual(runs('>   fade')[0], [{ text: 'fade', line: 1, col: 4 }]);
  assert.deepEqual(runs('> _end_ <'), [[{ text: 'end', line: 1, col: 3, underline: true }]]);
  assert.deepEqual(runs('MARA\n(*so* \\_it\\_)\nHi.')[1], [{ text: '(', line: 2, col: 0 },
    { text: 'so', line: 2, col: 2, italic: true }, { text: ' ', line: 2, col: 5 }, { text: '_it', line: 2, col: 7 },
    { text: '_)', line: 2, col: 11 }]);
  assert.deepEqual(runs('~ la')[0], [{ text: 'la', line: 1, col: 2, italic: true }]);
});

// Every character of every run is where the model says it was typed (capitals aside).
function assertColumns(source, model) {
  const lines = source.split('\n');
  for (const row of rowsOf(model)) {
    for (const run of row.runs) {
      if (run.line === undefined) continue;
      const typed = lines[run.line - 1];
      if (typed[run.col] === '\t') assert.match(run.text, /^ {4}$/, source);
      else assert.equal(typed.slice(run.col, run.col + run.text.length).toUpperCase(), run.text.toUpperCase(), source);
    }
  }
}

test('tabs, escapes and boneyard together print exact text at exact columns', () => {
  const T = '    ';
  for (const [source, printed, cols] of [
    ['the cat/* c */\tsat', `the cat${T}sat`, [0, 14, 15]],
    ['col A\tcol B/* c */\tcol C', `col A${T}col B${T}col C`, [0, 5, 6, 18, 19]],
    ['x\ty w177q/* h */\tw179', `x${T}y w177q${T}w179`, [0, 1, 2, 16, 17]],
    ['x * y * big a/* c */ \\*\\*', 'x * y * big a **', [0, 20, 22, 24]],
    ['I rate it * * out of a/* c */ \\*\\*', 'I rate it * * out of a **', [0, 29, 31, 33]],
    ['!\tA \\*lamp\\*', `${T}A *lamp*`, [1, 2, 5, 11]],
    ['ab    /* x */cd\t', 'ab    cd', [0, 13]],
    ['a /* c */\tb', `a ${T}b`, [0, 9, 10]],
    ['\t\t\\_a\\_', `${T}${T}_a_`, [0, 1, 3, 6]],
    ['.A[[]]\t*B*', `A${T}B`, [1, 6, 8]],
    ['.Bay[[]]:\t\u{1F600}= \\#', `BAY:${T}\u{1F600}= \\#`, [1, 8, 9, 10]],
  ]) {
    const model = pages(source);
    const [row] = rowsOf(model);
    assert.equal(row.text, printed, source);
    assert.deepEqual(row.runs.map((r) => r.col), cols, source);
    assertColumns(source, model);
  }
});

test('columns stay exact in speeches, transitions, cues and title values', () => {
  const source = 'MARA\nso \\*it\\*\tgoes /* c */\\_on\n\n@   bo ^\nHi.\n\n>   cut\tto:';
  const model = pages(source);
  assertColumns(source, model);
  assert.equal(rowsOf(model).at(-1).text, 'cut    to:');
  const cue = rowsOf(pages('@   mara\nHi.'))[0];
  assert.deepEqual(cue.runs, [{ text: 'mara', line: 1, col: 4 }]);
  assert.deepEqual(pages('Date:a').titlePage.rows[0].runs, [{ text: 'a', line: 1, col: 5 }]);
});

test('a tab at a wrap leaves the columns after it exact', () => {
  const source = `MARA\n${'x'.repeat(33)}\t\tyes \\*no\\*`;
  const model = pages(source);
  assert.deepEqual(rowsOf(model).map((r) => r.text), ['MARA', 'x'.repeat(33), 'yes *no*']);
  assertColumns(source, model);
});

test('a part of an expanded tab keeps the column of the tab', () => {
  const line = createLine();
  line.push('    ', { line: 1, col: 7 }, true);
  line.push('a', { line: 1, col: 8 });
  assert.deepEqual(sliceRuns(line, line.text(), 2, 5, { i: 0 }),
    [{ text: '  ', line: 1, col: 7 }, { text: 'a', line: 1, col: 8 }]);
});

test('a note-only lyric or centred line prints nothing', () => {
  assert.deepEqual(placed('MARA\n~ [[x]]\n~ la\nwords'), placed('MARA\n~ la\nwords'));
  assert.deepEqual(placed('~ a\n\n~ [[x]]\n~ c'), placed('~ a\n\n~ c'));
  assert.deepEqual(placed('One.\n\n> [[x]] <\n\nTwo.'), placed('One.\n\nTwo.'));
  const cont = 'MARA\nOne.\n\nShe sits.\n\n~ [[x]]\n\nMARA\nTwo.';
  assert.ok(texts(cont).includes("MARA (CONT'D)"));
});

test('a scene number too long for the margin is cut with a warning', () => {
  assert.deepEqual(pages('INT. A - DAY #123456789#').warnings, []);
  const [warning] = pages('INT. A - DAY #1234567890#').warnings;
  assert.deepEqual([warning.code, warning.line], ['SCENE_NUMBER_CUT', 1]);
});

test('headings are in capitals and keep their cells', () => {
  assert.equal(texts('int. straße - day')[0], 'INT. STRAßE - DAY');
});

test('emphasis carries through wrapping', () => {
  const rows = rowsOf(pages(`**${'bold '.repeat(20).trim()}**`));
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.runs.length === 1 && r.runs[0].bold));
  assert.equal(rows[1].runs[0].col, 2 + rows[0].text.length + 1);
});

test('greedy wrapping', () => {
  const cut = (text, ...args) => wrap(text, ...args).map(([a, b]) => text.slice(a, b));
  assert.deepEqual(cut('aaa bbb ccc', 7), ['aaa bbb', 'ccc']);
  assert.deepEqual(cut('aaaaaaaaaa bb', 4), ['aaaa', 'aaaa', 'aa', 'bb']);
  assert.deepEqual(cut('aa      bb   ', 4), ['aa', 'bb']);
  assert.deepEqual(cut('  in', 10, 10, true), ['  in']);
  assert.deepEqual(cut('  in', 10), ['in']);
  assert.deepEqual(cut('        x', 4, 4, true), ['x']);
  assert.deepEqual(cut('abc\u{1F600}def', 4), ['abc', '\u{1F600}de', 'f']);
  assert.deepEqual(cut('', 4), []);
});

test('widths of each element, a word longer than the width and U+2028', () => {
  const long = 'x'.repeat(80);
  assert.deepEqual(texts(long).map((t) => t.length), [60, 20]);
  assert.deepEqual(texts(`MARA\n${long}`).map((t) => t.length), [4, 35, 35, 10]);
  assert.deepEqual(texts(`MARA\n(${long})\nHi.`).map((t) => t.length), [4, 24, 23, 23, 12, 3]);
  assert.deepEqual(texts('One\u2028two.'), ['One two.']);
});

test('transitions are right-aligned to column 71', () => {
  const [row] = rowsOf(pages('> CUT TO:'));
  assert.deepEqual([row.col, row.align, row.col - row.text.length], [71, 'right', 64]);
});

test('scene numbers', () => {
  const text = 'INT. A - DAY #12#\n\nINT. B - DAY';
  assert.deepEqual(texts(text, { showSceneNumbers: 'off' }), ['INT. A - DAY', 'INT. B - DAY']);
  assert.deepEqual(placed(text).map((r) => [r[1], r[2].split(/ {2,}/)]),
    [[9, ['12', 'INT. A - DAY', '12']], [15, ['INT. B - DAY']]]);
  assert.deepEqual(placed(text, { showSceneNumbers: 'on' }).map((r) => r[1]), [9, 9]);
  assert.ok(texts(text, { showSceneNumbers: true })[1].startsWith('2 '));
  // a long number starts further left so that it does not touch the heading
  const [row] = rowsOf(pages('INT. A - DAY #123456789012#'));
  assert.equal(row.col, 5);
  assert.equal(row.text.indexOf('INT.'), 10);
  assert.equal(row.col + row.text.length, 85);
});

test("CONT'D after action", () => {
  const cues = (text, options) => rowsOf(pages(text, options)).filter((r) => r.kind === 'character').map((r) => r.text);
  const again = (...between) => lines(...speech('MARA', 'One.'), ...between, '', ...speech('MARA', 'Two.'));
  assert.deepEqual(cues(again('She sits.')), ['MARA', "MARA (CONT'D)"]);
  assert.deepEqual(cues(again('She sits.'), { contdAfterAction: false }), ['MARA', 'MARA']);
  assert.deepEqual(cues(again('[[n]]')), ['MARA', 'MARA']);
  assert.deepEqual(cues(again('INT. B - DAY', '', 'She sits.')), ['MARA', 'MARA']);
  assert.deepEqual(cues(again('She sits.', '', '> CUT TO:')), ['MARA', 'MARA']);
  assert.deepEqual(cues(again('She sits.', '', ...speech('BO', 'Hm.'), 'He goes.')),
    ['MARA', 'BO', 'MARA']);
  assert.deepEqual(cues(lines(...speech('MARA (V.O.)', 'One.'), 'A.', '', ...speech('MARA (V.O.)', 'Two.'))),
    ['MARA (V.O.)', "MARA (V.O.) (CONT'D)"]);
  assert.deepEqual(cues(lines(...speech('MARA', 'One.'), 'A.', '', ...speech("MARA (CONT'D)", 'Two.'))),
    ['MARA', "MARA (CONT'D)"]);
  assert.deepEqual(rowsOf(pages(lines(...speech('MARA', 'a'), 'A.', '', ...speech('MARA', 'b'), ...speech('BO ^', 'c'))))
    .filter((r) => r.text.includes('CONT')), []);
});

test('lyrics: a stanza has no blank rows, a new stanza has one', () => {
  assert.deepEqual(placed('~ a\n~ b\n\n~ c'), [[0, 25, 'a'], [1, 25, 'b'], [3, 25, 'c']]);
  assert.deepEqual(placed('BO\nHear me.\n~ a\nThat was it.').map((r) => r[0]), [0, 1, 2, 3]);
});

test('dual dialogue needs the two speeches side by side', () => {
  const rows = rowsOf(pages('BO\n~ a\n\nSUE ^\nTwo.\nThree.'));
  assert.deepEqual(rows.map((r) => [r.row, r.kind]), [[0, 'dual'], [1, 'dual'], [2, 'dual']]);
  const apart = rowsOf(pages('BO\nOne.\n\n~ between\n\nSUE ^\nTwo.'));
  assert.deepEqual(apart.map((r) => r.text), ['BO', 'One.', 'between', 'SUE', 'Two.']);
});

test('a page break starts a page and never makes an empty one', () => {
  const model = pages('===\n\nOne.\n\n===\n\n===\n\nTwo.\n\n===');
  assert.deepEqual(model.pages.map((p) => p.rows.map((r) => [r.row, r.text])),
    [[[0, 'One.']], [[-3, '2.'], [0, 'Two.']]]);
  assert.equal(model.stats.pages, 1);
});

test('the page length is an option, and no page starts with a blank row', () => {
  const model = pages('a\n\nb\n\nc\n\nd', { linesPerPage: 4 });
  assert.equal(model.grid.bodyRows, 4);
  assert.deepEqual(model.pages.map((p) => p.rows.filter((r) => r.row >= 0).map((r) => r.row)), [[0, 2], [0, 2]]);
  const exact = pages(Array(LINES_PER_PAGE).fill('x').join('\n'));
  assert.equal(exact.stats.pageCount, 1);
  assert.equal(exact.stats.pages, 1);
  assert.equal(pages(Array(LINES_PER_PAGE + 1).fill('x').join('\n')).stats.pageCount, 2);
});

test('the estimate text', () => {
  assert.equal(formatEstimate({ pages: 4.6 }), '4.6 pages, about 5 min');
  assert.equal(formatEstimate({ pages: 1 }), '1.0 pages, about 1 min');
  assert.equal(formatEstimate({ pages: 0.2 }), '0.2 pages, about 1 min');
  assert.equal(formatEstimate({ pages: 0, pageCount: 0 }), '0.0 pages, about 0 min');
  assert.equal(formatEstimate(pages('Hi.').stats), '0.1 pages, about 1 min');
  assert.equal(formatEstimate({ pages: 4.4 }, '{minutes} min / {pages}'), '4 min / 4.4');
});

test('the title page is not counted and fits on one sheet', () => {
  assert.equal(pages('Title: T\n\nBody.').stats.pageCount, 1);
  assert.equal(pages('Title: T').titlePage.rows[0].row, 16);
  const huge = pages(lines('Title: T', 'Notes:', ...Array(200).fill('   n'), 'Contact:', '   c', 'Credit:',
    ...Array(100).fill('   by')));
  assert.equal(huge.titlePage.rows.at(-1).row, LINES_PER_PAGE - 1);
  assert.equal(huge.warnings[0].code, 'TITLE_PAGE_OVERFLOW');
  assert.equal(huge.pages.length, 0);
});

test('rows are found by source line', () => {
  const model = pages(lines('Title: T', '', 'INT. A - DAY', '', `${'word '.repeat(20)}end.`, '[[n]]', '',
    'BO', 'Hi.', '', 'SUE ^', 'Yo.'));
  assert.deepEqual(rowsForLine(model, 1), [{ page: 0, row: 16 }]);
  assert.deepEqual(rowsForLine(model, 5), [{ page: 1, row: 2 }, { page: 1, row: 3 }]);
  assert.deepEqual(rowsForLine(model, 6), []);
  assert.deepEqual(rowsForLine(model, 11), rowsForLine(model, 8));
  assert.equal(rowsForLine(model, 12).length, 1);
});

test('the validator finds what a renderer could not draw', () => {
  const model = pages('One.\n\nTwo.');
  const [a, b] = model.pages[0].rows;
  a.col = 84;
  b.row = 0;
  b.text = 'other';
  assert.equal(validatePageModel(model).length, 3);
});

// Growth, not speed: four times the input may take about four times as long (quadratic work
// takes sixteen), whatever the machine. 25 ms is the floor below which timing is noise.
test('scale: time grows linearly with hostile inputs', () => {
  const repeat = (unit) => (n) => unit.repeat(n);
  const cases = {
    'one huge line': [20000, repeat('word ')],
    'one huge word': [100000, repeat('x')],
    'many short lines': [20000, repeat('x\n')],
    'many blank-separated lines': [6000, repeat('x\n\n')],
    'long whitespace runs': [50000, (n) => `a${' '.repeat(n)}b\n\n!${' '.repeat(n)}c${'\t'.repeat(n)}d`],
    'many notes on a line': [5000, repeat('a [[n]] ')],
    'many boneyards on a line': [5000, repeat('a /* n */ ')],
    'many boneyards in a heading': [5000, (n) => `INT. ${'a /* n */ '.repeat(n)}`],
    'many escapes and tabs': [5000, repeat('\\* \t ')],
    'many speeches': [2000, repeat('BO\nHi.\n\nSUE ^\nYo.\n\nAct.\n\n')],
    'many lyrics': [5000, repeat('~ a\n[[n]]\n')],
    'huge title page': [5000, (n) => `Title: T\nNotes:\n${'   a b\n'.repeat(n)}`],
  };
  const time = (script) => {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      paginate(script);
      best = Math.min(best, performance.now() - start);
    }
    return best;
  };
  for (const [name, [n, make]] of Object.entries(cases)) {
    paginate(scriptOf(make(200))); // warm up
    const small = time(scriptOf(make(n)));
    const large = time(scriptOf(make(4 * n)));
    assert.ok(large < 10 * Math.max(small, 25), `${name}: ${Math.round(small)} ms, then ${Math.round(large)} ms at 4n`);
  }
});

test('scale: inputs of 2 MB are laid out quickly', () => {
  const size = 2 * 1024 * 1024 - 16;
  for (const [name, text] of Object.entries({
    'one line': 'a'.repeat(size),
    'short lines': 'x\n'.repeat(100000),
    'spaces': `a${' '.repeat(size - 2)}b`,
    'title value': `Title: ${'* '.repeat(size / 4)}`,
  })) {
    const script = scriptOf(text);
    const start = performance.now();
    paginate(script);
    const ms = performance.now() - start;
    assert.ok(ms < 5000, `${name}: ${Math.round(ms)} ms`);
  }
});
