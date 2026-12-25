import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VOCABULARY, createContext, createRegistry, listChecks, problems, runCheck, validateArgs, assertCheck,
  registry } from '../../src/fountscreen/assets/js/checks/index.js';
import { parseFamily } from '../../src/fountscreen/assets/js/checks/parse-checks.js';
import { FORMAT_CODES } from '../../src/fountscreen/assets/js/checks/util.js';
import { locate } from '../../src/fountscreen/assets/js/checks/text.js';
import { t } from './helpers/strings.js';
import { rng, randomText, mutate } from './helpers/fuzz.js';
import { TWO_SPACES, twins } from './helpers/fixtures.js';
import { loadData } from './helpers/data.js';

const run = (text, name, args = {}, options = {}) => runCheck(createContext(text, { t, ...options }), name, args);
const keys = (result) => result.issues.map((i) => i.messageKey);
const script = (...blocks) => `${blocks.join('\n\n')}\n`;

const ROOM = 'INT. BOAT SHED - DAY';
const PIER = 'EXT. PIER - NIGHT';
const TALK = script(ROOM, 'MARA sorts rope.', 'MARA\nHand me the knife.', 'DEV\nWhich one?');
const BROKEN = script(ROOM, 'MARA sorts rope.\nMARA\nHand me the knife.');

// One passing and one failing text per check.
const CASES = [
  ['parse.clean', {}, TALK, BROKEN],
  ['parse.noNewProblems', {}, TALK, BROKEN, TALK],
  ['parse.codes', { absent: ['CUE_NO_BLANK_BEFORE'] }, TALK, BROKEN],
  ['parse.codes', { present: ['CUE_NO_BLANK_BEFORE'] }, BROKEN, TALK],
  ['parse.problemCount', { max: 0 }, TALK, BROKEN],
  ['source.changed', {}, BROKEN, TALK, TALK],
  ['source.differs', { from: TALK }, BROKEN, TALK],
  ['element.type', { at: { text: 'knife' }, is: 'dialogue' }, TALK, BROKEN],
  ['element.count', { type: 'character', min: 2, max: 2 }, TALK, BROKEN],
  ['element.sequence', { types: ['scene_heading', 'character', 'dialogue'] }, TALK, script(ROOM, 'Rain.')],
  ['element.between', { type: 'transition', after: 'scene_heading', before: 'scene_heading' },
    script(ROOM, 'Rain.', 'CUT TO:', PIER, 'Wind.'), script(ROOM, 'Rain.', PIER, 'Wind.', 'CUT TO:')],
  ['element.between', { type: 'page_break', after: { text: 'ONE' }, before: { text: 'TWO' } },
    script('> ONE <', '===', '> TWO <'), script('===', '> ONE <', '> TWO <')],
  ['element.afterLine', { at: { text: 'INTERCUT' }, type: 'scene_heading' },
    script(ROOM, '> INTERCUT WITH:', PIER, 'Wind.'), script(ROOM, PIER, '> INTERCUT WITH:', 'Wind.')],
  ['element.last', { type: 'action' }, script(ROOM, 'Rain.'), TALK],
  ['heading.valid', {}, TALK, script(ROOM, 'Rain.', 'EXT. PIER - NIGHT\nWind.')],
  ['heading.count', { min: 2 }, script(ROOM, 'Rain.', PIER), TALK],
  ['heading.startsWith', { at: { text: 'PIER' }, prefix: 'ext' }, script(ROOM, PIER), script(ROOM, 'INT. PIER - NIGHT')],
  ['heading.contains', { at: { text: 'PIER' }, text: 'NIGHT' }, script(ROOM, PIER), script(ROOM, 'EXT. PIER - DAY')],
  ['heading.locations', { min: 2 }, script(ROOM, PIER), script(ROOM, 'INT. BOAT SHED - NIGHT')],
  ['heading.times', { min: 2 }, script(ROOM, PIER), script(ROOM, 'EXT. PIER - DAY')],
  ['heading.hasIntAndExt', {}, script(ROOM, PIER), script(ROOM, 'INT. LOFT - NIGHT')],
  ['heading.hasDayAndNight', {}, script(ROOM, PIER), script(ROOM, 'EXT. PIER - DAY')],
  ['heading.number', { at: { text: 'SHED' }, is: '1A' }, script(`${ROOM} #1A#`), script(`${ROOM} #2#`)],
  ['emphasis.span', { text: 'locked', italic: true }, script(ROOM, 'The door is *locked*.'), script(ROOM, 'The door is **locked**.')],
  ['text.contains', { text: '...and then' }, script(ROOM, 'She waits ...and then -- goes.'), script(ROOM, 'She waits [[...and then]].')],
  ['text.containsAny', { tokens: ['letter', 'envelope'] }, script(ROOM, 'An Envelope falls.'), script(ROOM, 'A card falls. /* letter */')],
  ['text.matches', { regex: '^DEV\\b' }, TALK, script(ROOM, 'MARA meets Dev.')],
  ['text.notContains', { phrases: ['felt', 'was closing'] }, script(ROOM, 'A feltmaker washes.'), script(ROOM, 'The shop was closing.')],
  ['text.preserved', { text: '    HOLD THE ROPE' }, script(ROOM, '    HOLD THE ROPE'), script(ROOM, 'HOLD THE ROPE')],
  ['centered.has', { text: 'the end' }, script(ROOM, '> THE END <'), script(ROOM, 'THE END')],
  ['indent.kept', { at: { text: 'Gone' }, min: 3 }, script(ROOM, '   Gone fishing.\n   Back soon.'), script(ROOM, ' Gone fishing.')],
  ['cue.extension', { at: { text: 'mara' }, has: 'V.O.' }, script(ROOM, 'MARA (V. O., low)\nTide.'), script(ROOM, 'MARA (O.S.)\nTide.')],
  ['dialogue.lines', { min: 2 }, TALK, script(ROOM, 'MARA\nOne.')],
  ['dialogue.lines', { min: 2, perSpeaker: true }, script(ROOM, 'MARA\nOne.\nTwo.'), TALK],
  ['dual.pairs', { min: 1, max: 1 }, script(ROOM, 'MARA\nNow!', 'DEV ^\nWait!'), TALK],
  ['lyric.has', {}, script(ROOM, '~Row the little boat'), TALK],
  ['parenthetical.count', { max: 1 }, script(ROOM, 'MARA\n(low)\nTide.'), script(ROOM, 'MARA\n(low)\nTide.\n(beat)\nAgain.')],
];

