// Text and element helpers shared by the checks: what is visible on a line, forgiving matching,
// and locators. Pure: no DOM, no globals. Learner text is never turned into a regular expression.

/** Element types that the page prints. */
export const PRINTED_TYPES = Object.freeze(['title_page', 'scene_heading', 'action', 'character',
  'parenthetical', 'dialogue', 'lyric', 'transition', 'centered']);

/** Every element type of the parser. */
export const ELEMENT_TYPES = Object.freeze([...PRINTED_TYPES, 'section', 'synopsis', 'note', 'boneyard', 'page_break']);

const PRINTED = new Set(PRINTED_TYPES);
export const isPrinted = (el) => PRINTED.has(el.type);
export const isHidden = (el) => el.type === 'note' || el.type === 'boneyard';

/** Drop a leading BOM and turn CRLF and lone CR into LF, as the parser does. */
export function normalise(text) {
  const s = String(text ?? '');
  return (s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s).replace(/\r\n?/g, '\n');
}

/** The form in which text is compared: NFC, straight apostrophes, lower case. */
export const lower = (s) => String(s).normalize('NFC').replace(/’/g, "'").toLowerCase();

/** `lower` with every run of spaces and tabs as one space. Newlines are kept. */
export const fold = (s) => lower(normalise(s)).replace(/[^\S\n]+/g, ' ');

const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

/** A piece of learner text short enough for a message. */
export function clip(s, max = 60) {
  const one = String(s).replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max)}...` : one;
}

/**
 * The first place `needle` stands as whole words, or -1. Only an end of the needle that is a
 * letter or digit needs a boundary.
 */
export function wholeWord(text, needle) {
  const before = (i) => i > 0 && WORD_CHAR.test(String.fromCodePoint(text.codePointAt(i - (/[\uDC00-\uDFFF]/.test(text[i - 1]) ? 2 : 1))));
  const after = (i) => i < text.length && WORD_CHAR.test(String.fromCodePoint(text.codePointAt(i)));
  const chars = [...needle];
  const left = WORD_CHAR.test(chars[0]), right = WORD_CHAR.test(chars.at(-1));
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + 1)) {
    if (!(left && before(i)) && !(right && after(i + needle.length))) return i;
  }
  return -1;
}

/**
 * The text of an element line by line as the reader sees it: emphasis marks and inline notes are
 * gone. A note or boneyard element gives its own content.
 * @param {object} el parser element
 * @returns {{line: number, text: string}[]}
 */
export function visibleLines(el) {
  const first = el.loc.start.line;
  if (el.type === 'title_page') {
    return el.entries.flatMap((e) => [{ line: e.loc.start.line, text: `${e.key}:` },
      ...e.values.map((v) => ({ line: v.loc.start.line, text: v.text }))]);
  }
  if (!el.runs) return String(el.text).split('\n').map((text, i) => ({ line: first + i, text }));
  const lines = new Map();
  for (const run of el.runs) {
    let parts = lines.get(run.line);
    if (!parts) lines.set(run.line, parts = []);
    parts.push(run.note ? ' ' : run.text);
  }
  return [...lines].map(([line, parts]) => ({ line, text: parts.join('') }));
}

/** The visible text of an element, its lines joined with newlines. */
export const visibleText = (el) => visibleLines(el).map((l) => l.text).join('\n');

/** The line of an element on which folded `needle` starts, or null when it is not in it. */
function matchLine(el, needle) {
  const lines = visibleLines(el);
  const texts = lines.map((l) => fold(l.text));
  let at = texts.join('\n').indexOf(needle);
  if (at < 0) return null;
  let i = 0;
  while (i < texts.length - 1 && at > texts[i].length) at -= texts[i++].length + 1;
  return lines[i].line;
}

/**
 * Resolve a locator: `{text, nth?}` is the nth element (default 1) whose visible text contains
 * `text` (any case, spacing collapsed); `{line}` is the element on that line. Notes and boneyard
 * are only looked at when no other element matches.
 * @param {object[]} elements the elements to look in, in source order
 * @param {{text?: string, nth?: number, line?: number}} locator
 * @returns {{element: object|null, line: number|null, count: number}} `count` is the number of matches
 */
export function locate(elements, locator) {
  const needle = locator.line === undefined ? fold(locator.text) : null;
  const find = (pool) => {
    const out = [];
    for (const element of pool) {
      const line = needle === null
        ? (element.loc.start.line <= locator.line && locator.line <= element.loc.end.line ? locator.line : null)
        : matchLine(element, needle);
      if (line !== null) out.push({ element, line });
    }
    return out;
  };
  let found = find(elements.filter((el) => !isHidden(el)));
  if (!found.length) found = find(elements.filter(isHidden));
  const hit = found[(locator.nth ?? 1) - 1];
  return { element: hit?.element ?? null, line: hit?.line ?? null, count: found.length };
}
