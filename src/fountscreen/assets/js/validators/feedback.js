// Feedback assembly (app plan 5.4, 9.4): turns check, rubric and grading results into the lists the
// exercise widgets show, and holds the escalation rules (hint ladder, show-solution after 3 failed
// checks, completed_with_help input). Pure. Texts come from the translator `opts.t` (else `ctx.t`);
// without one the structured fields are still filled and the human text fields are ''.
//
// Show-solution rule: the solution is OFFERED from the 3rd failed check (not the 2nd; it stays offered
// afterwards), and is always REQUESTABLE (the UI may ask for confirmation first). Revealing it before
// passing marks a later pass as helped (`completed_with_help`), whether it was offered or requested.
// Skipping a step still requires 3 failed checks.

import { render, say } from './messages.js';
import { dedupeIssues, runSpec } from './rubric.js';

/** Most hints an exercise shows (app plan 4.5). Extra hints in content are ignored at run time. */
export const MAX_HINTS = 3;
/** Failed checks after which the solution (and skipping with help) becomes available. */
export const SOLUTION_AFTER = 3;

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const count = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Distinct locations of a list of issues, in order, as plain objects with only the known fields. */
function locationsOf(issues) {
  const seen = new Set();
  const out = [];
  for (const i of issues) {
    const l = i.location || {};
    const loc = {};
    for (const k of ['scene', 'line', 'col']) if (l[k] !== undefined) loc[k] = l[k];
    if (!Object.keys(loc).length) continue;
    const key = JSON.stringify(loc);
    if (!seen.has(key)) { seen.add(key); out.push(loc); }
  }
  return out;
}

/**
 * Feedback of a `fix` exercise: one entry per defect with fixed/remaining and the places still wrong.
 * Each defect is a named check; it counts as fixed when the check passes. A hidden defect that is
 * still open shows no label, message or location, only that one more problem is left.
 * The "no new problems" half of the pass rule belongs to the grader, not here.
 * @param {object} ctx from `createContext(text, {original, t})`
 * @param {Array<{id:string, label?:string, hidden?:boolean, check:object}>} defects content defects
 * @param {{t?:Function, previouslyFixed?:string[], overrides?:Record<string,string>}} [opts]
 *   `previouslyFixed`: ids fixed at the previous check, so `newlyFixed` can say what just got better;
 *   `overrides`: the exercise's `feedback` map (problem code to text)
 * @returns {{items:Array<{id:string, label:string, hidden:boolean, fixed:boolean, message:string,
 *   messages:string[], issues:object[], locations:object[], lines:number[]}>, total:number, fixed:number,
 *   remaining:number, allFixed:boolean, newlyFixed:string[], summary:string}} `lines` are the 1-based
 *   lines to highlight
 */
export function feedbackForFix(ctx, defects, opts) {
  opts = opts || {};
  const t = opts.t || ctx?.t;
  const before = new Set(opts.previouslyFixed || []);
  const list = Array.isArray(defects) ? defects.filter(isObj) : [];
  const items = list.map((d, n) => {
    const id = typeof d.id === 'string' ? d.id : `d${n + 1}`;
    const res = runSpec(ctx, d.check);
    const fixed = res.pass === true;
    const hidden = d.hidden === true && !fixed;
    const issues = fixed || hidden ? [] : dedupeIssues(res.issues);
    const messages = typeof t === 'function' ? [...new Set(issues.map((i) => render(i, t, opts.overrides)))] : [];
    const locations = locationsOf(issues);
    const message = fixed ? '' : hidden ? say(t, 'feedback.defect.hidden') : (messages[0] || '');
    return {
      id, label: hidden ? '' : (typeof d.label === 'string' ? d.label : id), hidden, fixed, message, messages, issues,
      locations, lines: [...new Set(locations.map((l) => l.line).filter(Number.isInteger))],
    };
  });
  const fixedN = items.filter((i) => i.fixed).length;
  return {
    items, total: items.length, fixed: fixedN, remaining: items.length - fixedN,
    allFixed: items.length > 0 && fixedN === items.length,
    newlyFixed: items.filter((i) => i.fixed && !before.has(i.id)).map((i) => i.id),
    summary: say(t, 'feedback.defect.summary', { fixed: fixedN, total: items.length }),
  };
}

