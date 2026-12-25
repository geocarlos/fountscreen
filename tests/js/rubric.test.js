import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext } from '../../src/fountscreen/assets/js/checks/index.js';
import { runRubric, dedupeIssues } from '../../src/fountscreen/assets/js/validators/rubric.js';
import { render } from '../../src/fountscreen/assets/js/validators/messages.js';
import { t } from './helpers/strings.js';

const GOOD = 'INT. KITCHEN - DAY\n\nMARA sits.\n\nMARA\nHello.\n';
const BROKEN = 'INT. KITCHEN - DAY\nMara sits.\n'; // HEAD_NO_BLANK_AFTER on line 1

// P passes on GOOD (one heading), F fails on it (not two)
const P = (extra = {}) => ({ check: 'heading.count', args: { min: 1 }, label: 'Has a heading', ...extra });
const F = (extra = {}) => ({ check: 'heading.count', args: { min: 2 }, label: 'Has two headings', ...extra });
const CLEAN = (extra = {}) => ({ check: 'parse.clean', label: 'No format errors', ...extra });
const run = (items, opts, text = GOOD, options = { t }) => runRubric(createContext(text, options), items, opts);
const codes = (r) => r.problems.map((p) => p.code);

test('a rubric where everything passes', () => {
  const r = run([P({ weight: 2 }), { check: 'parse.clean', weight: 3 }]);
  assert.equal(r.passed, true);
  assert.deepEqual([r.score, r.max, r.ratio, r.percent], [5, 5, 1, 100]);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.results.map((x) => [x.label, x.ok, x.weight, x.message]), [['Has a heading', true, 2, ''], ['parse.clean', true, 3, '']]);
});

test('default pass needs every counted item, whatever the weights', () => {
  const r = run([P({ weight: 100 }), F({ weight: 1 })]);
  assert.equal(r.passed, false);
  assert.equal(r.ratio, 100 / 101);
});

test('a failing required item blocks the pass even when the score is high', () => {
  const r = run([P({ weight: 10 }), F({ required: true, weight: 1 })], { passAt: 0.5 });
  assert.equal(r.ratio > 0.9, true);
  assert.equal(r.requiredFailed, 1);
  assert.equal(r.passed, false);
});

test('with passAt a failing item that is not required only lowers the score', () => {
  assert.equal(run([P({ weight: 3 }), F({ weight: 1 })], { passAt: 0.7 }).passed, true);
  assert.equal(run([P({ weight: 1 }), F({ weight: 1 })], { passAt: 0.7 }).passed, false);
});

test('70 percent of six equal weights means 5 of 6', () => {
  const six = (ok) => Array.from({ length: 6 }, (_, i) => (i < ok ? P() : F()));
  assert.equal(run(six(4), { passAt: 0.7 }).passed, false);
  assert.equal(run(six(5), { passAt: 0.7 }).passed, true);
});

test('stretch items add bonus only: they never block and never count towards the score', () => {
  let r = run([P(), F({ stretch: true, weight: 5 })]);
  assert.deepEqual([r.passed, r.score, r.max, r.bonus, r.bonusMax], [true, 1, 1, 0, 5]);
  r = run([P(), P({ stretch: true, weight: 5 })]);
  assert.deepEqual([r.passed, r.score, r.max, r.bonus, r.bonusMax], [true, 1, 1, 5, 5]);
  // required:false is the content spelling of stretch
  r = run([P(), F({ required: false })]);
  assert.equal(r.passed, true);
  assert.equal(r.results[1].stretch, true);
  assert.equal(run([F(), P({ stretch: true })]).passed, false);
});

test('coaching items never gate, even when marked required, and never count towards the score', () => {
  for (const opts of [undefined, { passAt: 0.7 }, { passAt: 1 }]) {
    const r = run([P(), F({ coaching: true, required: true, weight: 9 })], opts);
    assert.deepEqual([r.passed, r.score, r.max, r.bonusMax, r.requiredFailed], [true, 1, 1, 9, 0]);
    assert.deepEqual([r.results[1].coaching, r.results[1].required, r.results[1].ok], [true, false, false]);
  }
  // a coaching pass cannot rescue a failing item
  assert.equal(run([F(), P({ coaching: true })]).passed, false);
  const only = run([P({ coaching: true })]);
  assert.equal(only.passed, false);
  assert.ok(codes(only).includes('no_required'));
});

