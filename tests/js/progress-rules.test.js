import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateProgress, reviewQueue, lessonState, checkpointState, checkpointScore, checkpointPassed, normalizeManifest,
  isModuleId, isLessonId, isCheckpointId, isStepId, parseId, CHECKPOINT_PASS, outcomeEvidence, OUTCOMES,
} from '../../src/fountscreen/assets/js/validators/progress-rules.js';

const L = (id, steps, extra = {}) => ({ id, steps: steps.map((s) => (typeof s === 'string' ? { id: `${id}-${s}`, required: true } : { id: `${id}-${s.id}`, required: s.required })), ...extra });
const MANIFEST = {
  modules: [
    { id: 'm1', lessons: [L('m1-l1', ['s1', 's2']), L('m1-l2', ['s1'])] },
    { id: 'm2', lessons: [L('m2-l1', ['s1'])], checkpoint: L('m2-cp', ['s1', 's2']) },
    { id: 'm3', lessons: [L('m3-l1', ['s1']), L('m3-l2', ['s1'], { optional: true }), L('m3-l3', ['s1'])], checkpoint: L('m3-cp', ['s1']) },
    { id: 'm4', lessons: [L('m4-l1', ['s1'])] },
    { id: 'm5', lessons: [L('m5-l1', ['s1'])] },
  ],
};
const step = (passed = true, helped = false) => ({ passed, attempts: 1, helped });
// lesson(id, 's1', ['s2', passed, helped]) builds a progress record
const lesson = (id, ...ks) => ({ steps: Object.fromEntries(ks.map((k) => [`${id}-${Array.isArray(k) ? k[0] : k}`, Array.isArray(k) ? step(...k.slice(1)) : step()])) });
const doneM1 = { 'm1-l1': lesson('m1-l1', 's1', 's2'), 'm1-l2': lesson('m1-l2', 's1') };
const doneM2 = { ...doneM1, 'm2-l1': lesson('m2-l1', 's1') };
const cp = (best, passed = best >= 0.7) => ({ best, passed, attempts: [{ at: 'x', score: best }] });
const flat = (ev) => Object.fromEntries(Object.values(ev.lessons).map((l) => [l.id, l.unlocked ? l.status : `locked:${l.lockedBy}`]));

test('ids: ASCII, from 1, no leading zeros', () => {
  for (const ok of ['m1', 'm10']) assert.ok(isModuleId(ok));
  for (const bad of ['m0', 'm03', 'm100', 'M1', 'm1 ', 'm١']) assert.ok(!isModuleId(bad), bad);
  assert.ok(isLessonId('m3-l3') && isLessonId('m10-l12'));
  for (const bad of ['m1-l0', 'm3-l03', 'm0-l1', 'm3-l', 'm3-cp']) assert.ok(!isLessonId(bad), bad);
  assert.ok(isCheckpointId('m3-cp') && !isCheckpointId('m0-cp') && !isCheckpointId('m3-cp1'));
  assert.ok(isStepId('m3-l3-s1') && isStepId('m3-cp-s2') && !isStepId('m3-l3-s0') && !isStepId('m3-l3-s01') && !isStepId('m3-s1'));
  assert.deepEqual(parseId('m3-l3-s2'), { kind: 'step', module: 3, parent: 'm3-l3', step: 2 });
  assert.equal(parseId('m03'), null);
  assert.equal(parseId(7), null);
});

test('lesson status derives from required steps', () => {
  const l = L('m1-l1', ['s1', 's2', { id: 's3', required: false }]);
  assert.equal(lessonState(l, undefined).status, 'not_started');
  assert.equal(lessonState(l, lesson('m1-l1', 's1')).status, 'in_progress');
  assert.equal(lessonState(l, lesson('m1-l1', 's1', 's2')).status, 'completed');
  assert.equal(lessonState(l, lesson('m1-l1', 's1', ['s2', true, true])).status, 'completed_with_help');
  // help on a stretch step does not count; a step that was not passed is not "helped"
  assert.equal(lessonState(l, lesson('m1-l1', 's1', 's2', ['s3', true, true])).status, 'completed');
  assert.equal(lessonState(l, lesson('m1-l1', 's1', ['s2', false, true])).status, 'in_progress');
});

