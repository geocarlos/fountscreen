// The script as a list of spoken turns, one utterance each. Plain ES module: no DOM, no
// globals, no I/O, and the input is never changed.
//
// scriptToTurns(script, { source, narrator, readHeadings, readTransitions }) -> Turn[]
//
// Every turn carries `map`, the way back from a character of the spoken text to the source. A
// segment covers spoken characters [from, to) and source columns [col, endCol) of one line.
// Without `whole`, spoken character `from + k` was typed at `col + k`; with `whole` (a spoken
// substitution, an escape, a tab) every character of the segment stands for the whole source
// span. Spoken characters in no segment (the single space between words, lines) have no
// position of their own.
//
// `source` is the text that was parsed. The parser gives no column inside a run, so escapes and
// tabs can only be placed by reading the line itself.

import { characterKey, TIMES } from '../fountain/model.js';

/** Longest narrator utterance, in UTF-16 units; longer text is split at sentence ends. */
export const MAX_UTTERANCE = 220;

/**
 * @typedef {{from: number, to: number, line: number, col: number, endCol: number,
 *   elementIndex: number, whole?: true}} Segment
 * @typedef {{id: string, role: 'narrator'|'character', speaker: string|null, key: string|null,
 *   text: string, map: Segment[], line: number, elementIndex: number,
 *   dual: 'left'|'right'|null}} Turn
 */

const TIME_SET = new Set(TIMES);
const SPACE = /[\s\u0000-\u001F\u007F-\u009F]/;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const PREFIX = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)(?:\.|(?=\s|$))/i;
const ABBREVIATIONS = new Set(['dr', 'mr', 'mrs', 'ms', 'prof', 'sr', 'jr', 'st', 'mt', 'vs', 'etc',
  'e.g', 'i.e', 'lt', 'sgt', 'capt', 'col', 'gen', 'rev']);
const CLOSERS = new Set(['"', "'", ')', ']', '\u201D', '\u2019', '\u00BB']);

/** Collects the spoken text of one turn; runs of white space become one space. */
function createSpeech() {
  const chars = [];
  const map = [];
  let gap = false;
  const put = (ch, line, col, endCol, elementIndex, whole) => {
    if (SPACE.test(ch)) { gap = true; return; }
    if (gap && chars.length) chars.push(' ');
    gap = false;
    const at = chars.length;
    chars.push(ch);
    const last = map[map.length - 1];
    if (!whole && last && !last.whole && last.to === at && last.line === line && last.endCol === col
      && last.elementIndex === elementIndex) {
      last.to++;
      last.endCol = endCol;
    } else {
      map.push({ from: at, to: at + 1, line, col, endCol, elementIndex, ...(whole && { whole }) });
    }
  };
  return {
    space() { gap = true; },
    put,
    /** A substitution: all of `spoken` stands for the whole source span. */
    substitute(spoken, line, col, endCol, elementIndex) {
      gap = true;
      const from = chars.length ? chars.length + 1 : 0;
      for (const ch of spoken) put(ch, line, col, endCol, elementIndex, true);
      // one segment for the whole substitution, spaces included
      let i = map.length;
      while (i && map[i - 1].from >= from) i--;
      if (i < map.length) map.splice(i, map.length - i, { from, to: chars.length, line, col, endCol, elementIndex, whole: true });
    },
    /** A full stop that was not typed; it has no position. */
    stop() {
      if (chars.length && !/[.!?\u2026]$/.test(chars[chars.length - 1])) chars.push('.');
      gap = true;
    },
    get empty() { return !chars.length; },
    done: () => ({ text: chars.join(''), map }),
  };
}

/**
 * Text without runs (heading, transition, title value): emphasis marks and escapes are not
 * spoken. `text[i]` was typed at `col + i`.
 */
function putPlain(speech, text, from, to, line, col, elementIndex) {
  for (let i = from; i < to; i++) {
    const ch = text[i];
    if (ch === '\\' && (text[i + 1] === '*' || text[i + 1] === '_')) {
      speech.put(text[i + 1], line, col + i, col + i + 2, elementIndex, true);
      i++;
    } else if (ch === '*' || (ch === '_' && !(WORD_CHAR.test(text[i - 1] || '') && WORD_CHAR.test(text[i + 1] || '')))) {
      continue;
    } else speech.put(ch, line, col + i, col + i + 1, elementIndex);
  }
}

