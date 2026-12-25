import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseFountain, ENGINE_VERSION, PARSER_CODES, MAX_INPUT_CHARS } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { loadFixture, listFixtures, TWO_SPACES } from './helpers/fixtures.js';

const P = (...ls) => parseFountain(ls.join('\n'));
const types = (...ls) => P(...ls).elements.map((e) => e.type);
const el = (r, type, nth = 0) => r.elements.filter((e) => e.type === type)[nth];
const codes = (r) => r.problems.map((p) => p.code);
const fx = (name) => parseFountain(loadFixture(name).lf);
const fxTypes = (r) => r.elements.map((e) => e.type);

// ============================================================================
// Part 1. The 62 cases of the first parser spike, ported (with the plan's code names).
// ============================================================================

// ---- title page ---------------------------------------------------------------
test('title page: inline keys, keys with spaces, implied end at blank line', () => {
  const r = P('Title: Rain Check', 'Draft date: 1/2/2026', '', 'INT. BUS STOP - NIGHT', '');
  assert.deepEqual(r.titlePage.entries.map((e) => [e.key, e.values[0].text]), [['Title', 'Rain Check'], ['Draft date', '1/2/2026']]);
  assert.deepEqual(r.elements.map((e) => e.type), ['title_page', 'scene_heading']);
  assert.deepEqual(r.problems, []);
});
test('title page: continuation lines (3 spaces or tab) add values', () => {
  const r = P('Title:', '    RAIN', '    CHECK', 'Author: A. Writer', '\tand B. Writer', '', 'Hello.');
  const [t, a] = r.titlePage.entries;
  assert.deepEqual(t.values.map((v) => v.text), ['RAIN', 'CHECK']);
  assert.deepEqual(a.values.map((v) => v.text), ['A. Writer', 'and B. Writer']);
  assert.equal(r.titlePage.loc.end.line, 5);
});
test('title page: unknown keys kept as metadata (info problem), single key is valid', () => {
  const r = P('Mood: wet');
  assert.equal(r.titlePage.entries[0].name, 'mood');
  // An unknown key and a missing Title also make the whole block suspect (see the hazard tests).
  assert.deepEqual(codes(r), ['TITLE_UNKNOWN_KEY', 'TITLE_PAGE_SUSPECT']);
});
test('title page: only at the very start of the file', () => {
  assert.deepEqual(types('Hello.', '', 'Title: X'), ['action', 'action']);
});
test('title page: a URL or scene heading as first line is not a title page', () => {
  assert.deepEqual(types('http://x.test/a'), ['action']);
  assert.deepEqual(types('INT HOUSE: DAY'), ['scene_heading']);
});

// ---- scene headings -----------------------------------------------------------
test('scene heading: INT. EXT. EST. INT./EXT. INT/EXT I/E, any case', () => {
  for (const h of ['INT. HOUSE - DAY', 'EXT. YARD - DAY', 'EST. CITY - DAWN', 'INT./EXT. CAR - DAY', 'INT/EXT CAR - DAY', 'I/E CAR - DAY', 'int. house - day'])
    assert.equal(P('', h, '').elements[0].type, 'scene_heading', h);
});
test('scene heading: INT without a dot but with a space is a heading', () => {
  assert.equal(el(P('INT HOUSE - DAY', ''), 'scene_heading').prefix, 'INT');
});
test('scene heading: words that merely start with INT/EXT are action', () => {
  assert.deepEqual(types('INTERIOR shots only.'), ['action']);
  assert.deepEqual(types('EXTRA people arrive.'), ['action']);
});
test('scene heading: needs an empty line after (else action + warning)', () => {
  // Spec ambiguity (content plan review 01a, item 1): a heading with text directly below is also
  // an all-caps line with no blank after, which the cue rule would read as a character cue. We
  // choose Action plus HEAD_NO_BLANK_AFTER because the spec says a heading needs blank lines
  // around it, and that wording wins over any reference parser. Lessons say only "not read as a heading".
  const r = P('INT. HOUSE - DAY', 'Mara waits.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action']);
  assert.deepEqual(codes(r), ['HEAD_NO_BLANK_AFTER']);
  assert.equal(r.problems[0].level, 'warning');
  assert.equal(r.problems[0].line, 1);
});
test('scene heading: forced with a dot, dot removed, location kept in loc', () => {
  const h = el(P('.ROOFTOP WATER TANK', ''), 'scene_heading');
  assert.equal(h.text, 'ROOFTOP WATER TANK'); assert.equal(h.forced, true);
  assert.equal(h.loc.start.col, 0);
});
test('scene heading: ".." or "." + space is not forced', () => {
  assert.deepEqual(types('...and then', ''), ['action']);
});
test('scene heading: scene number #1A# parsed and removed from text', () => {
  const h = el(P('INT. OFFICE - NIGHT #12A#', ''), 'scene_heading');
  assert.equal(h.sceneNumber, '12A'); assert.equal(h.text, 'INT. OFFICE - NIGHT');
  assert.equal(el(P('.EXT #1-B.2#', ''), 'scene_heading').sceneNumber, '1-B.2');
});

// ---- action -------------------------------------------------------------------
test('action: any other paragraph; line breaks kept', () => {
  const a = el(P('Rain falls.', 'It stops.'), 'action');
  assert.equal(a.text, 'Rain falls.\nIt stops.');
});
test('action: tabs become four spaces, leading spaces kept', () => {
  assert.equal(el(P('\tShe nods.', '\u0020\u0020Twice.'), 'action').text, '    She nods.\n  Twice.');
});
test('action: ! forces action, so an all-caps line is not a cue or heading', () => {
  const r = P('', '!JOE', 'Hello there.', '', '!INT. NOT A HEADING', '');
  assert.deepEqual(r.elements.map((e) => e.type), ['action', 'action']);
  assert.equal(r.elements[0].text, 'JOE\nHello there.');
  assert.equal(r.elements[0].loc.start.col, 0);
});
test('action: all-caps single line is action, with an info hint (CUE_BLANK_AFTER)', () => {
  const r = P('Door.', '', 'BANG', '', 'More.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action', 'action', 'action']);
  assert.deepEqual(codes(r), ['CUE_BLANK_AFTER']);
  assert.equal(r.problems[0].level, 'info');
});
test('action: all-caps first line with text below IS a cue (spec ambiguity, recorded)', () => {
  // The spec says a cue is an all-caps line with no blank line after it. `BANG` over a sentence
  // therefore reads as a cue; the author writes `!BANG` to keep it Action. No parser problem:
  // the format layer (CAPS_ACTION_AS_CUE) hints at it, and the step grades by element.type.
  assert.deepEqual(types('BANG', 'Something fell.'), ['character', 'dialogue']);
  assert.deepEqual(codes(P('BANG', 'Something fell.')), []);
});