test('derived status ignores a stale stored status: a step added later re-opens the lesson', () => {
  const rec = { status: 'completed', steps: lesson('m1-l1', 's1').steps };
  assert.equal(lessonState(L('m1-l1', ['s1']), rec).status, 'completed');
  assert.equal(lessonState(L('m1-l1', ['s1', 's2']), rec).status, 'in_progress');
  // a step replaced in the manifest: the stored record of the removed step is ignored
  assert.equal(lessonState(L('m1-l1', ['s2']), rec).status, 'not_started');
  const ev = evaluateProgress({ modules: [{ id: 'm1', lessons: [L('m1-l1', ['s1', 's2']), L('m1-l2', ['s1'])] }] }, { lessons: { 'm1-l1': rec } });
  assert.equal(ev.lessons['m1-l1'].status, 'in_progress');
  assert.equal(ev.lessons['m1-l2'].unlocked, false);
  assert.equal(ev.lessons['m1-l2'].lockedBy, 'm1-l1');
});

test('a lesson with only optional steps, or none left, never blocks', () => {
  const only = L('m1-l1', [{ id: 's1', required: false }]);
  assert.equal(lessonState(only, undefined).blocking, false);
  assert.equal(lessonState(only, lesson('m1-l1', 's1')).status, 'completed');
  assert.equal(lessonState(only, undefined).status, 'not_started');
  const empty = L('m1-l1', []);
  assert.equal(lessonState(empty, { status: 'completed_with_help', steps: {} }).status, 'completed_with_help');
  assert.equal(lessonState(empty, { status: 'in_progress', steps: {} }).status, 'not_started');
  const ev = evaluateProgress({ modules: [{ id: 'm1', lessons: [only, L('m1-l2', ['s1'])] }] }, {});
  assert.equal(ev.lessons['m1-l2'].unlocked, true);
  assert.equal(ev.next, 'm1-l2');
  // all steps of a lesson removed from the manifest while progress remains
  const gone = evaluateProgress({ modules: [{ id: 'm1', lessons: [L('m1-l1', []), L('m1-l2', ['s1'])] }] }, { lessons: { 'm1-l1': lesson('m1-l1', 's1') } });
  assert.equal(gone.lessons['m1-l2'].unlocked, true);
  assert.deepEqual(gone.unknown.steps, ['m1-l1-s1']);
});

test('lessons unlock in order inside a module; started lessons are never re-locked', () => {
  assert.deepEqual(flat(evaluateProgress(MANIFEST, {})), {
    'm1-l1': 'not_started', 'm1-l2': 'locked:m1-l1', 'm2-l1': 'locked:m1', 'm3-l1': 'locked:m1', 'm3-l2': 'locked:m1', 'm3-l3': 'locked:m1',
    'm4-l1': 'locked:m1', 'm5-l1': 'locked:m1',
  });
  const ev = evaluateProgress(MANIFEST, { lessons: { 'm1-l1': lesson('m1-l1', 's1', 's2') } });
  assert.equal(ev.lessons['m1-l2'].unlocked, true);
  assert.equal(ev.next, 'm1-l2');
  // a step added to m1-l1 re-opens it, but m1-l2 already has progress and stays reachable
  const m = { modules: [{ id: 'm1', lessons: [L('m1-l1', ['s1', 's9']), L('m1-l2', ['s1'])] }] };
  const ev2 = evaluateProgress(m, { lessons: { 'm1-l1': lesson('m1-l1', 's1'), 'm1-l2': lesson('m1-l2', 's1') } });
  assert.equal(ev2.lessons['m1-l1'].status, 'in_progress');
  assert.equal(ev2.lessons['m1-l2'].unlocked, true);
});

