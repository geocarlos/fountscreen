// The editor's pure model (markers, locked lines, shortcut edits, generations) and a mount of the editor in the fake
// DOM. Caret, undo, wrapping and the painted layout need a real engine: `npm run smoke` checks those in Edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './helpers/fake-dom.js';
import { fakeClock, tick } from './helpers/clock.js';
import { setStrings } from '../../src/fountscreen/assets/js/core/i18n.js';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import {
  buildSegments, checkChange, checkEdit, cleanMarkers, cleanRange, createDeriver, diffLines, editorCommand, indent,
  insertPageBreak, isOversize, isSpaceOnly, lineColToOffset, lineRanges, normalizeLocked, normalizeText,
  offsetToLineCol, shiftMarkers, toggleNote, wrapSelection, SIZE_WARNING_BYTES,
} from '../../src/fountscreen/assets/js/editor/editor-model.js';

const TWO = '\u0020\u0020';
const apply = (text, r) => text.slice(0, r.edit.start) + r.edit.insert + text.slice(r.edit.end);
/** Run a shortcut on the text between the first and last `|`; give the text with the new selection marked. */
function on(marked, fn) {
  const start = marked.indexOf('|');
  const rest = marked.slice(start + 1);
  const end = rest.includes('|') ? start + rest.lastIndexOf('|') : start;
  const text = marked.replaceAll('|', '');
  const r = fn(text, start, end);
  if (r.refused) return r.refused;
  const out = apply(text, r);
  const [a, b] = r.selection;
  return a === b ? `${out.slice(0, a)}|${out.slice(a)}` : `${out.slice(0, a)}|${out.slice(a, b)}|${out.slice(b)}`;
}
const wrap = (marker) => (text, a, b) => wrapSelection(text, a, b, marker);

test('a line of only spaces is marked, an empty line is not', () => {
  assert.equal(isSpaceOnly(TWO), true);
  assert.equal(isSpaceOnly(''), false);
  assert.equal(isSpaceOnly('  a'), false);
  assert.deepEqual(lineRanges(TWO, [], false), [{ start: 0, end: 2, cls: 'ed-space' }]);
  assert.deepEqual(lineRanges('', [], true), []);
  assert.deepEqual(lineRanges('a b', [], false), []);
  assert.deepEqual(lineRanges('a b\t', [], true), [{ start: 1, end: 2, cls: 'ed-space' }, { start: 3, end: 4, cls: 'ed-tab' }]);
});

test('text is only normalised for line breaks and a BOM', () => {
  const text = `\uFEFFA\t \r\nB\rC\u2028\u{1F600}\uD800 ${TWO}`;
  assert.equal(normalizeText(text), `A\t \nB\nC\u2028\u{1F600}\uD800 ${TWO}`);
});

test('markers: anything out of range, unsorted or overlapping is harmless', () => {
  const list = [
    { line: 9, severity: 'error', message: 'gone' }, { line: 0, message: 'x' }, null, { message: 'no line' },
    { line: 2, col: 99, severity: 'error', message: 'past the end' }, { line: 1, level: 'info', message: 'i' },
    { line: 2, col: 0, length: 50, severity: 'nonsense', message: 'w' }, { line: 2, col: -4, message: 'whole' },
  ];
  const clean = cleanMarkers(list, 3);
  assert.deepEqual(clean.map((m) => [m.line, m.col, m.severity]), [[1, undefined, 'info'], [2, undefined, 'warning'], [2, 0, 'warning'], [2, 99, 'error']]);
  assert.deepEqual(cleanMarkers('nonsense'), []);
  const parts = buildSegments('abc', lineRanges('abc', clean.filter((m) => m.line === 2), false));
  assert.equal(parts.map((p) => p.text).join(''), 'abc');
  assert.ok(parts.some((p) => p.cls.includes('ed-mark--error') && p.cls.includes('ed-mark--warning')));
  assert.deepEqual(lineRanges('', [{ line: 1, col: 3, severity: 'error', message: '' }], false), [{ start: 0, end: 0, cls: 'ed-mark--error' }]);
  assert.deepEqual(cleanRange({ from: 0, to: 99 }, 3), { from: 1, to: 3 });
  assert.equal(cleanRange({ from: 5, to: 6 }, 3), null);
});