// ---- character / dialogue / parenthetical ---------------------------------------
test('character: uppercase line followed by dialogue; located', () => {
  const r = P('Action.', '', 'MARA', 'Twelve minutes.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action', 'character', 'dialogue']);
  assert.deepEqual([el(r, 'character').loc.start.line, el(r, 'dialogue').loc.start.line], [3, 4]);
  assert.equal(el(r, 'dialogue').text, 'Twelve minutes.');
});
test('character: needs a letter (R2D2 yes, 23 no)', () => {
  assert.equal(types('R2D2', 'Beep.')[0], 'character');
  assert.equal(types('23', 'Beep.')[0], 'action');
});
test('character: no blank line before it keeps it in action (warning)', () => {
  const r = P('Rain.', 'MARA', 'Hi.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action']);
  assert.deepEqual(codes(r), ['CUE_NO_BLANK_BEFORE']);
  assert.equal(r.problems[0].line, 2);
});
test('character: extensions in any case, name separated', () => {
  const c = el(P('AUNT (O.S.)', 'Dinner!'), 'character');
  assert.equal(c.name, 'AUNT'); assert.deepEqual(c.extensions, ['O.S.']);
  const d = el(P('AUNT (cont\'d)', 'More.'), 'character');
  assert.equal(d.name, 'AUNT'); assert.deepEqual(d.extensions, ["cont'd"]);
});
test('character: mixed-case name is not a cue unless forced with @', () => {
  assert.equal(types('McAVOY', 'Morning.')[0], 'action');
  const c = el(P('@McAVOY', 'Morning.'), 'character');
  assert.equal(c.name, 'McAVOY'); assert.equal(c.forced, true);
});
test('character: forced cue with no dialogue is reported (internal info code)', () => {
  const r = P('@Mara');
  assert.deepEqual(codes(r), ['CUE_NO_DIALOGUE']);
  assert.equal(r.problems[0].level, 'info');
});
test('dialogue: manual line breaks kept in one element', () => {
  assert.equal(el(P('JOE', 'One.', 'Two.'), 'dialogue').text, 'One.\nTwo.');
});
test('dialogue: a two-space line keeps the blank line inside the dialogue', () => {
  const r = P('JOE', 'One.', TWO_SPACES, 'Two.', '', 'Action.');
  assert.deepEqual(r.elements.map((e) => e.type), ['character', 'dialogue', 'action']);
  assert.equal(el(r, 'dialogue').text, 'One.\n\nTwo.');
});
test('dialogue: a cue after a two-space line stays dialogue, with a warning (SPACE_LINE_RUNON)', () => {
  const r = P('JOE', 'One.', TWO_SPACES, 'MARY', 'Hello.');
  assert.deepEqual(r.elements.map((e) => e.type), ['character', 'dialogue']);
  assert.deepEqual(codes(r), ['SPACE_LINE_RUNON']);
  assert.equal(r.problems[0].line, 4);
});
test('parenthetical: between cue and dialogue and between dialogue lines, order kept', () => {
  const r = P('JOE', '(quietly)', 'Hi.', '(beat)', 'Bye.');
  assert.deepEqual(r.elements.map((e) => e.type), ['character', 'parenthetical', 'dialogue', 'parenthetical', 'dialogue']);
  assert.equal(r.elements[1].text, '(quietly)');
});
test('leading whitespace is ignored outside action', () => {
  const r = P('', '   JOE', '   Hi.', '', '   (x)');
  assert.deepEqual(r.elements.map((e) => e.type), ['character', 'dialogue', 'action']);
  assert.equal(el(r, 'dialogue').text, 'Hi.');
});

// ---- dual dialogue ------------------------------------------------------------
test('dual dialogue: ^ on the second cue marks both sides', () => {
  const r = P('NOEL', 'Closing time.', '', 'VERA ^', 'Not yet.');
  const [a, b] = r.elements.filter((e) => e.type === 'character');
  assert.equal(a.dual, 'left'); assert.equal(b.dual, 'right'); assert.equal(b.name, 'VERA');
  assert.deepEqual(r.problems, []);
});
test('dual dialogue: space before ^ optional; parenthetical between is fine', () => {
  const r = P('A', '(x)', 'Hi.', '', 'B (V.O.)^', 'Yo.');
  assert.equal(el(r, 'character', 1).dual, 'right');
  assert.deepEqual(el(r, 'character', 1).extensions, ['V.O.']);
});
test('dual dialogue: ^ with no partner warns (DUAL_NO_PREV)', () => {
  assert.deepEqual(codes(P('Action.', '', 'B ^', 'Yo.')), ['DUAL_NO_PREV']);
});

// ---- transitions --------------------------------------------------------------
test('transition: uppercase, blank before and after, ends in TO:', () => {
  const r = P('Door shuts.', '', 'CUT TO:', '', 'INT. X - DAY', '');
  assert.equal(r.elements[1].type, 'transition'); assert.equal(r.elements[1].text, 'CUT TO:');
});
test('transition: forced with >', () => {
  const t = el(P('', '> Wipe to grey.', ''), 'transition');
  assert.equal(t.text, 'Wipe to grey.'); assert.equal(t.forced, true);
});
test('transition: lowercase TO: or spaces after the colon make it action', () => {
  // `CUT TO:` followed by two spaces is Action: the reference parser (fountain-js) still emits a
  // transition, the spec's "ends in TO:" wins.
  assert.deepEqual(types('x', '', 'Cut to:', '', 'y'), ['action', 'action', 'action']);
  assert.deepEqual(types('x', '', 'CUT TO:' + TWO_SPACES, '', 'y'), ['action', 'action', 'action']);
});
test('transition: a period override makes it a scene heading', () => {
  assert.deepEqual(types('.CUT TO:', ''), ['scene_heading']);
});

// ---- centered -----------------------------------------------------------------
test('centered: >text< with inner spaces trimmed', () => {
  const c = el(P('> THE END <'), 'centered');
  assert.equal(c.text, 'THE END');
});
test('centered: sits inside action block on its own line', () => {
  assert.deepEqual(types('He leaves.', '>THE END<'), ['action', 'centered']);
});

// ---- emphasis -----------------------------------------------------------------
const flagsOf = (s) => el(P(s), 'action').runs.map((r) => [r.text, r.italic ? 'i' : '', r.bold ? 'b' : '', r.underline ? 'u' : ''].join('|'));
test('emphasis: italic, bold, bold-italic, underline', () => {
  assert.deepEqual(flagsOf('a *b* **c** ***d*** _e_'), ['a |||', 'b|i||', ' |||', 'c||b|', ' |||', 'd|i|b|', ' |||', 'e|||u']);
});
test('emphasis: nesting underline over italic', () => {
  assert.deepEqual(flagsOf('_an *italic* word_'), ['an |||u', 'italic|i||u', ' word|||u']);
});
test('emphasis: backslash escapes', () => {
  assert.deepEqual(flagsOf('\\*9765\\*'), ['*9765*|||']);
});
test('emphasis: a space inside the marker edge prevents it; no carry across lines', () => {
  assert.deepEqual(flagsOf('a * b * c'), ['a * b * c|||']);
  const r = P('*one', 'two*');
  assert.ok(el(r, 'action').runs.every((x) => !x.italic));
});
test('emphasis: run locations point at source columns', () => {
  const r = el(P('ab *cd* e'), 'action').runs[1];
  assert.deepEqual([r.text, r.start, r.end, r.line], ['cd', 4, 6, 1]);
});

// ---- lyrics -------------------------------------------------------------------
test('lyrics: each ~ line is a lyric, ~ removed', () => {
  const r = P('~Hush little night', '~Don\'t say a word');
  assert.deepEqual(r.elements.map((e) => [e.type, e.text]), [['lyric', 'Hush little night'], ['lyric', "Don't say a word"]]);
});
test('lyrics: allowed inside a dialogue block (interpretation)', () => {
  assert.deepEqual(types('JOE', '(singing)', '~La la'), ['character', 'parenthetical', 'lyric']);
});

// ---- page breaks, sections, synopses --------------------------------------------
test('page break: three or more = alone on a line', () => {
  assert.deepEqual(types('A.', '', '===', '', '=======', ''), ['action', 'page_break', 'page_break']);
});
test('synopsis: single line starting with =, not ===', () => {
  const s = el(P('= Hero wakes late.'), 'synopsis');
  assert.equal(s.text, 'Hero wakes late.');
});
test('sections: depth by number of #', () => {
  const r = P('# Act One', '', '## Seq', '', '### Scene');
  assert.deepEqual(r.elements.map((e) => [e.type, e.depth, e.text]), [['section', 1, 'Act One'], ['section', 2, 'Seq'], ['section', 3, 'Scene']]);
});
test('sections and synopses split an action block without blank lines', () => {
  // Text directly under a synopsis is read as Action, which SYNOPSIS_MULTILINE reports.
  const r = P('# Act', '= syn', 'text');
  assert.deepEqual(r.elements.map((e) => e.type), ['section', 'synopsis', 'action']);
  assert.deepEqual(codes(r), ['SYNOPSIS_MULTILINE']);
});

