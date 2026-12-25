// Format-layer lookalikes (checks/format.js) and the title page checks. Every detector has a true
// defect and a near miss, and legitimate scripts stay silent.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, listChecks, problems, runCheck, validateArgs } from '../../src/fountscreen/assets/js/checks/index.js';
import { LOOKALIKE_CODES } from '../../src/fountscreen/assets/js/checks/format.js';
import { TWO_SPACES, loadFixture } from './helpers/fixtures.js';
import { loadData } from './helpers/data.js';
import { t } from './helpers/strings.js';

const data = { craftWords: loadData('craft-words') };
const context = (text, options = {}) => createContext(text, { t, data, ...options });
const found = (text) => problems(context(text)).filter((p) => LOOKALIKE_CODES.includes(p.code))
  .map((p) => [p.code, p.line]);
const script = (...blocks) => `${blocks.join('\n\n')}\n`;
const all = (ctx) => problems(ctx).map((p) => [p.code, p.line]);

const ROOM = 'INT. SHED - DAY';

// [code, line of the defect, defect text, near misses]
const DETECTORS = [
  ['HEAD_NOT_RECOGNIZED', 1, script('INTERIOR. SHED - DAY', 'Dust.'),
    [script('Interior of the shed. Dust.'), script('Interior designers - a whole team - arrive.'), script('!INTERIOR. SHED - DAY'),
      script(ROOM, 'INTERNAL memo: read it.'), script(ROOM, 'INTERIORS MAGAZINE lies open.')]],
  ['HEAD_NOT_RECOGNIZED', 1, script('interior shed - night', 'Dust.'), [script('interior shed, much later.')]],
  ['HEAD_NOT_RECOGNIZED', 1, script('INT: SHED', 'Dust.'), [script(ROOM, 'INT - SHED'), script(ROOM, 'INTO: the night.')]],
  ['HEAD_NOT_RECOGNIZED', 3, script(ROOM, 'EXT, PIER'), [script(ROOM, 'EXTRA, read all about it.'), script(ROOM, 'Ext, he says.')]],
  ['HEAD_NOT_RECOGNIZED', 3, script(ROOM, 'BOAT HOUSE - NIGHT'),
    [script(ROOM, 'BOAT HOUSE - NIGHTMARE'), script(ROOM, 'Boat house - night'), script(ROOM, 'SUPER: PARIS - NIGHT'),
      script(ROOM, 'BOAT HOUSE - NIGHT\nof the long knives.'), script(ROOM, '.BOAT HOUSE - NIGHT'), script(ROOM, '- NIGHT'),
      script(ROOM, 'MONTAGE - LATER'), script(ROOM, 'END FLASHBACK - NIGHT'), script(ROOM, 'SERIES OF SHOTS - DAY')]],
  ['HEAD_NOT_RECOGNIZED', 4, script(ROOM, 'She leaves.\nEXT. PIER - NIGHT'), [script(ROOM, 'She leaves.', 'EXT. PIER - NIGHT')]],
  ['HEAD_NOT_RECOGNIZED', 1, 'INTERIOR. SHED - DAY\nDust.\n', ['INTERIOR DESIGNER\nLovely room.\n']],
  ['ACTION_AS_HEADING', 1, script('EST. 1962 is painted on the awning in flaking gold.'),
    [script('EST. 1962 DINER - DAY'), script('EST. HARBOUR TOWN - SUNRISE'), script('EST. PARIS - 1962'),
      script('.EST. 1962 is painted on the awning.')]],
  ['ACTION_AS_HEADING', 1, script('INT. the lamp swings and then it falls onto the floor.'),
    [script('INT. HOUSE OF THE WOMAN WHO SELLS FISH - DAY'), script('INT. ST. ANNE HOSPITAL - ROOM NO. 4'),
      script('INT. MR. AND MRS. DR. A. B. C. JONES JR.')]],
  ['CUE_LOWERCASE', 6, script(ROOM, 'MARA\nHello.', 'Mara\nGoodbye.'),
    [script(ROOM, 'MARA\nHello.', 'Mara\nwalks to the door.'), script(ROOM, 'MARA\nHello.', 'Mara waves.\nGoodbye.'),
      script(ROOM, 'MARA\nHello.', 'Mara'), script(ROOM, 'MARA\nHello.', '!Mara\nGoodbye.')]],
  ['CUE_LOWERCASE', 3, script(ROOM, 'Old Tom\n(quietly)\nNot yet.'),
    [script(ROOM, 'She waits\n(or so it seems)'), script(ROOM, 'Old Tom\nsits down.'), script(ROOM, '@Old Tom\n(quietly)\nNot yet.')]],
  ['CUE_LOWERCASE', 6, script(ROOM, 'COP 1\nHalt.', 'Cop 1\nStop there.'), [script(ROOM, 'COP 1\nHalt.', 'Cop 2\nStop there.')]],
  ['CUE_LOWERCASE', 3, script(ROOM, 'Cop 2\n(quietly)\nNot yet.'), []],
  ['CAPS_ACTION_AS_CUE', 3, script(ROOM, 'BANG.\nA door slams open.'),
    [script(ROOM, '!BANG.\nA door slams open.'), script(ROOM, 'BANG\nWho did that to my door?'), script(ROOM, 'BANG\nI did it.'),
      script(ROOM, 'BANG (V.O.)\nA door slams open.'), script(ROOM, 'BANG\n(low)\nThe door is open.'), script(ROOM, 'BOOM OPERATOR\nThe mic is in the shot.'),
      script(ROOM, 'MARA\nThe door is open.'), script('KNOCK (30s) waits.', 'KNOCK\nThe door is open.'),
      script(ROOM, 'KNOCK\nThe door is open.', 'KNOCK\nThe window is shut.'), script(ROOM, 'She hears it.\n\nA door goes BANG!\nThe glass breaks.')]],
  ['DIALOGUE_SPLIT', 6, script(ROOM, "PORTER\nFerry's at six,", 'so be early.'),
    [script(ROOM, "PORTER\nFerry's at six.", 'So be early.'), script(ROOM, 'PORTER\nSix.', 'iPhones buzz.'),
      script(ROOM, "PORTER\nFerry's at six,", '!so be early.'), script(ROOM, "PORTER\nFerry's at six,\n" + TWO_SPACES + '\nso be early.'),
      script(ROOM, 'Rain.', 'so it goes.')]],
  ['DIALOGUE_SPLIT', 6, script(ROOM, 'PORTER\nSix,', '...and not seven.'), [script(ROOM, 'PORTER\nSix.', '...Then silence.')]],
  ['TRANS_NOT_FORCED', 3, script(ROOM, 'FADE OUT.'),
    [script(ROOM, '> FADE OUT.'), script(ROOM, 'CUT TO:'), script(ROOM, 'THE LIGHTS FADE OUT.'), script(ROOM, 'Fade out.'),
      script(ROOM, '!FADE OUT.')]],
  ['TRANS_NOT_FORCED', 3, script(ROOM, 'INTERCUT WITH:'), [script(ROOM, '> INTERCUT WITH:'), script(ROOM, 'INTERCUT WITH THE PIER'), script(ROOM, 'INTERCUT'),
    script(ROOM, 'END INTERCUT'), script(ROOM, 'BACK TO SCENE')]],
  ['TRANS_NOT_FORCED', 3, script(ROOM, 'DISSOLVE'), [script(ROOM, 'DISSOLVE TO:'), script(ROOM, 'DISSOLVE\nSugar in water.')]],
  ['TRANS_NOT_FORCED', 4, script(ROOM, 'She goes.\nSLOW FADE OUT.'), [script(ROOM, 'She goes.\nSLOW FADE OUT TO GREY')]],
  // text directly below a capitals transition makes it a cue (the opening `FADE IN:` case)
  ['TRANS_NOT_FORCED', 1, 'FADE IN:\nRain on a roof.\n', ['> FADE IN:\n\nRain on a roof.\n', 'DISSOLVE\nSugar in water.\n']],
  ['PAREN_AS_ACTION', 3, script(ROOM, '(MARA rolls her eyes.)'),
    [script(ROOM, 'MARA\n(low)\nHello.'), script(ROOM, '(A) the door and (B) the window'), script(ROOM, '(unclosed'),
      script(ROOM, '!(beat)'), script(ROOM, 'Rain.\nMARA\n(low)\nHello.'), script(ROOM, 'Old Tom\n(quietly)\nNo.').replace('(quietly)', 'quietly')]],
];