test('markers follow their lines through an edit', () => {
  const markers = [{ line: 1 }, { line: 3 }, { line: 4 }];
  const lines = (s) => s.split('\n');
  const lineNos = (a, b) => shiftMarkers(markers, diffLines(lines(a), lines(b))).map((m) => m.line);
  assert.deepEqual(lineNos('a\nb\nc\nd', 'a\nnew\nb\nc\nd'), [1, 4, 5]);
  assert.deepEqual(lineNos('a\nb\nc\nd', 'a\nb\nd'), [1, 3]);
  assert.deepEqual(lineNos('a\nb\nc\nd', 'a\nb\ncx\nd'), [1, 3, 4]);
});

test('positions are 1-based lines and 0-based columns', () => {
  assert.deepEqual(offsetToLineCol('ab\ncd', 4), { line: 2, col: 1 });
  assert.deepEqual(offsetToLineCol('ab\ncd', 99), { line: 2, col: 2 });
  assert.equal(lineColToOffset('ab\ncd', 2, 1), 4);
  assert.equal(lineColToOffset('ab\ncd', 9, 9), 5);
  assert.equal(lineColToOffset('ab\ncd', 1, 9), 2);
});

test('size warning is above 500 KB of UTF-8', () => {
  assert.equal(isOversize('a'.repeat(SIZE_WARNING_BYTES)), false);
  assert.equal(isOversize('a'.repeat(SIZE_WARNING_BYTES + 1)), true);
  assert.equal(isOversize('\u00e9'.repeat(SIZE_WARNING_BYTES / 2 + 1)), true);
});

test('locked lines refuse edits and move with edits above them', () => {
  const text = 'one\nLOCK\ntwo';
  const locked = normalizeLocked([2], 3);
  const ok = (start, end, insert) => checkEdit(text, { start, end, insert }, locked).ok;
  assert.equal(ok(4, 4, 'x'), false, 'at its start');
  assert.equal(ok(6, 6, 'x'), false, 'inside');
  assert.equal(ok(8, 8, 'x'), false, 'at its end');
  assert.equal(ok(8, 8, '\n'), false);
  assert.equal(ok(0, text.length, 'x'), false, 'select all and type');
  assert.equal(ok(3, 4, ''), false, 'joining the line above');
  assert.equal(ok(8, 9, ''), false, 'joining the line below');
  assert.equal(ok(0, 4, 'x'), false, 'replacing up to it without a line break');
  assert.equal(ok(0, 4, 'x\n'), true);
  assert.equal(ok(9, 12, 'x'), true);
  assert.deepEqual(checkEdit(text, { start: 4, end: 4, insert: 'new\n' }, locked).locked, [3]);
  assert.deepEqual(checkEdit(text, { start: 0, end: 4, insert: '' }, locked).locked, [1]);
  assert.deepEqual(normalizeLocked([3, { from: 1, to: 2 }, 3, 'x', { from: 9, to: 12 }], 4), [1, 2, 3]);
});

test('locked blank lines in a row cannot be deleted or merged', () => {
  const text = 'INT. X - DAY\n\n\nBOB';
  assert.equal(checkEdit(text, { start: 13, end: 14, insert: '' }, [1, 2, 3, 4]).ok, false);
  assert.equal(checkChange(text, 'INT. X - DAY\n\nBOB', [1, 2, 3, 4], 13).ok, false);
  assert.equal(checkEdit('\n', { start: 0, end: 1, insert: '' }, [1, 2]).ok, false);
});