test('weighted threshold: 69 and 69.9 percent fail, 70 passes; float weights do not move it', () => {
  const mk = (a, b) => [P({ weight: a }), F({ weight: b })];
  assert.equal(run(mk(69, 31), { passAt: 0.7 }).passed, false);
  assert.equal(run(mk(70, 30), { passAt: 0.7 }).passed, true);
  assert.equal(run(mk(69.9, 30.1), { passAt: 0.7 }).passed, false);
  assert.equal(run(mk(70, 30), { passAt: 0.7 }).percent, 70);
  const near = run(mk(6996, 3004), { passAt: 0.7 });
  assert.deepEqual([near.passed, near.percent], [false, 69.9]);
  const r = run([P({ weight: 0.1 }), P({ weight: 0.2 }), P({ weight: 0.4 }), F({ weight: 0.3 })], { passAt: 0.7 });
  assert.equal(r.passed, true);
  assert.equal(run([P(), P(), F()]).percent, 66.6);
});

test('a failed item names its line and renders the check message', () => {
  const r = run([CLEAN()], undefined, BROKEN);
  assert.equal(r.passed, false);
  assert.match(r.results[0].message, /Line 1/);
  assert.equal(r.results[0].issues[0].location.line, 1);
  assert.deepEqual(r.results[0].details, [r.results[0].message]);
});

test('failMessage wins over the check message, which stays in details', () => {
  const r = run([CLEAN({ failMessage: 'Check the heading.' })], undefined, BROKEN);
  assert.equal(r.results[0].message, 'Check the heading.');
  assert.match(r.results[0].details[0], /Line 1/);
  assert.match(run([CLEAN({ failMessage: '   ' })], undefined, BROKEN).results[0].message, /Line 1/);
  assert.equal(run([P({ failMessage: 'nope' })]).results[0].message, '');
});

test('without a translator the message falls back to the label, never to an empty text', () => {
  const r = run([CLEAN()], undefined, BROKEN, {});
  assert.equal(r.results[0].message, 'No format errors');
  assert.deepEqual(r.results[0].details, []);
  assert.equal(r.results[0].issues.length, 1);
});

test('empty, missing and malformed rubrics never pass', () => {
  for (const items of [[], undefined, null, 'x', {}]) {
    const r = run(items);
    assert.equal(r.passed, false, JSON.stringify(items));
    assert.equal(r.max, 0);
    assert.ok(codes(r).includes('no_required'));
  }
  assert.ok(codes(run([])).includes('empty'));
  assert.ok(codes(run(null)).includes('items_not_list'));
});

test('an all-stretch rubric never passes but still scores the bonus', () => {
  const r = run([P({ stretch: true, weight: 2 }), F({ stretch: true })]);
  assert.equal(r.passed, false);
  assert.deepEqual([r.bonus, r.bonusMax, r.score, r.max], [2, 3, 0, 0]);
  assert.equal(run([P({ stretch: true })], { passAt: 0.7 }).passed, false);
});

test('weight 0 items count as present but add nothing', () => {
  assert.equal(run([P({ weight: 0 }), P({ weight: 0 })]).passed, true);
  assert.equal(run([P({ weight: 0 }), F({ weight: 0 })], { passAt: 0.7 }).passed, false);
  assert.equal(run([P({ weight: 1 }), F({ weight: 0 })], { passAt: 1 }).passed, true);
});

test('bad weights count as 0 and are reported', () => {
  for (const w of [-1, NaN, Infinity, '2', null, {}, [], true]) {
    const r = run([P({ weight: w }), P()]);
    assert.equal(r.results[0].weight, 0, String(w));
    assert.equal(r.problems.find((p) => p.code === 'bad_weight').index, 0);
    assert.equal(r.max, 1);
  }
});