for (const [i, [code, line, defect, misses]] of DETECTORS.entries()) {
  test(`${code} #${i}: the defect is found and the near misses are not`, () => {
    for (const form of [defect, defect.replace(/\n/g, '\r\n'), `\uFEFF${defect}`]) {
      // `INT: SHED` on the first line is read as a title page, so test it below a line of action
      const text = defect.startsWith('INT:') ? `Dust.\n\n${defect}` : form;
      const at = defect.startsWith('INT:') ? line + 2 : line;
      assert.ok(found(text).some(([c, l]) => c === code && l === at), JSON.stringify([text, found(text)]));
    }
    for (const miss of misses) {
      assert.deepEqual(found(miss).filter(([c]) => c === code), [], JSON.stringify(miss));
    }
  });
}

test('every lookalike is info, located, gates only where named, and has a message', () => {
  const ctx = context(script('INTERIOR. SHED - DAY', 'FADE OUT.'));
  const list = problems(ctx);
  assert.deepEqual(list.map((p) => [p.code, p.level, p.col]), [['HEAD_NOT_RECOGNIZED', 'info', 0], ['TRANS_NOT_FORCED', 'info', 0]]);
  assert.equal(runCheck(ctx, 'parse.clean').pass, true);
  const gated = runCheck(ctx, 'parse.codes', { absent: ['TRANS_NOT_FORCED'] });
  assert.equal(gated.pass, false);
  assert.equal(gated.issues[0].line, 3);
  assert.match(gated.message, /transition/);
  for (const code of LOOKALIKE_CODES) {
    assert.equal(runCheck(context(script(ROOM, 'Rain.')), 'parse.codes', { absent: [code] }).pass, true, code);
  }
  assert.equal(runCheck(ctx, 'heading.valid').pass, false);
});