// ---- notes --------------------------------------------------------------------
test('note: standalone note is an element; inline note is a run and in notes list', () => {
  const r = P('[[ fix this ]]', '', 'He says [[maybe]] no.');
  assert.deepEqual(r.elements.map((e) => e.type), ['note', 'action']);
  assert.equal(r.notes.length, 2);
  assert.deepEqual(r.notes.map((n) => n.standalone), [true, false]);
  assert.ok(el(r, 'action').runs.some((x) => x.note && x.text === '[[maybe]]'));
});
test('note: spans lines; a two-space line inside it is allowed', () => {
  const r = P('[[ one', TWO_SPACES, 'two ]]', '', 'Next.');
  assert.deepEqual(r.elements.map((e) => e.type), ['note', 'action']);
  assert.equal(r.notes[0].loc.end.line, 3);
});
test('note: an empty line ends the search, so it is not a note (error)', () => {
  const r = P('[[ one', '', 'two ]]');
  assert.equal(r.notes.length, 0);
  assert.deepEqual(codes(r), ['NOTE_UNCLOSED']);
  assert.equal(r.problems[0].level, 'error');
});
test('note: inside dialogue does not break the dialogue block', () => {
  const r = P('JOE', 'Hello', '[[note]]', 'there');
  assert.deepEqual(r.elements.map((e) => e.type), ['character', 'dialogue', 'note']);
  assert.equal(el(r, 'dialogue').text, 'Hello\nthere');
});

// ---- boneyard -----------------------------------------------------------------
test('boneyard: may span blank lines and hides its content from elements', () => {
  const r = P('Before.', '', '/* gone', '', 'INT. HIDDEN - DAY', '', '*/', '', 'After.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action', 'boneyard', 'action']);
  assert.equal(r.elements[2].loc.start.line, 9);
});
test('boneyard: inline, text on both sides stays one paragraph', () => {
  const r = P('Keep /* cut */ this.');
  assert.equal(el(r, 'action').text.replace(/\s+/g, ' '), 'Keep this.');
  assert.equal(r.boneyards[0].standalone, false);
});
test('boneyard: nested boneyards are balanced (chosen interpretation)', () => {
  // The spec is silent on nesting. We balance by default; `nestedBoneyard: false` gives the
  // C-style "first */ closes" reading that fountain-js uses.
  const r = P('/* a /* b */ c */', 'Visible.');
  assert.deepEqual(r.elements.map((e) => e.type), ['boneyard', 'action']);
  assert.equal(r.boneyards[0].loc.end.col, 17);
});
test('boneyard: nesting can be switched off (first */ closes)', () => {
  const r = parseFountain('/* a /* b */ c */');
  const r2 = parseFountain('/* a /* b */ c */', { nestedBoneyard: false });
  assert.equal(r.boneyards[0].loc.end.col, 17); assert.equal(r2.boneyards[0].loc.end.col, 12);
  assert.equal(r2.elements[0].type, 'action'); // ' c */' is left over as text
});
test('boneyard: unclosed is an error and left as text', () => {
  const r = P('/* oops', 'Text.');
  assert.deepEqual(codes(r), ['BONEYARD_UNCLOSED']);
  assert.equal(r.boneyards.length, 0);
});
test('boneyard: in the middle of an action block keeps the block together', () => {
  assert.deepEqual(types('One.', '/* x */', 'Two.'), ['action', 'boneyard']);
  assert.equal(el(P('One.', '/* x */', 'Two.'), 'action').text, 'One.\nTwo.');
});

// ---- locations and plumbing -----------------------------------------------------
test('locations: line, col and offset are consistent with the source text', () => {
  const src = 'Title: T\n\nINT. A - DAY\n\n  Walks *in*.\n\nJOE\nHi.\n';
  const r = parseFountain(src);
  for (const e of r.elements) {
    const s = e.loc.start, f = e.loc.end;
    assert.equal(src.split('\n')[s.line - 1].length >= s.col, true);
    assert.equal(s.offset <= f.offset, true);
  }
  const h = el(r, 'scene_heading');
  assert.equal(src.slice(h.loc.start.offset, h.loc.end.offset), 'INT. A - DAY');
  const d = el(r, 'dialogue');
  assert.equal(src.slice(d.loc.start.offset, d.loc.end.offset), 'Hi.');
});
test('CRLF and CR input parse like LF', () => {
  const a = parseFountain('INT. A - DAY\r\n\r\nJOE\r\nHi.\r\n');
  const b = parseFountain('INT. A - DAY\n\nJOE\nHi.\n');
  const c = parseFountain('INT. A - DAY\r\rJOE\rHi.\r');
  assert.deepEqual(a, b);
  assert.deepEqual(c, b);
});
test('empty input and whitespace-only input give no elements', () => {
  assert.deepEqual(parseFountain('').elements, []);
  assert.deepEqual(parseFountain('\n  \n\n').elements, []);
});
test('full mini script: element order', () => {
  const r = P('Title: Test', '', '# Act One', '', '= Set up', '', 'INT. BUS STOP - NIGHT #1#', '', 'Rain. MARA (30s) waits.', '',
    'MARA', '(to herself)', 'Twelve minutes.', '', 'CUT TO:', '', '===', '', '>THE END<');
  assert.deepEqual(r.elements.map((e) => e.type), ['title_page', 'section', 'synopsis', 'scene_heading', 'action', 'character',
    'parenthetical', 'dialogue', 'transition', 'page_break', 'centered']);
  assert.deepEqual(r.problems.map((p) => p.code), []);
});

// ============================================================================
// Part 2. Renamed codes: each rename of the plan has a test on the spike's old input.
// ============================================================================

test('rename: HEADING_NEEDS_BLANK_AFTER is now HEAD_NO_BLANK_AFTER', () => {
  assert.deepEqual(codes(P('INT. GARAGE - DAY', 'A bulb swings.')), ['HEAD_NO_BLANK_AFTER']);
});
test('rename: CUE_NO_BLANK is now CUE_NO_BLANK_BEFORE', () => {
  assert.deepEqual(codes(P('Rain falls on the road.', 'MARA', 'Twelve minutes.')), ['CUE_NO_BLANK_BEFORE']);
});
test('rename: CAPS_LINE_ALONE is now CUE_BLANK_AFTER (short, letters only)', () => {
  assert.deepEqual(codes(P('Door.', '', 'SILENCE', '', 'More.')), ['CUE_BLANK_AFTER']);
  assert.deepEqual(codes(P('Door.', '', 'THE LONG WAIT', '', 'More.')), ['CUE_BLANK_AFTER']);
});
test('rename: DUAL_NO_PARTNER is now DUAL_NO_PREV', () => {
  assert.deepEqual(codes(P('Action.', '', 'B ^', 'Yo.')), ['DUAL_NO_PREV']);
});
test('rename: DIALOGUE_GAP_LOOKS_LIKE_CUE is now SPACE_LINE_RUNON', () => {
  assert.deepEqual(codes(P('JOE', 'One.', TWO_SPACES, 'MARY', 'Hello.')), ['SPACE_LINE_RUNON']);
});
test('rename: CUE_NO_DIALOGUE and TITLE_UNKNOWN_KEY stay, as info codes', () => {
  const a = P('@Mara');
  assert.deepEqual(a.problems.map((p) => [p.code, p.level]), [['CUE_NO_DIALOGUE', 'info']]);
  const b = P('Title: X', 'Genre: drama');
  assert.deepEqual(b.problems.map((p) => [p.code, p.level]), [['TITLE_PAGE_SUSPECT', 'warning'], ['TITLE_UNKNOWN_KEY', 'info']]); // sorted by line: Genre is line 2
});

