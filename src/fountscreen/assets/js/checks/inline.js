// `emphasis.span`, `text.*`, `centered.has`, `indent.kept`: what is written inside the elements.
// Matching is over printed elements only, so text hidden in a note or boneyard never counts.

import { clip, fold, isPrinted, locate, lower, normalise, visibleLines, wholeWord } from './text.js';
import { at, issue } from './util.js';
import { locatorIssue } from './element.js';

const STYLES = ['italic', 'bold', 'underline'];

// Limits on the text an author-written pattern is run on. They bound a pattern that is slow in
// proportion to the line length squared, not one that backtracks exponentially: nested quantifiers
// are refused below, and other exponential forms (`(a|a)+`) must be caught by the content lint.
export const MAX_PATTERN_LINE = 2000;
export const MAX_PATTERN_TEXT = 200000;

const printedLines = (env) => env.elements.filter(isPrinted).flatMap(visibleLines);

/** The printed text of the scope, folded, with a way back to source lines. */
function haystack(env) {
  const lines = printedLines(env);
  const starts = [];
  let length = 0;
  const parts = lines.map((l) => {
    const t = fold(l.text);
    starts.push(length);
    length += t.length + 1;
    return t;
  });
  const lineAt = (offset) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return lines[lo].line;
  };
  return { text: parts.join('\n'), lineAt };
}

// Is `needle` somewhere on a line with every wanted style on each of its characters?
function styledSpan(env, needle, wanted) {
  let seen = null;
  for (const el of env.elements) {
    if (!isPrinted(el) || !el.runs) continue;
    const lines = new Map();
    for (const run of el.runs) {
      if (!lines.has(run.line)) lines.set(run.line, []);
      lines.get(run.line).push(run);
    }
    for (const [line, runs] of lines) {
      let text = '';
      const wrong = [0]; // wrong[i]: characters before i that lack a wanted style
      for (const run of runs) {
        const piece = run.note ? ' ' : lower(run.text);
        const ok = !run.note && wanted.every(([style, on]) => !!run[style] === on);
        for (let i = 0; i < piece.length; i++) wrong.push(wrong[wrong.length - 1] + (ok ? 0 : 1));
        text += piece;
      }
      for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + 1)) {
        if (wrong[i + needle.length] === wrong[i]) return { found: true };
        seen ??= line;
      }
    }
  }
  return { found: false, line: seen };
}

const textArg = { type: 'string', required: true };

// A repeated group that itself holds a variable repeat, such as `(a+)+` or `(\w+\s?)*`, can take
// exponential time. A scan of the pattern, skipping escapes and character classes.
function nestedQuantifier(regex) {
  const quantifier = /^(?:[*+]|\{(\d+)(,(\d*))?\})/;
  const inner = [false]; // per open group: does it hold a variable repeat?
  let inClass = false;
  for (let i = 0; i < regex.length; i++) {
    const c = regex[i];
    if (c === '\\') i++;
    else if (inClass) inClass = c !== ']';
    else if (c === '[') inClass = true;
    else if (c === '(') inner.push(false);
    else if (c === ')') {
      const had = inner.pop();
      const q = quantifier.exec(regex.slice(i + 1, i + 24));
      const repeats = q && (q[1] === undefined || (q[2] ? q[3] !== '1' : q[1] !== '1'));
      if (had && repeats) return true;
      if (had) inner[inner.length - 1] = true;
    } else {
      const q = quantifier.exec(regex.slice(i, i + 24));
      if (q && (q[1] === undefined || (q[2] && q[3] !== q[1]))) inner[inner.length - 1] = true;
    }
  }
  return false;
}

export function patternProblem(regex) {
  try {
    new RegExp(regex, 'u');
  } catch {
    return [{ arg: 'regex', problem: 'is not a valid regular expression' }];
  }
  return nestedQuantifier(regex)
    ? [{ arg: 'regex', problem: 'repeats a group that already repeats, which can freeze the app' }] : [];
}

const expandTabs = (s) => s.replace(/\t/g, '    ');

