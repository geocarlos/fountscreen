// Ported from the sibling project and adapted to Fountain.
// Pure helpers of the editor: no DOM, no globals (timers are injectable), no parser, check or bridge code.
//   - line helpers, and what counts as a line holding only spaces
//   - problem markers and the title-page block: the model input of the editor, and how they follow an edit
//   - locked lines: which edits are allowed, and how the lock numbers move when lines are added or removed
//   - the shortcut edits (emphasis, note, page break, indent), each as one replacement
//   - the debounce with generation numbers
// Positions follow the app plan: lines are 1-based, columns and offsets are 0-based UTF-16 indexes. A textarea's
// value only holds "\n" line breaks.

/** Spaces one press of Tab inserts. */
export const INDENT = '    ';
/**
 * A shortcut may change this many lines at once: the browser's undoable insert slows down with every line times the
 * length of the script (100 lines of a 120-page script already take over a second).
 */
export const BLOCK_LINE_LIMIT = 100;
/** A script above this many UTF-8 bytes gets a warning. */
export const SIZE_WARNING_BYTES = 500 * 1024;

/**
 * Text as the editor holds it: no leading BOM, "\n" line breaks. Nothing else is touched.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/** @param {string} line @returns {boolean} true for a line that has characters, all of them spaces or tabs */
export const isSpaceOnly = (line) => /^[ \t]+$/.test(line);

/**
 * @param {string} text
 * @returns {boolean} whether the text is larger than {@link SIZE_WARNING_BYTES} as UTF-8
 */
export function isOversize(text) {
  if (text.length > SIZE_WARNING_BYTES) return true;
  if (text.length * 3 <= SIZE_WARNING_BYTES) return false;
  return new TextEncoder().encode(text).length > SIZE_WARNING_BYTES;
}

/**
 * @param {string} text
 * @param {number} offset
 * @returns {{line:number, col:number}} line 1-based, col 0-based; the offset is clamped to the text
 */
export function offsetToLineCol(text, offset) {
  const o = Math.min(Math.max(0, Math.floor(offset) || 0), text.length);
  let line = 1;
  let start = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < o; i = text.indexOf('\n', i + 1)) {
    line += 1;
    start = i + 1;
  }
  return { line, col: o - start };
}

/**
 * @param {string} text
 * @param {number} line 1-based, clamped
 * @param {number} [col=0] clamped to the line
 * @returns {number}
 */
export function lineColToOffset(text, line, col = 0) {
  let start = 0;
  for (let l = 1; l < line; l++) {
    const i = text.indexOf('\n', start);
    if (i < 0) break;
    start = i + 1;
  }
  const next = text.indexOf('\n', start);
  const end = next < 0 ? text.length : next;
  return start + Math.min(Math.max(0, Math.floor(col) || 0), end - start);
}

/* ---- Markers ----------------------------------------------------------------------------------- */

/**
 * The editor's model input for problems.
 * @typedef {object} Marker
 * @property {number} line 1-based
 * @property {number} [col] 0-based UTF-16 column; without it the whole line is marked
 * @property {number} [length] characters to mark from `col` (default 1)
 * @property {'error'|'warning'|'info'} severity
 * @property {string} message plain text, without the line number
 */

const RANK = { info: 1, warning: 2, error: 3 };

/**
 * Accept any array: entries without a usable line or past `lineCount` are dropped, unknown severities become
 * warnings, `level` is read when `severity` is missing. Sorted by line, column, then severity (worst first).
 * @param {Array<object>|null|undefined} list
 * @param {number} [lineCount=Infinity]
 * @returns {Marker[]}
 */
export function cleanMarkers(list, lineCount = Infinity) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || !Number.isInteger(m.line) || m.line < 1 || m.line > lineCount) continue;
    const raw = m.severity ?? m.level;
    const marker = { line: m.line, severity: raw === 'error' || raw === 'info' ? raw : 'warning', message: String(m.message ?? '') };
    if (Number.isInteger(m.col) && m.col >= 0) {
      marker.col = m.col;
      if (Number.isInteger(m.length) && m.length > 0) marker.length = m.length;
    }
    out.push(marker);
  }
  return out.sort((a, b) => a.line - b.line || (a.col ?? -1) - (b.col ?? -1) || RANK[b.severity] - RANK[a.severity]);
}