/**
 * Feedback of a `fill` exercise: one entry per blank.
 * @param {Record<string, {ok:boolean, value?:string, message?:string}>} blanks graded blanks by id; a blank
 *   whose `value` is empty or only spaces is `empty`; `message` overrides the default text
 * @param {{t?:Function}} [opts]
 * @returns {{blanks:Record<string,{id:string, ok:boolean, status:('correct'|'wrong'|'empty'), message:string}>,
 *   correct:number, total:number, allCorrect:boolean, summary:string}}
 */
export function feedbackForBlanks(blanks, opts) {
  const t = opts?.t;
  const out = {};
  for (const [id, b] of Object.entries(isObj(blanks) ? blanks : {})) {
    const g = isObj(b) ? b : { ok: !!b };
    const empty = typeof g.value === 'string' && g.value.trim() === '';
    const ok = !!g.ok && !empty;
    const status = ok ? 'correct' : empty ? 'empty' : 'wrong';
    const own = typeof g.message === 'string' ? g.message : '';
    out[id] = { id, ok, status, message: ok ? '' : own || say(t, status === 'empty' ? 'feedback.blank.empty' : 'feedback.blank.wrong', { blank: id }) };
  }
  const all = Object.values(out);
  const correct = all.filter((b) => b.ok).length;
  return { blanks: out, correct, total: all.length, allCorrect: all.length > 0 && correct === all.length,
    summary: say(t, 'feedback.blank.summary', { correct, total: all.length }) };
}

/**
 * Feedback of a `tag` exercise: one entry per labelled line, wrong lines with the right type.
 * The right type is not told for a line that was left unlabelled.
 * @param {Array<{line:number, chosen?:string, expected:string}>} lines element types of the parser
 *   (with the exercise's overrides already applied by the grader), one entry per line to label
 * @param {{t?:Function}} [opts]
 * @returns {{lines:Array<{line:number, status:('correct'|'wrong'|'empty'), chosen:string, expected:string,
 *   message:string}>, correct:number, total:number, allCorrect:boolean, summary:string}}
 */
export function feedbackForTags(lines, opts) {
  const t = opts?.t;
  const out = (Array.isArray(lines) ? lines : []).filter(isObj).map(({ line, chosen, expected }) => {
    const picked = typeof chosen === 'string' ? chosen : '';
    const status = picked === '' ? 'empty' : picked === expected ? 'correct' : 'wrong';
    let message = '';
    if (status === 'empty') message = say(t, 'feedback.tag.empty', { line });
    if (status === 'wrong') message = say(t, 'feedback.tag.wrong', { line, expected: String(expected).replace(/_/g, ' ') });
    return { line, status, chosen: picked, expected, message };
  });
  const correct = out.filter((l) => l.status === 'correct').length;
  return { lines: out, correct, total: out.length, allCorrect: out.length > 0 && correct === out.length,
    summary: say(t, 'feedback.tag.summary', { correct, total: out.length }) };
}

/**
 * Feedback of a rubric: the per-criterion list for the panel.
 * @param {ReturnType<import('./rubric.js').runRubric>} result
 * @param {{t?:Function}} [opts]
 * @returns {{passed:boolean, items:Array<{label:string, ok:boolean, required:boolean, stretch:boolean,
 *   coaching:boolean, message:string, details:string[]}>, summary:string, bonus:string}} `bonus` is ''
 *   when the rubric has no stretch or coaching items
 */
export function feedbackForRubric(result, opts) {
  const t = opts?.t;
  const rs = result?.results || [];
  const core = rs.filter((r) => !r.stretch && !r.coaching);
  const extra = rs.filter((r) => r.stretch || r.coaching);
  return {
    passed: !!result?.passed,
    items: rs.map(({ label, ok, required, stretch, coaching, message, details }) => (
      { label, ok, required, stretch, coaching, message, details })),
    summary: say(t, 'feedback.rubric.summary', { met: core.filter((r) => r.ok).length, total: core.length }),
    bonus: extra.length ? say(t, 'feedback.rubric.bonus', { met: extra.filter((r) => r.ok).length, total: extra.length }) : '',
  };
}

