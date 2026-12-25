// Differential test (dev only): element-type sequences of our parser against fountain-js, an
// independent parser used as an oracle and never shipped. It is a devDependency installed by
// `npm ci`; if it is missing this file fails, it never skips.
//
// On the shared small corpus below the two agree everywhere except the four cases in
// KNOWN_DIFFERENCES. Both sides of each are asserted, so a change in either parser shows up.
//
// The corpus is not the whole truth: it shows where the two agree, not that they agree elsewhere.
// Outside it they also differ, for example, on the inputs below (seen with fountain-js 1.2.4;
// not asserted here, our reading follows the spec or app plan 5.1). The list is not complete:
//   - any boneyard, also a plain one-line one: fountain-js never emits a boneyard token;
//   - "I./E. CAR" alone: fountain-js reads a scene heading, we read action (not a listed prefix);
//   - "FADE TO BLACK." alone: fountain-js reads a transition, we read action (no "TO:");
//   - "CUT TO:" as the first line of a file: we read a title page (app plan 5.1, with a warning);
//     the same for "Note: x" and "INT:" there, which fountain-js reads as action;
//   - "A.\n\nTO:\n\nB.": we read a transition, fountain-js reads action;
//   - "A.\n\n[[n]]\nJOE\nHi.": we read note, character, dialogue; fountain-js reads action;
//   - "Text.\n# S\nMore.": we split out the section, fountain-js reads one action;
//   - a note spanning two lines: fountain-js reads action;
//   - consecutive "~" lyric lines: we give one element per line, fountain-js one element;
//   - "= synopsis" with text directly below: fountain-js drops the synopsis element;
//   - "JOE\n~la\n~lo" (a cue followed only by lyrics): fountain-js throws a TypeError.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { twins, TWO_SPACES } from './helpers/fixtures.js';

const { Fountain } = createRequire(import.meta.url)('fountain-js');

const CORPUS = {
  heading: 'Intro.\n\nINT. HOUSE - DAY\n\nText.',
  headingNoDot: 'Intro.\n\nINT HOUSE - DAY\n\nText.',
  headingSlash: 'Intro.\n\nI/E CAR - DAY\n\nText.',
  headingNoBlankAfter: 'Intro.\n\nINT. HOUSE - DAY\nText.',
  forcedHeading: 'Intro.\n\n.ROOFTOP WATER TANK\n\nText.',
  sceneNumber: 'Intro.\n\nINT. OFFICE - NIGHT #12A#\n\nText.',
  cue: 'Intro.\n\nMARA\nHi there.',
  cueExtension: 'Intro.\n\nAUNT (O.S.)\nDinner.',
  cueLowerExtension: "Intro.\n\nAUNT (cont'd)\nDinner.",
  forcedCue: 'Intro.\n\n@McAVOY\nMorning.',
  allCapsAlone: 'Intro.\n\nBANG\n\nMore.',
  cueNoBlankBefore: 'Rain.\nMARA\nHi.',
  parenthetical: 'Intro.\n\nJOE\n(quietly)\nHi.\n(beat)\nBye.',
  dual: 'Intro.\n\nNOEL\nHi.\n\nVERA ^\nYo.',
  twoSpaceDialogue: `Intro.\n\nJOE\nOne.\n${TWO_SPACES}\nTwo.`,
  transition: 'Intro.\n\nCUT TO:\n\nText.',
  forcedTransition: 'Intro.\n\n> Wipe to grey.\n\nText.',
  transitionTrailingSpaces: `Intro.\n\nCUT TO:${TWO_SPACES}\n\nText.`,
  centered: 'Intro.\n\n>THE END<',
  lyric: 'Intro.\n\n~Hush little night',
  pageBreak: 'Intro.\n\n===\n\nText.',
  section: '# Act\n\n## Seq',
  synopsis: '= Hero wakes.',
  forcedAction: 'Intro.\n\n!JOE\nHello.',
  noteBlock: 'Intro.\n\n[[ a note ]]\n\nText.',
  boneyardBlankLines: 'Before.\n\n/* gone\n\nINT. HIDDEN - DAY\n\n*/\n\nAfter.',
  boneyardNested: '/* a /* b */ c */\n\nAfter.',
  titlePage: 'Title: X\nAuthor: Y\n\nINT. A - DAY\n\nText.',
  titleContinuation: 'Title:\n    RAIN\n    CHECK\nAuthor: A\n\nText.',
  tabIndent: 'Intro.\n\n\tIndented.',
};

const KNOWN_DIFFERENCES = {
  // Fountain spec, Scene Heading (blank line after); app plan 5.1, "Heading" row. The spec
  // wording is ambiguous here; we read action and warn, fountain-js reads a character cue.
  headingNoBlankAfter: { ours: ['action', 'action'], theirs: ['action', 'character', 'dialogue'] },
  // Fountain spec, Transition: spaces after the colon make the line action.
  transitionTrailingSpaces: { ours: ['action', 'action', 'action'], theirs: ['action', 'transition', 'action'] },
  // Fountain spec, Boneyard: the text is ignored, empty lines included. We keep the boneyard as
  // a located element (the editor needs it); fountain-js drops it without a trace.
  boneyardBlankLines: { ours: ['action', 'boneyard', 'action'], theirs: ['action', 'action'] },
  // The spec is silent on nesting; app plan 5.1, "Notes / boneyard" row: balanced by default.
  // fountain-js closes at the first "*/" and reads the rest as action.
  boneyardNested: { ours: ['boneyard', 'action'], theirs: ['action', 'action'] },
};

const TITLE_KEYS = /^(title|credit|author|authors|source|draft_date|date|contact|copyright|notes|revision)$/;

// fountain-js wraps speeches in begin/end tokens and gives one token per title page key.
function theirTypes(text) {
  const types = new Fountain().parse(text, true).tokens
    .map((t) => (TITLE_KEYS.test(t.type) ? 'title_page' : t.type === 'lyrics' ? 'lyric' : t.type))
    .filter((t) => !/_(begin|end)$/.test(t) && t !== 'spaces');
  return types.filter((t, i) => t !== 'title_page' || types[i - 1] !== 'title_page');
}
const ourTypes = (text) => parseFountain(text).elements.map((e) => e.type);

test('the corpus differs from fountain-js in exactly the four known cases', () => {
  const differing = Object.keys(CORPUS).filter((name) => ourTypes(CORPUS[name]).join() !== theirTypes(CORPUS[name]).join());
  assert.deepEqual(differing.sort(), Object.keys(KNOWN_DIFFERENCES).sort());
  assert.equal(differing.length, 4);
});

for (const [name, source] of Object.entries(CORPUS)) {
  test(`differential: ${name}`, () => {
    const { lf, crlf, bom } = twins(source);
    const known = KNOWN_DIFFERENCES[name];
    const theirs = theirTypes(lf);
    assert.deepEqual(ourTypes(lf), known ? known.ours : theirs);
    if (known) assert.deepEqual(theirs, known.theirs);
    assert.deepEqual(ourTypes(crlf), ourTypes(lf), 'CRLF twin');
    assert.deepEqual(ourTypes(bom), ourTypes(lf), 'BOM twin');
  });
}
