import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { buildModel, splitHeading, characterKey, TIMES, MODEL_CODES } from '../../src/fountscreen/assets/js/fountain/model.js';
import { loadFixture, listFixtures } from './helpers/fixtures.js';
import { rng, randomText, mutate } from './helpers/fuzz.js';

const M = (...lines) => buildModel(parseFountain(lines.join('\n')));
const fx = (name) => buildModel(parseFountain(loadFixture(name).lf));
const found = (m) => m.problems.map((p) => [p.code, p.line]);
const char = (m, name) => m.characters.find((c) => characterKey(c.name) === characterKey(name));
/** A scene in which each name speaks one line. */
const speak = (...names) => names.flatMap((n) => [`@${n}`, 'Yes.', '']);
const cast = (...names) => M('INT. ROOM - DAY', '', ...speak(...names));
const inconsistent = (...names) => cast(...names).problems.some((p) => p.code === 'CUE_INCONSISTENT');

// ---- scenes and headings ----------------------------------------------------

test('scenes: kind, location, time and number for every prefix', () => {
  const m = fx('model/scenes');
  assert.deepEqual(m.scenes.map((s) => [s.kind, s.location, s.time, s.number]), [
    ['INT', 'DEPOT', 'DAY', '1'],
    ['EXT', 'OLD PIER', 'DUSK', '2'],
    ['INT/EXT', 'CAR - MOVING', 'CONTINUOUS', null],
    ['INT/EXT', 'TRUCK', null, null],
    ['EST', 'CITY', 'DAWN', null],
    ['INT/EXT', 'PORCH', 'MOMENTS LATER', null],
    [null, 'THE VOID', null, null],
  ]);
  assert.deepEqual(m.stats.locations, ['DEPOT', 'OLD PIER', 'CAR - MOVING', 'TRUCK', 'CITY', 'PORCH', 'THE VOID']);
  assert.deepEqual(m.stats.times, ['DAY', 'DUSK', 'CONTINUOUS', 'DAWN', 'MOMENTS LATER']);
  assert.equal(m.stats.scenes, 7);
  assert.equal(m.stats.hasSceneNumbers, true);
  assert.equal(m.titlePage.type, 'title_page');
  assert.deepEqual(m.scenes.map((s) => s.index), [0, 1, 2, 3, 4, 5, 6]);
});

test('heading split: an unknown last segment is part of the location, not a time', () => {
  assert.deepEqual(splitHeading('INT. HOUSE - KITCHEN'), { kind: 'INT', location: 'HOUSE - KITCHEN', time: null });
  assert.deepEqual(splitHeading('INT. DAY'), { kind: 'INT', location: 'DAY', time: null });
  assert.deepEqual(splitHeading('int house - night.'), { kind: 'INT', location: 'HOUSE', time: 'NIGHT' });
  assert.deepEqual(splitHeading('INTERIOR HOUSE - DAY'), { kind: null, location: 'INTERIOR HOUSE', time: 'DAY' });
  assert.deepEqual(splitHeading('WELL-LIT ROOM-DAY'), { kind: null, location: 'WELL-LIT ROOM-DAY', time: null });
  for (const t of TIMES) assert.equal(splitHeading(`EXT. X - ${t}`).time, t);
});

test('scenes: elements run from the heading to the next heading; a closing section is left out', () => {
  const m = fx('model/outline');
  assert.deepEqual(m.scenes.map((s) => s.elements.map((e) => e.type)), [
    ['scene_heading', 'synopsis', 'action', 'note'],
    ['scene_heading', 'action'],
  ]);
  assert.deepEqual(m.scenes.map((s) => [s.startLine, s.endLine]), [[7, 13], [19, 21]]);
  assert.deepEqual(m.scenes[0].synopses.map((s) => s.text), ['Ada signs for it.']);
  assert.deepEqual(m.scenes[0].notes.map((n) => n.text), ['inline note', 'a note of its own']);
  assert.deepEqual(m.scenes[1].notes, []);
});

test('scenes: a note belongs only to the scene it stands in', () => {
  const m = M('INT. A - DAY', '', '[[one]]', '', '# Part', '', '[[between]]', '', 'INT. B - DAY', '', 'Text [[two]]');
  assert.deepEqual(m.scenes.map((s) => s.notes.map((n) => n.text)), [['one'], ['two']]);
});

test('elements: the whole parse list, with what is in no scene', () => {
  const parse = parseFountain(['Preamble.', '', 'INT. A - DAY', '', 'One.', '', '# Act 2', '', '==='].join('\n'));
  const m = buildModel(parse);
  assert.equal(m.elements, parse.elements);
  assert.deepEqual(m.elements.map((e) => e.type), ['action', 'scene_heading', 'action', 'section', 'page_break']);
  assert.equal(m.scenes[0].elements[0], m.elements[m.scenes[0].headingIndex]);
  assert.deepEqual(M('Only action.').elements.map((e) => e.type), ['action']);
});

test('scenes: a section in the middle of a scene does not cut it', () => {
  const m = M('INT. A - DAY', '', 'One.', '', '# Part', '', 'Two.');
  assert.deepEqual(m.scenes[0].elements.map((e) => e.type), ['scene_heading', 'action', 'section', 'action']);
});