test('optional lessons never block the next lesson, the checkpoint or the module', () => {
  const snap = { lessons: { ...doneM2, 'm3-l1': lesson('m3-l1', 's1') }, checkpoints: { 'm2-cp': cp(1) } };
  const ev = evaluateProgress(MANIFEST, snap);
  assert.equal(ev.lessons['m3-l2'].unlocked, true); // the optional lesson opens in order
  assert.equal(ev.lessons['m3-l3'].unlocked, true); // but m3-l3 does not wait for it
  const done = evaluateProgress(MANIFEST, { lessons: { ...snap.lessons, 'm3-l3': lesson('m3-l3', 's1') }, checkpoints: { 'm2-cp': cp(1), 'm3-cp': cp(0.8) } });
  assert.equal(done.modules[2].cleared, true);
  assert.equal(done.modules[2].status, 'completed');
  assert.equal(done.lessons['m3-l2'].status, 'not_started');
});

test('every module opens in order, once the blocking lessons of all earlier modules are done', () => {
  const m3lessons = { ...doneM2, 'm3-l1': lesson('m3-l1', 's1'), 'm3-l3': lesson('m3-l3', 's1') };
  let ev = evaluateProgress(MANIFEST, { lessons: { ...doneM2, 'm3-l1': lesson('m3-l1', 's1') }, checkpoints: { 'm2-cp': cp(0.9) } });
  assert.equal(ev.modules[2].unlocked, true);
  assert.equal(ev.modules[3].unlocked, false); // m3-l3 is still open
  assert.equal(ev.modules[3].lockedBy, 'm3');
  assert.equal(ev.lessons['m4-l1'].lockedBy, 'm3');
  // all Module 3 lessons done, checkpoint 3 not taken: Module 3 is not cleared, but Module 4 is open and Module 5 is not
  ev = evaluateProgress(MANIFEST, { lessons: m3lessons, checkpoints: { 'm2-cp': cp(0.9) } });
  assert.equal(ev.modules[2].cleared, false);
  assert.deepEqual([ev.modules[3].unlocked, ev.modules[4].unlocked], [true, false]);
  assert.equal(ev.modules[4].lockedBy, 'm4');
  ev = evaluateProgress(MANIFEST, { lessons: m3lessons, checkpoints: { 'm2-cp': cp(0.9), 'm3-cp': cp(0.7) } });
  assert.equal(ev.modules[2].status, 'completed');
  assert.equal(ev.modules[2].cleared, true);
  assert.equal(ev.lessons['m5-l1'].unlocked, false); // Module 5 waits for Module 4
  assert.equal(ev.lessons['m5-l1'].lockedBy, 'm4');
  assert.equal(evaluateProgress(MANIFEST, { lessons: { 'm1-l1': lesson('m1-l1', 's1') } }).modules[1].unlocked, false);
  assert.equal(evaluateProgress(MANIFEST, { lessons: { 'm4-l1': lesson('m4-l1', 's1') } }).modules[3].unlocked, true);
});

test('a failed checkpoint does not lock the next module; it only keeps its own module from being cleared', () => {
  // Module 2 lessons done, checkpoint 2 failed at 0.5: Module 3 is open, Module 2 is not complete
  const ev = evaluateProgress(MANIFEST, { lessons: doneM2, checkpoints: { 'm2-cp': cp(0.5) } });
  assert.equal(ev.modules[1].cleared, false);
  assert.equal(ev.modules[1].status, 'in_progress');
  assert.equal(ev.modules[1].checkpoint.status, 'in_progress');
  assert.equal(ev.modules[2].unlocked, true);
  assert.equal(ev.lessons['m3-l1'].unlocked, true);
  // ...and the checkpoint is what `next` suggests, ahead of Module 3
  assert.equal(ev.next, 'm2-cp');
  // never taken at all: same
  const none = evaluateProgress(MANIFEST, { lessons: doneM2 });
  assert.equal(none.modules[2].unlocked, true);
  assert.equal(none.next, 'm2-cp');
  // 70 percent clears it
  assert.equal(evaluateProgress(MANIFEST, { lessons: doneM2, checkpoints: { 'm2-cp': cp(0.7) } }).modules[1].cleared, true);
});

