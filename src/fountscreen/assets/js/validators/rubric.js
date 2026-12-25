// Rubric engine (app plan 5.4): runs a list of weighted check items against an analysed text and
// decides pass or fail. Pure: the context comes from `createContext` of checks/index.js.
//
// Item: {check, args?, weight?, label?, failMessage?, required?, stretch?, coaching?}
//   check        a registered check name, or an object {name, ...args}
//   args         extra check arguments (merged over the ones in a `check` object)
//   weight       finite number >= 0 (default 1); anything else counts as 0 and is reported in `problems`
//   required     true: this item must pass whatever the score is
//   stretch      true (or required:false): bonus only; never needed to pass, never counted in the score
//   coaching     true (or a coaching check): advice only; like stretch, it never gates
//   failMessage  content text shown instead of the check's own message when the item fails (the check
//                messages stay available as `details`)
//
// Pass rule. An item with neither `required` nor `stretch` is a plain weighted item.
//   - Without `passAt`: every non-stretch, non-coaching item must pass, so a plain item is never
//     silently optional.
//   - With `passAt` (a number from 0 to 1, 0.7 for a checkpoint): only items marked `required: true`
//     gate; the other counted items count by weight, and score / max >= passAt must also hold.
// A rubric with no counted item never passes (no vacuous pass); `problems` says why.

import { runCheck } from '../checks/index.js';
import { render, say } from './messages.js';

/** Tolerance for the threshold comparison, so weights that do not add up exactly (0.1 + 0.2) still pass. */
const EPS = 1e-9;

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** @returns {number|null} the weight, or null when it is not a finite number >= 0 */
function cleanWeight(w) {
  if (w === undefined) return 1;
  return typeof w === 'number' && Number.isFinite(w) && w >= 0 ? w : null;
}

/**
 * Run a check as content writes it: a name with `args`, or an object {name, ...args}.
 * @param {object} ctx from `createContext`
 * @param {string|{name: string}} check
 * @param {object} [args] merged over the arguments of a `check` object
 * @returns {{name: string, pass: boolean, issues: object[], coaching?: true}} `name` is '' when the
 *   item names no check (the registry then fails it as unknown)
 */
export function runSpec(ctx, check, args) {
  const object = check !== null && typeof check === 'object' && !Array.isArray(check);
  const { name, ...own } = object ? check : { name: check };
  const extra = args !== null && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const id = typeof name === 'string' ? name : '';
  return { ...runCheck(ctx, id, { ...own, ...extra }), name: id };
}

/**
 * Drop duplicate issues (same message key, location and parameters), keeping the first.
 * @param {object[]} issues
 * @returns {object[]}
 */
export function dedupeIssues(issues) {
  const seen = new Set();
  const out = [];
  for (const i of issues || []) {
    if (!isObj(i)) continue;
    const l = i.location || {};
    const key = [i.messageKey || i.code, l.scene, l.line, l.col, JSON.stringify(i.params || {})].join('|');
    if (!seen.has(key)) { seen.add(key); out.push(i); }
  }
  return out;
}

/**
 * Run a rubric.
 * @param {object} ctx from `createContext(text, {t})`; without `t` the message texts stay empty
 * @param {Array<object>} items rubric items (see the file comment)
 * @param {{passAt?: number}} [opts] `passAt` from 0 to 1; a value outside that range is ignored and reported
 * @returns {{
 *   score:number, max:number, bonus:number, bonusMax:number, ratio:number, percent:number, passAt:(number|null),
 *   passed:boolean, requiredFailed:number,
 *   results:Array<{label:string, check:string, ok:boolean, weight:number, required:boolean, stretch:boolean,
 *     coaching:boolean, message:string, details:string[], issues:object[]}>,
 *   problems:Array<{code:string, index?:number, detail:string}>
 * }} `score`/`max`: weights of the passed / all counted items; `bonus`/`bonusMax`: the same for stretch and
 *   coaching items; `ratio` is score / max (1 when `max` is 0 and every counted item passed, else 0);
 *   `percent` is the ratio in percent, floored to one decimal (69.96 shows 69.9, never 70 while `passed` is
 *   false); `passAt` is the threshold applied (null = every item); `message` of a failed item is its
 *   `failMessage`, else the check's first message, else its label; of a passed item it is ''
 */