const ABOVE = 'A kettle hums.\n\n';

for (const [i, [name, args, good, bad, original]] of CASES.entries()) {
  test(`${name} #${i}: passes, fails, and is unmoved by a line above, CRLF and BOM`, () => {
    for (const [prefix, form] of [['', 'lf'], [ABOVE, 'lf'], ['', 'crlf'], ['', 'bom']]) {
      const options = original === undefined ? {} : { original: twins(prefix + original)[form] };
      const used = args.from === undefined ? args : { from: prefix + args.from };
      const passing = run(twins(prefix + good)[form], name, used, options);
      assert.deepEqual(passing.issues, [], `${form} ${JSON.stringify(prefix)}`);
      assert.equal(passing.pass, true);
      const failing = run(twins(prefix + bad)[form], name, used, options);
      assert.equal(failing.pass, false, `${form} ${JSON.stringify(prefix)}`);
      assert.ok(failing.issues.length);
      for (const issue of failing.issues) {
        assert.doesNotMatch(issue.messageKey, /badArgs|crashed|requires/);
        assert.ok(Number.isInteger(issue.line) && issue.severity === 'error' && issue.code);
        assert.equal(t(issue.messageKey, issue.params).includes('{'), false, t(issue.messageKey, issue.params));
      }
      assert.equal(failing.message, t(failing.issues[0].messageKey, failing.issues[0].params));
    }
  });
}

test('every implemented check has a pass and fail case, except the page part of dual.shown', () => {
  const covered = new Set(CASES.map(([name]) => name));
  // titlepage.* cannot take a line above; checks-format.test.js covers it
  assert.deepEqual(listChecks().map((c) => c.name).filter((n) => !covered.has(n) && !n.startsWith('titlepage.')), ['dual.shown']);
});

test('the registry holds exactly these names, all from the vocabulary of app plan 5.4', () => {
  const families = ['parse', 'element', 'heading', 'emphasis', 'text', 'centered', 'indent', 'cue', 'dialogue',
    'dual', 'lyric', 'parenthetical', 'source', 'titlepage'];
  const expected = VOCABULARY.filter((n) => families.includes(n.split('.')[0])).sort();
  assert.deepEqual(listChecks().map((c) => c.name), expected);
  assert.equal(expected.length, 39);
});