test('a detector without its word list fails closed; the others still work', () => {
  const bare = createContext(script(ROOM, 'BANG.\nA door slams open.', '(beat)'), { t });
  for (const code of ['CAPS_ACTION_AS_CUE', 'TRANS_NOT_FORCED', 'HEAD_NOT_RECOGNIZED']) {
    const result = runCheck(bare, 'parse.codes', { absent: [code] });
    assert.equal(result.issues[0].messageKey, 'check.parse.codes.unavailable', code);
  }
  assert.equal(runCheck(bare, 'parse.codes', { present: ['PAREN_AS_ACTION'] }).pass, true);
});

test('the sound-word list is data and holds the required words', () => {
  for (const word of ['BANG', 'CRASH', 'BOOM', 'SMASH', 'SILENCE']) {
    assert.ok(data.craftWords.soundWords.includes(word), word);
    assert.deepEqual(found(script(ROOM, `${word}.\nThe whole room shakes.`)), [['CAPS_ACTION_AS_CUE', 3]], word);
  }
  const custom = { craftWords: { ...data.craftWords, soundWords: ['ploink'] } };
  const ctx = createContext(script(ROOM, 'PLOINK.\nThe whole room shakes.'), { data: custom });
  assert.deepEqual(all(ctx).filter(([c]) => c === 'CAPS_ACTION_AS_CUE'), [['CAPS_ACTION_AS_CUE', 3]]);
});

