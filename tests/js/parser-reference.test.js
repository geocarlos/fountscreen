// The per-element fixtures of the Fountain reference parser, nyousefi/Fountain (MIT), ported by
// hand. Each expected/*.json lists our element sequence; `upstream` holds the assertion of the
// matching *Tests.m file (element index and reference type name), `upstreamNot` a negative one.
// Elements without either are not asserted upstream; their type follows the Fountain spec.
//
// Where the spec and the reference disagree, the spec wins and the element says why in `spec`:
//   - "I./E." is not a scene heading prefix (SceneHeaders);
//   - "23 (O.S.)" is not a character cue, its name has no letter (Dialogue);
//   - "FADE TO BLACK." is not a transition, it does not end in "TO:" (Transitions);
//   - "CUT TO:" as the very first line of a file opens a title page (Transitions; the title-page
//     rule of app plan 5.1, a choice where the spec text allows both).
// Not disagreements, only naming: the reference types centred text as Action with a flag (ours
// is `centered`), and it keeps the space before a scene number in the heading text (ours trims).
//
// Not ported: the two full scripts and the indentation fixture (copyrighted text), and
// Sections-Complex (not in the task list). Of the inline-string tests in FNScriptTests.m, the two
// title page ones are ported below with our own title. Not ported: testElementDescription and
// testScriptDescription (their text starts with "FADE IN:", which the title-page rule above reads
// as a title page, and the latter tests the reference's writer), testInitFromString and
// testLoadString (only check that an object exists), testLoadFile (loads a copyrighted script).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { loadReference, REFERENCE_DIR } from './helpers/reference.js';

// name -> number of element assertions in the upstream *Tests.m file
const UPSTREAM_ASSERTIONS = {
  Boneyard: 2, CenteredText: 4, Dialogue: 16, DualDialogue: 0, ForcedElements: 3, MultilineAction: 3,
  Notes: 1, PageBreaks: 2, SceneHeaders: 16, SceneNumbers: 7, SectionHeaders: 7, Simple: 0,
  Synopses: 3, Transitions: 7,
};
const SPEC_DISAGREEMENTS = { Dialogue: 1, SceneHeaders: 1, Transitions: 2 };

const TYPES = {
  'Scene Heading': ['scene_heading'], Action: ['action', 'centered'], Character: ['character'],
  Dialogue: ['dialogue'], Parenthetical: ['parenthetical'], Lyrics: ['lyric'], Transition: ['transition'],
  Comment: ['note'], Boneyard: ['boneyard'], 'Page Break': ['page_break'], 'Section Heading': ['section'],
  Synopsis: ['synopsis'],
};
const CHECKED_FIELDS = ['text', 'name', 'dual', 'depth', 'sceneNumber'];

const expected = (name) => JSON.parse(fs.readFileSync(path.join(REFERENCE_DIR, 'expected', `${name}.json`), 'utf8'));

test('every ported fixture has an expected file, and the other way round', () => {
  const names = Object.keys(UPSTREAM_ASSERTIONS).sort();
  const list = (dir, ext) => fs.readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort();
  assert.deepEqual(list(REFERENCE_DIR, '.fountain'), names);
  assert.deepEqual(list(path.join(REFERENCE_DIR, 'expected'), '.json'), names);
});

test('every ported file names its source and licence, and is stored LF without trailing whitespace', () => {
  for (const name of Object.keys(UPSTREAM_ASSERTIONS)) {
    const { raw } = loadReference(name); // throws without the header
    assert.ok(raw.includes(`FountainTests/${name}.fountain`), name);
    assert.ok(!raw.includes('\r'), `${name} must be stored with LF`);
    assert.doesNotMatch(raw, /[ \t]+$/m, name);
    const json = expected(name);
    assert.match(json.source, new RegExp(`nyousefi/Fountain FountainTests/${name}\\.fountain`));
    assert.match(json.license, /^MIT, Copyright \(c\) 2012 Nima Yousefi & John August/);
  }
});

for (const [name, assertions] of Object.entries(UPSTREAM_ASSERTIONS)) {
  test(`reference fixture ${name}`, () => {
    const { elements } = expected(name);
    const fixture = loadReference(name);
    const result = parseFountain(fixture.lf);

    assert.deepEqual(result.elements.map((e) => e.type), elements.map((e) => e.type));
    elements.forEach((want, i) => {
      for (const field of CHECKED_FIELDS) {
        if (field in want) assert.equal(result.elements[i][field], want[field], `element ${i} ${field}`);
      }
    });

    // The expected file stays faithful to the upstream assertions.
    let shift = 0; // upstream elements that ours reads as part of an earlier one
    let seen = 0, disagreements = 0;
    elements.forEach((want, i) => {
      const up = want.upstream || want.upstreamNot;
      if (up) {
        seen++;
        assert.equal(up.index, i + shift, `element ${i}: upstream index`);
        const agrees = TYPES[up.type].includes(want.type);
        if (want.upstreamNot) assert.ok(!agrees, `element ${i} must not be ${up.type}`);
        else if (agrees) assert.ok(!want.spec, `element ${i}: no disagreement to record`);
        else { assert.ok(want.spec, `element ${i}: unrecorded disagreement with ${up.type}`); disagreements++; }
      }
      shift += want.merged || 0;
    });
    assert.equal(seen, assertions, 'number of upstream assertions');
    assert.equal(disagreements, SPEC_DISAGREEMENTS[name] || 0, 'spec disagreements');

    assert.deepEqual(parseFountain(fixture.crlf), result, 'CRLF twin');
    assert.deepEqual(parseFountain(fixture.bom), result, 'BOM twin');
  });
}

test('Simple: title page entries (upstream FNScriptTests)', () => {
  const { titlePage } = parseFountain(loadReference('Simple').lf);
  assert.deepEqual(titlePage.entries.map((e) => [e.key, e.values.map((v) => v.text).join('\n')]), expected('Simple').titlePage);
});

// Upstream FNScriptTests testTitlesWithoutColons and testTitlesWithColons round-trip through its
// writer; we check the values read. The colon inside a value line must not start a new key.
test('title page: indented values, with and without a colon inside them', () => {
  for (const first of ['WHAT THE TIDE LEFT', 'WHAT THE TIDE LEFT:']) {
    const { titlePage, elements } = parseFountain(`Title:\n\t${first}\n\tBEHIND`);
    assert.deepEqual(elements.map((e) => e.type), ['title_page']);
    assert.deepEqual(titlePage.entries.map((e) => [e.key, e.values.map((v) => v.text)]), [['Title', [first, 'BEHIND']]]);
  }
});

test('the significant trailing spaces reach the parser', () => {
  const lines = (name) => loadReference(name).lf.split('\n');
  assert.ok(lines('Dialogue').includes('\u0020\u0020'));
  assert.ok(lines('Transitions').includes('CUT TO:\u0020\u0020'));
  assert.ok(lines('Simple').includes('CUT TO:\u0020'));
});

test('Transitions: the leading CUT TO: is flagged as a suspect title page, and reads as a transition lower down', () => {
  const { lf } = loadReference('Transitions');
  assert.deepEqual(parseFountain(lf).problems.filter((p) => p.code === 'TITLE_PAGE_SUSPECT').map((p) => p.line), [1]);
  assert.equal(parseFountain(`Rain.\n\n${lf}`).elements[1].type, 'transition');
});