test('no accepted edit changes a locked line or gives two of them one number (every small case)', () => {
  const words = ['', 'a', 'bc'];
  let texts = words.map((w) => [w]);
  for (let n = 1; n < 4; n++) texts = texts.concat(texts.filter((x) => x.length === n).flatMap((x) => words.map((w) => [...x, w])));
  let accepted = 0;
  for (const lines of texts) {
    const text = lines.join('\n');
    for (let bits = 1; bits < 1 << lines.length; bits++) {
      const locked = lines.map((_, i) => i + 1).filter((l) => bits & (1 << (l - 1)));
      for (let start = 0; start <= text.length; start++) {
        for (let end = start; end <= text.length; end++) {
          for (const insert of ['', '\n', 'x', '\nx', 'x\n']) {
            const res = checkEdit(text, { start, end, insert }, locked);
            if (!res.ok) continue;
            accepted += 1;
            const after = (text.slice(0, start) + insert + text.slice(end)).split('\n');
            const kept = res.locked.every((l, i) => after[l - 1] === lines[locked[i] - 1] && (!i || l > res.locked[i - 1]));
            if (!kept) assert.fail(JSON.stringify({ text, locked, start, end, insert, got: res.locked }));
          }
        }
      }
    }
  }
  assert.ok(accepted > 1000);
});

test('lines can be added after a locked last line, and taken away again', () => {
  for (const [text, line] of [['free\nLOCKED', 2], ['free\n', 2], ['LOCKED', 1]]) {
    const end = text.length;
    for (const insert of ['\n', '\nmore', '\n\nmore']) {
      const res = checkEdit(text, { start: end, end, insert }, [line]);
      assert.deepEqual(res, { ok: true, locked: [line] }, JSON.stringify([text, insert]));
      assert.equal(checkEdit(text + insert, { start: end, end: end + insert.length, insert: '' }, [line]).ok, true, 'and back');
      assert.equal(checkChange(text + insert, text, [line]).ok, true, 'as an undo');
    }
    assert.equal(checkEdit(text, { start: end, end, insert: 'x\n' }, [line]).ok, text.endsWith('\n'));
    assert.equal(checkEdit(text, { start: end, end, insert: 'x' }, [line]).ok, false);
  }
  assert.equal(checkEdit('LOCK\nb', { start: 4, end: 6, insert: '' }, [1]).ok, true, 'removing the next line');
  assert.equal(checkEdit('LOCK\nbc', { start: 4, end: 6, insert: '' }, [1]).ok, false, 'joining the next line');
});

test('a change known only by its texts is not refused because repeated text hides where it happened', () => {
  const before = 'x\nABC';
  assert.deepEqual(checkChange(before, 'x\nAB\nABC', [2]), { ok: true, locked: [3] });
  assert.deepEqual(checkChange('ABC\nx', 'ABC\nABC\nx', [1]).ok, true);
  assert.equal(checkChange(before, 'x\nABxC', [2]).ok, false);
  assert.equal(checkChange(before, '', [2]).ok, false);
  assert.equal(checkChange(before, 'x\nABC', [2]).ok, true);
});

test('bold, italic and underline wrap, unwrap and combine', () => {
  assert.equal(on('a |big| dog', wrap('**')), 'a **|big|** dog');
  assert.equal(on('a **|big|** dog', wrap('**')), 'a |big| dog');
  assert.equal(on('a |**big**| dog', wrap('**')), 'a |big| dog');
  assert.equal(on('a **|big|** dog', wrap('*')), 'a ***|big|*** dog');
  assert.equal(on('a ***|big|*** dog', wrap('**')), 'a *|big|* dog');
  assert.equal(on('a ***|big|*** dog', wrap('*')), 'a **|big|** dog');
  assert.equal(on('a _|big|_ dog', wrap('**')), 'a _**|big|**_ dog');
  assert.equal(on('a **_|big|_** dog', wrap('_')), 'a **|big|** dog');
  assert.equal(on('a|  big  |dog', wrap('_')), 'a|  _big_  |dog');
  assert.equal(on('a|  _big_  |dog', wrap('_')), 'a|  big  |dog');
  assert.equal(on('|big *red* dog|', wrap('**')), '**|big *red* dog|**');
  assert.equal(on('|2 * 3|', wrap('*')), '*|2 * 3|*');
});

test('wrapping refuses to break a mark', () => {
  for (const [marked, marker] of [['|a **b| c** d', '**'], ['|a **b** c|', '**'], ['|x *y* z|', '*'], 
    ['|one [[two| three]]', '**'], ['[|[a note]|]', '*'], ['**big |dog|**', '*'], ['**|big| dog**', '*'], ['**a**|b|', '*'], ['|/* cut|', '*'], ['\\|star|', '*'], ['|a\\|', '_'], ['**|a| b', '**'], ['|.ROOF - NIGHT|', '*'], ['|INT. ROOF - NIGHT|', '**'], ['|CUT TO:|', '**']]) {
    assert.equal(on(marked, wrap(marker)), 'marker', `${marked} ${marker}`);
  }
});

