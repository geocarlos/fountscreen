// The check mechanism (app plan 5.4). It holds no check: families register themselves through
// `registerFamily`, so a later family never edits this file. `index.js` lists the families.
//
// A family is {name, checks: Check[], problems?: {codes: string[] | (ctx) => string[], find(ctx) -> problem[]},
//   requirements?: {[name]: {test({ctx, elements}) -> bool, message: 'check.requires.<name>'}}}.
// A check is {name, summary?, args: schema, example: args, requires: string | (args) => string,
//   run(ctx, args, env) -> issue[] (empty = pass), messages: string[], scoped?, validate?(args),
//   requiresOriginal?, requiresPages?, requiresData?: string, coaching?}.
//   `scoped: true` adds the argument `scene` (1-based scene, in order of the script).
//   `env` is {elements (of the scene, else all), scene (model Scene|null), problems(), availableCodes}.
// Argument schema: {arg: {type, required?, enum?, min?}} with type string, int (whole), number
//   (finite), bool, string[], string[][] (groups of texts),
//   locator ({text, nth?} or {line}) or anchor (locator or element type name). Text is never empty.

import { parseFountain } from '../fountain/parser.js';
import { buildModel } from '../fountain/model.js';
import { ELEMENT_TYPES, isHidden, isPrinted, normalise } from './text.js';
import { issue, mergeProblems } from './util.js';

/** Every check name of app plan 5.4 (`prompt.*` detectors are named by their data file). */
export const VOCABULARY = Object.freeze([
  'parse.clean', 'parse.noNewProblems', 'parse.codes', 'parse.problemCount',
  'element.type', 'element.count', 'element.sequence', 'element.between', 'element.afterLine', 'element.last',
  'heading.valid', 'heading.count', 'heading.startsWith', 'heading.contains', 'heading.locations',
  'heading.times', 'heading.hasIntAndExt', 'heading.hasDayAndNight', 'heading.number',
  'emphasis.span', 'text.contains', 'text.containsAny', 'text.matches', 'text.notContains', 'text.preserved',
  'centered.has', 'indent.kept',
  'cue.extension', 'dialogue.lines', 'dual.pairs', 'dual.shown', 'lyric.has', 'parenthetical.count',
  'titlepage.has', 'titlepage.first', 'titlepage.value', 'titlepage.blankAfter',
  'scenes.count', 'sections.count', 'synopses.count', 'note.has', 'note.wordsMax', 'boneyard.has',
  'structure.has', 'structure.under', 'transitions.count',
  'characters.speaking', 'characters.introduced', 'characters.consistent', 'characters.distinct',
  'pages.between', 'pages.increased', 'pages.count',
  'scenenumbers.unique', 'scenenumbers.sequence', 'scenenumbers.present',
  'project.fileCount', 'project.scenesPreserved', 'project.compareEqual', 'project.titleOnlyInFirst',
  'project.draftExists', 'project.draftDateChanged', 'project.exported',
  'craft.actionParagraph', 'craft.weSee', 'craft.camera', 'craft.unfilmable', 'craft.parentheticals',
  'craft.dialogueBlock', 'craft.cutTo', 'craft.wordsPerLine',
  'tighten.limits', 'tighten.banned', 'tighten.required', 'convert.noProseVerbs', 'convert.factsKept',
  'source.changed', 'source.differs',
]);

/** A check reports at most this many issues. */
export const MAX_ISSUES = 50;

/** Message keys the runner itself can emit. */
export const CORE_MESSAGES = Object.freeze(['check.unknown', 'check.badArgs', 'check.crashed', 'check.tooLarge',
  'check.sceneMissing', 'check.originalMissing', 'check.pagesMissing', 'check.dataMissing']);

const BASE_REQUIREMENTS = {
  text: { test: ({ ctx }) => ctx.text.trim() !== '', message: 'check.requires.text' },
  elements: { test: ({ elements }) => elements.some((el) => !isHidden(el)), message: 'check.requires.elements' },
  printed: { test: ({ elements }) => elements.some(isPrinted), message: 'check.requires.printed' },
  scenes: { test: ({ elements }) => elements.some((el) => el.type === 'scene_heading'), message: 'check.requires.scenes' },
  cues: { test: ({ elements }) => elements.some((el) => el.type === 'character'), message: 'check.requires.cues' },
  titlePage: { test: ({ ctx }) => !!ctx.parse.titlePage, message: 'check.requires.titlePage' },
};

const SCENE_ARG = Object.freeze({ type: 'int', min: 1 });
const TYPES = new Set(['string', 'int', 'number', 'bool', 'string[]', 'string[][]', 'locator', 'anchor']);

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.length > 0 && v.every(isText);
const isCount = (v) => Number.isInteger(v) && v >= 1;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function locatorProblem(v) {
  if (!isObject(v)) return 'must be a locator such as {text: "..."} or {line: 3}';
  const keys = Object.keys(v);
  const extra = keys.find((k) => k !== 'text' && k !== 'nth' && k !== 'line');
  if (extra !== undefined) return `has the unknown key "${extra}"`;
  if (keys.includes('line')) return keys.length === 1 && isCount(v.line) ? null : 'must be {line: n} alone, with n from 1';
  if (!isText(v.text)) return 'needs a text that is not empty';
  return v.nth === undefined || isCount(v.nth) ? null : 'has an nth that is not a whole number from 1';
}