test('a script with no headings has no scenes but keeps its characters', () => {
  const m = M('ANA waits.', '', 'ANA', 'Hello.');
  assert.deepEqual(m.scenes, []);
  assert.deepEqual([m.stats.scenes, m.stats.locations, m.stats.speakingCharacters], [0, [], 1]);
  assert.equal(m.characters[0].firstSceneIndex, null);
});

test('outline: a section tree with synopses and the scenes under each section', () => {
  const short = (n) => [n.depth, n.text, n.startLine, n.synopses.map((s) => s.text), n.sceneIndexes, n.children.map(short)];
  assert.deepEqual(fx('model/outline').outline.map(short), [
    [1, 'ACT ONE', 1, ['The letter arrives.'], [], [[2, 'Morning', 5, ['Ada signs for it.'], [0], []]]],
    [1, 'ACT TWO', 15, ['She opens it.'], [1], [[3, 'Deep', 23, ['Far down.'], [], []]]],
    [1, 'ACT THREE', 27, [], [], []],
  ]);
  assert.deepEqual(M('INT. A - DAY', '', '= loose').outline, []);
});

// ---- characters --------------------------------------------------------------

test('characters: extensions, ^ and @ are stripped; cues, lines and words are counted', () => {
  const m = fx('model/characters');
  assert.deepEqual(m.characters.map((c) => c.name), ['PAUL', 'IRIS', 'McKAY']);
  const paul = char(m, 'paul'), iris = char(m, 'IRIS');
  assert.deepEqual(paul.cues.map((c) => [c.line, c.extensions]), [[5, ['V.O.']], [16, ["CONT'D"]]]);
  assert.deepEqual([paul.firstLine, paul.firstSceneIndex, paul.speakingLines, paul.words], [5, 0, 2, 5]);
  // "Give me a minute." + "I mean it." + "No." + the lyric + "Done."; the note is not spoken
  assert.deepEqual([iris.speakingLines, iris.words], [5, 12]);
  assert.equal(m.stats.dialogueWords, 19);
  assert.equal(m.stats.actionWords, 8);
  assert.equal(m.stats.words, 27);
  assert.equal(m.stats.speakingCharacters, 3);
  assert.equal(paul.introducedInCaps, true);
  assert.equal(char(m, 'McKAY').introducedInCaps, false, 'never named in action');
  assert.deepEqual(found(m), []);
});

test('characters: a cue with no dialogue is listed but does not count as speaking', () => {
  const m = M('INT. A - DAY', '', '@BOB', '', 'He waits.');
  assert.deepEqual([m.characters.length, m.characters[0].speakingLines, m.stats.speakingCharacters], [1, 0, 0]);
});

test('dual groups pair the left and right cues with their speeches', () => {
  const m = fx('model/characters');
  assert.equal(m.stats.hasDual, true);
  assert.equal(m.dualGroups.length, 1);
  const [{ left, right, sceneIndex }] = m.dualGroups;
  assert.deepEqual([sceneIndex, left.name, right.name], [0, 'PAUL', 'IRIS']);
  assert.deepEqual([left.elementIndexes.length, right.elementIndexes.length], [2, 3]);
  const lonely = M('INT. A - DAY', '', 'BOB ^', 'Hi.');
  assert.deepEqual([lonely.dualGroups, lonely.stats.hasDual], [[], false]);
});

test('dual groups: a third ^ cue after a pair pairs with nobody', () => {
  const m = M('INT. A - DAY', '', 'AL', 'One.', '', 'BEA ^', 'Two.', '', 'CY ^', 'Three.');
  assert.deepEqual(m.dualGroups.map((d) => [d.left.name, d.right.name]), [['AL', 'BEA']]);
});

test('a lyric after an empty line is not part of the speech above it', () => {
  const m = M('INT. A - DAY', '', 'BOB', 'Hi.', '', '~la la la');
  assert.deepEqual([m.characters[0].speakingLines, m.characters[0].words, m.stats.dialogueWords], [1, 1, 1]);
});

// ---- introductions -------------------------------------------------------------

test('CUE_NOT_INTRODUCED: a first mention in lowercase or title case is reported on that line', () => {
  for (const intro of ['Marta types.', 'A woman called marta types.', "Marta's desk is bare.", 'Marta’s desk is bare.']) {
    const m = M('INT. A - DAY', '', intro, '', 'MARTA', 'Hi.');
    assert.deepEqual(found(m), [['CUE_NOT_INTRODUCED', 3]], intro);
    assert.equal(m.characters[0].introducedInCaps, false);
  }
  assert.deepEqual(found(M('INT. A - DAY', '', 'MARTA', 'Hi.', '', 'Marta leaves.')), [['CUE_NOT_INTRODUCED', 6]]);
});