test('PARSER_CODES equals the plan 5.4 parser-layer list plus the internal codes', () => {
  const planParserLayer = ['HEAD_NO_BLANK_AFTER', 'CUE_NO_BLANK_BEFORE', 'CUE_BLANK_AFTER', 'SPACE_LINE_RUNON',
    'PAREN_UNCLOSED', 'EMPH_UNCLOSED', 'EMPH_ACCIDENTAL', 'DUAL_NO_PREV', 'NOTE_UNCLOSED', 'BONEYARD_UNCLOSED',
    'SYNOPSIS_MULTILINE', 'TITLE_KEY_NO_COLON', 'TITLE_VALUE_NOT_INDENTED', 'TITLE_PAGE_SUSPECT'];
  // The plan's internal parser codes, plus PARSER_INTERNAL, the totality safety net (a parser
  // defect, never caused by the text; recorded as a deviation in the task report).
  const internal = ['CUE_NO_DIALOGUE', 'TITLE_UNKNOWN_KEY', 'NOTE_IN_TITLE_PAGE', 'CONTROL_CHAR', 'TOO_LARGE', 'PARSER_INTERNAL'];
  assert.deepEqual([...PARSER_CODES].sort(), [...planParserLayer, ...internal].sort());
  assert.equal(new Set(PARSER_CODES).size, PARSER_CODES.length);
  for (const spike of ['HEADING_NEEDS_BLANK_AFTER', 'CUE_NO_BLANK', 'CAPS_LINE_ALONE', 'DUAL_NO_PARTNER', 'DIALOGUE_GAP_LOOKS_LIKE_CUE'])
    assert.ok(!PARSER_CODES.includes(spike), spike);
});

test('ENGINE_VERSION is a semver string', () => {
  assert.match(ENGINE_VERSION, /^\d+\.\d+\.\d+$/);
});

// ============================================================================
// Part 3. Narrowed CUE_NO_BLANK_BEFORE and CUE_BLANK_AFTER.
// ============================================================================

test('CUE_NO_BLANK_BEFORE fires only for name-shaped lines', () => {
  const flagged = ['MARA', "O'BRIEN-SMITH", 'DR. NORA VALE', 'THE OLD MAN', 'MARA (V.O.)', 'MARA (O.S.) (CONT\'D)'];
  for (const name of flagged)
    assert.deepEqual(codes(P('Rain falls.', name, 'Hello there.')), ['CUE_NO_BLANK_BEFORE'], name);
});
test('legitimate all-caps action is not flagged as a missing-blank cue', () => {
  const silent = ['BANG!', 'THE DOOR SLAMS SHUT ACROSS THE ROOM.', 'WHAM!!', 'THE TRAY RINGS OUT ACROSS THE FLOOR.',
    'R2D2', '12 STEPS', 'CRASH, THEN SILENCE.', 'INT. HOUSE - DAY'];
  for (const line of silent)
    assert.deepEqual(codes(P('Mara drops the tray.', line, 'She freezes.')), [], line);
});
test('the all-caps line must have text below it to be flagged', () => {
  assert.deepEqual(codes(P('Rain falls.', 'MARA')), []);
});
test('CUE_BLANK_AFTER: short letters-only lone caps line, nothing else', () => {
  for (const line of ['MARA', 'SILENCE', 'THE END', 'ONE TWO THREE FOUR'])
    assert.deepEqual(codes(P('Door.', '', line, '', 'More.')), ['CUE_BLANK_AFTER'], line);
  for (const line of ['BANG!', 'FADE OUT.', 'INTERIOR.', 'INTERCUT WITH:', 'MARA (V.O.)', 'ONE TWO THREE FOUR FIVE', 'R2D2', 'INTERIOR CAFE - DAY'])
    assert.deepEqual(codes(P('Door.', '', line, '', 'More.')), [], line);
});

// ============================================================================
// Part 4. Parser-layer codes of plan 5.4 and the title-page hazard.
// ============================================================================

test('PAREN_UNCLOSED: a ( line without ) in dialogue, or right under a cue that stayed action', () => {
  const a = P('MARA', '(checking the timetable', 'Twelve minutes.');
  assert.deepEqual(codes(a), ['PAREN_UNCLOSED']);
  assert.deepEqual(a.problems[0], { level: 'warning', code: 'PAREN_UNCLOSED', line: 2, col: 0, message: a.problems[0].message });
  const b = P('Rain.', 'MARA', '(counting', 'Forty-one.');
  assert.deepEqual(codes(b), ['CUE_NO_BLANK_BEFORE', 'PAREN_UNCLOSED']);
  assert.deepEqual(codes(P('MARA', '(quietly)', 'Fine.')), []);
  assert.deepEqual(codes(P('MARA', '(a beat) and then speech.')), []);
  assert.deepEqual(codes(P('Rain.', '(far away, a siren')), []); // plain action keeps its brackets
});
test('EMPH_UNCLOSED: a mark that pairs with nothing on its line, and a closer with no opener', () => {
  const r = P('MARA whispers, *please', "don't go.*");
  assert.deepEqual(r.problems.map((p) => [p.code, p.line, p.col]), [['EMPH_UNCLOSED', 1, 15], ['EMPH_UNCLOSED', 2, 9]]);
  assert.deepEqual(codes(P('**bold never ends')), ['EMPH_UNCLOSED']);
  assert.deepEqual(codes(P('under _score never ends')), ['EMPH_UNCLOSED']);
});
test('EMPH_UNCLOSED stays quiet for snake_case, underscore blanks and escaped marks', () => {
  assert.deepEqual(codes(P('the file_name_here is odd')), []);
  assert.deepEqual(codes(P('fill in ____ and ___ here')), []);
  assert.deepEqual(codes(P('a \\*lone\\* star and \\_ this')), []);
});
test('EMPH_ACCIDENTAL: asterisks that wrap spaces, digits or sit inside a word', () => {
  for (const [line, col] of [['DEV dials *70 and then 88*, and hangs up.', 10], ['Compute 2*3*4 now.', 9], ['a * b * c', 2], ['5 * 3', 2]]) {
    const r = P(line);
    assert.deepEqual(codes(r), ['EMPH_ACCIDENTAL'], line);
    assert.equal(r.problems[0].level, 'info');
    assert.equal(r.problems[0].col, col, line);
  }
  // The text still follows the spec: `*70 and then 88*` is italic.
  assert.equal(el(P('DEV dials *70 and then 88*, and hangs up.'), 'action').runs[1].italic, true);
  assert.deepEqual(codes(P('A *real* emphasis and **another** one.')), []);
});
test('SYNOPSIS_MULTILINE: text directly under a synopsis, not a following marker', () => {
  const r = P('= ADA argues with the ferry clerk and', 'fails to get a ticket.');
  assert.deepEqual(r.elements.map((e) => e.type), ['synopsis', 'action']);
  assert.deepEqual(r.problems.map((p) => [p.code, p.line]), [['SYNOPSIS_MULTILINE', 1]]);
  assert.deepEqual(codes(P('= One.', '= Two.')), []);
  assert.deepEqual(codes(P('= One.', '', 'Text.')), []);
  assert.deepEqual(codes(P('=== ', 'Text.')), []);
});
test('TITLE_KEY_NO_COLON: a known key without its colon, inside a title page or as a lookalike block', () => {
  const inside = P('Title: X', 'Author: Y', 'Draft date 2026-03-04', 'Contact:', '    z', '', 'Hello.');
  assert.deepEqual(inside.problems.map((p) => [p.code, p.line]), [['TITLE_KEY_NO_COLON', 3]]);
  assert.deepEqual(inside.titlePage.entries.map((e) => e.key), ['Title', 'Author']); // the title page ends there
  const lookalike = P('Title Rain Check', 'Author A. Writer', '', 'Hello.');
  assert.deepEqual(lookalike.elements.map((e) => e.type), ['action', 'action']);
  assert.deepEqual(lookalike.problems.map((p) => [p.code, p.line]), [['TITLE_KEY_NO_COLON', 1], ['TITLE_KEY_NO_COLON', 2]]);
  assert.deepEqual(codes(P('Title page of the world.', '', 'Hello.')), []);
  assert.deepEqual(codes(P('Authority comes first.', 'And so on.', '', 'Hello.')), []);
});
test('TITLE_VALUE_NOT_INDENTED: a value line without 3 spaces or a tab', () => {
  const r = P('Title:', 'RAIN CHECK', 'Contact:', '\u0020\u0020Quill Films', '', 'Hello.');
  assert.deepEqual(r.problems.filter((p) => p.code === 'TITLE_VALUE_NOT_INDENTED').map((p) => p.line), [2, 4]);
  assert.deepEqual(r.titlePage.entries.map((e) => e.key), ['Title']);
});
test('title-page hazard: Note: x, Cut to: and INT: emit TITLE_PAGE_SUSPECT; a real title page does not', () => {
  for (const first of ['Note: x', 'Cut to:', 'INT: x', 'Notes to self: remember', 'Mood: wet']) {
    const r = P(first, '', 'INT. A - DAY', '', 'Text.');
    assert.equal(r.elements[0].type, 'title_page', first);
    assert.deepEqual(r.problems.filter((p) => p.code === 'TITLE_PAGE_SUSPECT').map((p) => [p.level, p.line]), [['warning', 1]], first);
  }
  const real = P('Title: Rain Check', 'Credit: Written by', 'Author: A. Writer', 'Source: a short story', 'Draft date: 1/2/2026',
    'Contact:', '    a@b.test', 'Copyright: (c) 2026', 'Revision: 2', '', 'INT. A - DAY');
  assert.deepEqual(real.problems, []);
});
test('an opening FADE IN: is never a title page: it reads as it would lower down', () => {
  const shape = (r) => [r.elements.map((e) => [e.type, e.text]), r.problems.map((p) => p.code), r.titlePage];
  const lower = (lines) => {
    const r = P('Rain.', '', ...lines);
    return shape({ ...r, elements: r.elements.slice(1) });
  };
  for (const lines of [['FADE IN:'], ['fade in:'], ['Fade In:\u0020\u0020'], ['FADE IN:\t'], ['  FADE IN:'],
    ['FADE IN:', '', 'INT. A - DAY'], ['FADE IN:', 'INT. A - DAY'], ['FADE IN:', 'Rain falls.'], ['Fade in:', 'Rain falls.'],
    ['FADE IN:', 'Title: x'], ['FADE IN:', '', 'Title: Rain Check', 'Author: A. Writer'], ['FADE IN: [[slowly]]'],
    ['[[slowly]] FADE IN:'], ['/* old */ FADE IN:'], ['FADE IN: /* old */']]) {
    const r = P(...lines);
    assert.equal(r.titlePage, null, lines.join('|'));
    assert.ok(!r.problems.some((p) => p.code.startsWith('TITLE_')), lines.join('|'));
    assert.deepEqual(shape(r), lower(lines), lines.join('|'));
  }
  assert.deepEqual(shape(P('FADE IN:')), [[['action', 'FADE IN:']], [], null]);
  assert.deepEqual(P('Fade in:', 'Rain falls.').elements.map((e) => e.type), ['action']);
  for (const before of ['\uFEFF', '\n\n', '\u0020\u0020\n', '[[n]]\n', '/* gone */\n\n', '\uFEFF\r\n']) {
    const r = parseFountain(`${before}FADE IN:\n\nINT. A - DAY`);
    assert.equal(r.titlePage, null, JSON.stringify(before));
    assert.ok(r.elements.some((e) => e.type === 'action' && e.text === 'FADE IN:'), JSON.stringify(before));
    assert.deepEqual(codes(r), [], JSON.stringify(before));
  }
});
test('only a bare FADE IN: is excepted from the title page', () => {
  for (const first of ['FADE IN: slowly', 'FADE  IN:', 'FADE IN :', 'FADE OUT:', 'FADE INTO:', 'CUT TO:', 'Cut to:', 'Note: x', 'INT: x']) {
    const r = P(first, '', 'INT. A - DAY');
    assert.equal(r.elements[0].type, 'title_page', first);
    assert.deepEqual(codes(r).filter((c) => c === 'TITLE_PAGE_SUSPECT'), ['TITLE_PAGE_SUSPECT'], first);
  }
  // further down a title page it is an ordinary key
  assert.deepEqual(P('Title: Rain Check', 'Fade in:').titlePage.entries.map((e) => e.key), ['Title', 'Fade in']);
});
test('TITLE_PAGE_SUSPECT: no Title, or a value that reads like prose (over 12 words)', () => {
  assert.deepEqual(codes(P('Author: A. Writer', '', 'Hi.')), ['TITLE_PAGE_SUSPECT']);
  const prose = P('Title: Remember to call the ferry office tomorrow morning before the first boat leaves port', '', 'Hi.');
  assert.deepEqual(codes(prose), ['TITLE_PAGE_SUSPECT']);
  assert.deepEqual(codes(P('Title: One two three four five six seven eight nine ten eleven twelve', '', 'Hi.')), []);
});
test('NOTE_IN_TITLE_PAGE: a note inside a title page value is reported, not handled', () => {
  const r = P('Title: Rain [[working title]] Check', 'Author: A. Writer', '', 'Hi.');
  assert.deepEqual(codes(r), ['NOTE_IN_TITLE_PAGE']);
  assert.equal(r.problems[0].level, 'info');
  assert.equal(r.titlePage.entries[0].values[0].text.replace(/\s+/g, ' '), 'Rain Check');
});

