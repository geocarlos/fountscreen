import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from '../../src/fountscreen/assets/js/checks/index.js';
import { runRubric } from '../../src/fountscreen/assets/js/validators/rubric.js';
import {
  feedbackForFix, feedbackForBlanks, feedbackForTags, feedbackForRubric, hintLadder, nextHint, solutionState,
  helpMarking, MAX_HINTS, SOLUTION_AFTER,
} from '../../src/fountscreen/assets/js/validators/feedback.js';
import { t } from './helpers/strings.js';

// defect 1: heading with no blank line; defect 2: no second heading; defect 3 (hidden): no transition
const BROKEN = 'INT. KITCHEN - DAY\nMara sits.\n';
const FIXED = 'INT. KITCHEN - DAY\n\nMara sits.\n\nCUT TO:\n\nEXT. YARD - NIGHT\n\nRain.\n';
const DEFECTS = [
  { id: 'd1', label: 'The heading runs into the text', check: { name: 'parse.clean' } },
  { id: 'd2', label: 'The second scene is missing', check: { name: 'heading.count', min: 2 } },
  { id: 'd3', label: 'The transition is missing', hidden: true, check: { name: 'element.count', type: 'transition', min: 1 } },
];
const ctx = (text) => createContext(text, { t });

test('fix: lists fixed and remaining defects with their lines', () => {
  const f = feedbackForFix(ctx(BROKEN), DEFECTS);
  assert.deepEqual([f.total, f.fixed, f.remaining, f.allFixed], [3, 0, 3, false]);
  assert.equal(f.summary, '0 of 3 problems fixed.');
  assert.match(f.items[0].message, /^Line 1/);
  assert.deepEqual(f.items[0].lines, [1]);
});

test('fix: a hidden defect shows no label or location until it is fixed', () => {
  const d3 = DEFECTS[2];
  const h = feedbackForFix(ctx(BROKEN), [d3]).items[0];
  assert.deepEqual([h.hidden, h.label, h.issues, h.locations, h.lines, h.messages], [true, '', [], [], [], []]);
  assert.match(h.message, /still hidden/);
  const done = feedbackForFix(ctx(FIXED), [d3]).items[0];
  assert.deepEqual([done.hidden, done.label, done.fixed], [false, 'The transition is missing', true]);
});

test('fix: partial progress, newlyFixed and the all-fixed state', () => {
  const f1 = feedbackForFix(ctx('INT. KITCHEN - DAY\n\nMara sits.\n'), DEFECTS);
  assert.deepEqual(f1.items.map((i) => i.fixed), [true, false, false]);
  assert.deepEqual(f1.newlyFixed, ['d1']);
  const f2 = feedbackForFix(ctx(FIXED), DEFECTS, { previouslyFixed: ['d1'] });
  assert.equal(f2.allFixed, true);
  assert.deepEqual(f2.newlyFixed, ['d2', 'd3']);
  assert.deepEqual(f2.items.map((i) => i.message), ['', '', '']);
});

test('fix: an exercise can override the text of a problem code', () => {
  const f = feedbackForFix(ctx(BROKEN), [DEFECTS[0]], { overrides: { HEAD_NO_BLANK_AFTER: 'Add a blank line under line {line}.' } });
  assert.equal(f.items[0].message, 'Add a blank line under line 1.');
});

test('fix: no defects is never "all fixed"; bad entries do not throw', () => {
  assert.equal(feedbackForFix(ctx(FIXED), []).allFixed, false);
  assert.equal(feedbackForFix(ctx(FIXED), undefined).total, 0);
  const f = feedbackForFix(ctx(FIXED), [null, { id: 'x', check: { name: 'nope.nope' } }, { check: undefined }]);
  assert.deepEqual([f.total, f.fixed, f.items[1].id], [2, 0, 'd2']);
  assert.match(f.items[0].message, /no check called nope\.nope/);
});

test('fix: works without a translator (structured data only)', () => {
  const f = feedbackForFix(createContext(BROKEN), [DEFECTS[0]]);
  assert.deepEqual([f.summary, f.items[0].fixed, f.items[0].message, f.items[0].lines], ['', false, '', [1]]);
});