/** The runs of an element (emphasis marks already gone), placed by reading the source line. */
function putRuns(speech, element, elementIndex, lines) {
  let previous = 0;
  for (const run of element.runs || []) {
    if (run.line !== previous) speech.space();
    previous = run.line;
    if (run.note) { speech.space(); continue; }
    const raw = (lines[run.line - 1] || '').slice(run.start, run.end);
    const { text } = run;
    // the parser shortens an escape by one and lengthens a tab (in action) by three
    let escapes = 0;
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '\\' && (raw[i + 1] === '*' || raw[i + 1] === '_')) { escapes++; i++; }
    }
    let tabs = Math.max(0, Math.floor((text.length - raw.length + escapes) / 3));
    for (let i = 0, r = 0; i < text.length; i++, r++) {
      const ch = text[i];
      const col = run.start + r;
      if (raw[r] === '\\' && raw[r + 1] === ch && (ch === '*' || ch === '_')) {
        speech.put(ch, run.line, col, col + 2, elementIndex, true);
        r++;
      } else if (tabs && raw[r] === '\t' && text.startsWith('    ', i)) {
        speech.space();
        tabs--;
        i += 3;
      } else speech.put(ch, run.line, col, col + 1, elementIndex);
    }
  }
}

/** Column where the text of a heading or transition starts: after a forced `.` or `>`. */
function textStart(element, raw) {
  let p = element.loc.start.col;
  if (!element.forced) return p;
  p++;
  const first = element.text[0];
  while (p < raw.length && raw[p] !== first) {
    let end = -1;
    if (raw.startsWith('[[', p)) end = raw.indexOf(']]', p + 2);
    else if (raw.startsWith('/*', p)) end = raw.indexOf('*/', p + 2);
    else if (SPACE.test(raw[p])) { p++; continue; }
    if (end < 0) break;
    p = end + 2;
  }
  return p;
}

/** `INT. HOUSE - DAY` is spoken as `Interior. HOUSE Day.` */
function putHeading(speech, element, elementIndex, lines) {
  const { text } = element;
  const { line } = element.loc.start;
  const col = textStart(element, lines[line - 1] || '');
  const endCol = col + text.length;
  let from = 0, to = text.length, time = null;
  const prefix = PREFIX.exec(text);
  if (prefix) {
    const p = prefix[1].toUpperCase();
    const spoken = p === 'INT' ? 'Interior.' : p === 'EXT' ? 'Exterior.' : p === 'EST' ? 'Establishing.' : 'Interior and exterior.';
    speech.substitute(spoken, line, col, endCol, elementIndex);
    speech.space();
    from = prefix[0].length;
  }
  const dash = text.lastIndexOf(' - ');
  if (dash >= from) {
    let end = text.length;
    while (end > dash && (text[end - 1] === '.' || text[end - 1] === ' ')) end--;
    const words = text.slice(dash + 3, end).trim().split(/\s+/).join(' ').toUpperCase();
    if (TIME_SET.has(words)) { time = `${words[0]}${words.slice(1).toLowerCase()}.`; to = dash; }
  }
  putPlain(speech, text, from, to, line, col, elementIndex);
  if (time) speech.substitute(time, line, col, endCol, elementIndex);
}

/** "Title. By Author." and nothing else of the title page. */
function putTitle(speech, element, elementIndex) {
  const values = (names) => element.entries.filter((e) => names.includes(e.name)).flatMap((e) => e.values);
  for (const value of values(['title'])) {
    putPlain(speech, value.text, 0, value.text.length, value.loc.start.line, value.loc.start.col, elementIndex);
    speech.space();
  }
  const authors = values(['author', 'authors']);
  if (!authors.length) { if (!speech.empty) speech.stop(); return; }
  if (!speech.empty) speech.stop();
  const first = authors[0];
  if (!/^[*_]*by\s/i.test(first.text)) {
    speech.substitute('By', first.loc.start.line, first.loc.start.col, first.loc.end.col, elementIndex);
    speech.space();
  }
  for (const value of authors) {
    putPlain(speech, value.text, 0, value.text.length, value.loc.start.line, value.loc.start.col, elementIndex);
    speech.space();
  }
  speech.stop();
}

/**
 * `empty[n]` counts the lines among the first n that end a block for the parser: truly empty
 * ones outside a boneyard. A two-space line, or a line holding only a note, does not.
 */