/** @returns {string} the worst severity of a non-empty list */
export const worstSeverity = (markers) => markers.reduce((w, m) => (RANK[m.severity] > RANK[w] ? m.severity : w), 'info');

/**
 * @param {{from:number, to:number}|null|undefined} range 1-based lines of the title-page block
 * @param {number} lineCount
 * @returns {{from:number, to:number}|null}
 */
export function cleanRange(range, lineCount) {
  if (!range || !Number.isInteger(range.from) || !Number.isInteger(range.to)) return null;
  const from = Math.max(1, range.from);
  const to = Math.min(lineCount, range.to);
  return from <= to ? { from, to } : null;
}

/**
 * Which lines an edit changed: lines `[from, from + removed)` (0-based) of the old text were replaced by
 * `added` lines.
 * @param {string[]} a old lines
 * @param {string[]} b new lines
 * @returns {{from:number, removed:number, added:number}}
 */
export function diffLines(a, b) {
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a[p] === b[p]) p++;
  let q = 0;
  while (q < max - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  return { from: p, removed: a.length - p - q, added: b.length - p - q };
}

/**
 * Keep markers on their lines through an edit, until fresh ones arrive: lines above stay, lines below move, and a
 * marker on a line that was removed (the changed block shrank or grew) is dropped.
 * @param {Marker[]} markers
 * @param {{from:number, removed:number, added:number}} change from {@link diffLines}
 * @returns {Marker[]}
 */
export function shiftMarkers(markers, { from, removed, added }) {
  const out = [];
  for (const m of markers) {
    const i = m.line - 1;
    if (i < from) out.push(m);
    else if (i >= from + removed) out.push(added === removed ? m : { ...m, line: m.line + added - removed });
    else if (added === removed) out.push(m);
  }
  return out;
}

/**
 * Cut one line into consecutive pieces so that each piece has one set of classes. Used by the layer that draws
 * the underlines and the spaces behind the textarea. Overlaps and ranges past the end are fine.
 * @param {string} line
 * @param {Array<{start:number, end:number, cls:string}>} ranges
 * @returns {Array<{text:string, cls:string[]}>} concatenating all `text` gives the line
 */
export function buildSegments(line, ranges) {
  const rs = ranges.map((r) => ({ ...r, start: Math.max(0, r.start), end: Math.min(r.end, line.length) })).filter((r) => r.end > r.start);
  const points = [...new Set([0, line.length, ...rs.flatMap((r) => [r.start, r.end])])].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    out.push({ text: line.slice(a, b), cls: [...new Set(rs.filter((r) => r.start <= a && r.end >= b).map((r) => r.cls))] });
  }
  return out;
}

/**
 * The ranges to paint on one line.
 * @param {string} line
 * @param {Marker[]} markers the markers of this line
 * @param {boolean} showWhitespace also mark spaces and tabs on lines that hold other text
 * @returns {Array<{start:number, end:number, cls:string}>}
 */
export function lineRanges(line, markers, showWhitespace) {
  const out = [];
  for (const m of markers) {
    let start = m.col === undefined ? 0 : Math.min(m.col, line.length);
    let end = m.col === undefined ? line.length : Math.min(start + (m.length || 1), line.length);
    if (start === end && start > 0) start -= 1; // a position past the last character still shows
    out.push({ start, end, cls: `ed-mark--${m.severity}` });
  }
  if (showWhitespace || isSpaceOnly(line)) {
    for (const hit of line.matchAll(/ +|\t/g)) {
      out.push({ start: hit.index, end: hit.index + hit[0].length, cls: hit[0] === '\t' ? 'ed-tab' : 'ed-space' });
    }
  }
  return out;
}

/* ---- Locked lines ------------------------------------------------------------------------------ */

/**
 * Normalize a lock specification: numbers and `{from, to}` ranges, 1-based, to a sorted list of distinct lines.
 * @param {Array<number|{from:number,to:number}>|null|undefined} spec
 * @param {number} [max=Infinity] lines past this are dropped
 * @returns {number[]}
 */