export const inlineFamily = {
  name: 'inline',
  checks: [
    {
      name: 'emphasis.span',
      summary: 'the text is italic, bold or underlined as said',
      args: { text: textArg, italic: { type: 'bool' }, bold: { type: 'bool' }, underline: { type: 'bool' } },
      example: { text: 'locked', italic: true },
      validate: (args) => (STYLES.some((s) => args[s] === true) ? []
        : [{ arg: 'italic', problem: ', bold or underline must be true' }]),
      scoped: true,
      requires: 'printed',
      messages: ['check.emphasis.span.missing', 'check.emphasis.span.unstyled'],
      run: (ctx, args, env) => {
        const wanted = STYLES.filter((s) => args[s] !== undefined).map((s) => [s, args[s]]);
        const result = styledSpan(env, lower(args.text), wanted);
        if (result.found) return [];
        const expected = wanted.filter(([, on]) => on).map(([s]) => (s === 'underline' ? 'underlined' : s)).join(' and ');
        return result.line === null
          ? [issue('check.emphasis.span.missing', { name: clip(args.text) })]
          : [issue('check.emphasis.span.unstyled', { name: clip(args.text), expected }, { line: result.line })];
      },
    },
    {
      name: 'text.contains',
      args: { text: textArg },
      example: { text: '...and then' },
      scoped: true,
      requires: 'printed',
      messages: ['check.text.contains.missing'],
      run: (ctx, args, env) => (haystack(env).text.includes(fold(args.text)) ? []
        : [issue('check.text.contains.missing', { expected: clip(args.text) })]),
    },
    {
      name: 'text.containsAny',
      args: { tokens: { type: 'string[]', required: true } },
      example: { tokens: ['letter', 'envelope'] },
      scoped: true,
      requires: 'printed',
      messages: ['check.text.containsAny.missing'],
      run: (ctx, args, env) => {
        const { text } = haystack(env);
        return args.tokens.some((t) => text.includes(fold(t))) ? []
          : [issue('check.text.containsAny.missing', { expected: clip(args.tokens.join(', ')) })];
      },
    },
    {
      name: 'text.matches',
      summary: 'a printed line matches the pattern (ignoring case unless caseSensitive)',
      args: { regex: textArg, caseSensitive: { type: 'bool' } },
      example: { regex: '^ARI\\b' },
      validate: (args) => patternProblem(args.regex),
      scoped: true,
      requires: 'printed',
      messages: ['check.text.matches.missing', 'check.text.matches.tooLong'],
      run: (ctx, args, env) => {
        const pattern = new RegExp(args.regex, args.caseSensitive ? 'u' : 'iu');
        let total = 0;
        for (const { line, text } of printedLines(env)) {
          total += text.length;
          if (text.length > MAX_PATTERN_LINE || total > MAX_PATTERN_TEXT) {
            return [issue('check.text.matches.tooLong', {}, { line })];
          }
          if (pattern.test(text)) return [];
        }
        return [issue('check.text.matches.missing')];
      },
    },
    {
      name: 'text.notContains',
      summary: 'none of the phrases is there as whole words',
      args: { phrases: { type: 'string[]', required: true } },
      example: { phrases: ['felt', 'was closing'] },
      scoped: true,
      requires: 'printed',
      messages: ['check.text.notContains.found'],
      run: (ctx, args, env) => {
        const { text, lineAt } = haystack(env);
        return args.phrases.flatMap((phrase) => {
          const i = wholeWord(text, fold(phrase));
          return i < 0 ? [] : [issue('check.text.notContains.found', { found: clip(phrase) }, { line: lineAt(i) })];
        });
      },
    },
    {
      name: 'text.preserved',
      summary: 'a printed source line is still exactly this, indentation included',
      args: { text: textArg },
      example: { text: '    HOLD THE DOOR' },
      scoped: true,
      requires: 'printed',
      messages: ['check.text.preserved.missing'],
      run: (ctx, args, env) => {
        const printed = new Set(printedLines(env).map((l) => l.line));
        const want = expandTabs(normalise(args.text)).trimEnd();
        const ok = ctx.text.split('\n').some((l, i) => printed.has(i + 1) && expandTabs(l).trimEnd() === want);
        return ok ? [] : [issue('check.text.preserved.missing', { expected: clip(args.text) })];
      },
    },
    {
      name: 'centered.has',
      args: { text: { type: 'string' } },
      example: {},
      scoped: true,
      requires: 'elements',
      messages: ['check.centered.has.none', 'check.centered.has.missing'],
      run: (ctx, args, env) => {
        const centered = env.elements.filter((el) => el.type === 'centered');
        if (!centered.length) return [issue('check.centered.has.none')];
        if (args.text === undefined || locate(centered, { text: args.text }).element) return [];
        return [issue('check.centered.has.missing', { expected: clip(args.text) }, at(centered[0]))];
      },
    },
    {
      name: 'indent.kept',
      summary: 'the located action line keeps at least `min` spaces of indentation',
      args: { at: { type: 'locator', required: true }, min: { type: 'int', min: 1, required: true } },
      example: { at: { text: 'Dear' }, min: 3 },
      scoped: true,
      requires: 'elements',
      messages: ['check.indent.kept.notAction', 'check.indent.kept.short', 'check.locator.missing'],
      run: (ctx, args, env) => {
        const hit = locate(env.elements, args.at);
        if (!hit.element) return [locatorIssue(args.at, hit)];
        if (hit.element.type !== 'action') {
          return [issue('check.indent.kept.notAction', { found: hit.element.type.replace(/_/g, ' ') }, at(hit.element, hit.line))];
        }
        const line = expandTabs(ctx.text.split('\n')[hit.line - 1] ?? '').replace(/^!/, '');
        const found = line.length - line.trimStart().length;
        return found >= args.min ? []
          : [issue('check.indent.kept.short', { expected: args.min, found }, { line: hit.line })];
      },
    },
  ],
};
