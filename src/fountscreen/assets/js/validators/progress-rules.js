// Progress rules (app plan 3.4, content plan section 5): pure functions that derive lesson, checkpoint and module
// state from the compiled manifest plus a progress snapshot. Nothing here writes progress; the stored `status` of
// a lesson is a convenience copy and is ignored whenever the steps can say better, so adding or removing steps in
// a content update re-evaluates cleanly.
//
// Rules in one place
//   - The unlock policy is `manifest.unlock`, from `course.yml`. `sequential` (also when absent) is the only one; any
//     other value is reported in `problems` and treated as `sequential`.
//   - A lesson is complete when every required step (`required !== false`) is passed. A step that was passed or
//     skipped with help (`helped: true`) makes the lesson `completed_with_help` (only required steps count).
//   - A lesson that has no required step (only stretch steps, or no steps left in the manifest) can never block:
//     it is treated like an optional lesson. Its status is `completed` once every stretch step is passed.
//   - Inside a module a lesson unlocks when every earlier BLOCKING lesson of the module is complete. Optional
//     lessons (`optional: true`) and lessons without required steps are never blocking.
//   - The checkpoint of a module unlocks once all blocking lessons are complete. It passes at 70 percent weighted.
//   - A module is `cleared` (complete: ring and badge) when all its blocking lessons are complete and its checkpoint
//     (if any) is passed. Checkpoints gate completion, NOT unlocking: a failed checkpoint never locks anything
//     ("retry allowed, no penalty"; steps never block permanently). Unlocking looks only at lessons: Module 2 needs
//     Module 1's blocking lessons done, Module 3 needs Module 2's, and so on: a module opens once the blocking lessons
//     of every earlier module are done. `next` still suggests an unpassed checkpoint
//     whose lessons are done.
//   - Nothing is re-locked: a lesson, checkpoint or module that already has progress stays open.
//   - Progress for ids the manifest does not list is ignored (reported in `unknown`); keys a snapshot lacks
//     (older or newer schema) are treated as empty.
//   - Review queue: lessons that are `completed_with_help`, in course order.
//
// Manifest shape this module reads (what the content compiler writes, app plan 4.4):
//   {unlock?: 'sequential', modules: [{id: 'm3' | number?, lessons: [{id, optional?, kind?, outcomes?, steps: [{id, required?} | 'id']}],
//     checkpoint?: {id, outcomes?, steps?}}]}
// A checkpoint may also appear in `lessons` as an entry with `kind: 'checkpoint'` (or an id ending in `-cp`).