// ============================================================================
// Part 5. Input hygiene and totality.
// ============================================================================

test('hygiene: a leading BOM is dropped and does not shift offsets', () => {
  const a = parseFountain('\uFEFFINT. A - DAY\n\nHello.');
  const b = parseFountain('INT. A - DAY\n\nHello.');
  assert.deepEqual(a, b);
  assert.equal(a.elements[0].loc.start.offset, 0);
});
test('hygiene: lone CR is a line end', () => {
  assert.deepEqual(parseFountain('JOE\rHi.\rThere.'), parseFountain('JOE\nHi.\nThere.'));
});
test('hygiene: form feed and control characters become spaces, with one info problem per line', () => {
  const r = parseFountain('Hello\fthere\u0001 friend.\n\nNext\u0007.');
  assert.equal(el(r, 'action').text, 'Hello there  friend.');
  assert.equal(el(r, 'action', 1).text, 'Next .');
  assert.deepEqual(r.problems.map((p) => [p.level, p.code, p.line, p.col]), [['info', 'CONTROL_CHAR', 1, 5], ['info', 'CONTROL_CHAR', 3, 4]]);
  assert.equal(parseFountain('a\tb').problems.length, 0); // tabs are fine
});
test('hygiene: control characters never reach element text or runs', () => {
  const r = parseFountain('JOE\n(a\u000Bb)\nHi\u0000 there.');
  for (const e of r.elements) assert.doesNotMatch(e.text, /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/);
});
test('hygiene: over 2 MB returns TOO_LARGE and no elements', () => {
  const r = parseFountain('a'.repeat(MAX_INPUT_CHARS + 1));
  assert.deepEqual(r.elements, []);
  assert.deepEqual(r.problems.map((p) => [p.level, p.code, p.line]), [['error', 'TOO_LARGE', 1]]);
});
test('totality: odd inputs never throw', () => {
  for (const v of [undefined, null, 42, true, {}, [], ['a', 'b'], Symbol.iterator.toString(), '\u0000', '\uD800', '[[', ']]', '/*', '*/', '*', '_', '\\', '^', '@', '>', '<', '~', '.', '#', '=', '!', '(', ')',
    '**', '***', '****', '_ _', '* *', '>', '><', '>x', 'x<', '[[ ]]', '[[\n\n]]', '/*/', '/**/', '/*/*/', '\n\n\n', ' \n \n']) {
    const r = parseFountain(v);
    assert.ok(Array.isArray(r.elements) && Array.isArray(r.problems), String(v));
  }
});
test('hostile input (about 200 KB each) parses within 2 s', () => {
  const cases = {
    'unclosed * openers': ['*a '.repeat(66666)],
    'unclosed _ openers': ['_a '.repeat(66666)],
    'two-space lines after a cue': ['JOE\n' + '\u0020\u0020\n'.repeat(66666)],
    'unclosed /* openers, no nesting': ['/*'.repeat(100000), { nestedBoneyard: false }],
    'many inline boneyards on one line': ['/* a */ '.repeat(25000)],
    'many inline notes on one line': ['[[a]] '.repeat(33333)],
  };
  for (const [name, [text, opts]] of Object.entries(cases)) {
    const t0 = performance.now();
    parseFountain(text, opts);
    const ms = performance.now() - t0;
    assert.ok(ms < 2000, `${name}: ${ms.toFixed(0)} ms`);
  }
});
test('dual dialogue: a ^ cue after a right-hand partner has no left side (DUAL_NO_PREV)', () => {
  // Interpretation: ANN keeps dual 'right' (she pairs with BOB); ZED is also marked 'right' as
  // written, and the problem says there is no free speaker on his left.
  const r = P('BOB', 'hi', '', 'ANN ^', 'yo', '', 'ZED ^', 'hey');
  assert.deepEqual(r.elements.filter((e) => e.type === 'character').map((e) => [e.name, e.dual]), [['BOB', 'left'], ['ANN', 'right'], ['ZED', 'right']]);
  assert.deepEqual(r.problems.map((p) => [p.code, p.line]), [['DUAL_NO_PREV', 7]]);
});