export function normalizeLocked(spec, max = Infinity) {
  const set = new Set();
  for (const item of Array.isArray(spec) ? spec : []) {
    const [from, to] = typeof item === 'number' ? [item, item] : [item && item.from, item && item.to];
    if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
    for (let l = Math.max(1, from); l <= Math.min(to, max) && set.size < 100000; l++) set.add(l);
  }
  return [...set].sort((a, b) => a - b);
}

const breaks = (x) => x.split('\n').length - 1;

function lineStarts(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

/**
 * Apply one edit and decide whether it keeps every locked line intact. The line break that ends a locked line
 * belongs to it. An edit is refused when it
 *   - replaces or deletes any part of a locked line (including its line break), also across a boundary,
 *   - inserts inside a locked line, except at its first character an insertion that ends with a line break (the
 *     locked line then just moves down),
 *   - ends right at a locked line's start without leaving a line break in front of it (joining the lines).
 * Two things leave a locked line as it is and are allowed: text starting with a line break added at the very end of
 * the text (after a locked last line), and a replacement from a locked line's end that keeps a line break or the end
 * of the text right after it (so that the added line can be taken away again) and takes no other locked line.
 * @param {string} text the text before the edit
 * @param {{start:number, end:number, insert?:string}} edit replace `text[start, end)` by `insert`
 * @param {number[]} locked normalized lock list (1-based lines of `text`)
 * @returns {{ok:boolean, locked:number[]}} `locked` is the list for the text after the edit (the same list when
 *   refused)
 */
export function checkEdit(text, edit, locked) {
  if (!locked.length) return { ok: true, locked };
  const a = Math.min(Math.max(0, edit.start | 0), text.length);
  const b = Math.min(Math.max(a, edit.end | 0), text.length);
  const ins = String(edit.insert ?? '');
  const starts = lineStarts(text);
  const before = ins ? ins : text.slice(0, a);
  const joinsOk = (ins === '' && a === 0) || before.endsWith('\n');
  // Lines added after the last line: the last line stays where it is, even an empty one.
  const appends = a === b && a === text.length && ins.startsWith('\n');
  // A removal that takes a locked line's start with it deletes or merges that line, whichever line it began on.
  const takesLocked = locked.some((x) => starts[x - 1] > a && starts[x - 1] <= b);
  for (const l of locked) {
    const start = starts[l - 1];
    if (start === undefined) continue;
    const next = l < starts.length ? starts[l] : null; // null: the last line has no line break
    const lastPos = next === null ? text.length : next - 1; // last offset that still touches the line
    let bad = false;
    const end = next === null ? text.length : next - 1; // where the line's own characters end
    if (appends && next === null) bad = false;
    else if (ins === '' && a === end && b > a && (b === text.length || text[b] === '\n') && !takesLocked) bad = false;
    else if (a === b) {
      if (ins !== '') bad = a === start ? !ins.endsWith('\n') : a > start && a <= lastPos;
    } else if (a < (next ?? text.length + 1) && b > start) bad = true;
    else if (b === start) bad = !joinsOk;
    if (bad) return { ok: false, locked };
  }
  const delta = breaks(ins) - breaks(text.slice(a, b));
  const last = starts.length; // an empty last line starts where text is appended, and does not move
  return { ok: true, locked: locked.map((l) => (starts[l - 1] >= b && !(appends && l === last) ? l + delta : l)) };
}

/**
 * Check an edit known only by its two texts (undo, word delete, IME). Repeated text makes the place of a change
 * ambiguous (a line inserted above an equal line, say), so every equivalent place at a line boundary, at both ends
 * of the range and at the caret is tried.
 * @param {string} before
 * @param {string} after
 * @param {number[]} locked
 * @param {number} [caret] the caret after the edit
 * @returns {{ok:boolean, locked:number[]}}
 */
export function checkChange(before, after, locked, caret) {
  if (!locked.length || before === after) return { ok: true, locked };
  const max = Math.min(before.length, after.length);
  let p = 0;
  while (p < max && before[p] === after[p]) p++;
  let q = 0;
  while (q < max && before[before.length - 1 - q] === after[after.length - 1 - q]) q++;
  const shared = Math.min(p + q, max); // characters kept on both sides of the change
  const low = shared - Math.min(q, shared);
  const high = Math.min(p, shared);
  const inserted = after.length - shared;
  const places = new Set([low, high]);
  if (Number.isInteger(caret)) places.add(Math.min(high, Math.max(low, caret - inserted)));
  for (const start of lineStarts(before)) {
    for (const s of [start, start - 1]) if (s >= low && s <= high) places.add(s);
    if (places.size > 64) break;
  }
  for (const start of places) {
    const res = checkEdit(before, { start, end: before.length - (shared - start), insert: after.slice(start, start + inserted) }, locked);
    if (res.ok) return res;
  }
  return { ok: false, locked };
}

/* ---- Shortcut edits ----------------------------------------------------------------------------- */

/**
 * The result of a shortcut: one replacement and the selection after it, or why nothing happens.
 * @typedef {{edit:{start:number, end:number, insert:string}, selection:[number, number]}
 *   |{refused:'empty'|'marker'|'long'}} ShortcutResult
 */

/** The selected lines, as offsets of whole lines. A selection ending at the start of a line leaves that line out. */
function lineBlock(text, start, end) {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  return { from, to: next < 0 ? text.length : next };
}

/** Where a column goes when `n` characters are added before `from` and another `n` after `to`. */
const widen = (from, to, n) => (col) => col + (col >= from ? n : 0) + (col > to ? n : 0);
/** Where a column goes when the `n` characters before `from` and the `n` after `to` are removed. */
const narrow = (from, to, n) => (col) => col - Math.min(n, Math.max(0, col - (from - n))) - Math.min(n, Math.max(0, col - to));

/**
 * Run `perLine` on each line of a block and join the results into one replacement.
 * @returns {ShortcutResult}
 */
function replaceLines(text, start, end, perLine) {
  const { from, to } = lineBlock(text, start, end);
  if (text.slice(from, to).split('\n', BLOCK_LINE_LIMIT + 1).length > BLOCK_LINE_LIMIT) return { refused: 'long' };
  let at = from;
  const parts = text.slice(from, to).split('\n').map((line) => {
    const lineAt = at;
    at += line.length + 1;
    return { line, lineAt };
  });
  const edits = perLine(parts);
  if (!Array.isArray(edits)) return { refused: edits };
  if (!edits.some((e) => e.next !== e.line)) return { refused: 'empty' };
  const insert = edits.map((e) => e.next).join('\n');
  // Keep the same text selected: each end moves with what was added or removed before it on its line.
  const map = (pos) => {
    let out = from;
    for (let i = 0; i < parts.length; i++) {
      const { line, lineAt } = parts[i];
      const { next, move = (col) => col } = edits[i];
      if (pos <= lineAt + line.length) return out + Math.min(next.length, Math.max(0, move(Math.max(0, pos - lineAt))));
      out += next.length + 1;
    }
    return from + insert.length + (pos - to);
  };
  return { edit: { start: from, end: to, insert }, selection: [map(start), map(end)] };
}

const BLANK = /^\s*$/;
const count = (s, ch) => s.split(ch).length - 1;

/** Whether every emphasis run in `core` has its partner and no run of the same kind as `marker` is inside. */
function emphasisFits(core, marker) {
  const open = [];
  for (const hit of core.matchAll(/\\.|\*+|_+/g)) {
    const run = hit[0];
    if (run[0] === '\\') continue;
    const before = core[hit.index - 1] ?? ' ';
    const after = core[hit.index + run.length] ?? ' ';
    if (/\s/.test(before) && /\s/.test(after)) continue; // a lone asterisk is plain text
    const same = marker === '_' ? run[0] === '_' : run[0] === '*' && (marker.length === 2 ? run.length >= 2 : run.length % 2 === 1);
    if (same) return false;
    if (open[open.length - 1] === run) open.pop();
    else open.push(run);
  }
  return !open.length;
}

/** Whether `[[ ]]` and boneyard marks are whole inside `core`. */
function pairsFit(core) {
  for (const [open, close] of [['[[', ']]'], ['/*', '*/']]) {
    const tokens = core.split(open).join('\u0001').split(close).join('\u0002');
    let depth = 0;
    for (const c of tokens) {
      if (c === '\u0001') depth += 1;
      else if (c === '\u0002' && --depth < 0) return false;
    }
    if (depth) return false;
  }
  return true;
}

const TITLE_KEY = /^[A-Za-z][A-Za-z0-9 ]*:\s*/; // the keys the parser reads

/**
 * Where the title-page block ends, as an offset: the first empty line, when the text starts with a `Key:` line that
 * is not a heading or a transition; else 0.
 */
function titleBlockEnd(text) {
  const first = text.split('\n', 1)[0];
  if (/^FADE IN:\s*$/i.test(first) || !TITLE_KEY.test(first) || /^(?:\.|!|@|~|>|#|=|\(|\[\[|(?:int|ext|est|i\/e)[. ])/i.test(first) || /TO:\s*$/.test(first)) return 0;
  const blank = text.indexOf('\n\n');
  return blank < 0 ? text.length : blank;
}

/**
 * Whether marks around `[from, to)` would change what the line is: a scene heading is one only with its prefix (or
 * `.`) first, and an unforced transition only while it ends in `TO:`.
 */
function breaksElement(line, from, to) {
  const prefix = /^(?:\s*\.(?=[\p{L}\p{N}])|(?:int\.?\/ext|i\/e|int|ext|est)[. ])/iu.exec(line);
  if (prefix && from <= prefix[0].length) return true;
  const t = line.trim();
  return /TO:$/.test(t) && t === t.toUpperCase() && !t.startsWith('>') && to >= line.trimEnd().length;
}

/**
 * The part of `[a, b)` of a line that emphasis can go around: without surrounding spaces, the marker that forces the
 * line's type (`!@.>~#=`), a closing `<`, a dual `^` or a scene number, and any emphasis marks at its edges. In a
 * line that is wholly in parentheses it stays inside them (the line remains a parenthetical), and on a title-page
 * line after the key.
 */
function emphasisCore(line, a, b, inTitle) {
  const paren = /^(\s*\()[\s\S]*(\)\s*)$/.exec(line);
  const key = inTitle ? TITLE_KEY.exec(line) : null;
  const lead = (paren?.[1] ?? key?.[0] ?? /^\s*(?:!|@|~|>|\.(?=[\p{L}\p{N}])|#+|=+)?\s*/u.exec(line)[0]).length;
  const trail = paren ? line.length - paren[2].length : /(?:\s*(?:\^|<|#[\p{L}\p{N}.\-]+#))?\s*$/u.exec(line).index;
  let from = Math.max(a, lead);
  let to = Math.min(b, trail);
  while (from < to && /\s/.test(line[from])) from++;
  while (to > from && /\s/.test(line[to - 1])) to--;
  while (from < to && /[*_]/.test(line[from]) && line[from - 1] !== '\\') from++;
  while (to > from && /[*_]/.test(line[to - 1]) && line[to - 2] !== '\\') to--;
  return { from, to };
}

/** The marks touching the core, and whether `marker` is already around it. */
function wrappedState(line, from, to, marker) {
  const before = /[*_]*$/.exec(line.slice(0, from))[0];
  const after = /^[*_]*/.exec(line.slice(to))[0];
  const has = (s) => (marker === '_' ? s.includes('_') : marker === '**' ? count(s, '*') >= 2 : count(s, '*') % 2 === 1);
  return { before, after, wrapped: has(before) && has(after) };
}

/** Remove `marker.length` mark characters from a cluster, taking the ones nearest the given end. */
function stripMark(cluster, marker, fromEnd) {
  const chars = [...cluster];
  for (let left = marker.length; left > 0; left--) {
    const i = fromEnd ? chars.lastIndexOf(marker[0]) : chars.indexOf(marker[0]);
    if (i >= 0) chars.splice(i, 1);
  }
  return chars.join('');
}

/**
 * Ctrl+B / Ctrl+I / Ctrl+U: put `marker` around the selection (line by line, because emphasis cannot cross a line
 * break), or take it off when every selected piece already has it. Blank and space-only lines are never touched.
 * Refused when the selection cuts through other marks, or the result would break one.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {'**'|'*'|'_'} marker
 * @returns {ShortcutResult}
 */
export function wrapSelection(text, start, end, marker) {
  if (start === end) return { refused: 'empty' };
  const titleEnd = titleBlockEnd(text);
  return replaceLines(text, start, end, (parts) => {
    const pieces = parts.map(({ line, lineAt }) => {
      const a = Math.max(0, start - lineAt);
      const b = Math.min(line.length, end - lineAt);
      if (BLANK.test(line) || a >= b) return { line, skip: true };
      const { from, to } = emphasisCore(line, a, b, lineAt < titleEnd);
      if (from >= to) return { line, skip: true };
      return { line, from, to, ...wrappedState(line, from, to, marker) };
    });
    const live = pieces.filter((p) => !p.skip);
    if (!live.length) return 'empty';
    const unwrap = live.every((p) => p.wrapped);
    const out = [];
    for (const p of pieces) {
      const { line, from, to } = p;
      if (p.skip || (!unwrap && p.wrapped)) { out.push({ line, next: line }); continue; }
      const core = line.slice(from, to);
      if (unwrap) {
        const next = line.slice(0, from - p.before.length) + stripMark(p.before, marker, true) + core
          + stripMark(p.after, marker, false) + line.slice(to + p.after.length);
        out.push({ line, next, move: narrow(from, to, marker.length) });
        continue;
      }
      const escaped = (s) => /\\*$/.exec(s)[0].length % 2 === 1;
      // A selection that starts or ends between the two characters of a bracket or boneyard mark would split it.
      const splits = (i) => ['[[', ']]', '/*', '*/'].includes(line.slice(i - 1, i + 1));
      if (p.before !== [...p.after].reverse().join('') || breaksElement(line, from, to) || !emphasisFits(core, marker) || !pairsFit(core) || splits(from) || splits(to)
        || escaped(line.slice(0, from)) || escaped(core)) return 'marker';
      out.push({ line, next: line.slice(0, from) + marker + core + marker + line.slice(to), move: widen(from, to, marker.length) });
    }
    return out;
  });
}

const WHOLE_NOTE = /^(\s*)\[\[([\s\S]*)\]\](\s*)$/;

/**
 * Ctrl+/: turn each selected line into a `[[note]]`, or back into plain text when all of them are notes. Blank and
 * space-only lines are never touched; indentation and trailing spaces stay outside the brackets. A line that
 * already holds part of a note is refused.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @returns {ShortcutResult}
 */
export function toggleNote(text, start, end) {
  return replaceLines(text, start, end, (parts) => {
    const whole = (line) => {
      const m = WHOLE_NOTE.exec(line);
      return m && !/\[\[|\]\]/.test(m[2]) ? m : null;
    };
    const live = parts.filter((p) => !BLANK.test(p.line));
    if (!live.length) return 'empty';
    const unwrap = live.every((p) => whole(p.line));
    const out = [];
    for (const { line } of parts) {
      const m = whole(line);
      if (BLANK.test(line) || (!unwrap && m)) { out.push({ line, next: line }); continue; }
      if (unwrap) {
        out.push({ line, next: m[1] + m[2] + m[3], move: narrow(m[1].length + 2, m[1].length + 2 + m[2].length, 2) });
        continue;
      }
      const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line);
      if (/\[\[|\]\]|^\[|\]$/.test(core)) return 'marker';
      out.push({ line, next: `${lead}[[${core}]]${tail}`, move: widen(lead.length, lead.length + core.length, 2) });
    }
    return out;
  });
}

/**
 * Ctrl+Shift+Enter: a page break (`===`) on its own line after the line where the selection ends, with an empty line
 * around it. Nothing is replaced, and a space-only line is left as it is.
 * @param {string} text
 * @param {number} end end of the selection
 * @returns {ShortcutResult}
 */
export function insertPageBreak(text, end) {
  const { from, to } = lineBlock(text, end, end);
  const next = to < text.length ? text.slice(to + 1).split('\n', 1)[0] : null;
  const prevEnd = from - 1;
  const prev = from > 0 ? text.slice(text.lastIndexOf('\n', prevEnd - 1) + 1, prevEnd) : '';
  let at = to;
  let insert;
  let caret; // offset inside `insert`
  if (from === to) { // an empty line: use it
    insert = `${prev === '' ? '' : '\n'}===`;
    caret = insert.length + 1;
    insert += next === null ? '\n\n' : next === '' ? '' : '\n';
  } else {
    insert = '\n\n===';
    caret = insert.length + 1;
    insert += next === null ? '\n\n' : next === '' ? '' : '\n';
  }
  const selection = at + Math.min(caret, insert.length + (text.length > to ? 1 : 0));
  return { edit: { start: at, end: at, insert }, selection: [selection, selection] };
}

/**
 * Tab: replace a selection inside one line (or insert at the caret) by {@link INDENT}; indent every selected line
 * that has text when the selection spans lines.
 * @returns {ShortcutResult}
 */
export function indent(text, start, end) {
  if (!text.slice(start, end).includes('\n')) {
    const at = start + INDENT.length;
    return { edit: { start, end, insert: INDENT }, selection: [at, at] };
  }
  return replaceLines(text, start, end, (parts) => parts.map(({ line }) => (BLANK.test(line)
    ? { line, next: line } : { line, next: INDENT + line, move: (col) => col + INDENT.length })));
}

/* ---- Keys --------------------------------------------------------------------------------------- */

/**
 * The editor command a key press stands for, or `null`. AltGr arrives as Ctrl+Alt, so anything with Alt is left to
 * the keyboard layout; keys that belong to an IME composition are never commands.
 * @param {{key:string, code?:string, ctrlKey?:boolean, metaKey?:boolean, altKey?:boolean, shiftKey?:boolean,
 *   isComposing?:boolean, keyCode?:number, getModifierState?:(k:string)=>boolean}} e
 * @returns {'check'|'save'|'bold'|'italic'|'underline'|'note'|'pageBreak'|'tabMode'|'tab'|'escape'|null}
 */
export function editorCommand(e) {
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.altKey || e.getModifierState?.('AltGraph')) return null;
  const ctrl = !!(e.ctrlKey || e.metaKey);
  if (!ctrl) {
    if (e.key === 'Escape') return 'escape';
    return e.key === 'Tab' && !e.shiftKey ? 'tab' : null;
  }
  if (e.key === 'Enter') return e.shiftKey ? 'pageBreak' : 'check';
  if (e.key === '/') return 'note'; // Shift is part of typing "/" on some layouts
  if (e.shiftKey) return null;
  // A non-Latin layout reports its own letter: fall back to the key's position.
  const latin = /^[a-z]$/i.test(e.key) ? e.key : /^[\x20-\x7e]$/.test(e.key) ? '' : String(e.code || '').replace(/^Key/, '');
  return { s: 'save', b: 'bold', i: 'italic', u: 'underline', m: 'tabMode' }[latin.toLowerCase()] ?? null;
}

/* ---- Debounce with generations ------------------------------------------------------------------ */

/**
 * Derive something from the text after a pause, or right now. Every text change gets a new generation number, and a
 * result that belongs to an older one is never published (a slow or asynchronous `derive` cannot overwrite a newer
 * answer). `runNow` reads the text at the moment it is called, also while a run is pending.
 * @param {{getText:() => string, derive:(text:string) => any, publish?:(result:any, info:{text:string, generation:number}) => void,
 *   onError?:(e:unknown) => void, delay?:number, timers?:{setTimeout:Function, clearTimeout:Function}}} deps
 */
export function createDeriver({ getText, derive, publish, onError = () => {}, delay = 120, timers = globalThis }) {
  let generation = 0;
  let timer = null;
  let alive = true;
  const cancel = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };
  const run = () => {
    cancel();
    if (!alive) return null;
    const mine = generation;
    const text = getText();
    const done = (result) => {
      if (!alive || mine !== generation) return;
      try { publish?.(result, { text, generation: mine }); } catch (e) { onError(e); }
    };
    let result;
    try { result = derive(text); } catch (e) { onError(e); return { text, generation: mine, result: undefined }; }
    if (result && typeof result.then === 'function') result.then(done, onError);
    else done(result);
    return { text, generation: mine, result };
  };
  return {
    get generation() { return generation; },
    get pending() { return timer !== null; },
    /** The text changed: a new generation, and a run after the pause. */
    touch() {
      if (!alive) return;
      generation += 1;
      cancel();
      timer = timers.setTimeout(run, delay);
    },
    /** Run synchronously on the current text. @returns {{text:string, generation:number, result:any}|null} */
    runNow: run,
    destroy() { alive = false; cancel(); },
  };
}