test('wrapping never touches blank or space-only lines and works line by line', () => {
  assert.equal(on(`|one\n${TWO}\n\ntwo|`, wrap('**')), `**|one**\n${TWO}\n\n**two|**`);
  assert.equal(on(`**|one**\n${TWO}\n\n**two|**`, wrap('**')), `|one\n${TWO}\n\ntwo|`);
  assert.equal(on(`|${TWO}|`, wrap('**')), 'empty');
  assert.equal(on('a |   | b', wrap('*')), 'empty');
  assert.equal(on('a | b', wrap('*')), 'empty');
  assert.equal(on('|***|', wrap('*')), 'empty');
});

test('wrapping keeps the line type: forcing marks stay outside', () => {
  const cases = [['> |CUT TO:|', 'transition'], ['|> CUT TO:|', 'transition'], ['|> THE END <|', 'centered'], ['.ROOF - |NIGHT| #4#', 'scene_heading'],
    ['|~La la|', 'lyric'], ['INT. |ROOF| - NIGHT', 'scene_heading'], ['|# Act one|', 'section'], ['|= A plan|', 'synopsis'], ['|!BANG|', 'action']];
  for (const [marked, type] of cases) {
    const out = on(marked, wrap('*')).replaceAll('|', '');
    assert.equal(parseFountain(out).elements[0].type, type, out);
    assert.notEqual(out, marked.replaceAll('|', ''));
  }
  for (const marked of ['BOB\n|(beat)|\nHi.', 'BOB\n(|beat|)\nHi.', 'BOB\n  |(beat)|\nHi.']) {
    const out = on(marked, wrap('**')).replaceAll('|', '');
    assert.match(out, /\(\*\*beat\*\*\)/);
    assert.equal(parseFountain(out).elements[1].type, 'parenthetical', out);
    assert.match(on(on(marked, wrap('*')), wrap('*')), /\(\|?beat\|?\)/, 'and off again');
  }
  const title = on('|Title: X\nCredit: by\n   Me|\n\nAction.', wrap('**')).replaceAll('|', '');
  assert.equal(title, 'Title: **X**\nCredit: **by**\n   **Me**\n\nAction.');
  assert.deepEqual(parseFountain(title).titlePage.entries.map((e) => e.name), ['title', 'credit']);
  assert.equal(on('|Title|: X', wrap('*')), 'empty');
  assert.equal(on('Title: |X|', wrap('_')), 'Title: _|X|_');
  for (const first of ['FADE IN:', 'fade in:']) {
    const out = on(`|${first}|\n\nAction.`, wrap('*')).replaceAll('|', '');
    assert.equal(out, `*${first}*\n\nAction.`, 'an opening FADE IN: is not a title page');
    assert.equal(parseFountain(out).titlePage, null);
    assert.equal(on(`${first}\nHe says: |go|`, wrap('*')), `${first}\nHe says: *|go|*`);
  }
  assert.equal(on('Action.\n\n|He says: go|', wrap('*')), 'Action.\n\n*|He says: go|*', 'a colon later on is plain text');
  const dual = on('BOB\nHi.\n\n|@McKAY ^|\nHi.', wrap('**')).replaceAll('|', '');
  assert.match(dual, /@\*\*McKAY\*\* \^/);
  assert.deepEqual(parseFountain(dual).elements.filter((e) => e.type === 'character').map((e) => e.dual), ['left', 'right']);
});