test('the checkpoint unlocks after the blocking lessons of its module', () => {
  let ev = evaluateProgress(MANIFEST, { lessons: doneM1 });
  assert.equal(ev.modules[1].checkpoint.unlocked, false);
  assert.equal(ev.modules[1].checkpoint.lockedBy, 'm2-l1');
  ev = evaluateProgress(MANIFEST, { lessons: doneM2 });
  assert.equal(ev.modules[1].checkpoint.unlocked, true);
  assert.equal(ev.next, 'm2-cp');
});

test('checkpoint threshold: 69 percent fails, 70 passes, float weights do not flip the boundary', () => {
  assert.equal(CHECKPOINT_PASS, 0.7);
  assert.equal(checkpointPassed(0.69), false);
  assert.equal(checkpointPassed(0.7), true);
  assert.equal(checkpointPassed(0.7 - 1e-12), true);
  assert.equal(checkpointPassed(0.6999), false);
  for (const bad of [NaN, Infinity, -1, 1.5, '0.9', null, undefined]) assert.equal(checkpointPassed(bad), false, String(bad));
  assert.equal(checkpointState('m2-cp', cp(0.69)).passed, false);
  assert.equal(checkpointPassed(0.69996), false); // the store keeps 0.6999 after round(x, 4)
  assert.equal(checkpointState('m2-cp', cp(0.7)).status, 'completed');
  assert.equal(checkpointState('m2-cp', cp(0.69, true)).passed, false); // a contradictory stored flag loses to the score
  assert.equal(checkpointState('m2-cp', { passed: true }).passed, true); // no score: the flag is all there is
  assert.equal(checkpointState('m2-cp', undefined).status, 'not_started');
  assert.equal(checkpointState('m2-cp', cp(0.3)).status, 'in_progress');
  const items = (ws, passed) => ws.map((weight, i) => ({ weight, passed: passed[i] }));
  assert.equal(checkpointScore(items([3, 3, 4], [true, false, true])).passed, true);
  assert.equal(checkpointScore(items([3, 3, 4], [true, false, true])).percent, 70);
  assert.equal(checkpointScore(items([3, 3, 4], [true, false, false])).passed, false);
  assert.equal(checkpointScore(items([3.1, 3, 3.9], [true, false, true])).passed, true);
  // float sums: 0.1 + 0.2 + 0.4 is 0.7000000000000001 of 1
  assert.equal(checkpointScore(items([0.1, 0.2, 0.4, 0.3], [true, true, true, false])).passed, true);
  assert.equal(checkpointScore(items([0.1, 0.6, 0.3], [true, true, false])).passed, true);
  const hundred = checkpointScore(Array.from({ length: 100 }, (_, i) => ({ weight: 1, passed: i < 69 })));
  assert.equal(hundred.passed, false);
  assert.equal(hundred.percent, 69);
  assert.equal(checkpointScore(Array.from({ length: 100 }, (_, i) => ({ weight: 1, passed: i < 70 }))).passed, true);
  // bad weights count as 0 and are reported; a zero-weight checkpoint never passes
  const bad = checkpointScore([{ weight: -1, passed: true }, { weight: NaN, passed: true }, { weight: 1, passed: true }, { weight: Infinity, passed: true }]);
  assert.equal(bad.problems.length, 3);
  assert.equal(bad.passed, true);
  assert.equal(checkpointScore([{ weight: 0, passed: true }]).passed, false);
  assert.equal(checkpointScore([]).passed, false);
});