test('the vocabulary is the table of app plan 5.4', () => {
  const plan = fs.readFileSync(new URL('../../docs/plan/02-application-plan.md', import.meta.url), 'utf8').replace(/\r/g, '');
  const table = plan.slice(plan.indexOf('**Check vocabulary (closed'), plan.indexOf('Coverage was cross-checked'));
  const named = [...table.matchAll(/`([a-z]+\.[A-Za-z]+)[ `]/g)].map((m) => m[1]).filter((n) => n !== 'spec.js');
  assert.deepEqual([...new Set(named)].sort(), [...VOCABULARY].sort());
  const codes = [...plan.slice(plan.indexOf('| Code | Source |'), plan.indexOf('Internal codes without'))
    .matchAll(/^\| (`.*?) \|/gm)].flatMap((m) => [...m[1].matchAll(/`([A-Z_]+)`/g)].map((c) => c[1]));
  assert.deepEqual(codes.sort(), [...FORMAT_CODES].sort());
});

test('unknown names and bad arguments fail at validation time and never pass', () => {
  const bad = [
    ['no.such', {}], ['constructor', {}], ['__proto__', {}], ['element.typ', {}],
    ['element.type', {}], ['element.type', { at: { text: 'x' }, is: 'slugline' }],
    ['element.type', { at: 'x', is: 'action' }], ['element.type', { at: { text: '  ' }, is: 'action' }],
    ['element.type', { at: { text: 'x', nth: 0 }, is: 'action' }], ['element.type', { at: { line: 1, text: 'x' }, is: 'action' }],
    ['element.type', { at: { txt: 'x' }, is: 'action' }],
    ['element.count', { type: 'action' }], ['element.count', { type: 'action', min: 2, max: 1 }],
    ['element.between', { type: 'action', after: 'nothing', before: 'action' }],
    ['heading.count', { min: '1' }], ['dual.pairs', { min: -1 }], ['dual.pairs', {}],
    ['parse.codes', {}], ['parse.codes', { absent: ['CUE_NO_BLNAK'] }], ['parse.codes', { absent: [] }],
    ['parse.codes', { absent: ['DUAL_NO_PREV'], present: ['DUAL_NO_PREV'] }],
    ['parse.clean', { levels: ['fatal'] }], ['parse.clean', { scene: 0 }], ['heading.count', { min: 1, scene: 1 }],
    ['text.contains', { text: '' }], ['text.containsAny', { tokens: [''] }], ['text.matches', { regex: '(' }],
    ['emphasis.span', { text: 'x' }], ['emphasis.span', { text: 'x', italic: false }], ['cue.extension', { at: { text: 'a' }, has: '()' }],
    ['source.changed', JSON.parse('{"__proto__": 1}')], ['lyric.has', { toString: 1 }], ['lyric.has', null],
  ];
  for (const [name, args] of bad) {
    assert.ok(validateArgs(name, args).length, `${name} ${JSON.stringify(args)}`);
    assert.throws(() => assertCheck(name, args), /^Error: check /);
    const result = run(TALK, name, args);
    assert.equal(result.pass, false, name);
    assert.match(result.issues[0].messageKey, /^check\.(unknown|badArgs)$/);
    assert.doesNotMatch(result.message, /\{(name|arg|problem|line)\}|^check\./);
  }
});

test('registration rejects a bad definition', () => {
  const good = { name: 'note.has', args: {}, example: {}, requires: 'text', run: () => [], messages: [] };
  const make = (change) => () => createRegistry().register({ ...good, ...change });
  assert.doesNotThrow(make({}));
  assert.throws(make({ name: 'note.hasnt' }), /vocabulary/);
  assert.throws(make({ requires: undefined }), /requires/);
  assert.throws(make({ requires: 'constructor' }), /requires/);
  assert.throws(make({ messages: undefined }), /message/);
  assert.throws(make({ run: undefined }), /run/);
  assert.throws(make({ args: { a: { type: 'float' } } }), /unknown type/);
  assert.throws(make({ args: { a: { type: 'int', required: true } } }), /example/);
  assert.throws(make({ args: { scene: { type: 'int' } }, scoped: true }), /reserved/);
  const twice = createRegistry();
  twice.register(good);
  assert.throws(() => twice.register(good), /twice/);
});

test('a new family plugs in: its checks, requirement and problem codes', () => {
  const own = createRegistry();
  own.registerFamily(parseFamily);
  const args = { absent: ['HEAD_NOT_RECOGNIZED'] };
  // nothing detects the code yet, so `absent` must not pass
  const before = own.runCheck(createContext(TALK), 'parse.codes', args);
  assert.deepEqual(keys(before), ['check.parse.codes.unavailable']);
  own.registerFamily({
    name: 'format',
    problems: { codes: ['HEAD_NOT_RECOGNIZED'], find: (ctx) => (ctx.text.startsWith('INTERIOR')
      ? [{ level: 'info', code: 'HEAD_NOT_RECOGNIZED', line: 1 }, { level: 'info', code: 'DUAL_TOO_TALL', line: 1 },
        { level: 'info', code: 'HEAD_NOT_RECOGNIZED', line: 1 }] : []) },
    requirements: { project: { test: ({ ctx }) => !!ctx.project?.files.length, message: 'check.requires.project' } },
    checks: [{ name: 'project.fileCount', args: {}, example: {}, requires: 'project', messages: [], run: () => [] }],
  });
  assert.equal(own.runCheck(createContext(TALK), 'parse.codes', args).pass, true);
  const found = own.runCheck(createContext('INTERIOR. SHED\n'), 'parse.codes', args);
  assert.deepEqual(found.issues.map((i) => i.code), ['HEAD_NOT_RECOGNIZED']);
  assert.equal(own.runCheck(createContext('INTERIOR. SHED\n'), 'parse.clean').pass, true, 'info by default');
  assert.equal(own.runCheck(createContext(''), 'project.fileCount').pass, false);
  assert.equal(own.runCheck(createContext('', { project: { files: [{}] } }), 'project.fileCount').pass, true);
  assert.ok(own.messageKeys().includes('check.requires.project'));
});

test('a check with a defect fails; it never passes or throws', () => {
  const own = createRegistry();
  own.register({ name: 'note.has', args: {}, example: {}, requires: 'text', messages: [], run: () => { throw new Error('boom'); } });
  own.register({ name: 'boneyard.has', args: {}, example: {}, requires: 'text', messages: [],
    coaching: true, run: () => [{ messageKey: 'check.undeclared' }] });
  for (const name of ['note.has', 'boneyard.has']) {
    const result = own.runCheck(createContext('x'), name);
    assert.equal(result.pass, false);
    assert.deepEqual(keys(result), ['check.crashed']);
  }
  assert.equal(own.runCheck(createContext('x'), 'boneyard.has').coaching, true);
  assert.equal(own.runCheck(null, 'note.has').pass, false);
});

test('no vacuous passes: every check fails on empty, hidden-only and oversize text', () => {
  const texts = ['', ' \n\n\t\n', '[[MARA knife NIGHT]]\n', '/*\nINT. SHED - DAY\n\nMARA\nHi.\n*/\n',
    '[[note]]\n\n/* cut */\n', 'x'.repeat(2 * 1024 * 1024 + 1)];
  for (const c of listChecks()) {
    assert.deepEqual(validateArgs(c.name, c.example), [], c.name);
    for (const text of texts) {
      const result = run(text, c.name, c.example, { original: TALK, pages: {}, data: { craftWords: {} } });
      assert.equal(result.pass, false, `${c.name} on ${JSON.stringify(text.slice(0, 20))}`);
      assert.match(result.issues[0].messageKey, /^check\.(requires\.|tooLarge)/, c.name);
    }
  }
});

test('text checks need something printed', () => {
  const hidden = script('# Act one', '= She felt cold.');
  assert.deepEqual(keys(run(hidden, 'text.notContains', { phrases: ['felt'] })), ['check.requires.printed']);
});

test('a check that needs the start text or the page fails without it', () => {
  for (const name of ['parse.noNewProblems', 'source.changed']) {
    assert.deepEqual(keys(run(TALK, name)), ['check.originalMissing']);
  }
  const dual = script(ROOM, 'MARA\nNow!', 'DEV ^\nWait!');
  assert.deepEqual(keys(run(dual, 'dual.shown')), ['check.pagesMissing']);
  assert.deepEqual(keys(run(dual, 'dual.shown', {}, { pages: { pages: [] } })), ['check.dual.shown.unavailable']);
  assert.deepEqual(keys(run(TALK, 'dual.shown', {}, { pages: { pages: [] } })), ['check.dual.shown.none']);
});

test('the scene argument limits a check to one scene', () => {
  const two = script(ROOM, 'MARA\nOne.', PIER, 'DEV sits.', '# Later');
  assert.equal(run(two, 'element.count', { type: 'character', min: 1, scene: 1 }).pass, true);
  assert.equal(run(two, 'element.count', { type: 'character', min: 1, scene: 2 }).pass, false);
  assert.deepEqual(keys(run(two, 'dialogue.lines', { min: 1, scene: 2 })), ['check.requires.cues']);
  assert.deepEqual(keys(run(two, 'parse.clean', { scene: 3 })), ['check.sceneMissing']);
  assert.equal(run(two, 'heading.contains', { text: 'NIGHT', scene: 2 }).pass, true);
  const broken = script(ROOM, 'Rain.', PIER, 'DEV sits.\nDEV\nNo.');
  assert.equal(run(broken, 'parse.clean', { scene: 1 }).pass, true);
  assert.equal(run(broken, 'parse.clean', { scene: 2 }).pass, false);
});

test('parser and model problems are one ordered list without internal info codes', () => {
  const text = script('Title: X\nMood: low', `${ROOM} #1#`, 'Mara waits.', 'MARA\nHi.', `${PIER} #1#\nWind.`);
  const list = problems(createContext(text));
  assert.deepEqual(list.map((p) => [p.line, p.code]), [[1, 'TITLE_PAGE_SUSPECT'], [6, 'CUE_NOT_INTRODUCED'],
    [11, 'HEAD_NO_BLANK_AFTER']]);
  const result = run(text, 'parse.codes', { present: ['CUE_NOT_INTRODUCED', 'HEAD_NO_BLANK_AFTER'] });
  assert.equal(result.pass, true);
  const clean = run(text, 'parse.clean');
  assert.deepEqual(clean.issues.map((i) => i.code), list.map((p) => p.code));
  assert.match(t(clean.issues[1].messageKey, clean.issues[1].params), /Line 6: "MARA"/);
  assert.equal(run(text, 'parse.clean', { levels: ['error'] }).pass, true);
  assert.equal(run(text, 'parse.problemCount', { max: 3 }).pass, true);
});

test('noNewProblems tells an old problem from a new one', () => {
  const original = BROKEN;
  const none = (text) => run(text, 'parse.noNewProblems', {}, { original });
  assert.equal(none(original).pass, true, 'old problems are not new');
  assert.equal(none(`A kettle hums.\n\n${original}`).pass, true, 'moved');
  assert.equal(none(original.replace('\nMARA\nHand', '\nMARA (V.O.)\nHand')).pass, true, 'edited line, same problem');
  const second = `${original}\nDEV nods.\nDEV\nNo.\n`;
  assert.deepEqual(none(second).issues.map((i) => i.line), [8]);
  // one fixed, another of the same code made elsewhere
  const swapped = script(ROOM, 'MARA sorts rope.', 'MARA\nHand me the knife.', 'DEV nods.\nDEV\nNo.');
  assert.deepEqual(none(swapped).issues.map((i) => i.line), [9]);
});

test('locators: repeats, nth, notes, metacharacters, case and line', () => {
  const text = script(ROOM, '[[the knife is blunt]]', 'The KNIFE (a.*b) glints.', 'MARA\nThe knife.\nDon’t.');
  const at = (locator, is) => run(text, 'element.type', { at: locator, is });
  assert.equal(at({ text: 'knife' }, 'action').pass, true, 'the note is skipped');
  assert.equal(at({ text: 'knife', nth: 2 }, 'dialogue').pass, true);
  assert.equal(at({ text: '(A.*B)' }, 'action').pass, true);
  assert.equal(at({ text: "don't" }, 'dialogue').pass, true);
  assert.equal(at({ text: 'blunt' }, 'note').pass, true, 'a note is found when nothing else matches');
  assert.equal(at({ line: 5 }, 'action').pass, true);
  const none = at({ text: 'knife', nth: 3 }, 'action');
  assert.deepEqual(keys(none), ['check.locator.missing']);
  assert.match(none.message, /number 3 of "knife".*is 2\./);
  assert.equal(at({ text: '.*' }, 'action').pass, true);
  assert.equal(at({ text: 'spoon' }, 'action').pass, false);
  assert.equal(at({ line: 99 }, 'action').pass, false);
  const { script: model } = createContext('INT. SHED - DAY\n\nOne.\nTwo\r\nthree.\n');
  assert.equal(locate(model.elements, { text: 'two\r\nthree' }).line, 4);
});

test('noNewProblems: a fixed defect does not pay for a new one of the same code', () => {
  const news = (original, text) => run(text, 'parse.noNewProblems', {}, { original }).issues.map((i) => [i.code, i.line]);
  const parens = script(ROOM, 'Mara waits.', 'MARA\n(quietly\nTwelve minutes.', 'DEV\n(shrugging)\nSo?');
  assert.deepEqual(news(parens, parens.replace('(quietly', '(quietly)').replace('(shrugging)', '(shrugging')),
    [['PAREN_UNCLOSED', 10]]);
  const emph = script(ROOM, 'MARA whispers, *please', 'z.');
  assert.deepEqual(news(emph, script(ROOM, 'MARA whispers, please', 'z.', 'TEO says, *wait')), [['EMPH_UNCLOSED', 7]]);
  assert.deepEqual(news(emph, script(ROOM, 'z.', 'TEO says, *wait')), [['EMPH_UNCLOSED', 5]], 'deleted, then added elsewhere');
});

test('noNewProblems: an old defect that moved or was edited is not new', () => {
  const emph = 'MARA whispers, *please';
  const cue = 'DEV nods.\nDEV\nNo.';
  const original = script(ROOM, emph, 'Rain falls.', cue, 'The end.');
  const count = (text) => run(text, 'parse.noNewProblems', {}, { original }).issues.length;
  assert.equal(count(script(ROOM, 'Rain falls.', cue, emph, 'The end.')), 0, 'swapped');
  assert.equal(count(script(ROOM, cue, emph, 'Rain falls.', 'The end.')), 0, 'swapped the other way');
  assert.equal(count(script('A.', 'B.', ROOM, 'C.', emph, 'Rain falls.', cue, 'The end.')), 0, 'lines above');
  assert.equal(count(original.replace(emph, `${emph} do not`)), 0, 'edited, still defective');
  assert.equal(count(original.replace('DEV\nNo.', 'DEV\nNever.')), 0, 'edited below the defect');
  assert.equal(count(original.replace(/\n/g, '\r\n')), 0, 'CRLF');
  assert.equal(count(script(ROOM, emph, 'Rain falls.', emph, cue, 'The end.')), 1, 'duplicated line');
  assert.equal(count(`${original}\n${cue}\n`), 1, 'duplicated block');
});

test('noNewProblems stays quick on large rewritten texts, and strict when the diff gives up', () => {
  const many = (word) => Array.from({ length: 20000 }, (_, i) => `${word} ${i % 7} *x`).join('\n\n');
  const start = performance.now();
  assert.equal(run(many('new'), 'parse.noNewProblems', {}, { original: many('old') }).pass, false);
  const repeated = 'a *x\n\n'.repeat(50000);
  assert.equal(run(`b.\n\n${repeated}c.`, 'parse.noNewProblems', {}, { original: `c.\n\n${repeated}b.` }).pass, true);
  assert.ok(performance.now() - start < 10000);
});

test('element.count can count lines, as the lessons need (m2-l3, m3-l3, m5-l4)', () => {
  const lines = { type: 'action', unit: 'lines', min: 3 };
  // m2-l3 s2: one long line into three one-line beats
  const long = script(ROOM, 'Mara ties the boat, checks the sky and leaves.');
  const beats = script(ROOM, 'Mara ties the boat.\nShe checks the sky.\nShe leaves.');
  assert.equal(run(beats, 'element.count', lines).pass, true);
  assert.equal(run(beats, 'element.count', { type: 'action', min: 3 }).pass, false, 'one element');
  for (const two of [long, script(ROOM, 'Mara ties the boat.\nShe leaves.'),
    script(ROOM, 'Mara ties the boat.\nShe leaves.\n[[a third]]\n/* fourth */')]) {
    assert.equal(run(two, 'element.count', lines).pass, false, two);
  }
  // m3-l3 s2: a three-line reveal, in one block or with blank lines
  const reveal = script(ROOM, 'The lid lifts.', 'Inside, a key.', 'Her key.');
  assert.equal(run(reveal, 'element.count', lines).pass, true);
  assert.equal(run(script(ROOM, 'The lid lifts.\nInside, her key.'), 'element.count', lines).pass, false);
  // m5-l4 s1: a montage with three dashed lines
  const dashes = { ...lines, startsWith: '-' };
  const montage = script('.MONTAGE - MARA TRAINS', '- MARA (30s) laces worn shoes.\n- She runs.\n- She stops.', '.END MONTAGE');
  assert.equal(run(montage, 'element.count', dashes).pass, true);
  assert.equal(run(montage, 'heading.startsWith', { prefix: 'MONTAGE' }).pass, true);
  const short = run(montage.replace('- She stops.', 'She stops.'), 'element.count', dashes);
  assert.equal(short.pass, false);
  assert.match(short.message, /lines of action that start with "-": found 2.*3 needed/);
  const over = run(montage, 'element.count', { type: 'action', unit: 'lines', startsWith: '-', max: 2 });
  assert.equal(over.issues[0].line, 5);
  assert.equal(run(montage, 'element.count', { type: 'action', startsWith: '-', min: 1, max: 1 }).pass, true);
});

test('element.afterLine can ask for different speakers (m6-l3)', () => {
  const call = (second) => script(ROOM, '> INTERCUT WITH:', ".DEV'S CAR", 'DEV idles.', 'MARA\nWhere?', `${second}\nTwo.`,
    'MARA (V.O.)\nSo?');
  const args = { at: { text: "DEV'S CAR" }, type: 'character', min: 2, distinct: true };
  assert.equal(run(call('DEV'), 'element.afterLine', args).pass, true);
  const same = run(call('MARA'), 'element.afterLine', args);
  assert.deepEqual(keys(same), ['check.element.afterLine.sameSpeaker']);
  assert.equal(run(call('MARA'), 'element.afterLine', { ...args, distinct: false }).pass, true);
  assert.ok(validateArgs('element.afterLine', { ...args, type: 'action' }).length);
});

test('number and string[][] arguments work for later families', () => {
  const own = createRegistry();
  const base = { example: {}, requires: 'text', messages: [], run: () => [] };
  own.register({ ...base, name: 'pages.between', args: { min: { type: 'number', min: 0 }, max: { type: 'number' } } });
  own.register({ ...base, name: 'convert.factsKept', args: { groups: { type: 'string[][]' } } });
  assert.deepEqual(own.validateArgs('pages.between', { min: 0.3, max: 1.5 }), []);
  for (const args of [{ min: NaN }, { max: Infinity }, { min: '1' }, { min: -0.5 }, { min: 2.5, max: 1.5 }]) {
    assert.ok(own.validateArgs('pages.between', args).length, JSON.stringify(args));
  }
  assert.deepEqual(own.validateArgs('convert.factsKept', { groups: [['a', 'b'], ['c']] }), []);
  for (const groups of [[], [[]], ['a'], [['a', ' ']], [[1]], 'a']) {
    assert.ok(own.validateArgs('convert.factsKept', { groups }).length, JSON.stringify(groups));
  }
});

test('text.matches refuses nested repeats and keeps ordinary patterns', () => {
  for (const regex of ['^(a+)+$', '(a*)*', '(\\w+\\s?)*x', '((ab)+c)*', '(a{2,})+', '([0-9]+){3}']) {
    assert.ok(validateArgs('text.matches', { regex }).length, regex);
  }
  for (const regex of ['^- ', '^ARI\\b', '(very )+', '(a+)?', '(\\(a+\\))', '[(+)]+', '(ab{2})+', 'x+y*(z|w)+', '(a+){1}']) {
    assert.deepEqual(validateArgs('text.matches', { regex }), [], regex);
  }
});

test('heading.contains matches whole words', () => {
  assert.equal(run(script('EXT. KNIGHT STREET - DAWN'), 'heading.contains', { text: 'NIGHT' }).pass, false);
  assert.equal(run(script('EXT. HARBOR - NIGHT'), 'heading.contains', { text: 'night' }).pass, true);
  assert.equal(run(script('INT. FARMHOUSE - DAY - FLASHBACK'), 'heading.contains', { text: 'day - flashback' }).pass, true);
});

test('element.sequence says whether anything matched, without pointing at line 1', () => {
  const none = run('Rain.\n', 'element.sequence', { types: ['transition'] });
  assert.deepEqual(keys(none), ['check.element.sequence.none']);
  assert.doesNotMatch(none.message, /line/i);
  const some = run(script(ROOM, 'Rain.'), 'element.sequence', { types: ['action', 'transition'] });
  assert.match(some.message, /^After line 3, .*missing: transition/);
});

test('parse.clean checks a title page or an outline, which are content the parser read', () => {
  assert.equal(run('Title: Low Tide\nAuthor: A. Writer\n', 'parse.clean').pass, true);
  assert.equal(run('# Act one\n\n= Mara finds the key.\n', 'parse.clean').pass, true);
  assert.equal(run('[[only a note]]\n', 'parse.clean').pass, false);
});

test('emphasis, indentation and two-space lines', () => {
  const styled = script(ROOM, '_**locked**_ and *lo[[hm]]cked* 2');
  assert.equal(run(styled, 'emphasis.span', { text: 'LOCKED', bold: true, underline: true }).pass, true);
  assert.equal(run(styled, 'emphasis.span', { text: 'locked', italic: true }).pass, false);
  assert.equal(run(styled, 'emphasis.span', { text: 'locked and', bold: true }).pass, false);
  assert.match(run(styled, 'emphasis.span', { text: 'gone', bold: true }).message, /not in the script/);
  assert.equal(run(script(ROOM, '\tHold.'), 'indent.kept', { at: { text: 'hold' }, min: 4 }).pass, true);
  assert.equal(run(script(ROOM, '!   Hold.'), 'indent.kept', { at: { text: 'hold' }, min: 3 }).pass, true);
  const speech = `${ROOM}\n\nMARA\nOne.\n${TWO_SPACES}\nTwo.\n`;
  assert.equal(run(speech, 'dialogue.lines', { min: 2 }).pass, true);
  assert.equal(run(speech, 'dialogue.lines', { min: 3 }).pass, false);
  // a two-space line is content; trailing spaces and final empty lines are not
  assert.equal(run(speech, 'source.changed', {}, { original: speech.replace(TWO_SPACES, '') }).pass, true);
  assert.equal(run(speech, 'source.changed', {}, { original: `${speech.replace('One.', 'One. ')}\n\n` }).pass, false);
});

test('checks are pure: the context is not changed, and names such as __proto__ are safe', () => {
  const text = script(ROOM, 'CONSTRUCTOR waits.', 'CONSTRUCTOR\nHi.', '__PROTO__\nHello.', 'TOSTRING\nHey.');
  const ctx = createContext(text, { original: TALK, data: {} });
  const before = structuredClone(ctx);
  for (const c of listChecks()) runCheck(ctx, c.name, c.example);
  assert.deepEqual(ctx, before);
  assert.equal(runCheck(ctx, 'dialogue.lines', { min: 1, perSpeaker: true }).pass, true);
  assert.equal(runCheck(ctx, 'cue.extension', { at: { text: '__proto__' }, has: 'constructor' }).pass, false);
});

test('totality: no check throws or crashes on random text', () => {
  const rand = rng(14);
  const checks = listChecks();
  for (let round = 0; round < 400; round++) {
    const text = round % 2 ? randomText(rand) : mutate(TALK, rand);
    const ctx = createContext(text, { original: mutate(text, rand), pages: {}, t });
    for (const c of checks) {
      const result = runCheck(ctx, c.name, c.example);
      assert.ok(!keys(result).includes('check.crashed'), `${c.name}: ${JSON.stringify(text)}`);
      assert.equal(typeof result.pass, 'boolean');
    }
  }
});

test('hostile input stays fast and the issue list stays short', () => {
  const inputs = [
    'INT. A - DAY\n\n' + 'MARA\nhi *a* (x)\n\n'.repeat(5000),
    'x\nMARA\nhi\n\n'.repeat(5000),
    'INT. A - DAY\n\n' + 'felt'.repeat(50000),
    'INT. A - DAY\n\n' + '*locked'.repeat(20000),
  ];
  const start = performance.now();
  for (const text of inputs) {
    const ctx = createContext(text, { original: text, pages: {} });
    for (const c of listChecks()) assert.ok(runCheck(ctx, c.name, c.example).issues.length <= 50);
  }
  assert.ok(performance.now() - start < 20000);
});

test('the word list loader returns nothing for a list that is not there', () => {
  assert.equal(loadData('no-such-list'), undefined);
  assert.equal(typeof registry.runCheck, 'function');
});