test('totality: options may be missing or null', () => {
  assert.doesNotThrow(() => parseFountain('Hi.', null));
  assert.doesNotThrow(() => parseFountain('Hi.', undefined));
  assert.doesNotThrow(() => parseFountain('Hi.', 5));
});
test('hostile input: many unclosed openers stay fast', () => {
  const t0 = Date.now();
  parseFountain('[['.repeat(100000));
  parseFountain('/*'.repeat(100000));
  parseFountain('/* [[ '.repeat(50000));
  parseFountain('/*'.repeat(100000), { nestedBoneyard: false });
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
});

// ============================================================================
// Part 6. One test per rule of the content plan coverage table (20 rows), on fixtures.
// ============================================================================

test('rule 1 title page: keys, inline and indented values', () => {
  const r = fx('01-title-page');
  assert.deepEqual(fxTypes(r), ['title_page', 'scene_heading', 'action']);
  assert.deepEqual(r.titlePage.entries.map((e) => e.key), ['Title', 'Credit', 'Author', 'Draft date', 'Contact']);
  assert.deepEqual(r.titlePage.entries[0].values.map((v) => v.text), ['_THE LONG WAY ROUND_']);
  assert.deepEqual(r.titlePage.entries[4].values.map((v) => v.text), ['Vale Pictures', '4 Mill Lane']);
  assert.deepEqual(r.problems, []);
});
test('rule 2 scene heading: every prefix, any case', () => {
  const r = fx('02-scene-heading');
  assert.deepEqual(r.elements.filter((e) => e.type === 'scene_heading').map((e) => e.prefix), ['INT', 'EXT', 'INT./EXT', 'I/E', 'EST', 'INT']);
  assert.deepEqual(r.problems, []);
});
test('rule 3 forced scene heading: one dot before an alphanumeric; "..." is not a heading', () => {
  const r = fx('03-forced-heading');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'action', 'scene_heading', 'action', 'action']);
  assert.deepEqual([r.elements[2].text, r.elements[2].forced], ['THE ROOFTOP', true]);
  assert.equal(r.elements[4].text, '... and then silence.');
  assert.deepEqual(r.problems, []);
});
test('rule 4 scene number: #1#, #2A#, #I-1-A#', () => {
  const r = fx('04-scene-number');
  const heads = r.elements.filter((e) => e.type === 'scene_heading');
  assert.deepEqual(heads.map((h) => h.sceneNumber), ['1', '2A', 'I-1-A']);
  assert.deepEqual(heads.map((h) => h.text), ['INT. DEPOT - DAY', 'EXT. PIER - DUSK', 'THE TUNNEL']);
});
test('rule 5 action: line breaks and blank lines kept as written', () => {
  const r = fx('05-action');
  assert.deepEqual(r.elements.map((e) => [e.type, e.text, e.loc.start.line]), [['action', 'Rain taps the glass.\nThe kettle clicks off.', 1], ['action', 'Nobody moves.', 4]]);
});
test('rule 6 forced action: ! keeps an all-caps line out of the other elements', () => {
  const r = fx('06-forced-action');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'action', 'action', 'action']);
  assert.deepEqual([r.elements[2].text, r.elements[2].forced], ['INT. THE ARCHIVE sign flickers.', true]);
  assert.equal(r.elements[3].text, 'JOE\nIs not a speaker.');
});
test('rule 7 indentation and tabs: kept in action (tab = 4 spaces), not in centered text', () => {
  const r = fx('07-indent-tabs');
  assert.equal(r.elements[1].text, '    A rider dismounts.\n    Four spaces kept.\n  Two spaces kept.');
  assert.equal(r.elements[2].text, 'THE END');
});
test('rule 8 character cue: uppercase, blank above, none below, at least one letter', () => {
  const r = fx('08-character');
  assert.deepEqual(r.elements.filter((e) => e.type === 'character').map((e) => e.name), ['MARA', 'R2D2']);
  assert.deepEqual(r.problems, []);
});
test('rule 9 forced character: @ allows lower-case letters', () => {
  const c = el(fx('09-forced-character'), 'character');
  assert.deepEqual([c.name, c.forced], ['McALLISTER', true]);
});
test('rule 10 character extensions: (V.O.), (O.S.), (cont\'d) and free text', () => {
  const r = fx('10-extensions');
  assert.deepEqual(r.elements.filter((e) => e.type === 'character').map((e) => e.extensions), [['O.S.'], ['V.O.'], ['on the phone'], ["cont'd"]]);
  assert.deepEqual(r.problems, []);
});
test('rule 11 dialogue: manual breaks, and the two-space line survives inside the speech', () => {
  const fixture = loadFixture('11-dialogue-two-space');
  assert.equal(fixture.lf.split('\n')[4], '\u0020\u0020'); // written as `<SP2>` in the file, expanded by the helper
  const r = parseFountain(fixture.lf);
  assert.deepEqual(fxTypes(r), ['scene_heading', 'character', 'dialogue', 'action']);
  assert.equal(el(r, 'dialogue').text, "Ferry's at six,\n\nso be early.");
  assert.deepEqual(r.problems, []);
});
test('rule 12 parenthetical: in order with the dialogue', () => {
  const r = fx('12-parenthetical');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'character', 'parenthetical', 'dialogue', 'parenthetical', 'dialogue']);
  assert.deepEqual(r.elements.filter((e) => e.type === 'parenthetical').map((e) => e.text), ['(quietly)', '(beat)']);
});
test('rule 13 dual dialogue: ^ after the second cue', () => {
  const r = fx('13-dual-dialogue');
  assert.deepEqual(r.elements.filter((e) => e.type === 'character').map((e) => [e.name, e.dual]), [['ANA', 'left'], ['LEO', 'right']]);
  assert.deepEqual(r.problems, []);
});
test('rule 14 lyrics: ~ lines, always forced', () => {
  const r = fx('14-lyrics');
  assert.deepEqual(r.elements.slice(1).map((e) => [e.type, e.text]), [['lyric', 'Round the corner, round the bend,'], ['lyric', 'Round the corner, never end.']]);
});
test('rule 15 transition: uppercase ending in TO:, and forced with >', () => {
  const r = fx('15-transition');
  assert.deepEqual(r.elements.filter((e) => e.type === 'transition').map((e) => [e.text, e.forced]), [['CUT TO:', false], ['FADE OUT.', true]]);
  assert.deepEqual(r.problems, []);
});
test('rule 16 centered text: >text< with spaces allowed inside', () => {
  const r = fx('16-centered');
  assert.deepEqual(r.elements.filter((e) => e.type === 'centered').map((e) => e.text), ['THE END', 'AND THEN SILENCE']);
});
test('rule 17 emphasis: marks, nesting, escapes, spaces, one line only', () => {
  const r = fx('17-emphasis');
  const runs = r.elements[0].runs;
  const find = (text) => runs.find((x) => x.text === text);
  assert.equal(find('italic').italic, true);
  assert.equal(find('bold').bold, true);
  assert.deepEqual([find('both').italic, find('both').bold], [true, true]);
  assert.equal(find('underlined').underline, true);
  assert.ok(runs.some((x) => x.text === '*literal*' || x.text.includes('*literal*')));
  const nested = runs.find((x) => x.text === 'italic' && x.underline);
  assert.ok(nested && nested.italic);
  assert.ok(runs.filter((x) => x.line === 3).every((x) => !x.italic && !x.bold && !x.underline));
  assert.deepEqual(codes(r), ['EMPH_ACCIDENTAL']); // line 3: `a * b * c`
});
test('rule 18 sections and synopses', () => {
  const r = fx('18-sections-synopsis');
  assert.deepEqual(r.elements.filter((e) => e.type === 'section').map((e) => [e.depth, e.text]), [[1, 'ACT ONE'], [2, 'Sequence: The wait'], [3, 'Scene notes']]);
  assert.deepEqual(r.elements.filter((e) => e.type === 'synopsis').map((e) => e.text), ['Mara reaches the stop.', 'Dev arrives late.']);
  assert.deepEqual(r.problems, []);
});
test('rule 19 notes: inline or alone; a two-space line may sit inside', () => {
  const r = fx('19-notes');
  assert.deepEqual(r.notes.map((n) => n.standalone), [true, false, true, false]);
  assert.equal(r.notes[2].text.replace(/\s+/g, ' '), 'first second');
  assert.deepEqual(r.problems, []);
  assert.ok(el(r, 'dialogue').runs.some((x) => x.note));
});
test('rule 20 boneyard may span blank lines, and a page break', () => {
  const r = fx('20-boneyard-pagebreak');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'action', 'boneyard', 'page_break', 'scene_heading', 'action']);
  assert.equal(r.boneyards[0].text, 'INT. VAULT - NIGHT\n\nHidden for now.');
  assert.deepEqual(r.elements.filter((e) => e.type === 'scene_heading').map((e) => e.text), ['INT. LOBBY - DAY', 'INT. ROOF - DAWN']);
});