test('review queue: lessons completed with help, in course order', () => {
  const m = { modules: [
    { id: 'm1', lessons: [L('m1-l1', ['s1']), L('m1-l2', ['s1', 's2']), L('m1-l3', ['s1'])] },
    { id: 'm2', lessons: [L('m2-l1', ['s1'])] },
  ] };
  const snap = { lessons: {
    'm2-l1': lesson('m2-l1', ['s1', true, true]),
    'm1-l3': lesson('m1-l3', ['s1', true, true]),
    'm1-l1': lesson('m1-l1', 's1'),
    'm1-l2': lesson('m1-l2', ['s1', true, true], 's2'),
    'm9-l9': lesson('m9-l9', ['s1', true, true]), // unknown lesson
  } };
  assert.deepEqual(reviewQueue(m, snap), [
    { id: 'm1-l2', module: 1, helpedSteps: ['m1-l2-s1'] },
    { id: 'm1-l3', module: 1, helpedSteps: ['m1-l3-s1'] },
    { id: 'm2-l1', module: 2, helpedSteps: ['m2-l1-s1'] },
  ]);
  assert.deepEqual(reviewQueue(m, {}), []);
});

test('unknown ids and snapshots with missing keys are tolerated', () => {
  const ev = evaluateProgress(MANIFEST, { lessons: { 'm9-l9': { steps: {} }, 'm1-l1': { steps: { 'm1-l1-s1': step(), 'm1-l1-s7': step() } } }, checkpoints: { 'm8-cp': cp(1) } });
  assert.deepEqual(ev.unknown.lessons, ['m9-l9']);
  assert.deepEqual(ev.unknown.checkpoints, ['m8-cp']);
  assert.deepEqual(ev.unknown.steps, ['m1-l1-s7']);
  const odd = [undefined, null, {}, { lessons: null }, { lessons: [] }, { lessons: { 'm1-l1': null } }, { lessons: { 'm1-l1': { steps: [] } } },
    { lessons: { 'm1-l1': { steps: { 'm1-l1-s1': 5 } } } }, { checkpoints: 'x' }, 7];
  for (const snap of odd) assert.equal(evaluateProgress(MANIFEST, snap).lessons['m1-l1'].status, 'not_started', JSON.stringify(snap));
  // a newer schema without a `steps` key: a stored completion is trusted
  assert.equal(evaluateProgress(MANIFEST, { lessons: { 'm1-l1': { status: 'completed' } } }).lessons['m1-l1'].status, 'completed');
  // prototype-ish ids never match
  const proto = JSON.parse('{"lessons":{"__proto__":{"steps":{}}}}');
  assert.equal(evaluateProgress({ modules: [{ id: 'm1', lessons: [L('m1-l1', ['s1'])] }] }, proto).lessons['m1-l1'].status, 'not_started');
});

test('manifest problems are skipped and reported, never thrown', () => {
  const n = normalizeManifest({ modules: [
    { id: 'm03', lessons: [] },
    { id: 'm1', lessons: [L('m1-l0', ['s1']), L('m1-l1', ['s1', 's1']), L('m1-l1', ['s2']), L('m2-l1', ['s1'])] },
    { id: 'm1', lessons: [] }, 7,
  ] });
  assert.deepEqual(n.modules.map((m) => [m.id, m.lessons.map((l) => l.id)]), [['m1', ['m1-l1']]]);
  assert.deepEqual(n.modules[0].lessons[0].steps.map((s) => s.id), ['m1-l1-s1']); // the duplicate step id was dropped
  assert.ok(n.problems.length >= 5);
  assert.deepEqual(evaluateProgress(null, null).modules, []);
  assert.equal(evaluateProgress(null, null).next, null);
  // a checkpoint may be listed among the lessons with kind checkpoint
  const k = normalizeManifest({ modules: [{ id: 'm2', lessons: [L('m2-l1', ['s1']), { ...L('m2-cp', ['s1']), kind: 'checkpoint' }] }] });
  assert.equal(k.modules[0].checkpoint.id, 'm2-cp');
});

test('next: first unlocked unfinished blocking lesson, then the checkpoint, then nothing', () => {
  assert.equal(evaluateProgress(MANIFEST, {}).next, 'm1-l1');
  const all = { lessons: { ...doneM2, 'm3-l1': lesson('m3-l1', 's1'), 'm3-l3': lesson('m3-l3', 's1'), 'm4-l1': lesson('m4-l1', 's1'), 'm5-l1': lesson('m5-l1', 's1') }, checkpoints: { 'm2-cp': cp(1), 'm3-cp': cp(1) } };
  assert.equal(evaluateProgress(MANIFEST, all).next, null);
  assert.equal(evaluateProgress(MANIFEST, { ...all, checkpoints: { 'm2-cp': cp(1) } }).next, 'm3-cp');
});