test('CUE_NOT_INTRODUCED: silent for capitals, for later normal case, and for names never in action', () => {
  for (const [intro, caps] of [["MARTA (40s) types. Marta sighs.", true], ["MARTA's desk.", true],
    ['(MARTA) types.', true], ['**MARTA** types.', true], ['A lamp burns.', false]]) {
    const m = M('INT. A - DAY', '', intro, '', 'MARTA', 'Hi.');
    assert.deepEqual(found(m), [], intro);
    assert.equal(m.characters[0].introducedInCaps, caps, intro);
  }
  const late = M('INT. A - DAY', '', 'MARTA', 'Hi.', '', 'MARTA leaves.');
  assert.deepEqual([found(late), late.characters[0].introducedInCaps], [[], false]);
});

test('mentions are whole words: parts of longer, hyphenated or apostrophe names and notes do not count', () => {
  const silent = [['MARIE', 'Anne-Marie sits.'], ['BRIEN', "o'Brien sits."], ['ANN', 'Annie sits.'],
    ['MARTA', 'A desk. [[marta?]]'], ['GUARD 1', 'A guard 12 waits.'], ['DR. SMITH', 'The smith waits.']];
  for (const [name, action] of silent) assert.deepEqual(found(M('INT. A - DAY', '', action, '', `@${name}`, 'Hi.')), [], name);
  const loud = [['ANNE-MARIE', 'Anne-Marie sits.'], ["O'BRIEN", 'O’Brien sits.'], ['GUARD 1', 'Guard 1 waits.'],
    ['DR. SMITH', 'Dr. Smith waits.'], ['ÉLODIE', 'Élodie waits.'], ['ÉLODIE', 'E\u0301lodie waits.'], ['THE DRIVER', 'The driver waits.']];
  for (const [name, action] of loud) {
    assert.deepEqual(found(M('INT. A - DAY', '', action, '', `@${name}`, 'Hi.')), [['CUE_NOT_INTRODUCED', 3]], action);
  }
});

const intro = (name, action) => found(M('INT. A - DAY', '', action, '', `@${name}`, 'Hi.'));

test('capitals after a name particle count, also inside a longer name', () => {
  for (const [name, action] of [['McCOY', 'McCOY waits.'], ['MARA McCOY', 'MARA McCOY waits.'], ['DR. McCOY', 'DR. McCOY waits.'],
    ['DeSOTO', 'DeSOTO waits.'], ['DESOTO', "DeSOTO's car idles."], ['ANN MacDONALD-LaSALLE', 'ANN MacDONALD-LaSALLE waits.'],
    ['MARA MCCOY', 'MARA McCOY waits.']]) {
    assert.deepEqual(intro(name, action), [], action);
  }
});

test('a particle does not excuse lower case: Mara McCoy, Mccoy and Dean are not in capitals', () => {
  for (const [name, action] of [['MARA McCOY', 'Mara McCoy waits.'], ['MARA McCOY', 'Mara McCOY waits.'], ['MARA McCOY', 'MARA McCoy waits.'],
    ['Mara McCoy', 'Mara McCoy waits.'], ['McCoy', 'McCoy waits.'], ['McCOY', 'Mccoy waits.'], ['DeSOTO', 'Desoto waits.'], ['DEAN', 'Dean waits.']]) {
    assert.deepEqual(intro(name, action), [['CUE_NOT_INTRODUCED', 3]], `${name}: ${action}`);
  }
});

test('capitals after other particles, lower-case particles and before \u00DF count', () => {
  for (const [name, action] of [['DaSILVA', 'DaSILVA waits.'], ['LoBIANCO', 'LoBIANCO waits.'], ["d'ARCY", "d'ARCY waits."],
    ["D'ARCY", "d\u2019ARCY waits."], ['van BEEK', 'van BEEK waits.'], ['ANNA VAN DER BEEK', 'ANNA van der BEEK waits.'],
    ['GRO\u00DF', 'GRO\u00DF waits.'], ['McGRO\u00DF', "McGRO\u00DF's dog barks."]]) {
    assert.deepEqual(intro(name, action), [], action);
  }
});

test('title case stays not in capitals: Dasilva, Van Beek, Gro\u00DF, and a particle that is the whole name', () => {
  for (const [name, action] of [['DaSILVA', 'Dasilva waits.'], ['DaSILVA', 'DaSilva waits.'], ['LoBIANCO', 'Lobianco waits.'],
    ["d'ARCY", "d'Arcy waits."], ['van BEEK', 'Van Beek waits.'], ['van BEEK', 'van Beek waits.'], ['GRO\u00DF', 'Gro\u00DF waits.'],
    ['GRO\u00DF', 'gro\u00DF waits.'], ['VAN', 'A van waits.'], ['ANNA VAN', 'ANNA van waits.'], ['DE', 'Tour de force.']]) {
    assert.deepEqual(intro(name, action), [['CUE_NOT_INTRODUCED', 3]], `${name}: ${action}`);
  }
});

test('known false positive: a common word before the name counts as the first mention (ROSE, the sun rose)', () => {
  assert.deepEqual(found(M('INT. A - DAY', '', 'The sun rose. ROSE wakes.', '', 'ROSE', 'Hi.')), [['CUE_NOT_INTRODUCED', 3]]);
});

// ---- consistency ------------------------------------------------------------------