// ---- edge cases (spike README) ----------------------------------------------
test('edge: all-caps action stays action; only name-shaped lines under text are flagged', () => {
  const r = fx('edge-all-caps-action');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'action', 'action', 'action', 'action']);
  assert.deepEqual(r.problems.map((p) => [p.code, p.line]), [['CUE_BLANK_AFTER', 5], ['CUE_NO_BLANK_BEFORE', 13]]);
});
test('edge: INT without a dot is a heading; INTERIOR and EXTRA are action', () => {
  const r = fx('edge-int-no-dot');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'action', 'action', 'action']);
  assert.equal(r.elements[0].prefix, 'INT');
});
test('edge: nested boneyard is balanced and hides the inner close', () => {
  const r = fx('edge-nested-boneyard');
  assert.deepEqual(fxTypes(r), ['scene_heading', 'boneyard', 'action']);
  assert.deepEqual([r.boneyards[0].loc.start.line, r.boneyards[0].loc.end.line, r.boneyards[0].loc.end.col], [3, 5, 15]);
  assert.deepEqual(r.problems, []);
});
test('edge: title-page lookalikes Note: x, Cut to:, INT: are title pages and suspect', () => {
  for (const name of ['edge-title-note', 'edge-title-cut-to', 'edge-title-int-colon']) {
    const r = fx(name);
    assert.deepEqual(fxTypes(r), ['title_page', 'scene_heading', 'action'], name);
    assert.deepEqual(r.problems.filter((p) => p.level !== 'info').map((p) => p.code), ['TITLE_PAGE_SUSPECT'], name);
  }
});

// ---- twins -----------------------------------------------------------------
test('CRLF, BOM+LF and LF twins of every fixture give identical results', () => {
  const names = [...listFixtures(''), ...listFixtures('conformance')];
  assert.ok(names.length >= 40, `only ${names.length} fixtures`);
  for (const name of names) {
    const t = loadFixture(name);
    assert.ok(t.crlf.includes('\r\n') && t.bom.startsWith('\uFEFF'), name);
    const lf = parseFountain(t.lf);
    assert.deepEqual(parseFountain(t.crlf), lf, `${name} (CRLF)`);
    assert.deepEqual(parseFountain(t.bom), lf, `${name} (BOM)`);
    assert.deepEqual(parseFountain(`\uFEFF${t.crlf}`), lf, `${name} (BOM+CRLF)`);
  }
});
test('fixture files hold no trailing whitespace and use the <SP2> marker for two-space lines', () => {
  const names = [...listFixtures(''), ...listFixtures('conformance')];
  for (const name of names) {
    const raw = fs.readFileSync(new URL(`./fixtures/fountain/${name}.fountain`, import.meta.url), 'utf8');
    assert.doesNotMatch(raw, /[ ]+$/m, name);
    assert.ok(!raw.includes('\r'), `${name} must be stored with LF`);
  }
});
test('two-space lines survive in every twin', () => {
  for (const name of ['11-dialogue-two-space', '19-notes', 'conformance/m4-l4-two-space-gap']) {
    const t = loadFixture(name);
    assert.ok(t.lf.split('\n').includes(TWO_SPACES), name);
    assert.ok(t.crlf.split('\r\n').includes(TWO_SPACES), name);
  }
});

// ============================================================================
// Part 7. Conformance with the content plan (01a): its defective starts, original to this repo.
// ============================================================================
//
// `flagged` = the 8 defective starts that the first spike parser flagged with a warning or error;
// `read` = the 13 that it read without a problem. For each, the parser-layer codes now equal the
// declared set exactly (the format-layer codes of the plan are asserted with the format checks).

const flagged8 = {
  'm2-l2-heading-no-blank': { types: ['action'], codes: ['HEAD_NO_BLANK_AFTER'] },
  'm2-l4-caps-cue-no-blank': { types: ['scene_heading', 'action', 'action', 'action'], codes: ['CUE_NO_BLANK_BEFORE', 'CUE_BLANK_AFTER'] },
  'm4-l5-dual-no-prev': { types: ['character', 'dialogue', 'character', 'dialogue'], codes: ['DUAL_NO_PREV'] },
  'm4-l4-two-space-gap': { types: ['scene_heading', 'action', 'character', 'dialogue', 'character', 'dialogue', 'action'], codes: ['SPACE_LINE_RUNON'] },
  'm7-l4-note-unclosed': { types: ['scene_heading', 'action'], codes: ['NOTE_UNCLOSED'] },
  'm8-cp-messy-excerpt': { types: ['scene_heading', 'action', 'scene_heading', 'action', 'transition', 'scene_heading', 'action'], codes: ['CUE_NO_BLANK_BEFORE'] },
  'm2-cp-seeded-page': { types: ['action', 'action', 'action', 'action', 'action', 'character', 'dialogue', 'action'], codes: ['CUE_NO_BLANK_BEFORE', 'PAREN_UNCLOSED', 'CUE_BLANK_AFTER'] },
  'm9-l3-ai-sample': { types: ['action', 'action'], codes: ['CUE_NO_BLANK_BEFORE'] },
};
// Format-layer, model-layer and cleanup defects: the parser reads them as plain elements, so the
// declared parser-layer set is empty, except for the defects that the plan assigns to the parser.
const read13 = {
  'm2-l5-paren-unclosed': { types: ['character', 'dialogue'], codes: ['PAREN_UNCLOSED'] },
  'm2-l5-fade-out-unforced': { types: ['action', 'action'], codes: [] },
  'm2-l6-caps-action-as-cue': { types: ['scene_heading', 'action', 'character', 'dialogue'], codes: [] },
  'm3-l4-accidental-italics': { types: ['action'], codes: ['EMPH_ACCIDENTAL'] },
  'm4-l3-split-speech': { types: ['scene_heading', 'action', 'character', 'dialogue', 'action'], codes: [] },
  'm7-l3-synopsis-wrap': { types: ['synopsis', 'action'], codes: ['SYNOPSIS_MULTILINE'] },
  'm8-l1-title-keys': { types: ['title_page', 'action', 'scene_heading', 'action'], codes: ['TITLE_KEY_NO_COLON', 'TITLE_VALUE_NOT_INDENTED', 'TITLE_VALUE_NOT_INDENTED'] },
  'm8-l2-scene-numbers-duplicate': { types: ['scene_heading', 'action', 'scene_heading', 'action', 'scene_heading', 'action'], codes: [] },
  'm6-l2-inconsistent-cue': { types: ['scene_heading', 'action', 'character', 'dialogue', 'character', 'dialogue', 'character', 'dialogue'], codes: [] },
  'm3-l1-uncapitalised-intro': { types: ['scene_heading', 'action', 'character', 'dialogue'], codes: [] },
  'm3-l5-est-line': { types: ['scene_heading', 'scene_heading', 'action'], codes: [] },
  'm2-l2-interior-dot': { types: ['action', 'action'], codes: [] },
  'm8-l3-chat-style-cues': { types: ['scene_heading', 'action'], codes: [] },
};
// Extra starts that exercise the other parser-layer codes of the plan.
const extras = {
  'm3-l4-emphasis-across-lines': { types: ['action'], codes: ['EMPH_UNCLOSED', 'EMPH_UNCLOSED'] },
  'm8-l1-title-suspect': { types: ['title_page', 'scene_heading', 'action'], codes: ['TITLE_PAGE_SUSPECT'] },
};
const emitted = (r) => r.problems.filter((p) => p.code !== 'TITLE_UNKNOWN_KEY').map((p) => p.code);