test('a cue ending in punctuation is not excused by an earlier mention or a second cue', () => {
  assert.deepEqual(found(script(ROOM, 'A door goes BANG!', 'BANG.\nA door slams open.')), [['CAPS_ACTION_AS_CUE', 5]]);
  assert.deepEqual(found(script(ROOM, 'BANG.\nA door slams open.', 'BANG.\nThe glass breaks apart.')),
    [['CAPS_ACTION_AS_CUE', 3], ['CAPS_ACTION_AS_CUE', 6]]);
});

test('BANG! inside an action block is neither a missing blank line nor a lookalike', () => {
  assert.deepEqual(all(context(script(ROOM, 'The door swings.\nBANG!\nDust falls.'))), []);
});

test('a legitimate script stays silent in every line ending', () => {
  for (const text of Object.values(loadFixture('format/legitimate'))) assert.deepEqual(found(text), []);
});

// Content plan follow-up C4, part 1. CHAT_STYLE_CUE (m9-l3, line 6) arrives with task 17.
test('the cp2 start emits exactly its six codes', () => {
  for (const text of Object.values(loadFixture('conformance/m2-cp-seeded-page'))) {
    assert.deepEqual(all(context(text)), [
      ['HEAD_NOT_RECOGNIZED', 1], ['CUE_NO_BLANK_BEFORE', 4], ['PAREN_UNCLOSED', 5],
      ['CUE_BLANK_AFTER', 10], ['CAPS_ACTION_AS_CUE', 14], ['TRANS_NOT_FORCED', 17],
    ]);
  }
});

test('the m9-l3 s2 start emits exactly its three codes of this stage', () => {
  for (const text of Object.values(loadFixture('conformance/m9-l3-ai-sample'))) {
    assert.deepEqual(all(context(text)), [['HEAD_NOT_RECOGNIZED', 1], ['CUE_NO_BLANK_BEFORE', 4], ['PAREN_AS_ACTION', 7]]);
  }
});

test('long runs of punctuation and many cues stay linear', () => {
  const long = [`${'.'.repeat(200000)}X`, `FADE OUT${':'.repeat(200000)}X`, `INTERIOR${' '.repeat(200000)}x`,
    `(${'('.repeat(200000)}`, `${'A-'.repeat(100000)} NIGHT`, `Name ${'()'.repeat(100000)}`].join('\n\n');
  const cues = Array.from({ length: 5000 }, (_, i) => `N${i}\nHello.`).join('\n\n');
  const started = performance.now();
  found(`${long}\nmore\n\n${cues}\n`);
  assert.ok(performance.now() - started < 4000);
});

test('a lowercase cue after a speech is not also a split speech', () => {
  assert.deepEqual(found(script(ROOM, 'MARA\nHello.', 'mara\nGoodbye.')), [['CUE_LOWERCASE', 6]]);
});

// ---- title page ----

const PAGE = 'Title:\n    _THE LAST FERRY_\nCredit: Written by\nAuthor: Pat Quill\nDraft date: 2026-03-04\n\nINT. OFFICE - DAY\n';
const check = (text, name, args = {}) => runCheck(context(text), name, args);
const keys = (r) => r.issues.map((i) => i.messageKey);

test('titlepage.has: keys in any case, each with a value', () => {
  assert.equal(check(PAGE, 'titlepage.has', { keys: ['title', 'AUTHOR', 'Draft date'] }).pass, true);
  const missing = check(PAGE, 'titlepage.has', { keys: ['Title', 'Contact'] });
  assert.deepEqual(keys(missing), ['check.titlepage.has.missing']);
  assert.match(missing.message, /Contact/);
  const empty = check('Title:\nAuthor: Pat\n\nRain.\n', 'titlepage.has', { keys: ['Title'] });
  assert.deepEqual([keys(empty), empty.issues[0].line], [['check.titlepage.has.empty'], 1]);
});