test('CUE_INCONSISTENT: SAM and SAMMY, reported on the cue that differs from the introduction', () => {
  const m = fx('conformance/m6-l2-inconsistent-cue');
  assert.deepEqual(found(m), [['CUE_INCONSISTENT', 5]]);
  assert.deepEqual(m.problems[0].params, { name: 'SAMMY', other: 'SAM' });
  assert.deepEqual(char(m, 'SAM').variants, ['SAMMY']);
  assert.deepEqual(char(m, 'SAMMY').variants, ['SAM']);
  assert.deepEqual(char(m, 'JO').variants, []);
});

test('CUE_INCONSISTENT: without an introduction the later name is reported, once', () => {
  const m = M('INT. A - DAY', '', ...speak('MARTHA', 'MARTA', 'MARTA'));
  assert.deepEqual(found(m), [['CUE_INCONSISTENT', 6]]);
});

const reports = (m) => m.problems.filter((p) => p.code === 'CUE_INCONSISTENT').map((p) => [p.params.name, p.params.other]);

test('CUE_INCONSISTENT: a group of similar names recommends one name, never a reported one', () => {
  // MARTA and MARTHE are two edits apart; MARTHA links them
  assert.deepEqual(reports(cast('MARTA', 'MARTHA', 'MARTHE')), [['MARTHA', 'MARTA'], ['MARTHE', 'MARTA']]);
  assert.deepEqual(reports(cast('MARTHE', 'MARTHA', 'MARTA')), [['MARTHA', 'MARTHE'], ['MARTA', 'MARTHE']]);
  assert.deepEqual(reports(cast('MARTHA', 'MARTHE', 'MARTA')), [['MARTHE', 'MARTHA'], ['MARTA', 'MARTHA']]);
  const introduced = M('INT. A - DAY', '', 'MARTHE waits.', '', ...speak('MARTA', 'MARTHA', 'MARTHE'));
  // MARTA only resembles MARTHA, and beats it, so it is not reported itself
  assert.deepEqual(reports(introduced), [['MARTHA', 'MARTHE']]);
});

test('variants: the list of one name is capped at 20', () => {
  const m = cast('ANNA', ...Array.from({ length: 30 }, (_, i) => `ANNA X${i + 10}`));
  assert.equal(m.characters[0].variants.length, 20);
});

test('variants: one name is the start of the other, at any length', () => {
  assert.equal(inconsistent('SAM', 'SAMMY'), true);
  assert.equal(inconsistent('BO', 'BOB'), true);
  assert.equal(inconsistent('MARA', 'MARA SMITH'), true);
});

test('variants: edit distance 1 when both names have 4 or more letters', () => {
  assert.equal(inconsistent('MARTA', 'MARTHA'), true, 'inserted');
  assert.equal(inconsistent('MARTHA', 'MARTA'), true, 'removed');
  assert.equal(inconsistent('JENNY', 'JENNA'), true, 'replaced');
  assert.equal(inconsistent('XAVIER', 'ZAVIER'), true, 'first letter');
  assert.equal(inconsistent('ZOË𝒜𝒜', 'ZOË𝒜𝐵'), true, 'letters outside the BMP');
});

test('variants: distinct names stay distinct (short, two edits, swapped letters)', () => {
  for (const pair of [['DAN', 'DON'], ['TOM', 'TIM'], ['MAN', 'WOMAN'], ['SAM', 'PAM'], ['MARTA', 'MARIE'],
    ['BRIAN', 'BRAIN'], ['IRIS', 'PAUL'], ['ANN', 'JOANN'], ['MR. X', 'MR. Y']]) {
    assert.equal(inconsistent(...pair), false, pair.join('/'));
  }
});

test('known false positives of the plan rule: DAN/DANA, MARK/MARY are reported', () => {
  assert.equal(inconsistent('DAN', 'DANA'), true);
  assert.equal(inconsistent('MARK', 'MARY'), true);
});

const variantsOf = (m) => m.characters.map((c) => c.variants);

test('variants: names that differ only by a number at the end are different people', () => {
  for (const pair of [['GUARD 1', 'GUARD 2'], ['GUARD', 'GUARD 2'], ['COP #1', 'COP #2'], ['COP 1', 'COP 12'],
    ['GUARD1', 'GUARD2'], ['GUARD', 'GUARD2'], ['GUARD', 'GUARD #2'], ['GUARD 1', 'GUARD #2'], ['R2', 'R3']]) {
    for (const names of [pair, [...pair].reverse()]) {
      const m = cast(...names);
      assert.deepEqual([found(m), variantsOf(m)], [[], [[], []]], names.join('/'));
    }
  }
});

test('variants: a number does not excuse names that differ in anything else', () => {
  for (const pair of [['SAM', 'SAMMY 1'], ['JENNY 1', 'JENNA 1'],
    ['GUARD 1', 'GUARD #1'], ['GUARD 1', 'GUARD1'], ['GUARD 1', 'GUARD 01'], ['GUARD 2', 'GUARD A'], ['101', '101A']]) {
    assert.equal(inconsistent(...pair), true, pair.join('/'));
  }
  for (const pair of [['SAM 1', 'SAMMY 1'], ['SAM 1', 'SAMMY 2']]) {
    assert.equal(inconsistent(...pair), false, `two edits: ${pair.join('/')}`);
  }
});