test('fill: per-blank map with correct, wrong and empty', () => {
  const f = feedbackForBlanks({ b1: { ok: true, value: 'C' }, b2: { ok: false, value: 'c' }, b3: { ok: false, value: '  ' }, b4: { ok: true, value: ' ' }, b5: false, b6: { ok: false, value: 'x', message: 'Use capitals.' } }, { t });
  assert.deepEqual(Object.values(f.blanks).map((b) => b.status), ['correct', 'wrong', 'empty', 'empty', 'wrong', 'wrong']);
  assert.equal(f.blanks.b2.message, 'Blank b2 is not right yet. Check it and try again.');
  assert.equal(f.blanks.b3.message, 'Blank b3 is empty. Type an answer.');
  assert.equal(f.blanks.b6.message, 'Use capitals.');
  assert.deepEqual([f.correct, f.total, f.allCorrect, f.summary], [1, 6, false, '1 of 6 blanks are right.']);
  assert.equal(feedbackForBlanks({ a: { ok: true } }).allCorrect, true);
  assert.equal(feedbackForBlanks({}).allCorrect, false);
  assert.equal(feedbackForBlanks(null).total, 0);
});

test('tag: per line status, wrong lines name the right type', () => {
  const f = feedbackForTags([
    { line: 1, chosen: 'scene_heading', expected: 'scene_heading' },
    { line: 3, chosen: 'action', expected: 'scene_heading' },
    { line: 5, chosen: '', expected: 'character' },
    null,
  ], { t });
  assert.deepEqual(f.lines.map((l) => [l.line, l.status]), [[1, 'correct'], [3, 'wrong'], [5, 'empty']]);
  assert.deepEqual(f.lines.map((l) => l.message), ['', 'Line 3 is scene heading.', 'Line 5 has no label yet.']);
  assert.deepEqual([f.correct, f.total, f.allCorrect, f.summary], [1, 3, false, '1 of 3 lines are labelled correctly.']);
  assert.equal(feedbackForTags([]).allCorrect, false);
  assert.equal(feedbackForTags(undefined).total, 0);
});

test('rubric feedback: per-criterion rows, summary and bonus line', () => {
  const r = runRubric(ctx(BROKEN), [
    { check: 'text.contains', args: { text: 'Mara' }, label: 'Names Mara' },
    { check: 'parse.clean', label: 'No format errors', failMessage: 'Check the heading.' },
    { check: 'heading.count', args: { min: 2 }, label: 'Two scenes', stretch: true },
  ]);
  const f = feedbackForRubric(r, { t });
  assert.deepEqual([f.passed, f.summary, f.bonus], [false, '1 of 2 goals met.', 'Bonus: 0 of 1 extra goals met. These are optional.']);
  assert.deepEqual(f.items.map((i) => [i.label, i.ok, i.stretch, i.coaching]), [['Names Mara', true, false, false], ['No format errors', false, false, false], ['Two scenes', false, true, false]]);
  assert.equal(f.items[1].message, 'Check the heading.');
  assert.equal(feedbackForRubric(runRubric(ctx(FIXED), [{ check: 'parse.clean' }]), { t }).bonus, '');
  assert.equal(feedbackForRubric(undefined).passed, false);
});

test('hint ladder: opens one hint at a time and stops at the end', () => {
  const hints = ['one', 'two', 'three'];
  assert.deepEqual(hintLadder(hints, 0, { t }), { total: 3, shown: 0, visible: [], canReveal: true, exhausted: false, label: '' });
  assert.deepEqual(hintLadder(hints, 2, { t }).visible, ['one', 'two']);
  assert.equal(hintLadder(hints, 2, { t }).label, 'Hint 2 of 3');
  let state = 0;
  const seen = [];
  for (let i = 0; i < 6; i += 1) {
    const n = nextHint(hints, state, { t });
    seen.push(n.hint);
    state = n.ladder.shown;
  }
  assert.deepEqual(seen, ['one', 'two', 'three', null, null, null]);
  assert.equal(state, 3);
  const end = nextHint(hints, 3, { t });
  assert.equal(end.ladder.exhausted, true);
  assert.equal(end.ladder.canReveal, false);
  assert.match(end.message, /no more hints/);
  assert.equal(nextHint(hints, 1, { t }).message, '');
});