export function runRubric(ctx, items, opts = {}) {
  const problems = [];
  const list = Array.isArray(items) ? items : [];
  if (!Array.isArray(items)) problems.push({ code: 'items_not_list', detail: 'the rubric must be a list of items' });
  if (!list.length) problems.push({ code: 'empty', detail: 'the rubric has no items' });

  let passAt = null;
  if (opts && opts.passAt !== undefined && opts.passAt !== null) {
    if (typeof opts.passAt === 'number' && opts.passAt >= 0 && opts.passAt <= 1) passAt = opts.passAt;
    else problems.push({ code: 'bad_pass_at', detail: `passAt must be a number from 0 to 1, got ${JSON.stringify(opts.passAt)}` });
  }

  const sum = { score: 0, max: 0, bonus: 0, bonusMax: 0, requiredFailed: 0, gated: 0, gatedFailed: 0 };
  const badItem = (index) => {
    sum.gated += 1; sum.gatedFailed += 1; sum.requiredFailed += 1;
    const params = { n: index + 1 };
    return { label: say(ctx?.t, 'rubric.item', params) || String(index + 1), check: '', ok: false, weight: 0, required: true,
      stretch: false, coaching: false, message: say(ctx?.t, 'rubric.badItem', params), details: [], issues: [] };
  };
  const evalItem = (raw, index) => {
    if (!isObj(raw)) {
      problems.push({ code: 'bad_item', index, detail: 'the item is not an object' });
      return badItem(index);
    }
    let weight = cleanWeight(raw.weight);
    if (weight === null) {
      problems.push({ code: 'bad_weight', index, detail: `weight must be a number of at least 0, got ${JSON.stringify(raw.weight)}` });
      weight = 0;
    }
    const res = runSpec(ctx, raw.check, raw.args);
    if (!res.name) problems.push({ code: 'no_check', index, detail: 'the item names no check' });
    const coaching = raw.coaching === true || res.coaching === true;
    const stretch = raw.stretch === true || raw.required === false;
    const required = !stretch && !coaching && raw.required === true;
    const label = typeof raw.label === 'string' && raw.label ? raw.label
      : res.name || say(ctx?.t, 'rubric.item', { n: index + 1 }) || String(index + 1);
    const issues = dedupeIssues(res.issues);
    const details = typeof ctx?.t === 'function' ? [...new Set(issues.map((i) => render(i, ctx.t)))] : [];
    const ok = res.pass === true;

    if (stretch || coaching) {
      sum.bonusMax += weight; if (ok) sum.bonus += weight;
    } else {
      sum.max += weight; if (ok) sum.score += weight;
      sum.gated += 1; if (!ok) sum.gatedFailed += 1;
      if (required && !ok) sum.requiredFailed += 1;
    }
    let message = '';
    if (!ok) message = typeof raw.failMessage === 'string' && raw.failMessage.trim() ? raw.failMessage : details[0] || label;
    return { label, check: res.name, ok, weight, required, stretch, coaching, message,
      details: ok ? [] : details, issues: ok ? [] : issues };
  };
  const results = list.map((raw, index) => {
    const before = { ...sum };
    try {
      return evalItem(raw, index);
    } catch (err) {
      // an item whose fields throw (getters, proxies) is a bad item, not a crash
      Object.assign(sum, before);
      problems.push({ code: 'bad_item', index, detail: String(err?.message ?? err) });
      return badItem(index);
    }
  });

  const { score, max, bonus, bonusMax, requiredFailed, gated, gatedFailed } = sum;
  if (gated === 0) problems.push({ code: 'no_required', detail: 'the rubric has no item that counts towards passing (all items are stretch or coaching)' });
  const ratio = max > 0 ? score / max : (gated > 0 && gatedFailed === 0 ? 1 : 0);
  let passed;
  if (gated === 0) passed = false;
  else if (passAt === null) passed = gatedFailed === 0;
  else passed = requiredFailed === 0 && ratio >= passAt - EPS;
  return { score, max, bonus, bonusMax, ratio, percent: Math.floor(ratio * 1000 + 1e-6) / 10, passAt, passed, requiredFailed, results, problems };
}