function emptyLines(lines) {
  const open = [];
  const inside = new Int32Array(lines.length + 1); // +1 and -1 where a boneyard starts and ends
  lines.forEach((text, n) => {
    for (const [mark] of text.matchAll(/\/\*|\*\//g)) {
      if (mark === '/*') open.push(n);
      else if (open.length) {
        const from = open.pop();
        if (from < n) { inside[from + 1]++; inside[n]--; }
      }
    }
  });
  const empty = new Int32Array(lines.length + 1);
  let depth = 0;
  lines.forEach((text, n) => {
    depth += inside[n];
    empty[n + 1] = empty[n] + (text === '' && !depth ? 1 : 0);
  });
  return empty;
}

// ---- splitting ---------------------------------------------------------------

/** True when the space at `p` follows an abbreviation or an initial, not the end of a sentence. */
function afterAbbreviation(text, p) {
  if (text[p - 1] !== '.') return false;
  let a = p - 1;
  while (a > 0 && p - a < 8 && text[a - 1] !== ' ') a--;
  const word = text.slice(a, p - 1).replace(/^["'(\[\u201C\u2018]+/, '');
  return ABBREVIATIONS.has(word.toLowerCase()) || /^\p{Lu}$/u.test(word);
}

function endsSentence(text, p) {
  let j = p - 1;
  while (j > 0 && p - j < 4 && CLOSERS.has(text[j])) j--;
  return '.!?\u2026'.includes(text[j]) && !afterAbbreviation(text, p);
}

/** Where to end the utterance that starts at `a`: a sentence end, else a space, else the limit. */
function cutPoint(text, a) {
  const limit = a + MAX_UTTERANCE;
  if (text.length <= limit) return text.length;
  let space = 0, any = 0;
  for (let p = limit; p > a; p--) {
    if (text[p] !== ' ') continue;
    if (endsSentence(text, p)) return p;
    if (!any) any = p;
    if (!space && !afterAbbreviation(text, p)) space = p;
  }
  if (space || any) return space || any;
  const c = text.charCodeAt(limit);
  return c >= 0xDC00 && c <= 0xDFFF ? limit - 1 : limit; // never inside a surrogate pair
}

/** A spoken text and its map as utterances of at most MAX_UTTERANCE units. Linear. */
function split({ text, map }) {
  if (text.length <= MAX_UTTERANCE) return [{ text, map }];
  const parts = [];
  let first = 0;
  for (let a = 0; a < text.length;) {
    const b = cutPoint(text, a);
    while (first < map.length && map[first].to <= a) first++;
    const own = [];
    for (let i = first; i < map.length && map[i].from < b; i++) {
      const s = map[i];
      const from = Math.max(s.from, a), to = Math.min(s.to, b);
      const part = { ...s, from: from - a, to: to - a };
      if (!s.whole) { part.col = s.col + (from - s.from); part.endCol = part.col + (to - from); }
      own.push(part);
    }
    parts.push({ text: text.slice(a, b), map: own });
    a = text[b] === ' ' ? b + 1 : b;
  }
  return parts;
}

// ---- turns -------------------------------------------------------------------

/**
 * One turn per speech, heading, action paragraph and so on, in script order (a dual pair is read
 * left then right). Uses `script.elements`, so a preamble and a script without headings are read.
 * Parentheticals, sections, synopses, notes, boneyard, scene numbers and page breaks are not
 * spoken. A speech is never split; narrator text is split at MAX_UTTERANCE.
 * @param {import('../fountain/model.js').Script} script
 * @param {{source: string, narrator?: boolean, readHeadings?: boolean, readTransitions?: boolean}} options
 *   `source` is the text the script was parsed from. `narrator: false` reads dialogue only.
 * @returns {Turn[]}
 */
export function scriptToTurns(script, options) {
  const { source, narrator = true, readHeadings = true, readTransitions = false } = options || {};
  if (typeof source !== 'string') throw new TypeError('scriptToTurns needs options.source, the parsed text');
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const names = new Map(script.characters.map((c) => [characterKey(c.name), c.name]));
  const turns = [];
  const add = (utterance, role, speaker, key, elementIndex, dual) => {
    if (!utterance.map.length) return;
    turns.push({ id: `t${turns.length}`, role, speaker, key, text: utterance.text, map: utterance.map,
      line: utterance.map[0].line, elementIndex, dual });
  };
  const empty = emptyLines(lines);
  let cue = null, last = null, speech = null, lastLine = 0;
  const open = (next) => {
    cue = last = next;
    speech = createSpeech();
  };
  const flush = () => {
    if (cue) {
      const key = characterKey(cue.element.name || '');
      add(speech.done(), 'character', names.get(key) ?? key, key, cue.index, cue.element.dual ?? null);
    }
    cue = null;
  };

  script.elements.forEach((element, index) => {
    const { type } = element;
    if (type === 'note' || type === 'boneyard') return;
    // a lyric is part of the speech while the parser's block goes on
    const sung = type === 'lyric' && cue && empty[element.loc.start.line - 1] === empty[lastLine];
    // a dialogue element always belongs to the last cue, whatever came between: never drop one
    if (type === 'dialogue' && !cue && last) open(last);
    if (type === 'character') {
      flush();
      open({ element, index });
    } else if (cue && (type === 'dialogue' || type === 'parenthetical' || sung)) {
      if (type !== 'parenthetical') {
        speech.space();
        putRuns(speech, element, index, lines);
      }
    } else {
      flush();
      if (!narrator) return;
      const spoken = createSpeech();
      if (type === 'action' || type === 'centered' || type === 'lyric') putRuns(spoken, element, index, lines);
      else if (type === 'scene_heading' && readHeadings) putHeading(spoken, element, index, lines);
      else if (type === 'transition' && readTransitions) {
        const { line } = element.loc.start;
        putPlain(spoken, element.text, 0, element.text.length, line, textStart(element, lines[line - 1] || ''), index);
      } else if (type === 'title_page') putTitle(spoken, element, index);
      else return;
      for (const part of split(spoken.done())) add(part, 'narrator', null, null, index, null);
      return;
    }
    lastLine = element.loc.end.line;
  });
  flush();
  return turns;
}