/** The course outcomes, in order (content plan section 1). */
export const OUTCOMES = Object.freeze(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7']);
/** A checkpoint passes at this weighted ratio (70 percent). */
export const CHECKPOINT_PASS = 0.7;
/** Tolerance for threshold comparisons, so float weights such as 0.1 + 0.2 do not flip a boundary. */
const EPS = 1e-9;

/** Quantize a ratio down to 4 decimals, so the value survives Python's `round(x, 4)` in progress.py unchanged. */
const quant = (r) => Math.floor(r * 1e4 + 1e-6) / 1e4;

/** Lesson statuses, as in progress.py. */
export const LESSON_STATUSES = Object.freeze(['not_started', 'in_progress', 'completed', 'completed_with_help']);

// ---- ids (mirror progress.py: ASCII digits only, numbered from 1) -----------------------------------------

const MOD = 'm[1-9][0-9]?';
const LESSON_ID = new RegExp(`^${MOD}-l[1-9][0-9]?$`);
const CHECKPOINT_ID = new RegExp(`^${MOD}-cp$`);
const MODULE_ID = new RegExp(`^${MOD}$`);
const STEP_ID = new RegExp(`^(${MOD}-(?:l[1-9][0-9]?|cp))-s([1-9][0-9]{0,2})$`);

/** @param {unknown} s @returns {boolean} `m3`, `m10`; not `m0`, `m03` */
export const isModuleId = (s) => typeof s === 'string' && MODULE_ID.test(s);
/** @param {unknown} s @returns {boolean} `m3-l3`; not `m1-l0`, `m3-l03` */
export const isLessonId = (s) => typeof s === 'string' && LESSON_ID.test(s);
/** @param {unknown} s @returns {boolean} `m3-cp` */
export const isCheckpointId = (s) => typeof s === 'string' && CHECKPOINT_ID.test(s);
/** @param {unknown} s @returns {boolean} `m3-l3-s1`, `m3-cp-s2` */
export const isStepId = (s) => typeof s === 'string' && STEP_ID.test(s);

/**
 * Split an id into its parts.
 * @param {unknown} id module, lesson, checkpoint or step id
 * @returns {{kind:'module'|'lesson'|'checkpoint'|'step', module:number, parent?:string, step?:number}|null} null when the id is malformed
 */
export function parseId(id) {
  if (typeof id !== 'string') return null;
  if (MODULE_ID.test(id)) return { kind: 'module', module: Number(id.slice(1)) };
  if (LESSON_ID.test(id)) return { kind: 'lesson', module: Number(id.slice(1, id.indexOf('-'))) };
  if (CHECKPOINT_ID.test(id)) return { kind: 'checkpoint', module: Number(id.slice(1, id.indexOf('-'))) };
  const m = STEP_ID.exec(id);
  if (m) return { kind: 'step', module: Number(id.slice(1, id.indexOf('-'))), parent: m[1], step: Number(m[2]) };
  return null;
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (o, k) => isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined;
const textList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

// ---- checkpoint scoring -----------------------------------------------------------------------------------

/**
 * Weighted score of a checkpoint.
 * @param {Array<{weight?:number, passed:boolean}>} items checkpoint steps (`weight` = the step's `points`, default 1)
 * @returns {{score:number, max:number, ratio:number, percent:number, passed:boolean, problems:string[]}} `ratio` is score / max floored to 4 decimals
 *   (0 when `max` is 0), exactly what `record_checkpoint` will store; `percent` is floored to one decimal so 69.96 never shows as 70; `passed` is `ratio >= 0.7`. A weight that is not a
 *   finite number >= 0 counts as 0 and is named in `problems`; a checkpoint whose weights are all 0 never passes.
 */
export function checkpointScore(items) {
  const problems = [];
  let score = 0; let max = 0;
  (Array.isArray(items) ? items : []).forEach((it, i) => {
    let w = isObj(it) && it.weight !== undefined ? it.weight : 1;
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) { problems.push(`item ${i + 1}: weight must be a finite number of at least 0`); w = 0; }
    max += w;
    if (isObj(it) && it.passed === true) score += w;
  });
  const ratio = max > 0 ? quant(Math.min(1, score / max)) : 0;
  return { score, max, ratio, percent: Math.floor(ratio * 1000 + 1e-6) / 10, passed: max > 0 && ratio >= CHECKPOINT_PASS - EPS, problems };
}

/**
 * Does a checkpoint score pass?
 * @param {number} ratio score from 0 to 1 (as `record_checkpoint` stores it)
 * @returns {boolean} true from 0.7 after flooring to 4 decimals (69 percent and 0.69996 fail, 70 passes); false for anything that is not a number from 0 to 1
 */
export function checkpointPassed(ratio) {
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 && quant(ratio) >= CHECKPOINT_PASS - EPS;
}

// ---- manifest normalisation -------------------------------------------------------------------------------

function normSteps(raw, problems, owner) {
  const out = []; const seen = new Set();
  for (const s of Array.isArray(raw) ? raw : []) {
    const id = typeof s === 'string' ? s : own(s, 'id');
    if (typeof id !== 'string' || !id) { problems.push(`${owner}: a step without an id was ignored`); continue; }
    if (seen.has(id)) { problems.push(`${owner}: duplicate step id ${id} was ignored`); continue; }
    seen.add(id);
    out.push({ id, required: !(isObj(s) && (s.required === false)) });
  }
  return out;
}

/**
 * Read a manifest into the shape the rules use. Malformed entries are skipped and named in `problems`; it never throws.
 * @param {object} manifest compiled `manifest.json`
 * @returns {{modules: Array<{id:string, n:number, lessons:Array<{id:string, optional:boolean, outcomes:string[],
 *   steps:Array<{id:string, required:boolean}>}>, checkpoint:({id:string, outcomes:string[],
 *   steps:Array<{id:string, required:boolean}>}|null)}>, problems:string[]}} modules sorted by number
 */
export function normalizeManifest(manifest) {
  const problems = [];
  const unlock = own(manifest, 'unlock');
  if (unlock !== undefined && unlock !== 'sequential') problems.push(`unknown unlock policy ${JSON.stringify(unlock)}; sequential is used`);
  const modules = []; const seenLessons = new Set(); const seenModules = new Set();
  for (const m of Array.isArray(own(manifest, 'modules')) ? manifest.modules : []) {
    let id = own(m, 'id');
    if (id === undefined) id = own(m, 'number') !== undefined ? `m${m.number}` : own(m, 'n') !== undefined ? `m${m.n}` : undefined;
    if (!isModuleId(id)) { problems.push(`module ${JSON.stringify(id)} has an invalid id and was ignored`); continue; }
    if (seenModules.has(id)) { problems.push(`module ${id} is listed twice; the second entry was ignored`); continue; }
    seenModules.add(id);
    const mod = { id, n: Number(id.slice(1)), lessons: [], checkpoint: null };
    const entries = [...(Array.isArray(m.lessons) ? m.lessons : [])];
    if (isObj(m.checkpoint)) entries.push({ ...m.checkpoint, kind: 'checkpoint' });
    for (const l of entries) {
      const lid = own(l, 'id');
      const isCp = own(l, 'kind') === 'checkpoint' || (typeof lid === 'string' && lid.endsWith('-cp'));
      if (isCp ? !isCheckpointId(lid) : !isLessonId(lid)) { problems.push(`module ${id}: ${isCp ? 'checkpoint' : 'lesson'} ${JSON.stringify(lid)} has an invalid id and was ignored`); continue; }
      if (parseId(lid).module !== mod.n) { problems.push(`module ${id}: ${lid} belongs to another module and was ignored`); continue; }
      if (seenLessons.has(lid)) { problems.push(`${lid} is listed twice; the second entry was ignored`); continue; }
      seenLessons.add(lid);
      const steps = normSteps(l.steps, problems, lid);
      if (isCp) { if (mod.checkpoint) problems.push(`module ${id} has two checkpoints; ${lid} was ignored`); else mod.checkpoint = { id: lid, outcomes: textList(l.outcomes), steps }; } else mod.lessons.push({ id: lid, optional: l.optional === true, outcomes: textList(l.outcomes), steps });
    }
    modules.push(mod);
  }
  modules.sort((a, b) => a.n - b.n);
  return { modules, problems };
}

// ---- lesson status ----------------------------------------------------------------------------------------

function stepStates(lesson, rec) {
  const stored = isObj(rec) && isObj(rec.steps) ? rec.steps : {};
  return lesson.steps.map((s) => {
    const r = own(stored, s.id);
    return { id: s.id, required: s.required, seen: isObj(r), passed: isObj(r) && r.passed === true, helped: isObj(r) && r.passed === true && r.helped === true };
  });
}

/**
 * Derive one lesson's state from its manifest entry and its progress record.
 * @param {{id:string, optional?:boolean, steps:Array<{id:string, required?:boolean}|string>}} lesson manifest entry
 * @param {object|undefined} record `snapshot.lessons[id]` (may be missing or malformed)
 * @returns {{id:string, status:string, optional:boolean, blocking:boolean, requiredTotal:number, requiredDone:number,
 *   stepsDone:number, stepsTotal:number, helpedSteps:string[], steps:Record<string,{required:boolean, passed:boolean, helped:boolean}>}}
 *   `blocking` is false for optional lessons and for lessons without required steps. When the record has no `steps` key at
 *   all (a snapshot of another schema) a stored completed status is trusted, because nothing better is known.
 */
export function lessonState(lesson, record) {
  const norm = { ...lesson, steps: normSteps(lesson && lesson.steps, [], String(lesson && lesson.id)) };
  const st = stepStates(norm, record);
  const required = st.filter((s) => s.required);
  const requiredDone = required.filter((s) => s.passed).length;
  const helpedSteps = required.filter((s) => s.helped).map((s) => s.id);
  const optional = !!(lesson && lesson.optional === true);
  let status;
  if (required.length > 0) {
    if (requiredDone === required.length) status = helpedSteps.length ? 'completed_with_help' : 'completed';
    else status = st.some((s) => s.seen) ? 'in_progress' : 'not_started';
  } else if (st.length > 0) {
    if (st.every((s) => s.passed)) status = st.some((s) => s.helped) ? 'completed_with_help' : 'completed';
    else status = st.some((s) => s.seen) ? 'in_progress' : 'not_started';
  } else status = 'not_started';
  const storedStatus = own(record, 'status');
  if (isObj(record) && !Object.hasOwn(record, 'steps') && (storedStatus === 'completed' || storedStatus === 'completed_with_help')) status = storedStatus;
  // a lesson whose steps were all removed from the manifest keeps a stored completion (it cannot block anything)
  if (status === 'not_started' && isObj(record) && st.length === 0 && (storedStatus === 'completed' || storedStatus === 'completed_with_help')) status = storedStatus;
  const steps = {};
  for (const s of st) steps[s.id] = { required: s.required, passed: s.passed, helped: s.helped };
  return {
    id: typeof lesson?.id === 'string' ? lesson.id : '', status, optional, blocking: !optional && required.length > 0, requiredTotal: required.length, requiredDone,
    stepsDone: st.filter((s) => s.passed).length, stepsTotal: st.length, helpedSteps, steps,
  };
}

/** @param {string} status @returns {boolean} completed or completed with help */
export const isComplete = (status) => status === 'completed' || status === 'completed_with_help';

/**
 * Derive a checkpoint's state from its progress record.
 * @param {string} id checkpoint id
 * @param {object|undefined} record `snapshot.checkpoints[id]`
 * @returns {{id:string, status:'not_started'|'in_progress'|'completed', best:(number|null), passed:boolean, attempts:number}} `passed` is
 *   recomputed from `best` (>= 0.7); the stored flag is used only when `best` is missing
 */
export function checkpointState(id, record) {
  const best = isObj(record) && typeof record.best === 'number' && Number.isFinite(record.best) ? record.best : null;
  const attempts = isObj(record) && Array.isArray(record.attempts) ? record.attempts.filter(isObj).length : 0;
  const passed = best !== null ? checkpointPassed(best) : isObj(record) && record.passed === true;
  return { id, status: passed ? 'completed' : (best !== null || attempts > 0 ? 'in_progress' : 'not_started'), best, passed, attempts };
}

// ---- whole course -----------------------------------------------------------------------------------------

/**
 * Derive the state of the whole course.
 * @param {object} manifest compiled manifest (see the file comment)
 * @param {object} [snapshot] progress snapshot (`lessons`, `checkpoints`); may lack keys or be null
 * @param {{unlockAll?: boolean}} [opts] `unlockAll` (preview mode) marks every module, lesson and checkpoint unlocked with no
 *   `lockedBy`; completion, `cleared`, counts, the review queue and `next` are still derived by the normal rules
 * @returns {{
 *   modules: Array<{id:string, n:number, status:string, cleared:boolean, unlocked:boolean, lockedBy:(string|null),
 *     requiredDone:number, requiredTotal:number,
 *     lessons: Array<object>, checkpoint: (null|{id:string, status:string, best:(number|null), passed:boolean, attempts:number, unlocked:boolean, lockedBy:(string|null)})}>,
 *   lessons: Record<string, object>, reviewQueue: Array<{id:string, module:number, helpedSteps:string[]}>,
 *   next: (string|null), unknown: {lessons:string[], checkpoints:string[], steps:string[]}, problems:string[]
 * }} each lesson entry is `lessonState` plus `unlocked` and `lockedBy` (the id of the first thing in the way: an earlier
 *   lesson, or a module id when the whole module is locked). `next` is the first unlocked, unfinished blocking lesson (or the
 *   module checkpoint when its lessons are done); null when nothing is left. `unknown` lists progress ids the manifest does not know.
 */
export function evaluateProgress(manifest, snapshot, opts) {
  const { modules: mods, problems } = normalizeManifest(manifest);
  const lessonsRec = isObj(snapshot) && isObj(snapshot.lessons) ? snapshot.lessons : {};
  const cpRec = isObj(snapshot) && isObj(snapshot.checkpoints) ? snapshot.checkpoints : {};
  const out = []; const byId = {}; const queue = [];

  for (const m of mods) {
    const lessons = m.lessons.map((l) => ({ ...lessonState(l, own(lessonsRec, l.id)), unlocked: false, lockedBy: null }));
    const cp = m.checkpoint ? { ...checkpointState(m.checkpoint.id, own(cpRec, m.checkpoint.id)), unlocked: false, lockedBy: null } : null;
    const touched = lessons.some((l) => l.status !== 'not_started') || (cp !== null && cp.status !== 'not_started');
    const lessonsDone = lessons.filter((l) => l.blocking).every((l) => isComplete(l.status));
    const cleared = lessonsDone && (cp === null || cp.passed);
    const requiredTotal = lessons.reduce((n, l) => n + l.requiredTotal, 0);
    const requiredDone = lessons.reduce((n, l) => n + l.requiredDone, 0);
    let status;
    if (cleared && (lessons.some((l) => l.blocking) || cp !== null)) status = 'completed';
    else status = touched ? 'in_progress' : 'not_started';
    out.push({ id: m.id, n: m.n, status, cleared, unlocked: false, lockedBy: null, requiredDone, requiredTotal, lessons, checkpoint: cp, touched, lessonsDone });
  }

  for (const m of out) {
    if (m.touched) { m.unlocked = true; continue; }
    const gate = m.n === 1 ? [] : out.filter((x) => x.n < m.n && !x.lessonsDone);
    if (gate.length) m.lockedBy = gate[0].id; else m.unlocked = true;
  }

  let next = null;
  for (const m of out) {
    let blocker = null;
    for (const l of m.lessons) {
      if (l.status !== 'not_started') l.unlocked = true; // never re-lock what has progress
      else if (!m.unlocked) l.lockedBy = m.lockedBy;
      else if (blocker !== null) l.lockedBy = blocker;
      else l.unlocked = true;
      if (l.blocking && !isComplete(l.status) && blocker === null) blocker = l.id;
      if (m.unlocked && next === null && l.unlocked && l.blocking && !isComplete(l.status)) next = l.id;
      byId[l.id] = l;
      if (l.status === 'completed_with_help') queue.push({ id: l.id, module: m.n, helpedSteps: l.helpedSteps });
    }
    if (m.checkpoint) {
      const c = m.checkpoint;
      if (c.status !== 'not_started') c.unlocked = true;
      else if (!m.unlocked) c.lockedBy = m.lockedBy;
      else if (!m.lessonsDone) c.lockedBy = blocker;
      else c.unlocked = true;
      if (m.unlocked && next === null && c.unlocked && !c.passed) next = c.id;
    }
  }
  if (isObj(opts) && opts.unlockAll === true) {
    // Preview: lift every lock only after `next` was derived by the normal rules.
    for (const m of out) {
      m.unlocked = true; m.lockedBy = null;
      for (const l of m.lessons) { l.unlocked = true; l.lockedBy = null; }
      if (m.checkpoint) { m.checkpoint.unlocked = true; m.checkpoint.lockedBy = null; }
    }
  }
  // progress for ids the manifest does not list
  // record_step on a checkpoint step stores under lessons['<mN>-cp'], so checkpoint ids and steps are known too
  const knownCp = new Set(out.filter((m) => m.checkpoint).map((m) => m.checkpoint.id));
  const known = new Set([...out.flatMap((m) => m.lessons.map((l) => l.id)), ...knownCp]);
  const stepIds = new Set([...out.flatMap((m) => m.lessons.flatMap((l) => Object.keys(l.steps))), ...mods.flatMap((m) => (m.checkpoint ? m.checkpoint.steps.map((x) => x.id) : []))]);
  const unknown = { lessons: [], checkpoints: [], steps: [] };
  for (const k of Object.keys(lessonsRec)) {
    if (!known.has(k)) unknown.lessons.push(k);
    else if (isObj(lessonsRec[k]) && isObj(lessonsRec[k].steps)) for (const s of Object.keys(lessonsRec[k].steps)) if (!stepIds.has(s)) unknown.steps.push(s);
  }
  for (const k of Object.keys(cpRec)) if (!knownCp.has(k)) unknown.checkpoints.push(k);

  for (const m of out) { delete m.touched; delete m.lessonsDone; }
  return { modules: out, lessons: byId, reviewQueue: queue, next, unknown, problems };
}

/**
 * The review queue: lessons finished with help, in course order (module, then lesson order in the manifest).
 * @param {object} manifest compiled manifest
 * @param {object} [snapshot] progress snapshot
 * @returns {Array<{id:string, module:number, helpedSteps:string[]}>}
 */
export function reviewQueue(manifest, snapshot) {
  return evaluateProgress(manifest, snapshot).reviewQueue;
}

// ---- outcome evidence -------------------------------------------------------------------------------------

/**
 * The final "can do" summary: for each outcome O1 to O7, the steps that proved it. A lesson or checkpoint that lists
 * the outcome (`outcomes` in the manifest) contributes its steps; a step is a proof once it is passed without help.
 * Steps finished with the solution or a skip are counted apart: they show that the work is not proved yet.
 * @param {object} manifest compiled manifest
 * @param {object} [snapshot] progress snapshot (`lessons`, `checkpoints`, `capstone`)
 * @returns {{outcomes: Array<{id:string, lessons:number, lessonsDone:number, stepsTotal:number, stepsPassed:number,
 *   stepsHelped:number, proofs:Array<{lessonId:string, stepId:string, step:number}>}>, capstone:string,
 *   complete:boolean}} `lessons` counts lessons and checkpoints (a checkpoint is done when passed); `stepsTotal` and
 *   `stepsPassed` count required steps; `proofs` are all steps passed without help, in course order, `step` is the
 *   1-based position; `complete` (the badge) is true when every outcome has a lesson, all of them are done, no step of
 *   them was finished with help, and the capstone is completed
 */
export function outcomeEvidence(manifest, snapshot) {
  const ev = evaluateProgress(manifest, snapshot);
  const stored = isObj(own(snapshot, 'lessons')) ? snapshot.lessons : {};
  const items = [];
  for (const m of normalizeManifest(manifest).modules) {
    for (const l of m.lessons) items.push({ ...l, done: isComplete(ev.lessons[l.id].status) });
    if (m.checkpoint) items.push({ ...m.checkpoint, done: ev.modules.find((x) => x.id === m.id).checkpoint.passed });
  }
  const outcomes = OUTCOMES.map((id) => {
    const out = { id, lessons: 0, lessonsDone: 0, stepsTotal: 0, stepsPassed: 0, stepsHelped: 0, proofs: [] };
    for (const item of items.filter((x) => x.outcomes.includes(id))) {
      out.lessons += 1;
      if (item.done) out.lessonsDone += 1;
      stepStates(item, own(stored, item.id)).forEach((s, i) => {
        if (s.required) out.stepsTotal += 1; // a stretch step is a proof when passed, but is not needed
        if (s.helped) out.stepsHelped += 1;
        else if (s.passed) {
          if (s.required) out.stepsPassed += 1;
          out.proofs.push({ lessonId: item.id, stepId: s.id, step: i + 1 });
        }
      });
    }
    return out;
  });
  const status = own(own(snapshot, 'capstone'), 'status');
  const capstone = typeof status === 'string' ? status : 'not_started';
  return {
    outcomes, capstone,
    complete: capstone === 'completed' && outcomes.every((o) => o.lessons > 0 && o.lessonsDone === o.lessons && o.stepsHelped === 0),
  };
}