test('passAt outside 0..1 or not a number is ignored and reported', () => {
  for (const v of [1.5, -0.1, NaN, '0.7', 70, Infinity]) {
    const r = run([P(), F()], { passAt: v });
    assert.deepEqual([r.passAt, r.passed], [null, false], String(v));
    assert.ok(codes(r).includes('bad_pass_at'), String(v));
  }
  assert.equal(run([P()], { passAt: 1.5 }).passed, true);
  assert.equal(run([P(), F()], { passAt: 0 }).passed, true);
  assert.equal(run([P(), F()], { passAt: null }).passAt, null);
});

test('unknown checks, items without a check, bad items and bad arguments fail without throwing', () => {
  let r = run([{ check: 'heading.nonsense', label: 'Odd' }]);
  assert.match(r.results[0].message, /no check called heading\.nonsense/);
  r = run([{ label: 'No check' }, P()]);
  assert.equal(r.results[0].ok, false);
  assert.ok(codes(r).includes('no_check'));
  r = run([null, 5, 'x', [], P()]);
  assert.equal(r.passed, false);
  assert.equal(codes(r).filter((c) => c === 'bad_item').length, 4);
  assert.equal(r.requiredFailed, 4);
  assert.equal(r.results[0].message, 'Item 1 is not set up correctly.');
  assert.match(run([{ check: 'heading.count', args: {} }]).results[0].message, /min/);
  r = runRubric(null, [P()]);
  assert.equal(r.passed, false);
  assert.equal(runRubric(undefined, undefined).passed, false);
});

test('a malformed item can never make runRubric throw', () => {
  const evil = { get check() { throw new Error('getter'); }, label: 'Evil' };
  const evilArgs = { check: 'heading.count', get args() { throw new Error('args'); } };
  const late = { check: 'heading.count', args: { min: 1 }, get label() { throw new Error('label'); } };
  const r = run([evil, evilArgs, late, P()]);
  assert.equal(r.passed, false);
  assert.equal(r.results.length, 4);
  assert.deepEqual([r.score, r.max], [1, 1]);
});

test('check may be an object, args merge over it, and the item is not changed', () => {
  const item = { check: { name: 'heading.count', min: 2 }, args: { min: 1 }, label: 'Merged' };
  const copy = JSON.stringify(item);
  assert.equal(run([item]).results[0].ok, true);
  assert.equal(JSON.stringify(item), copy);
  assert.equal(run([{ check: { name: 'heading.count', min: 2 } }]).results[0].ok, false);
});

test('an empty text never passes a rubric (no vacuous pass)', () => {
  assert.equal(run([CLEAN()], undefined, '').passed, false);
});

test('duplicate issues are shown once; distinct locations stay', () => {
  const a = { messageKey: 'check.x', location: { line: 3 }, params: { line: 3 } };
  const b = { messageKey: 'check.x', location: { line: 4 }, params: { line: 4 } };
  assert.equal(dedupeIssues([a, { ...a }, b, null, 7]).length, 2);
  assert.deepEqual(dedupeIssues(undefined), []);
});

test('render: exercise overrides by code, else the string, else the code', () => {
  const issue = { code: 'CUE_LOWERCASE', messageKey: 'check.code.CUE_LOWERCASE', params: { line: 4 }, location: { line: 4 } };
  assert.equal(render(issue, t), 'Line 4 looks like a character cue but is not in capitals.');
  assert.equal(render(issue, t, { CUE_LOWERCASE: 'Capitals on line {line}, {who}.' }), 'Capitals on line 4, {who}.');
  assert.equal(render({ code: 'X', messageKey: 'check.nope' }, t), 'X');
  assert.equal(render(issue), 'CUE_LOWERCASE');
  // The app's `t` gives back a string for a missing key: an issue without a key must still show its code.
  assert.equal(render({ code: 'HEAD_NO_BLANK_AFTER' }, (key) => String(key)), 'HEAD_NO_BLANK_AFTER');
  assert.equal(render(null), '');
});