test('titlepage: Author and Authors are one key', () => {
  for (const [written, asked] of [['Authors', 'Author'], ['Author', 'Authors']]) {
    const text = `Title: X\n${written}: Ann Lee and Bo Ray\n\nRain.\n`;
    assert.equal(check(text, 'titlepage.has', { keys: ['Title', asked] }).pass, true, asked);
    assert.equal(check(text, 'titlepage.value', { key: asked, matches: 'Ann Lee' }).pass, true, asked);
    assert.equal(check(text, 'titlepage.value', { key: asked, matches: 'Cy' }).pass, false, asked);
  }
  assert.equal(check('Title: X\nAuthor:\nAuthors: Ann\n\nRain.\n', 'titlepage.has', { keys: ['Author'] }).pass, true);
});

test('titlepage.first', () => {
  assert.equal(check(PAGE, 'titlepage.first').pass, true);
  assert.deepEqual(keys(check(`\n\n${PAGE}`, 'titlepage.first')), ['check.titlepage.first.late']);
  assert.deepEqual(keys(check('INT. OFFICE - DAY\n\nTitle: Late\n', 'titlepage.first')), ['check.titlepage.first.none']);
});

test('titlepage.value', () => {
  assert.equal(check(PAGE, 'titlepage.value', { key: 'Title', matches: '^the last ferry$' }).pass, true);
  const wrong = check(PAGE, 'titlepage.value', { key: 'Draft date', matches: '^2027' });
  assert.deepEqual([keys(wrong), wrong.issues[0].line], [['check.titlepage.value.wrong'], 5]);
  assert.equal(check(PAGE, 'titlepage.value', { key: 'Title', matches: 'ferry', caseSensitive: true }).pass, false);
  assert.equal(check(PAGE, 'titlepage.value', { key: 'Contact', matches: '.' }).pass, false);
  for (const matches of ['(', '(a+)+']) {
    assert.equal(validateArgs('titlepage.value', { key: 'Title', matches })[0].arg, 'matches');
  }
});

test('titlepage.blankAfter', () => {
  assert.equal(check(PAGE, 'titlepage.blankAfter').pass, true);
  assert.equal(check('Title: X\n', 'titlepage.blankAfter').pass, true);
  assert.equal(check('Title: X\n[[a note]]\n\nRain.\n', 'titlepage.blankAfter').pass, true);
  for (const bad of ['Title: X\nRain.\n', `Title: X\n${TWO_SPACES}\nRain.\n`, 'Title: X\n[[a note]]\nRain.\n']) {
    const result = check(bad, 'titlepage.blankAfter');
    assert.deepEqual(keys(result), ['check.titlepage.blankAfter.missing'], JSON.stringify(bad));
  }
});

test('title page checks never pass vacuously', () => {
  for (const c of listChecks().filter((x) => x.name.startsWith('titlepage.'))) {
    for (const text of ['', '[[Title: X]]\n', 'INT. OFFICE - DAY\n']) {
      assert.equal(runCheck(context(text), c.name, c.example).pass, false, `${c.name} ${JSON.stringify(text)}`);
    }
  }
});

test('the title page defects are graded through parse.codes', () => {
  const cases = [
    ['TITLE_KEY_NO_COLON', 'Title: X\nDraft date 2026-03-04\n\nRain.\n'],
    ['TITLE_VALUE_NOT_INDENTED', 'Title: X\nContact:\nQuill Films\n\nRain.\n'],
    ['TITLE_PAGE_SUSPECT', 'Note: check the timetable\n\nINT. OFFICE - DAY\n'],
  ];
  for (const [code, bad] of cases) {
    assert.equal(check(bad, 'parse.codes', { absent: [code] }).pass, false, code);
    assert.equal(check(PAGE, 'parse.codes', { absent: [code] }).pass, true, code);
  }
});