/**
 * The hint ladder: hints are shown one at a time, in order, at most three.
 * @param {unknown} hints the exercise hints (non-text and empty entries are ignored; more than 3 are cut)
 * @param {number} hintsShown how many hints the learner has opened so far
 * @param {{t?:Function}} [opts]
 * @returns {{total:number, shown:number, visible:string[], canReveal:boolean, exhausted:boolean, label:string}}
 *   `shown` is clamped to 0..total; `label` is "Hint n of total" for the last opened hint ('' when none)
 */
export function hintLadder(hints, hintsShown, opts) {
  const all = (Array.isArray(hints) ? hints : []).filter((h) => typeof h === 'string' && h.trim()).slice(0, MAX_HINTS);
  const shown = Math.min(count(hintsShown), all.length);
  return {
    total: all.length, shown, visible: all.slice(0, shown), canReveal: shown < all.length,
    exhausted: all.length > 0 && shown >= all.length,
    label: shown ? say(opts?.t, 'feedback.hint.label', { n: shown, total: all.length }) : '',
  };
}

/**
 * Open the next hint. Past the end nothing changes: `hint` is null and `shown` stays at the last hint.
 * @param {unknown} hints
 * @param {number} hintsShown hints opened before this request
 * @param {{t?:Function}} [opts]
 * @returns {{hint:(string|null), ladder:ReturnType<typeof hintLadder>, message:string}} `message` says there
 *   are no more hints (only when the exercise has hints and all are open)
 */
export function nextHint(hints, hintsShown, opts) {
  const before = hintLadder(hints, hintsShown, opts);
  if (!before.canReveal) return { hint: null, ladder: before, message: before.total ? say(opts?.t, 'feedback.hint.none') : '' };
  const ladder = hintLadder(hints, before.shown + 1, opts);
  return { hint: ladder.visible[ladder.visible.length - 1], ladder, message: '' };
}

/**
 * Show-solution rule (see the file header). A check that passes is not a failed check.
 * @param {number} failedChecks number of checks that failed so far
 * @param {{t?:Function}} [opts]
 * @returns {{offered:boolean, requestable:boolean, failedChecks:number, failsLeft:number, message:string}}
 *   `offered`: show the solution prominently; `requestable`: always true; `message` says when it is offered
 */
export function solutionState(failedChecks, opts) {
  const failed = count(failedChecks);
  const left = Math.max(0, SOLUTION_AFTER - failed);
  const key = left === 0 ? 'feedback.solution.available'
    : left === 1 ? 'feedback.solution.lockedOne' : 'feedback.solution.lockedMany';
  return { offered: left === 0, requestable: true, failedChecks: failed, failsLeft: left, message: say(opts?.t, key, { left }) };
}

/**
 * Input for marking a step `completed_with_help` (app plan 3.4): skipping is only allowed after 3 failed
 * checks, and a step passed after the solution was shown (offered or requested) also counts as helped.
 * The caller sets `solutionShown` only for a reveal before the pass.
 * @param {{failedChecks?:number, skipped?:boolean, solutionShown?:boolean, passed?:boolean}} state
 * @returns {{status:('passed'|'completed_with_help'|'incomplete'), helped:boolean, skipAllowed:boolean,
 *   reason:('passed'|'solution_shown'|'skipped_after_failures'|'skip_too_early'|'open')}}
 */
export function helpMarking(state) {
  const s = isObj(state) ? state : {};
  const skipAllowed = count(s.failedChecks) >= SOLUTION_AFTER;
  const result = (status, reason) => ({ status, helped: status === 'completed_with_help', skipAllowed, reason });
  if (s.passed === true) {
    return s.solutionShown === true ? result('completed_with_help', 'solution_shown') : result('passed', 'passed');
  }
  if (s.skipped === true) {
    return skipAllowed ? result('completed_with_help', 'skipped_after_failures') : result('incomplete', 'skip_too_early');
  }
  return result('incomplete', 'open');
}