test('note toggle works on the selected lines', () => {
  assert.equal(on('on|e\n  two  \n\n' + TWO + '\nthr|ee', toggleNote), `[[on|e]]\n  [[two]]  \n\n${TWO}\n[[thr|ee]]`);
  assert.equal(on(`[[on|e]]\n${TWO}\n[[tw|o]]`, toggleNote), `on|e\n${TWO}\ntw|o`);
  assert.equal(on('|one\n[[two]]|', toggleNote), '[[|one]]\n[[two]]|');
  assert.equal(on('a|b\n', toggleNote), '[[a|b]]\n');
  assert.equal(on('one\n|two\n|three', toggleNote), 'one\n[[|two]]\n|three', 'a selection ending at a line start leaves that line out');
  assert.equal(on('|', toggleNote), 'empty');
  assert.equal(on(`|${TWO}|`, toggleNote), 'empty');
  for (const marked of ['|see [1]|', '|a [[note]] here|', '|starts [[here|', '|[[a]] and [[b]]|']) {
    assert.equal(on(marked, toggleNote), 'marker', marked);
  }
});

test('a page break goes on its own line and replaces nothing', () => {
  const brk = (marked) => on(marked, (text, a, b) => insertPageBreak(text, b));
  assert.equal(brk('|'), '===\n|\n');
  assert.equal(brk('one|'), 'one\n\n===\n|\n');
  assert.equal(brk('o|ne\ntwo'), 'one\n\n===\n|\ntwo');
  assert.equal(brk('one\n\ntwo|\n\nthree'), 'one\n\ntwo\n\n===\n|\nthree');
  assert.equal(brk('one\n|\ntwo'), 'one\n\n===\n|\ntwo');
  for (const text of ['A.', 'A.\nB.', 'A.\n\nB.', `BOB\nHi.\n${TWO}`]) {
    for (let at = 0; at <= text.length; at++) {
      const r = insertPageBreak(text, at);
      assert.equal(r.edit.start, r.edit.end);
      const out = apply(text, r);
      assert.equal(parseFountain(out).elements.filter((e) => e.type === 'page_break').length, 1, JSON.stringify(out));
      assert.ok(r.selection[0] <= out.length);
    }
  }
});

test('Tab inserts spaces; over several lines it indents them without removing anything', () => {
  assert.equal(on('a|b', indent), 'a    |b');
  assert.equal(on('a|bc|d', indent), 'a    |d');
  assert.equal(on(`|one\n${TWO}\ntwo|`, indent), `    |one\n${TWO}\n    two|`);
});

test('shortcut keys, AltGr and composition', () => {
  const cmd = (e) => editorCommand({ ...e });
  assert.equal(cmd({ key: 'Enter', ctrlKey: true }), 'check');
  assert.equal(cmd({ key: 'Enter', ctrlKey: true, shiftKey: true }), 'pageBreak');
  assert.equal(cmd({ key: 's', ctrlKey: true }), 'save');
  assert.equal(cmd({ key: 'B', ctrlKey: true }), 'bold');
  assert.equal(cmd({ key: 'i', ctrlKey: true }), 'italic');
  assert.equal(cmd({ key: 'u', metaKey: true }), 'underline');
  assert.equal(cmd({ key: '/', ctrlKey: true, shiftKey: true }), 'note');
  assert.equal(cmd({ key: 'm', ctrlKey: true }), 'tabMode');
  assert.equal(cmd({ key: '\u0438', code: 'KeyB', ctrlKey: true }), 'bold', 'a Cyrillic layout');
  assert.equal(cmd({ key: ';', code: 'KeyS', ctrlKey: true }), null);
  assert.equal(cmd({ key: '/', ctrlKey: true, altKey: true }), null, 'AltGr is Ctrl+Alt');
  assert.equal(cmd({ key: 'b', ctrlKey: true, getModifierState: (k) => k === 'AltGraph' }), null);
  assert.equal(cmd({ key: 'b', ctrlKey: true, isComposing: true }), null);
  assert.equal(cmd({ key: 'Tab', keyCode: 229 }), null);
  assert.equal(cmd({ key: 'Tab', shiftKey: true }), null);
  assert.equal(cmd({ key: 'B', ctrlKey: true, shiftKey: true }), null);
});