test('checkpointScore ratio is quantized to 4 decimals, as record_checkpoint stores it', () => {
  const r = checkpointScore([{ weight: 69996, passed: true }, { weight: 30004, passed: false }]); // 0.69996
  assert.equal(r.ratio, 0.6999);
  assert.equal(r.passed, false);
  assert.equal(checkpointScore([{ weight: 7, passed: true }, { weight: 3, passed: false }]).passed, true);
  // the quantized value is a fixed point of rounding to 4 decimals (Python round(x, 4) is the same as toFixed(4) here)
  for (let a = 1; a <= 40; a++) {
    for (const w of [0.1, 0.3, 1 / 3, 2 / 7, 0.7, 1.7]) {
      const { ratio } = checkpointScore([{ weight: a * w, passed: true }, { weight: 17 * w, passed: false }, { weight: w, passed: a % 2 === 0 }]);
      assert.equal(Number(ratio.toFixed(4)), ratio, `weights ${a * w}`);
      assert.ok(ratio >= 0 && ratio <= 1);
    }
  }
});

test('checkpoint steps recorded as lessons["mN-cp"] are known, not unknown', () => {
  const ev = evaluateProgress(MANIFEST, { lessons: { 'm2-cp': lesson('m2-cp', 's1'), 'm9-cp': lesson('m9-cp', 's1') } });
  assert.deepEqual(ev.unknown.lessons, ['m9-cp']);
  assert.deepEqual(ev.unknown.steps, []);
  const odd = evaluateProgress(MANIFEST, { lessons: { 'm2-cp': lesson('m2-cp', 's7') } });
  assert.deepEqual(odd.unknown.steps, ['m2-cp-s7']);
});

test('lessonState tolerates a missing lesson', () => {
  for (const l of [null, undefined, 5, 'x', {}]) assert.doesNotThrow(() => lessonState(l, null));
  assert.equal(lessonState(null, null).status, 'not_started');
});

test('unlockAll (preview) unlocks every module, lesson and checkpoint and changes nothing else', () => {
  const snapshot = { lessons: { 'm1-l1': lesson('m1-l1', 's1') } };
  const plain = evaluateProgress(MANIFEST, snapshot);
  assert.equal(plain.modules[3].unlocked, false); // Module 4 is locked without the option
  const open = evaluateProgress(MANIFEST, snapshot, { unlockAll: true });
  for (const m of open.modules) {
    assert.equal(m.unlocked, true, m.id);
    assert.equal(m.lockedBy, null, m.id);
    if (m.checkpoint) assert.deepEqual([m.checkpoint.unlocked, m.checkpoint.lockedBy], [true, null], m.checkpoint.id);
  }
  for (const l of Object.values(open.lessons)) assert.deepEqual([l.unlocked, l.lockedBy], [true, null], l.id);
  // everything except the lock fields is identical, `next` included
  const strip = (ev) => JSON.parse(JSON.stringify(ev), (k, v) => (k === 'unlocked' || k === 'lockedBy' ? undefined : v));
  assert.deepEqual(strip(open), strip(plain));
  assert.equal(open.next, plain.next);
  assert.deepEqual(open.modules.map((m) => [m.status, m.cleared]), plain.modules.map((m) => [m.status, m.cleared]));
});

test('without the option, or with unlockAll false, behaviour is unchanged', () => {
  const snapshot = { lessons: { 'm1-l1': lesson('m1-l1', 's1') } };
  const base = evaluateProgress(MANIFEST, snapshot);
  assert.deepEqual(evaluateProgress(MANIFEST, snapshot, {}), base);
  assert.deepEqual(evaluateProgress(MANIFEST, snapshot, { unlockAll: false }), base);
  assert.deepEqual(evaluateProgress(MANIFEST, snapshot, undefined), base);
});

