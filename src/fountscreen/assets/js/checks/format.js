// The format layer of the problem codes (app plan 5.4): lines the parser read as written, but that
// look like the learner meant something else. Every detector is a heuristic, so each problem has
// level `info` and gates only in a check that names it. Each is defined narrowly: a missed case is
// better than a flag on a legitimate script. Forced elements (`!`, `.`, `@`, `>`) are deliberate
// and never flagged. The word lists come from `ctx.data.craftWords`; a detector without its list
// detects nothing, and `parse.codes` then fails for its code. Pure: no DOM, no globals.

import { characterKey } from '../fountain/model.js';
import { visibleLines } from './text.js';

/** The format-layer codes. */
export const LOOKALIKE_CODES = Object.freeze(['HEAD_NOT_RECOGNIZED', 'ACTION_AS_HEADING', 'CUE_LOWERCASE',
  'CAPS_ACTION_AS_CUE', 'DIALOGUE_SPLIT', 'TRANS_NOT_FORCED', 'PAREN_AS_ACTION']);

const NEEDS = {
  HEAD_NOT_RECOGNIZED: ['headingTimes'],
  TRANS_NOT_FORCED: ['transitions'],
  CAPS_ACTION_AS_CUE: ['soundWords', 'speechPronouns'],
};

const MESSAGES = {
  HEAD_NOT_RECOGNIZED: 'This looks like a scene heading but is not read as one. Start it with INT. or EXT., or with a period.',
  ACTION_AS_HEADING: 'This reads as a scene heading, but it looks like action. Start it with ! if it is.',
  CUE_LOWERCASE: 'This looks like a character cue but is not in capitals.',
  CAPS_ACTION_AS_CUE: 'This looks like action in capitals that is read as a character cue. Start it with !.',
  DIALOGUE_SPLIT: 'This looks like the rest of a speech that an empty line cut off.',
  TRANS_NOT_FORCED: 'This looks like a transition but is not read as one. Start it with >.',
  PAREN_AS_ACTION: 'This looks like a parenthetical but is not inside a speech.',
};

const list = (ctx, name) => {
  const value = ctx.data?.craftWords?.[name];
  return new Set(Array.isArray(value) ? value.map((w) => String(w).toUpperCase()) : []);
};

// Loops, not `[.]+$` patterns, which backtrack quadratically on a long run that is not at the end.
const trimEndOf = (s, chars) => {
  let n = s.length;
  while (n > 0 && chars.includes(s[n - 1])) n--;
  return s.slice(0, n);
};

const isCapitals = (s) => /\p{Lu}/u.test(s) && s === s.toUpperCase();
const wordsOf = (s) => s.split(/\s+/).filter(Boolean);
const isParenthetical = (s) => /^\([^()]*\)$/.test(s);