function typeProblem(s, v) {
  switch (s.type) {
    case 'string':
      if (!isText(v)) return 'must be text that is not empty';
      break;
    case 'int':
    case 'number':
      if (s.type === 'int' ? !Number.isInteger(v) : !Number.isFinite(v)) {
        return s.type === 'int' ? 'must be a whole number' : 'must be a number';
      }
      if (s.min !== undefined && v < s.min) return `must be at least ${s.min}`;
      break;
    case 'bool':
      if (typeof v !== 'boolean') return 'must be true or false';
      break;
    case 'string[]':
      if (!isTextList(v)) return 'must be a list of texts, none empty';
      break;
    case 'string[][]':
      if (!Array.isArray(v) || !v.length || !v.every(isTextList)) return 'must be a list of lists of texts, none empty';
      break;
    case 'locator': return locatorProblem(v);
    case 'anchor':
      if (typeof v === 'string') return ELEMENT_TYPES.includes(v) ? null : `"${v}" is not an element type`;
      return locatorProblem(v);
    default: return 'has an unknown type';
  }
  if (s.enum) {
    const bad = [v].flat(2).find((x) => !s.enum.includes(x));
    if (bad !== undefined) return `"${bad}" is not one of ${s.enum.join(', ')}`;
  }
  return null;
}

/**
 * The context every check reads. Extra fields (`settings`, `data`, `pages`, `project`, `t`, ...)
 * are passed through. `original` (and `originalPages`) is the start text of the exercise.
 * @param {string} text the learner's Fountain
 * @param {{original?: string, originalPages?: object, pages?: object, settings?: object,
 *   data?: {craftWords?: object}, t?: (key: string, params: object) => string}} [options]
 */
export function createContext(text, options = {}) {
  const { original, originalPages, ...rest } = options;
  const analyse = (source) => {
    const clean = normalise(source);
    const parse = parseFountain(clean);
    try {
      return { text: clean, parse, script: buildModel(parse) };
    } catch (err) {
      return { text: clean, parse, script: buildModel({ ...parse, elements: [], notes: [], boneyards: [], titlePage: null }),
        error: String(err?.message ?? err) };
    }
  };
  const ctx = { pages: null, settings: {}, data: {}, ...rest, ...analyse(text) };
  if (original !== undefined && original !== null) ctx.original = { ...analyse(original), pages: originalPages ?? null };
  return ctx;
}