test('conformance: the 8 defective starts the first spike flagged are still flagged, with the plan codes', () => {
  assert.equal(Object.keys(flagged8).length, 8);
  for (const [id, want] of Object.entries(flagged8)) {
    const r = fx(`conformance/${id}`);
    assert.deepEqual(fxTypes(r), want.types, id);
    assert.deepEqual(emitted(r), want.codes, id);
    assert.ok(r.problems.some((p) => p.level !== 'info') || id === 'm2-l4-caps-cue-no-blank', id);
  }
});
test('conformance: the 13 starts the first spike read without a problem keep their element reading', () => {
  assert.equal(Object.keys(read13).length, 13);
  for (const [id, want] of Object.entries(read13)) {
    const r = fx(`conformance/${id}`);
    assert.deepEqual(fxTypes(r), want.types, id);
    assert.deepEqual(emitted(r), want.codes, id);
  }
});
test('conformance: starts for the remaining parser-layer codes', () => {
  for (const [id, want] of Object.entries(extras)) {
    const r = fx(`conformance/${id}`);
    assert.deepEqual(fxTypes(r), want.types, id);
    assert.deepEqual(emitted(r), want.codes, id);
  }
});
test('conformance: located problems point at the lines the plan names', () => {
  const line = (id, code) => fx(`conformance/${id}`).problems.filter((p) => p.code === code).map((p) => p.line);
  assert.deepEqual(line('m2-l2-heading-no-blank', 'HEAD_NO_BLANK_AFTER'), [1]);
  assert.deepEqual(line('m2-l4-caps-cue-no-blank', 'CUE_NO_BLANK_BEFORE'), [4]);
  assert.deepEqual(line('m2-cp-seeded-page', 'PAREN_UNCLOSED'), [5]);
  assert.deepEqual(line('m3-l4-emphasis-across-lines', 'EMPH_UNCLOSED'), [1, 2]);
  assert.deepEqual(line('m7-l3-synopsis-wrap', 'SYNOPSIS_MULTILINE'), [1]);
  assert.deepEqual(line('m8-l1-title-keys', 'TITLE_KEY_NO_COLON'), [5]);
  assert.deepEqual(line('m8-l1-title-keys', 'TITLE_VALUE_NOT_INDENTED'), [7, 8]);
  assert.deepEqual(line('m8-l1-title-suspect', 'TITLE_PAGE_SUSPECT'), [1]);
  assert.deepEqual(line('m9-l3-ai-sample', 'CUE_NO_BLANK_BEFORE'), [4]);
});
test('conformance: every problem of every fixture has a stable code and a line', () => {
  const known = new Set(PARSER_CODES);
  for (const name of [...listFixtures(''), ...listFixtures('conformance')]) {
    const r = fx(name);
    for (const p of r.problems) {
      assert.ok(known.has(p.code), `${name}: ${p.code}`);
      assert.notEqual(p.code, 'PARSER_INTERNAL', `${name}: ${p.message}`);
      assert.ok(Number.isInteger(p.line) && p.line >= 1 && p.line <= r.lineCount, `${name}: ${p.code} line ${p.line}`);
      assert.ok(['error', 'warning', 'info'].includes(p.level), name);
      assert.ok(p.message && typeof p.message === 'string', name);
    }
  }
});

// ============================================================================
// Part 8. Masking keeps lines and columns; performance; no environment access.
// ============================================================================

test('masking: a boneyard or note in the middle of a line keeps later columns exact', () => {
  const src = 'He /* hidden */ says [[a note]] *yes*.';
  const r = parseFountain(src);
  const yes = el(r, 'action').runs.find((x) => x.italic);
  assert.equal(src.slice(yes.start, yes.end), 'yes');
  assert.equal(src.slice(r.notes[0].loc.start.offset, r.notes[0].loc.end.offset), '[[a note]]');
  assert.equal(src.slice(r.boneyards[0].loc.start.offset, r.boneyards[0].loc.end.offset), '/* hidden */');
});
test('masking: a boneyard that hides a whole paragraph neither joins nor splits blocks', () => {
  const r = P('One.', '/* x', '', 'y */', 'Two.');
  assert.deepEqual(r.elements.map((e) => e.type), ['action', 'boneyard']);
  assert.equal(el(r, 'action').text, 'One.\nTwo.');
  const r2 = P('One.', '', '/* x */', '', 'Two.');
  assert.deepEqual(r2.elements.map((e) => e.type), ['action', 'boneyard', 'action']);
});
test('masking: positions after a multi-line note still refer to the original lines', () => {
  const r = P('[[ a', 'b ]]', '', 'JOE', 'Hi.');
  assert.deepEqual([el(r, 'character').loc.start.line, el(r, 'dialogue').loc.start.line], [4, 5]);
});

test('performance: a generated 120-page script parses within a generous bound', () => {
  const scene = (n) => [
    `INT. LOCATION ${n} - DAY #${n}#`, '',
    'Rain taps the window while MARA (30s) sorts papers into *careful* piles. Nobody speaks for a while.', '',
    'MARA', '(quietly)', 'Twelve minutes. It always says twelve.', 'It never changes.', '',
    'DEV (V.O.)', 'Then we leave at six.', '',
    'CUT TO:', ''].join('\n');
  let text = 'Title: Generated\nAuthor: Test\n\n';
  while (text.split('\n').length < 120 * 54) text += scene(text.length % 97) + '\n';
  const t0 = performance.now();
  const r = parseFountain(text);
  const ms = performance.now() - t0;
  assert.ok(r.elements.length > 2000);
  assert.ok(ms < 2000, `parse took ${ms.toFixed(0)} ms`);
});

test('the parser imports nothing and touches no DOM, window, global or file API', () => {
  const src = fs.readFileSync(new URL('../../src/fountscreen/assets/js/fountain/parser.js', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  assert.doesNotMatch(code, /^\s*import\s/m);
  assert.doesNotMatch(code, /\brequire\s*\(|\bimport\s*\(/);
  for (const word of ['window', 'document', 'globalThis', 'self', 'navigator', 'localStorage', 'process', 'fetch', 'XMLHttpRequest', 'Buffer', 'fs'])
    assert.doesNotMatch(code, new RegExp(`(?<![\\w.'"])${word}(?![\\w'"])`), word);
});

test('U+2028 and U+2029 inside a line never break the parse (dot patterns use the s flag)', () => {
  const sec = P('# Act\u2028one', '', 'Hello.');
  assert.deepEqual(sec.elements.map((e) => e.type), ['section', 'action']);
  assert.ok(!sec.problems.some((p) => p.code === 'PARSER_INTERNAL'));
  assert.ok(P('Title: a\u2028b', '', 'INT. A - DAY').titlePage);
  assert.deepEqual(P('>a\u2029b<').elements.map((e) => e.type), ['centered']);
  assert.deepEqual(P('BOB', '(a\u2028b)', 'Hi.').elements.map((e) => e.type), ['character', 'parenthetical', 'dialogue']);
});