test('variants: two names both introduced in capitals are two people; with one or none they still meet', () => {
  for (const [a, b] of [['SAM', 'SAMMY'], ['DAN', 'DANA'], ['MARTA', 'MARTHA'], ['JENNY', 'JENNA']]) {
    const scene = (intro) => M('INT. A - DAY', '', intro, '', ...speak(a, b));
    const both = scene(`${a} waits. ${b} sits.`);
    assert.deepEqual([found(both), variantsOf(both)], [[], [[], []]], `${a}/${b}`);
    for (const [intro, wrong, right] of [[`${a} waits.`, b, a], [`${b} sits.`, a, b], ['A lamp burns.', b, a]]) {
      const m = scene(intro);
      assert.deepEqual(reports(m), [[wrong, right]], intro);
      assert.deepEqual(variantsOf(m), [[b], [a]], intro);
    }
  }
});

test('variants: a first name is introduced by a mention of the full name, so both count as introduced', () => {
  const m = M('INT. A - DAY', '', 'MARA SMITH waits.', '', ...speak('MARA', 'MARA SMITH'));
  assert.deepEqual([m.characters.map((c) => c.introducedInCaps), found(m)], [[true, true], []]);
});

test('CUE_INCONSISTENT: names told apart are never recommended for each other through a third', () => {
  assert.deepEqual(reports(cast('GUARD 1', 'GUARD A', 'GUARD 2')), [['GUARD A', 'GUARD 1']]);
  assert.deepEqual(reports(cast('GUARD A', 'GUARD 1', 'GUARD 2')), [['GUARD 1', 'GUARD A'], ['GUARD 2', 'GUARD A']]);
  // GUARD 2 cannot take GUARD 1, the group's name, but the introduced GUARD A is a fine one
  const m = M('INT. A - DAY', '', 'GUARD 1 and GUARD A wait.', '', ...speak('GUARD 1', 'GUARD A', 'GUARD 2'));
  assert.deepEqual(reports(m), [['GUARD 2', 'GUARD A']]);
});