test('checkpoint with six equal weights: 5 of 6 passes, 4 of 6 fails', () => {
  const six = (ok) => Array.from({ length: 6 }, (_, i) => ({ passed: i < ok }));
  assert.equal(checkpointScore(six(4)).passed, false);
  assert.equal(checkpointScore(six(5)).passed, true);
});

test('unlock policy: sequential (also when absent); an unknown policy is reported and treated as sequential', () => {
  const base = evaluateProgress(MANIFEST, {});
  assert.deepEqual(evaluateProgress({ ...MANIFEST, unlock: 'sequential' }, {}), base);
  const odd = evaluateProgress({ ...MANIFEST, unlock: 'open' }, {});
  assert.equal(odd.problems.length, 1);
  assert.match(odd.problems[0], /unknown unlock policy "open"/);
  assert.equal(odd.modules[1].unlocked, false);
});

// one lesson per outcome, plus one checkpoint that proves O2
const COURSE = {
  modules: [{
    id: 'm2',
    lessons: OUTCOMES.map((o, i) => L(`m2-l${i + 1}`, ['s1', { id: 's2', required: false }], { outcomes: [o] })),
    checkpoint: L('m2-cp', ['s1'], { outcomes: ['O2'] }),
  }],
};
const all = (helped = false) => ({
  lessons: Object.fromEntries([...OUTCOMES.map((_, i) => `m2-l${i + 1}`), 'm2-cp'].map((id) => [id, lesson(id, ['s1', true, helped])])),
  checkpoints: { 'm2-cp': cp(1) },
});

test('outcome evidence: lessons, steps and proofs per outcome', () => {
  assert.equal(OUTCOMES.length, 7);
  const ev = outcomeEvidence(COURSE, { lessons: { 'm2-l2': lesson('m2-l2', 's1', 's2') } });
  const o2 = ev.outcomes[1];
  assert.deepEqual([o2.id, o2.lessons, o2.lessonsDone, o2.stepsTotal, o2.stepsPassed, o2.stepsHelped], ['O2', 2, 1, 2, 1, 0]);
  assert.deepEqual(o2.proofs, [{ lessonId: 'm2-l2', stepId: 'm2-l2-s1', step: 1 }, { lessonId: 'm2-l2', stepId: 'm2-l2-s2', step: 2 }]);
  assert.equal(ev.capstone, 'not_started');
});

test('the badge needs every outcome proved without help and a completed capstone', () => {
  const badge = (snapshot) => outcomeEvidence(COURSE, snapshot).complete;
  assert.equal(badge({ ...all(), capstone: { status: 'completed' } }), true);
  assert.equal(badge(all()), false);
  assert.equal(badge({ ...all(), capstone: { status: 'in_progress' } }), false);
  // lessons finished with help are complete but not clean
  const helped = outcomeEvidence(COURSE, { ...all(true), capstone: { status: 'completed' } });
  assert.equal(helped.complete, false);
  assert.ok(helped.outcomes.every((o) => o.lessonsDone === o.lessons && o.stepsHelped > 0 && o.proofs.length === 0));
  // one helped stretch step is enough to make the work not clean
  const one = all();
  one.lessons['m2-l1'] = lesson('m2-l1', 's1', ['s2', true, true]);
  assert.equal(badge({ ...one, capstone: { status: 'completed' } }), false);
  // a failed checkpoint is not done
  assert.equal(badge({ ...all(), checkpoints: { 'm2-cp': cp(0.5) }, capstone: { status: 'completed' } }), false);
  // an outcome no lesson lists is never proved
  assert.equal(outcomeEvidence({ modules: [] }, { capstone: { status: 'completed' } }).complete, false);
  for (const bad of [null, undefined, 7, { lessons: 5 }, { capstone: 'x' }, { lessons: { 'm2-l1': { steps: 'x' } } }]) {
    assert.equal(outcomeEvidence(COURSE, bad).complete, false, JSON.stringify(bad));
  }
  assert.doesNotThrow(() => outcomeEvidence(null, null));
});