test('a result for older text is dropped, and a run on Check grades the current text', async () => {
  const clock = fakeClock();
  let text = 'a';
  const published = [];
  const waiting = [];
  const deriver = createDeriver({
    getText: () => text, derive: (t) => new Promise((resolve) => waiting.push(() => resolve(`graded ${t}`))),
    publish: (result) => published.push(result), timers: clock, delay: 120,
  });
  deriver.touch();
  clock.advance(120);
  text = 'ab';
  deriver.touch(); // the first result is still on its way
  waiting.shift()();
  await tick();
  assert.deepEqual(published, []);
  assert.equal(deriver.pending, true);
  const checked = deriver.runNow(); // Check while the debounced run is pending
  assert.equal(checked.text, 'ab');
  assert.equal(deriver.pending, false);
  text = 'abc';
  deriver.touch();
  waiting.shift()();
  assert.equal(await checked.result, 'graded ab', 'Check still gets the text of the moment it was pressed');
  assert.deepEqual(published, [], 'but it is not shown over newer text');
  clock.advance(119);
  assert.equal(waiting.length, 0);
  clock.advance(1);
  waiting.shift()();
  await tick();
  assert.deepEqual(published, ['graded abc']);
  deriver.touch();
  deriver.destroy();
  clock.advance(500);
  assert.equal(waiting.length, 0);
  assert.equal(deriver.runNow(), null);
});

/* ---- The editor itself, in the fake DOM ---------------------------------------------------------- */

setStrings(JSON.parse(fs.readFileSync(new URL('../../src/fountscreen/assets/strings/en.json', import.meta.url), 'utf8')));

test('the editor shows only its model input, never moves focus for it, and ignores what arrives late', async (t) => {
  const dom = installFakeDom();
  t.after(() => dom.restore());
  const { createEditor } = await import('../../src/fountscreen/assets/js/editor/editor.js');
  const clock = fakeClock();
  const host = dom.document.createElement('div');
  dom.document.body.append(host);
  const late = [];
  const results = [];
  const editor = createEditor(host, {
    value: `Title: <i>x</i>\r\n\r\nBOB\r\nHi.\r\n${TWO}`, timers: clock, lockedLines: [1],
    analyze: (text) => new Promise((resolve) => late.push(() => resolve({ markers: [{ line: 3, severity: 'error', message: `<b>${text.length}</b>` }], titlePage: { from: 1, to: 1 } }))),
    onResult: (r, info) => results.push(info.generation),
  });
  const focused = dom.document.activeElement;
  late.shift()();
  await tick();
  const blocks = () => host.querySelectorAll('.ed-line');
  assert.equal(blocks().length, 5);
  assert.ok(blocks()[0].classList.contains('ed-line--title-first') && blocks()[0].classList.contains('ed-line--locked'));
  assert.ok(blocks()[2].classList.contains('ed-line--error'));
  assert.ok(blocks()[4].classList.contains('ed-line--spaces'));
  assert.equal(host.querySelectorAll('b, i').length, 0, 'text is never markup');
  assert.match(host.querySelector('.sr-only').textContent, /Title page: lines 1 to 1\. Locked lines: 1\. 1 problem\. Line 3, error:/);
  assert.equal(dom.document.activeElement, focused, 'a model never takes focus');
  assert.equal(editor.textarea.getAttribute('aria-invalid'), 'true');

  assert.equal(editor.setModel({ markers: [] }, { generation: editor.generation - 1 }), false);
  assert.ok(blocks()[2].classList.contains('ed-line--error'));

  editor.setValue('other'); // an analysis of the new text starts at once
  editor.setValue('newest');
  late.shift()(); // the answer about 'other' arrives after 'newest' is loaded
  await tick();
  assert.equal(results.length, 1);
  assert.equal(blocks().length, 1);
  assert.equal(host.querySelectorAll('.ed-line--error').length, 0);

  editor.setValue('again');
  editor.destroy();
  late.splice(0).forEach((fn) => fn());
  clock.advance(1000);
  assert.equal(results.length, 1);
  assert.equal(host.childNodes.length, 0);
});

test('a shortcut over more lines than the browser can insert quickly is refused whole', () => {
  const at = (n) => Array(n).fill('a').join('\n');
  for (const fn of [toggleNote, indent, wrap('**')]) {
    assert.equal(fn(at(101), 0, at(101).length).refused, 'long');
    assert.ok(fn(at(100), 0, at(100).length).edit);
  }
  assert.ok(insertPageBreak(at(500), 3).edit);
});