// The name of a would-be cue line (extensions dropped), or null when it is not name-shaped.
function cueName(line) {
  let s = line;
  while (s.endsWith(')')) {
    const open = s.lastIndexOf('(');
    if (open < 0) return null;
    s = s.slice(0, open).trimEnd();
  }
  return /^\p{L}[\p{L}\p{M}\p{N}.'’\- ]*$/u.test(s) && wordsOf(s).length <= 4 ? s : null;
}

// `PLACE - NIGHT`: something, a dash, and a time of day at the end.
function hasTime(line, times) {
  const s = trimEndOf(line, '. ');
  const dash = Math.max(s.lastIndexOf('-'), s.lastIndexOf('–'), s.lastIndexOf('—'));
  return dash > 0 && s.slice(0, dash).trim() !== '' && times.has(s.slice(dash + 1).trim().toUpperCase());
}

// A line of action that was meant as a scene heading. `first` and `last`: the paragraph's edges.
function headingLookalike(line, first, last, times, slugs) {
  const timed = hasTime(line, times);
  const word = /^(?:INTERIOR|EXTERIOR)\b/i.exec(line);
  if (word) {
    // "Interior of the van." is prose: a time of day, or capitals and heading punctuation
    return first && (timed || (isCapitals(line) && /^\s*[.:\-–—]/.test(line.slice(word[0].length))));
  }
  if (first && /^(?:INT|EXT|EST)\s*[:,;\-–—]/.test(line)) return true;
  if (!timed || !isCapitals(line) || line.includes(':')) return false;
  // a correct prefix with no empty line above it, or a heading with no prefix at all
  if (/^(?:INT|EXT|I\/E)[.\/ ]/.test(line)) return !first;
  // "MONTAGE - LATER" is a slug by convention, not a heading that lost its prefix
  const padded = ` ${line.split(/[^\p{L}\p{N}]+/u).join(' ')} `;
  return first && last && ![...slugs].some((slug) => padded.includes(` ${slug} `));
}

// Is a parsed scene heading really a sentence? `EST.` then a year or prose, or a long sentence.
function proseHeading(el) {
  const text = el.text.trim();
  const sentence = /[.?!]$/.test(text);
  const lowerWords = wordsOf(text).filter((w) => /^\p{Ll}/u.test(w)).length;
  if (el.prefix === 'EST') {
    const rest = text.slice(3).replace(/^[. ]/, '').trim();
    if (/^(?:1[6-9]|20)\d\d,? +\p{Ll}/u.test(rest)) return true;
    return sentence && lowerWords >= 3 && wordsOf(rest).length >= 5;
  }
  return /[.?]$/.test(text) && wordsOf(text).length >= 9 && lowerWords >= 3;
}

function isNarration(speech, pronouns) {
  const text = trimEndOf(speech.trim(), '*_"”’\')');
  if (!/[.!]$/.test(text) || text.includes('?')) return false;
  const words = text.toUpperCase().replace(/’/g, "'").split(/[^\p{L}']+/u).filter(Boolean);
  return words.length >= 3 && !words.some((w) => pronouns.has(w) || pronouns.has(w.split("'")[0]));
}

/**
 * Every lookalike problem of an analysed text.
 * @param {{text: string, parse: object, script: object, data?: {craftWords?: object}}} ctx from `createContext`
 * @returns {{level: 'info', code: string, line: number, col: number, message: string}[]}
 */
export function findFormatProblems(ctx) {
  const source = ctx.text.split('\n');
  const times = list(ctx, 'headingTimes');
  const transitions = list(ctx, 'transitions');
  const sounds = list(ctx, 'soundWords');
  const pronouns = list(ctx, 'speechPronouns');
  const slugs = list(ctx, 'slugWords');
  const elements = ctx.parse.elements.filter((el) => el.type !== 'note' && el.type !== 'boneyard');
  const cueNames = new Set(elements.filter((el) => el.type === 'character').map((el) => characterKey(el.name)));
  const blank = (n) => (source[n - 1] ?? '').trim() === '';
  // A name that speaks again or is introduced in capitals is a character, whatever it sounds like;
  // one ending in `.`, `!` or `…` is not written as a name, so neither excuses it.
  const characters = new Set(ctx.script.characters.filter((c) => c.cues.length > 1 || c.introducedInCaps)
    .map((c) => characterKey(c.name)));
  const lowercaseCues = new Set(); // lines flagged CUE_LOWERCASE
  const out = [];
  const add = (code, line) => out.push({ level: 'info', code, line,
    col: Math.max(0, (source[line - 1] ?? '').search(/\S/)), message: MESSAGES[code] });

  // A capitals line that is nothing but a transition. `TO:` lines are the parser's business.
  const transitionLike = (line) => {
    if (!isCapitals(line) || line.endsWith('TO:')) return false;
    const phrase = wordsOf(trimEndOf(line, '.:! ')).join(' ').replace(/^(?:SLOW|QUICK) /, '');
    return transitions.has(phrase);
  };

  function actionLines(el) {
    const lines = visibleLines(el).map((l) => ({ line: l.line, text: l.text.trim() })).filter((l) => l.text);
    let cueAbove = false; // the line above reads as a cue that lost its form
    for (const [i, { line, text }] of lines.entries()) {
      const first = line === 1 || blank(line - 1);
      const next = blank(line + 1) ? '' : (lines[i + 1]?.text ?? '');
      let lowercaseCue = false;
      if (times.size && headingLookalike(text, first, blank(line + 1), times, slugs)) add('HEAD_NOT_RECOGNIZED', line);
      else if (transitionLike(text)) add('TRANS_NOT_FORCED', line);
      else if (isParenthetical(text)) {
        if (!cueAbove) add('PAREN_AS_ACTION', line);
      } else if (first && next) {
        const name = cueName(text);
        if (name && !isCapitals(name) && !name.endsWith('.')) {
          const known = cueNames.has(characterKey(name)) && /^[\p{Lu}("“'‘.]/u.test(next);
          const titled = wordsOf(name).every((w) => /^[\p{Lu}\p{N}]/u.test(w)) && isParenthetical(next);
          lowercaseCue = known || titled;
          if (lowercaseCue) {
            add('CUE_LOWERCASE', line);
            lowercaseCues.add(line);
          }
        }
      }
      const name = cueName(text);
      cueAbove = lowercaseCue || (name !== null && isCapitals(name)) || (cueAbove && isParenthetical(text));
    }
  }

  for (const [i, el] of elements.entries()) {
    const line = el.loc.start.line;
    if (el.type === 'action' && !el.forced) {
      actionLines(el);
      const before = elements[i - 1]?.type;
      // a speech, an empty line, then a line that starts in the middle of a sentence
      if ((before === 'dialogue' || before === 'parenthetical') && blank(line - 1)
        && !lowercaseCues.has(line)
        && /^(?:(?:\.\.\.|…|--|—) ?)?\p{Ll}+(?![\p{L}\p{N}])/u.test((source[line - 1] ?? '').trim())) {
        add('DIALOGUE_SPLIT', line);
      }
    } else if (el.type === 'scene_heading' && !el.forced) {
      if (proseHeading(el)) add('ACTION_AS_HEADING', line);
    } else if (el.type === 'character' && !el.forced) {
      // a heading or a transition with text directly below it is read as a cue
      const text = el.text.trim();
      if (/^(?:INTERIOR|EXTERIOR)\b/.test(text) && hasTime(text, times)) add('HEAD_NOT_RECOGNIZED', line);
      else if (/[.:!]$/.test(text) && transitionLike(text)) add('TRANS_NOT_FORCED', line);
      else if (!el.extensions.length && (/[.!…]$/.test(el.name) || !characters.has(characterKey(el.name)))
        && elements[i + 1]?.type === 'dialogue' && sounds.size) {
        const words = wordsOf(trimEndOf(el.name, '.!?… ').toUpperCase());
        if (words.length && words.every((w) => sounds.has(trimEndOf(w, '.!,')))
          && isNarration(elements[i + 1].text, pronouns)) add('CAPS_ACTION_AS_CUE', line);
      }
    }
  }
  return out;
}

export const formatFamily = {
  name: 'format',
  problems: {
    codes: (ctx) => LOOKALIKE_CODES.filter((c) => (NEEDS[c] ?? []).every((n) => list(ctx, n).size)),
    find: findFormatProblems,
  },
};