/** A separate registry; the app uses the one of `index.js`. */
export function createRegistry() {
  const checks = new Map();
  const sources = [];
  const requirements = new Map(Object.entries(BASE_REQUIREMENTS));

  const schemaOf = (c) => (c.scoped ? { ...c.args, scene: SCENE_ARG } : c.args);

  /** @returns {{arg: string, problem: string}[]} empty when the check and its arguments are valid */
  function validateArgs(name, args = {}) {
    const c = checks.get(name);
    if (!c) return [{ arg: 'name', problem: `there is no check called "${name}"` }];
    if (!isObject(args)) return [{ arg: 'args', problem: 'must be a map of argument names to values' }];
    const schema = schemaOf(c);
    const out = [];
    for (const k of Object.keys(args)) {
      if (!Object.hasOwn(schema, k)) out.push({ arg: k, problem: 'is not an argument of this check' });
    }
    for (const [k, s] of Object.entries(schema)) {
      if (!Object.hasOwn(args, k) || args[k] === undefined) {
        if (s.required) out.push({ arg: k, problem: 'is required' });
        continue;
      }
      const problem = typeProblem(s, args[k]);
      if (problem) out.push({ arg: k, problem });
    }
    if (!out.length) {
      if (args.min !== undefined && args.max !== undefined && args.min > args.max) {
        out.push({ arg: 'min', problem: 'is greater than max' });
      }
      out.push(...(c.validate?.(args) ?? []));
    }
    return out;
  }

  /** Throws an author-facing error for an unknown check or bad arguments. */
  function assertCheck(name, args = {}) {
    const bad = validateArgs(name, args);
    if (bad.length) throw new Error(`check ${name}: ${bad.map((b) => `${b.arg} ${b.problem}`).join('; ')}`);
  }

  function register(def) {
    const { name } = def;
    const fail = (what) => { throw new Error(`check ${name}: ${what}`); };
    if (!VOCABULARY.includes(name)) fail('not in the closed vocabulary of app plan 5.4');
    if (checks.has(name)) fail('registered twice');
    if (typeof def.run !== 'function') fail('has no run function');
    if (typeof def.requires !== 'function' && !requirements.has(def.requires)) fail('must declare a known `requires`');
    if (!Array.isArray(def.messages)) fail('must list its message keys');
    const args = def.args ?? {};
    for (const [k, s] of Object.entries(args)) {
      if (!TYPES.has(s.type)) fail(`argument ${k} has the unknown type ${s.type}`);
      if (k === 'scene' && def.scoped) fail('argument scene is reserved in a scoped check');
    }
    checks.set(name, { ...def, args, scoped: !!def.scoped });
    const bad = validateArgs(name, def.example ?? {});
    if (bad.length) {
      checks.delete(name);
      fail(`its example is not valid: ${bad.map((b) => `${b.arg} ${b.problem}`).join('; ')}`);
    }
  }

  function registerFamily(family) {
    for (const [name, r] of Object.entries(family.requirements ?? {})) {
      if (requirements.has(name)) throw new Error(`requirement ${name}: registered twice`);
      requirements.set(name, r);
    }
    if (family.problems) sources.push(family.problems);
    for (const def of family.checks ?? []) register(def);
  }

  /** Every problem of an analysed text (parser, model and the later layers), merged and ordered. */
  const problems = (ctx) => mergeProblems(sources.map((s) => s.find(ctx)));
  // `codes` of a source may depend on the context (a detector without its word list detects nothing)
  const availableCodes = (ctx) => new Set(sources.flatMap((s) => (typeof s.codes === 'function' ? s.codes(ctx) : s.codes)));

  /** The vocabulary as plain data, sorted by name, for spec.js and the content lint. */
  function listChecks() {
    return [...checks.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).map((c) => ({
      name: c.name,
      summary: c.summary ?? '',
      args: structuredClone(schemaOf(c)),
      example: structuredClone(c.example ?? {}),
      coaching: !!c.coaching,
      requiresOriginal: !!c.requiresOriginal,
      requiresPages: !!c.requiresPages,
      requiresData: c.requiresData ?? null,
      messages: [...c.messages],
    }));
  }

  /** Every message key the registry can emit. */
  function messageKeys() {
    return [...new Set([...CORE_MESSAGES, ...[...requirements.values()].map((r) => r.message),
      ...[...checks.values()].flatMap((c) => c.messages)])].sort();
  }

  function finish(ctx, name, issues) {
    const c = checks.get(name);
    const pass = !issues.some((i) => i.severity === 'error');
    const first = issues.find((i) => i.severity === 'error') ?? issues[0];
    let message = '';
    if (first && typeof ctx?.t === 'function') {
      try { message = String(ctx.t(first.messageKey, first.params)); } catch { message = ''; }
    }
    const out = { name, pass, issues: issues.slice(0, MAX_ISSUES), message };
    if (c?.coaching) out.coaching = true;
    return out;
  }

  function evaluate(ctx, c, args) {
    if (ctx.error) return [issue('check.crashed', { name: c.name })];
    const codes = ctx.parse.problems.map((p) => p.code);
    if (codes.includes('TOO_LARGE')) return [issue('check.tooLarge')];
    if (codes.includes('PARSER_INTERNAL')) return [issue('check.crashed', { name: c.name })];

    let scene = null;
    if (c.scoped && args.scene !== undefined) {
      scene = ctx.script.scenes[args.scene - 1] ?? null;
      if (!scene) return [issue('check.sceneMissing', { expected: args.scene, found: ctx.script.scenes.length })];
    }
    const elements = scene ? scene.elements : ctx.script.elements;
    const needs = requirements.get(typeof c.requires === 'function' ? c.requires(args) : c.requires);
    if (!needs.test({ ctx, elements })) return [issue(needs.message, {}, scene ? { line: scene.startLine } : null)];
    if (c.requiresOriginal && !ctx.original) return [issue('check.originalMissing', { name: c.name })];
    if (c.requiresPages && !ctx.pages) return [issue('check.pagesMissing', { name: c.name })];
    if (c.requiresData && !ctx.data?.[c.requiresData]) return [issue('check.dataMissing', { name: c.name })];

    // the start text is analysed with the same settings and data as the learner's
    const env = { elements, scene, availableCodes: availableCodes(ctx),
      problems: (target) => problems(target ? { ...ctx, ...target } : ctx) };
    const issues = c.run(ctx, args, env);
    const foreign = issues.find((i) => !c.messages.includes(i.messageKey));
    if (foreign) throw new Error(`undeclared message key ${foreign.messageKey}`);
    return issues;
  }

  /**
   * Run one check. Never throws: an unknown check, bad arguments or a defect in a check give a
   * failed result.
   * @param {object} ctx from `createContext`
   * @param {string} name
   * @param {object} [args]
   * @returns {{name: string, pass: boolean, issues: object[], message: string, coaching?: true}}
   */
  function runCheck(ctx, name, args = {}) {
    try {
      const c = checks.get(name);
      if (!c) return finish(ctx, String(name), [issue('check.unknown', { name: String(name) })]);
      const bad = validateArgs(name, args);
      if (bad.length) {
        return finish(ctx, name, bad.map((b) => issue('check.badArgs', { name, arg: b.arg, problem: b.problem })));
      }
      return finish(ctx, name, evaluate(ctx, c, args));
    } catch {
      return finish(ctx, String(name), [issue('check.crashed', { name: String(name) })]);
    }
  }

  return { register, registerFamily, validateArgs, assertCheck, runCheck, listChecks, messageKeys, problems,
    getCheck: (name) => checks.get(name), availableCodes };
}