test('hint ladder: past the end, odd counts and odd hints', () => {
  const hints = ['a', 'b', 'c'];
  assert.equal(hintLadder(hints, 99).shown, 3);
  for (const n of [-1, NaN, undefined, null, '2', Infinity, -Infinity]) {
    const shown = hintLadder(hints, n).shown;
    assert.ok(shown === 0 || shown === 3, String(n));
  }
  assert.equal(hintLadder(hints, -1).shown, 0);
  assert.equal(hintLadder(hints, 1.9).shown, 1);
  // at most MAX_HINTS, text only
  assert.equal(MAX_HINTS, 3);
  assert.equal(hintLadder(['a', 'b', 'c', 'd', 'e'], 9).total, 3);
  assert.deepEqual(hintLadder(['a', '', '  ', 5, null, 'b'], 9).visible, ['a', 'b']);
  // no hints at all
  for (const h of [undefined, null, [], 'x', {}]) {
    const l = hintLadder(h, 1);
    assert.deepEqual([l.total, l.shown, l.canReveal, l.exhausted], [0, 0, false, false]);
    assert.deepEqual(nextHint(h, 0), { hint: null, ladder: l, message: '' });
  }
});

test('show solution is offered exactly at the third failed check and can always be requested', () => {
  assert.equal(SOLUTION_AFTER, 3);
  assert.deepEqual([0, 1, 2, 3, 4, 10].map((n) => solutionState(n).offered), [false, false, false, true, true, true]);
  assert.deepEqual([0, 1, 2, 3, 4, 10].map((n) => solutionState(n).requestable), [true, true, true, true, true, true]);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => solutionState(n).failsLeft), [3, 2, 1, 0, 0]);
  assert.equal(solutionState(2, { t }).message, 'The solution is offered after 1 more failed check. You can ask for it now.');
  assert.equal(solutionState(0, { t }).message, 'The solution is offered after 3 more failed checks. You can ask for it now.');
  assert.equal(solutionState(3, { t }).message, 'You can show the solution now.');
  for (const bad of [-5, NaN, undefined, null, 'three', 2.9, Infinity]) {
    const s = solutionState(bad);
    assert.equal(s.offered, false, String(bad));
    assert.equal(s.requestable, true, String(bad));
  }
  assert.equal(solutionState(3.0).offered, true);
});


test('completed_with_help input: skip only after three failed checks', () => {
  assert.deepEqual(helpMarking({ passed: true, failedChecks: 0 }), { status: 'passed', helped: false, skipAllowed: false, reason: 'passed' });
  assert.deepEqual(helpMarking({ passed: true, failedChecks: 2 }).helped, false);
  assert.equal(helpMarking({ skipped: true, failedChecks: 2 }).status, 'incomplete');
  assert.equal(helpMarking({ skipped: true, failedChecks: 2 }).reason, 'skip_too_early');
  assert.deepEqual(helpMarking({ skipped: true, failedChecks: 3 }), { status: 'completed_with_help', helped: true, skipAllowed: true, reason: 'skipped_after_failures' });
  assert.equal(helpMarking({ skipped: true, failedChecks: 7 }).status, 'completed_with_help');
  assert.equal(helpMarking({ passed: true, solutionShown: true, failedChecks: 3 }).status, 'completed_with_help');
  assert.equal(helpMarking({ passed: true, solutionShown: true, failedChecks: 3 }).reason, 'solution_shown');
  assert.equal(helpMarking({ failedChecks: 5 }).status, 'incomplete');
  assert.equal(helpMarking({ failedChecks: 5 }).reason, 'open');
  assert.equal(helpMarking({ failedChecks: 5 }).skipAllowed, true);
  for (const bad of [undefined, null, 'x', 7, []]) assert.equal(helpMarking(bad).status, 'incomplete');
});

test('null opts are tolerated everywhere', () => {
  assert.equal(feedbackForFix(ctx(FIXED), DEFECTS, null).total, 3);
  assert.equal(feedbackForBlanks({ a: { ok: true } }, null).allCorrect, true);
  assert.equal(feedbackForTags([], null).total, 0);
  assert.equal(feedbackForRubric(undefined, null).passed, false);
  assert.equal(hintLadder(['a'], 1, null).shown, 1);
  assert.equal(nextHint(['a'], 0, null).hint, 'a');
  assert.equal(solutionState(3, null).offered, true);
});