// The plan's rule written the slow way: every pair of names is looked at.
const editOne = (a, b) => {
  if (a.length < b.length) [a, b] = [b, a];
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  return a.length - b.length <= 1 && a.slice(i + 1) === b.slice(i + 1 - (a.length - b.length));
};
const fourLetters = (name) => name.replace(/[^A-Z]/g, '').length >= 4;
const alike = (a, b) => a.startsWith(b) || b.startsWith(a) || (fourLetters(a) && fourLetters(b) && editOne(a, b));
const endNumber = (name) => /^(.*?)[ #]*([0-9]*)$/.exec(name).slice(1);
const numberApart = (a, b) => {
  const [stemA, numberA] = endNumber(a), [stemB, numberB] = endNumber(b);
  return stemA === stemB && Number(numberA || -1) !== Number(numberB || -1);
};

test('fuzz: below the limits, the near-duplicates are those of the slow rule less the exceptions', () => {
  const rand = rng(20261225);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const stems = ['SAM', 'SAMMY', 'DAN', 'DANA', 'MARTA', 'MARTHA', 'MARTHE', 'GUARD', 'GUARDS', 'GUAR', 'COP'];
  const tails = ['', '', '', ' 1', ' 2', '1', '2', ' #1', ' #2', ' 01', ' 12', ' A'];
  let pairs = 0, excused = 0;
  for (let round = 0; round < 1500; round++) {
    const names = [...new Set(many(2 + Math.floor(rand() * 7), () => pick(stems) + pick(tails)))];
    const introduced = names.filter(() => rand() < 0.4);
    const m = M('INT. A - DAY', '', `${introduced.join(', ')} wait.`, '', ...speak(...names));
    const caps = new Map(m.characters.map((c) => [c.name, c.introducedInCaps]));
    const similar = (a, b) => {
      if (a === b || !alike(a, b)) return false;
      const apart = (caps.get(a) && caps.get(b)) || numberApart(a, b);
      if (apart) excused++;
      return !apart;
    };
    const label = `round=${round} ${names.join(', ')} | introduced: ${introduced.join(', ')}`;
    for (const c of m.characters) {
      const want = names.filter((other) => similar(c.name, other));
      assert.deepEqual(c.variants, want, label);
      pairs += want.length;
    }
    const wrong = reports(m).map(([name]) => name);
    for (const [name, other] of reports(m)) {
      assert.ok(m.characters.some((c) => c.name === name && c.variants.length), label);
      assert.ok(!wrong.includes(other), label);
      assert.ok(!(caps.get(name) && caps.get(other)) && !numberApart(name, other), label);
    }
  }
  assert.ok(pairs > 1000 && excused > 1000, `${pairs} similar, ${excused} excused`);
});

const numbered = (stem, n) => Array.from({ length: n }, (_, i) => `${stem}${i + 1}`);
const letters = 'BCDFGHJKLMNPQRSTVWXZBCDFGHJKLM';

test('variants: a crowd of numbered names does not use up the limit and hide a real pair', () => {
  // same start (the prefix search) and same place of the one changed letter (the edit search)
  for (const [crowd, a, b] of [
    [numbered('GUARD ', 40), 'GUARD A', 'GUARD B'],
    [numbered('GUARD ', 9), 'GUARD X', 'GUARD Y'],
    [numbered('COP', 40), 'COP', 'COPPER'],
    [numbered('AB', 40), 'AB', 'ABE'],
  ]) {
    const m = cast(...crowd, a, b);
    assert.ok(char(m, b).variants.includes(a), `${a}/${b}`);
    assert.ok(char(m, a).variants.includes(b), `${b}/${a}`);
    for (const name of crowd) assert.ok(!char(m, name).variants.some((v) => crowd.includes(v)), name);
  }
  // the only partner of the longest name is below 25 numbered prefixes of it on the prefix stack
  const ones = Array.from({ length: 26 }, (_, i) => `AB ${'1'.repeat(i + 1)}`);
  assert.deepEqual(char(cast('A', 'AB', ...ones), ones[25]).variants, ['A']);
});

test('variants: a crowd of introduced names does not use up the limit and hide a real pair', () => {
  const crowd = [...new Set(letters)].map((c) => `MART${c}`);
  assert.ok(crowd.length >= 20);
  const intro = `${crowd.join(', ')} wait.`;
  const m = M('INT. A - DAY', '', intro, '', ...speak(...crowd, 'MARTA', 'MARTY'));
  assert.ok(char(m, 'MARTY').variants.includes('MARTA'));
  for (const name of crowd) assert.deepEqual(char(m, name).variants, ['MARTA', 'MARTY'], name);
  // the only partner of the longest name is below 24 introduced prefixes of it on the prefix stack
  const prefixes = Array.from({ length: 25 }, (_, i) => `ZO${'O'.repeat(i)}`);
  const last = `${prefixes[24]}X`;
  const deep = M('INT. A - DAY', '', `${[...prefixes, last].join(', ')} wait.`, '', ...speak('Z', ...prefixes, last));
  assert.deepEqual(char(deep, last).variants, ['Z']);
});

test('variants: thousands of numbered and introduced names stay fast', () => {
  const names = [...numbered('GUARD ', 3000), ...numbered('OFFICER', 3000),
    ...Array.from({ length: 1500 }, (_, i) => `ZED${i.toString(26).toUpperCase().replace(/\d/g, (d) => 'QRSTUVWXYZ'[d])}`)];
  const text = ['INT. A - DAY', '', `${names.join(', ')} wait.`, '', ...speak(...names)].join('\n');
  const parsed = parseFountain(text);
  const started = process.hrtime.bigint();
  buildModel(parsed);
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(ms < 5000, `${ms} ms`);
});

test('the same name in another case, spacing or apostrophe is one character', () => {
  const m = cast("O'BRIEN", 'O’BRIEN', "o'brien", "O'BRIEN  (V.O.)");
  assert.deepEqual([m.characters.length, m.characters[0].cues.length, found(m)], [1, 4, []]);
});

test('composed and decomposed spellings of a cue name are one character', () => {
  const m = cast('\u00C9LODIE', 'E\u0301LODIE');
  assert.deepEqual([m.characters.length, m.characters[0].cues.length, found(m)], [1, 2, []]);
});

test('names that are object keys or regex syntax are ordinary names', () => {
  const names = ['CONSTRUCTOR', '__PROTO__', 'TOSTRING', 'HASOWNPROPERTY', 'A.*(B', 'X+?[', '$^|\\'];
  const m = M('INT. A - DAY', '', 'constructor, __proto__ and toString wait.', '', ...speak(...names));
  assert.deepEqual(m.characters.map((c) => characterKey(c.name)), names.map((n) => characterKey(n.split('(')[0])));
  assert.deepEqual(m.problems.map((p) => p.params.name), ['CONSTRUCTOR', '__PROTO__', 'TOSTRING']);
  assert.equal({}.name, undefined);
});

test('U+2028 and U+2029 inside lines do not break the model', () => {
  const m = M('INT. A\u2028B - DAY #1#', '', 'Marta\u2028types.\u2029INTERCUT', '', 'MARTA', 'Hi\u2028there.');
  assert.deepEqual(found(m), [['CUE_NOT_INTRODUCED', 3]]);
  assert.equal(m.scenes[0].location, 'A B');
  assert.equal(m.stats.hasIntercut, true);
  assert.equal(m.characters[0].words, 2);
});

// ---- scene numbers -------------------------------------------------------------

test('SCENE_NUM_DUPLICATE: reported on the second occurrence, and on each one after it', () => {
  const m = fx('conformance/m8-l2-scene-numbers-duplicate');
  assert.deepEqual(found(m), [['SCENE_NUM_DUPLICATE', 9]]);
  assert.deepEqual(m.problems[0].params, { found: '2', first: 5 });
  const three = M('INT. A - DAY #1a#', '', 'INT. B - DAY #1A#', '', '.C #1a#');
  assert.deepEqual(found(three), [['SCENE_NUM_DUPLICATE', 3], ['SCENE_NUM_DUPLICATE', 5]]);
  assert.deepEqual(found(M('INT. A - DAY #1#', '', 'INT. B - DAY #1A#', '', 'INT. C - DAY')), []);
});

test('problems are sorted by line across the three codes', () => {
  const m = M('INT. A - DAY #1#', '', 'INT. B - DAY #1#', '', ...speak('MARTA', 'MARTHA'), 'Marta waits.');
  assert.deepEqual(found(m), [['SCENE_NUM_DUPLICATE', 3], ['CUE_INCONSISTENT', 8], ['CUE_NOT_INTRODUCED', 11]]);
});

// ---- detection helpers ------------------------------------------------------------

const stats = (...lines) => M('INT. A - DAY', '', ...lines).stats;

test('hasIntercut: INTERCUT in a transition or heading (any case) or in capitals in action', () => {
  assert.equal(stats('> INTERCUT WITH:').hasIntercut, true);
  assert.equal(stats('> Intercut with:').hasIntercut, true);
  assert.equal(stats('We INTERCUT between them.').hasIntercut, true);
  assert.equal(M('.PHONE CALL - intercut', '').stats.hasIntercut, true);
  assert.equal(stats('They intercut the wires.').hasIntercut, false);
  assert.equal(stats('INTERCUTTING is hard.').hasIntercut, false);
  assert.equal(stats('BOB', 'INTERCUT!').hasIntercut, false);
});

test('hasMontage: MONTAGE or SERIES OF SHOTS in a heading (any case) or in capitals in action', () => {
  assert.equal(M('.MONTAGE - MARA TRAINS', '').stats.hasMontage, true);
  assert.equal(M('.Series of shots', '').stats.hasMontage, true);
  assert.equal(stats('BEGIN MONTAGE').hasMontage, true);
  assert.equal(stats('A SERIES  OF SHOTS follows.').hasMontage, true);
  assert.equal(stats('A montage of photos covers the wall.').hasMontage, false);
  assert.equal(stats('= montage later').hasMontage, false);
});

test('hasVO: only the V.O. extension', () => {
  for (const x of ['(V.O.)', '(v.o.)', '(VO)', '(V. O.)', '(V .O.)', '(V.    O.)', '(V   O)', "(V.O.) (CONT'D)", '(V.O., filtered)', "(V.O. CONT'D)", '(on phone, V.O.)']) assert.equal(stats(`BOB ${x}`, 'Hi.').hasVO, true, x);
  for (const x of ['(O.S.)', '(on the radio)', "(CONT'D)", '(VOICE)', '(VOLUME UP)', '(TV ON)']) assert.equal(stats(`BOB ${x}`, 'Hi.').hasVO, false, x);
  assert.equal(stats('A V.O. plays.').hasVO, false);
  const parse = parseFountain(`INT. A - DAY\n\nBOB (V${' '.repeat(100000)}x)\nHi.`);
  const start = performance.now();
  assert.equal(buildModel(parse).stats.hasVO, false);
  assert.ok(performance.now() - start < 1000, 'long whitespace in an extension');
});

test('construct flags: centered, lyric, note, boneyard, page break, scene numbers', () => {
  const keys = ['hasCentered', 'hasLyric', 'hasNote', 'hasBoneyard', 'hasPageBreak', 'hasSceneNumbers'];
  const all = stats('> THE END <', '', '~la la', '', 'Text [[n]]', '', '/* cut */', '', '===', '', 'INT. B - DAY #2#');
  assert.deepEqual(keys.map((k) => all[k]), keys.map(() => true));
  assert.deepEqual(keys.map((k) => stats('Text.')[k]), keys.map(() => false));
});

// ---- totality, determinism, twins, scale -----------------------------------------

test('notes and boneyards are the arrays of the parse, inline ones included', () => {
  const parse = parseFountain('A [[n]] b /* x */.\n\nINT. HALL - DAY\n\n[[own line]]\n\n/* gone */');
  const m = buildModel(parse);
  assert.equal(m.notes, parse.notes);
  assert.equal(m.boneyards, parse.boneyards);
  assert.deepEqual([m.notes.map((n) => n.text), m.boneyards.map((b) => b.text)], [['n', 'own line'], ['x', 'gone']]);
  const empty = M('');
  assert.deepEqual([empty.notes, empty.boneyards], [[], []]);
});

test('empty, refused and odd parse results give an empty model', () => {
  for (const text of ['', '\n\n', '\uFEFF', 'x'.repeat(3 * 1024 * 1024)]) {
    const m = buildModel(parseFountain(text));
    assert.deepEqual([m.titlePage, m.scenes, m.characters, m.outline, m.dualGroups, m.problems], [null, [], [], [], [], []]);
    assert.equal(m.stats.words, 0);
  }
  for (const odd of ['@', '@(V.O.)', '@^', '@ \n x', '#', '=', '.A']) assert.doesNotThrow(() => M(odd, 'Hi.'), odd);
});

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

test('buildModel does not change its input and always gives the same result', () => {
  for (const name of [...listFixtures(''), ...listFixtures('model'), ...listFixtures('conformance')]) {
    const parse = parseFountain(loadFixture(name).lf);
    const before = structuredClone(parse);
    const m = buildModel(deepFreeze(parse));
    assert.deepEqual(parse, before, name);
    assert.deepEqual(buildModel(parse), m, name);
  }
});

test('LF, CRLF and BOM+LF twins give identical models', () => {
  for (const name of [...listFixtures(''), ...listFixtures('model'), ...listFixtures('conformance')]) {
    const t = loadFixture(name);
    const lf = buildModel(parseFountain(t.lf));
    assert.deepEqual(buildModel(parseFountain(t.crlf)), lf, `${name} CRLF`);
    assert.deepEqual(buildModel(parseFountain(t.bom)), lf, `${name} BOM`);
  }
});

test('fuzz: buildModel is total on random and mutated text', () => {
  const seed = Number(process.env.FOUNTAIN_FUZZ_SEED) || 20261219;
  const rounds = Number(process.env.FOUNTAIN_FUZZ_ROUNDS) || 1500;
  const rand = rng(seed);
  const texts = [];
  for (let i = 0; i < rounds; i++) texts.push(randomText(rand));
  for (const name of [...listFixtures(''), ...listFixtures('model'), ...listFixtures('conformance')]) {
    const base = loadFixture(name).lf;
    for (let i = 0; i < 40; i++) texts.push(mutate(base, rand));
    for (let n = 0; n <= base.length; n += 7) texts.push(base.slice(0, n));
  }
  texts.forEach((text, i) => {
    const label = `seed=${seed} case=${i} text=${JSON.stringify(text)}`;
    const parse = parseFountain(text);
    let m;
    assert.doesNotThrow(() => { m = buildModel(parse); }, label);
    for (const p of m.problems) {
      assert.ok(MODEL_CODES.includes(p.code) && p.line >= 1 && p.line <= parse.lineCount && p.message, label);
    }
  });
});

const word = (i) => [...i.toString(26).padStart(4, '0')].map((d) => String.fromCharCode(65 + parseInt(d, 26))).join('');
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const parsed = (lines) => parseFountain(['INT. A - DAY', '', ...lines].join('\n'));
const timed = (parse) => {
  const start = performance.now();
  buildModel(parse);
  return performance.now() - start;
};
// The best times at n and at 4n, taken in turns so that a busy spell on the machine slows both.
// Three rounds, and three more before a case that looks too slow is reported.
const GROWTH_LIMIT = (small) => 10 * Math.max(small, 50);
const growth = (atN, at4n) => {
  let small = Infinity, large = Infinity;
  for (let round = 1; round <= 6; round++) {
    small = Math.min(small, timed(atN));
    large = Math.min(large, timed(at4n));
    if (round % 3 === 0 && large < GROWTH_LIMIT(small)) break;
  }
  return [small, large];
};

// Growth, not speed: four times the input may take about four times as long (quadratic work
// takes sixteen), whatever the machine. 50 ms is the floor below which timing is noise.
test('scale: time grows linearly with hostile inputs', () => {
  const cases = {
    'distinct cues': [2000, (n) => speak(...many(n, (i) => `${word(i)} X`))],
    'shared prefix': [2000, (n) => speak('AB', ...many(n, (i) => `AB${word(i)}`))],
    'one letter apart': [2000, (n) => speak(...many(n, (i) => `ABCD${String.fromCodePoint(0x4e00 + i)}`))],
    'names differing in punctuation': [1000, (n) => ['bob '.repeat(12 * n), '', ...speak(...many(n,
      (i) => `BOB${[...i.toString(8).padStart(5, '0')].map((d) => '.!?:;,%&'[d]).join('')}`))]],
    'many scenes': [2000, (n) => many(n, (i) => [`INT. ${word(i)} - DAY #1#`, '', '# s', '', '[[n]]', '']).flat()],
  };
  for (const [name, [n, lines]] of Object.entries(cases)) {
    timed(parsed(lines(200))); // warm up
    const [small, large] = growth(parsed(lines(n)), parsed(lines(4 * n)));
    assert.ok(large < GROWTH_LIMIT(small), `${name}: ${Math.round(small)} ms, then ${Math.round(large)} ms at 4n`);
  }
});

// Inputs that cannot be scaled up in the same way get a generous absolute limit.
test('scale: very long names, lines and runs of spaces are modelled quickly', () => {
  const inputs = {
    'prefix chain': speak(...many(1000, (i) => 'A'.repeat(i + 1))),
    'long names': speak(...many(100, (i) => `${word(i)}${'B'.repeat(5000)}`)),
    'long action': ['A '.repeat(200000), '', `@${'A '.repeat(10000)}B`, 'Hi.', '', '@A A', 'Hi.'],
    'long whitespace': [`MARTA${' '.repeat(200000)}waits.`, '', `@MARTA${' '.repeat(200000)}X`, 'Hi.'],
  };
  for (const [name, lines] of Object.entries(inputs)) {
    const ms = timed(parsed(lines));
    assert.ok(ms < 5000, `${name}: ${Math.round(ms)} ms`);
  }
});
