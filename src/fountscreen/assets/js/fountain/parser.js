// Located Fountain 1.1 parser for FountScreen. Plain ES module, no DOM, no globals, no I/O.
//
// parseFountain(text, { nestedBoneyard = true }) -> ParseResult
//   { elements, titlePage, notes, boneyards, problems, lineCount }
//
// Positions are { line (1-based), col (0-based UTF-16 offset in the line), offset (0-based
// offset in the normalised text) }; a range is { start, end } with `end` exclusive. The text is
// normalised first (leading BOM dropped, CRLF and lone CR become LF), so offsets refer to the
// normalised text, which is also what the editor holds.
//
// Approach: normalise; find boneyards and notes and mask them with spaces (so lines and columns
// stay put); split the visible lines into blocks; classify the first line of each block and
// let later lines be markers, action or dialogue; an inline pass produces emphasis runs.
// Where the Fountain text and a reference parser disagree, the text wins (see tests/js/parser.test.js).

/** Version of the parsing rules. Bump it when a rule change can move a content check. */
export const ENGINE_VERSION = '1.0.3';

/** Longer input (UTF-16 code units, about 2 MB) is refused with a TOO_LARGE error. */
export const MAX_INPUT_CHARS = 2 * 1024 * 1024;

/**
 * Every problem code the parser can emit. Format-layer, model-layer and cleanup codes
 * (HEAD_NOT_RECOGNIZED, CUE_LOWERCASE, ...) are not here: they belong to other modules.
 * `PARSER_INTERNAL` is the totality safety net: a defect in the parser, never in the text.
 * @type {ReadonlyArray<string>}
 */
export const PARSER_CODES = Object.freeze([
  // vocabulary shared with the content (stable ids)
  'HEAD_NO_BLANK_AFTER', 'CUE_NO_BLANK_BEFORE', 'CUE_BLANK_AFTER', 'SPACE_LINE_RUNON',
  'PAREN_UNCLOSED', 'EMPH_UNCLOSED', 'EMPH_ACCIDENTAL', 'DUAL_NO_PREV',
  'NOTE_UNCLOSED', 'BONEYARD_UNCLOSED', 'SYNOPSIS_MULTILINE',
  'TITLE_KEY_NO_COLON', 'TITLE_VALUE_NOT_INDENTED', 'TITLE_PAGE_SUSPECT',
  // internal: never used in content, ignored by `expect:` comparisons
  'CUE_NO_DIALOGUE', 'TITLE_UNKNOWN_KEY', 'NOTE_IN_TITLE_PAGE', 'CONTROL_CHAR',
  'TOO_LARGE', 'PARSER_INTERNAL',
]);

const HEADING = /^(?:INT\.?\/EXT|INT|EXT|EST|I\/E)(?:\.|\s)/i;
const HEADING_PREFIX = /^(INT\.?\/EXT|INT|EXT|EST|I\/E)/i;
// No pattern may start with, or put next to a space-matching class, an unbounded `\s*`: on a long
// run of spaces that backtracks quadratically. Such cases are written out as functions below.
const SCENE_NUM_NAME = /^[A-Za-z0-9.-]+$/;
// `s` flag everywhere a pattern uses `.`: a line may hold U+2028/U+2029, which `.` would not match.
const CENTERED = /^>(.*)<$/s;
// An opening transition, not a title page key, when it is all there is on the first line.
const OPENING_FADE = /^FADE IN:$/i;
const KEY_NAME = /^[A-Za-z][A-Za-z0-9 ]*$/;
const KEY_WITHOUT_COLON = /^(?:title|credit|authors?|source|draft date|contact|copyright|revision)\s+\S/i;
const KNOWN_KEYS = new Set(['title', 'credit', 'author', 'authors', 'source', 'notes',
  'draft date', 'date', 'contact', 'copyright', 'revision']);
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/;
const CONTROL_ALL = new RegExp(CONTROL.source, 'g');
const NAME_SHAPE = /^\p{L}[\p{L}.'\- ]*$/u;
const LONE_CUE_SHAPE = /^\p{L}+(?: \p{L}+){0,3}$/u;
// Stands for each character of a note in the emphasis scan: like the note's own brackets it is
// not a space, letter, digit or mark, so markers inside a note neither open nor close anything.
const NOTE_MASK = '\uFFFC';

const isWs = (c) => c === undefined || /\s/.test(c);
const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isDigit = (c) => c !== undefined && /\p{N}/u.test(c);
const endOfText = (s) => s.trimEnd().length;
const firstNonSpace = (s) => s.length - s.trimStart().length;
const isIndented = (s) => /^(\t| {3,})\S/.test(s);
// Drop a final `^` (dual dialogue) and the space before it.
const stripCaret = (s) => (s.endsWith('^') ? s.slice(0, -1).trimEnd() : s);
// A `Key: value` line as { key, value }, or null.
const keyLine = (s) => {
  const colon = s.indexOf(':');
  if (colon < 0) return null;
  const key = s.slice(0, colon).trimEnd();
  return KEY_NAME.test(key) ? { key, value: s.slice(colon + 1) } : null;
};
// A final `#1A#` as { number, index }, where `index` is the end of the text before it; or null.
const sceneNumberOf = (s) => {
  const t = s.trimEnd();
  if (!t.endsWith('#')) return null;
  const open = t.lastIndexOf('#', t.length - 2);
  if (open < 0) return null;
  const number = t.slice(open + 1, -1);
  return SCENE_NUM_NAME.test(number) ? { number, index: t.slice(0, open).trimEnd().length } : null;
};

/**
 * @typedef {{line: number, col: number, offset: number}} Position
 * @typedef {{start: Position, end: Position}} Range
 * @typedef {{level: 'error'|'warning'|'info', code: string, line: number, col?: number, message: string}} Problem
 * @typedef {{type: string, text: string, loc: Range, runs?: object[], textCol?: number}} Element
 *   A run's characters were typed at `start` and on, unless it has `cols` (see runColumns).
 *   `textCol`: the column where `text` starts, only on a forced cue with spaces after `@`.
 * @typedef {{elements: Element[], titlePage: Element|null, notes: object[], boneyards: object[],
 *   problems: Problem[], lineCount: number}} ParseResult
 */

// The source columns of a run's text, for the runs where they do not simply count up from
// `start`: entries `[index in the printed text, column]`, each holding until the next one, and
// `[index, column, true]` for expanded tabs (one column for every four spaces). `breaks` are
// `[index in the unexpanded text, column]` where an escape skipped a backslash.
function runColumns(text, start, breaks, tabbed) {
  const columns = [[0, start]];
  const mark = (entry) => {
    if (columns[columns.length - 1][0] === entry[0]) columns[columns.length - 1] = entry;
    else columns.push(entry);
  };
  let col = start, printed = 0, next = 0, inTabs = false;
  for (let i = 0; i < text.length; i++) {
    const jump = next < breaks.length && breaks[next][0] === i;
    if (jump) col = breaks[next++][1];
    const tab = tabbed && text[i] === '\t';
    if (jump || tab !== inTabs) mark(tab ? [printed, col, true] : [printed, col]);
    inTabs = tab;
    printed += tab ? 4 : 1;
    col++;
  }
  return columns;
}

function emptyResult(problems, lineCount) {
  return { elements: [], titlePage: null, notes: [], boneyards: [], problems, lineCount };
}

/**
 * Parse Fountain text. Total: it never throws; input over MAX_INPUT_CHARS returns a single
 * TOO_LARGE error and no elements.
 * @param {string} input Fountain text (any line endings, optional BOM).
 * @param {{nestedBoneyard?: boolean}} [options] `nestedBoneyard: false` makes the first `*` `/` close a boneyard.
 * @returns {ParseResult}
 */
export function parseFountain(input, options = {}) {
  try {
    return parse(input, options || {});
  } catch (err) {
    return emptyResult([{ level: 'error', code: 'PARSER_INTERNAL', line: 1,
      message: `The parser failed on this text (${err && err.message ? err.message : 'unknown'}).` }], 0);
  }
}

function parse(input, options) {
  const nested = options.nestedBoneyard !== false;
  let src = input === undefined || input === null ? '' : String(input);
  if (src.length > MAX_INPUT_CHARS) {
    return emptyResult([{ level: 'error', code: 'TOO_LARGE', line: 1,
      message: 'This text is too large to parse (over 2 MB).' }], 0);
  }
  if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
  src = src.replace(/\r\n?/g, '\n');

  const problems = [];
  const problem = (level, code, line, message, col) => {
    const p = { level, code, line, message };
    if (col !== undefined) p.col = col;
    problems.push(p);
  };

  // Control characters other than tab and newline become spaces (offsets stay put).
  if (CONTROL.test(src)) {
    src = src.split('\n').map((ln, idx) => {
      const at = ln.search(CONTROL);
      if (at < 0) return ln;
      problem('info', 'CONTROL_CHAR', idx + 1, 'A control character was replaced with a space.', at);
      return ln.replace(CONTROL_ALL, ' ');
    }).join('\n');
  }

  // ---- lines ------------------------------------------------------------
  const lines = [];
  let off = 0;
  for (const text of src.split('\n')) {
    lines.push({ n: lines.length + 1, offset: off, text, cls: text, hit: false, void: false, notes: [] });
    off += text.length + 1;
  }
  const lineAt = (offset) => {
    let lo = 0, hi = lines.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lines[mid].offset <= offset) lo = mid; else hi = mid - 1;
    }
    return lines[lo];
  };
  const pos = (L, col) => ({ line: L.n, col, offset: L.offset + col });
  const range = (L1, c1, L2, c2) => ({ start: pos(L1, c1), end: pos(L2, c2) });

  // ---- boneyard and notes: find ranges, mask them ------------------------
  // Boneyard end for each opener, from one bracket-matching pass (linear, same pairing as
  // counting depth from the opener).
  const boneyardEnds = new Map();
  if (nested) {
    const stack = [];
    for (let j = 0; j < src.length;) {
      if (src.startsWith('/*', j)) { stack.push(j); j += 2; }
      else if (src.startsWith('*/', j)) { if (stack.length) boneyardEnds.set(stack.pop(), j + 2); j += 2; }
      else j++;
    }
  }
  let noCloserLeft = false;
  const boneyardEnd = (i) => {
    if (nested) return boneyardEnds.has(i) ? boneyardEnds.get(i) : -1;
    if (noCloserLeft) return -1;
    const j = src.indexOf('*/', i + 2);
    if (j < 0) { noCloserLeft = true; return -1; }
    return j + 2;
  };
  let noteDeadUntil = -1; // a failed note search covers every later `[[` before the same empty line

  const ranges = [];
  for (let i = 0; i < src.length;) {
    if (src.startsWith('/*', i)) {
      const e = boneyardEnd(i);
      if (e > 0) { ranges.push({ kind: 'boneyard', s: i, e }); i = e; continue; }
      problem('error', 'BONEYARD_UNCLOSED', lineAt(i).n, 'Boneyard opened with /* is never closed with */.', i - lineAt(i).offset);
      i += 2; continue;
    }
    if (src.startsWith('[[', i)) {
      let end = -1, j = i + 2;
      if (i >= noteDeadUntil) {
        while (j < src.length) {
          if (src.startsWith(']]', j)) { end = j + 2; break; }
          if (src[j] === '\n' && src[j + 1] === '\n') break; // a real empty line ends the search
          j++;
        }
        if (end < 0) noteDeadUntil = j;
      }
      if (end > 0) { ranges.push({ kind: 'note', s: i, e: end }); i = end; continue; }
      problem('error', 'NOTE_UNCLOSED', lineAt(i).n, 'Note opened with [[ is not closed with ]] before the next empty line.', i - lineAt(i).offset);
      i += 2; continue;
    }
    i++;
  }

  const notes = [], boneyards = [], standalone = [];
  const recordSpans = [];
  for (const r of ranges) {
    const L1 = lineAt(r.s), L2 = lineAt(r.e - 1);
    for (let k = L1.n - 1; k <= L2.n - 1; k++) {
      const L = lines[k];
      const a = Math.max(r.s, L.offset) - L.offset;
      const b = Math.min(r.e, L.offset + L.text.length) - L.offset;
      if (b > a) {
        L.hit = true;
        (L.masks || (L.masks = [])).push({ a, b, boneyard: r.kind === 'boneyard' });
        if (r.kind !== 'boneyard') L.notes.push({ a, b, index: notes.length });
      } else if (L.text === '' && r.kind === 'boneyard') L.hit = true;
    }
    const rec = { type: r.kind, text: src.slice(r.s + 2, r.e - 2).trim(),
      loc: range(L1, r.s - L1.offset, L2, r.e - L2.offset), standalone: false };
    (r.kind === 'note' ? notes : boneyards).push(rec);
    recordSpans.push([rec, L1.n, L2.n]);
  }
  // apply the masks once per line (ranges on a line are in order and never overlap)
  for (const L of lines) {
    if (!L.masks) continue;
    let cls = '', text = '', at = 0;
    for (const m of L.masks) {
      const gap = ' '.repeat(m.b - m.a);
      cls += L.cls.slice(at, m.a) + gap;
      text += L.text.slice(at, m.a) + (m.boneyard ? gap : L.text.slice(m.a, m.b));
      at = m.b;
    }
    L.cls = cls + L.cls.slice(at);
    L.text = text + L.text.slice(at);
    delete L.masks;
  }
  for (const L of lines) L.void = L.hit && L.cls.trim() === '';
  for (const [rec, a, b] of recordSpans) {
    let all = true;
    for (let k = a; k <= b; k++) if (!lines[k - 1].void) all = false;
    if (all) { rec.standalone = true; standalone.push(rec); } // nothing visible shares its lines
  }

  // ---- blocks (void lines vanish; empty line separates; spaces-only line joins) ----
  const blocks = [];
  let cur = null;
  for (const L of lines) {
    if (L.void) continue;
    if (L.text === '') { cur = null; continue; }
    if (L.text.trim() === '') { if (cur) cur.push(L); continue; }
    if (!cur) { cur = []; blocks.push(cur); }
    cur.push(L);
  }
  for (const b of blocks) while (b.length && b[b.length - 1].text.trim() === '') b.pop();

  // ---- inline runs (emphasis + notes) -------------------------------------
  // `notesAt` maps the column where a masked note starts to its end column and its run.
  const emphasis = (s, col0, flags, notesAt, push, report) => {
    let buf = '', bufStart = 0, next = 0, breaks = null;
    const noCloser = new Set();
    // `at` is the column `txt` was typed at, which for an escaped character is after `col`
    const add = (txt, col, at = col) => {
      if (!buf) { bufStart = col; next = col; }
      if (at !== next) (breaks || (breaks = [])).push([buf.length, at]);
      buf += txt;
      next = at + txt.length;
    };
    const flush = (endCol) => {
      if (buf) push({ text: buf, start: bufStart, end: endCol, ...flags, ...(breaks && { breaks }) });
      buf = '';
      breaks = null;
    };
    let i = 0;
    while (i < s.length) {
      const note = notesAt.get(col0 + i);
      if (note) { flush(col0 + i); push(note.run); i = note.end - col0; continue; }
      const ch = s[i];
      if (ch === '\\' && (s[i + 1] === '*' || s[i + 1] === '_')) { add(s[i + 1], col0 + i, col0 + i + 1); i += 2; continue; }
      if (ch === '*' || ch === '_') {
        let r = 0; while (s[i + r] === ch) r++;
        const okRun = ch === '*' ? r <= 3 : r === 1;
        const before = s[i - 1], after = s[i + r];
        if (ch === '*' && r === 1 && (before === '/' || after === '/')) { // left-over boneyard marks
          add(ch, col0 + i); i++; continue;
        }
        const opens = okRun && !isWs(after) && (ch === '*' || !isWord(before));
        let closer = -1;
        const failKey = ch + r;
        if (opens && !noCloser.has(failKey)) {
          for (let k = i + r; k < s.length;) {
            if (s[k] === '\\') { k += 2; continue; }
            if (s[k] === ch) {
              let m = 0; while (s[k + m] === ch) m++;
              if (m === r && k > i + r && !isWs(s[k - 1]) && (ch === '*' || !isWord(s[k + 1]))) { closer = k; break; }
              k += m; continue;
            }
            k++;
          }
          // A closer's validity does not depend on the opener, so every later opener with the
          // same mark and run length on this text fails too: remember it (keeps the scan linear).
          if (closer < 0) noCloser.add(failKey);
        }
        if (closer > 0) {
          flush(col0 + i);
          const inner = s.slice(i + r, closer);
          const printed = inner.replaceAll(NOTE_MASK, '').trim();
          if (ch === '*' && (isWord(before) || isWord(s[closer + r]) || /^\p{N}(?:.*\p{N})?$/su.test(printed))) {
            report('EMPH_ACCIDENTAL', col0 + i, 'These asterisks turn the text between them italic or bold; if that is not wanted, escape them with a backslash.');
          }
          const f = { ...flags };
          if (ch === '_') f.underline = true; else { if (r !== 2) f.italic = true; if (r >= 2) f.bold = true; }
          emphasis(inner, col0 + i + r, f, notesAt, push, report);
          i = closer + r; continue;
        }
        if (okRun) {
          // a marker that formed no pair
          if (opens) {
            if (ch === '*' && isDigit(before) && isDigit(after)) report('EMPH_ACCIDENTAL', col0 + i, 'A lone asterisk between digits is read as text; escape it if you mean a multiplication sign.');
            else report('EMPH_UNCLOSED', col0 + i, 'This emphasis mark is never closed on the same line (emphasis cannot cross a line break).');
          } else if (!isWs(before)) {
            if (ch === '*' || !isWord(before)) report('EMPH_UNCLOSED', col0 + i, 'This emphasis mark closes nothing on this line (emphasis cannot cross a line break).');
          } else if (ch === '*') {
            report('EMPH_ACCIDENTAL', col0 + i, 'An asterisk with spaces around it is plain text; escape it with a backslash if you want to be sure.');
          }
        }
        add(s.slice(i, i + r), col0 + i); i += r; continue;
      }
      add(ch, col0 + i); i++;
    }
    flush(col0 + s.length);
  };
  const runs = (ls, { trimStart, expandTabs }) => {
    const out = [];
    for (const L of ls) {
      const a = trimStart ? firstNonSpace(L.text) : 0;
      const b = endOfText(L.text);
      const seen = new Set();
      const report = (code, col, message) => {
        if (seen.has(code)) return;
        seen.add(code);
        problem(code === 'EMPH_ACCIDENTAL' ? 'info' : 'warning', code, L.n, message, col);
      };
      const push = ({ breaks, ...r }) => {
        const tabbed = expandTabs && !r.note && r.text.includes('\t');
        if (breaks || tabbed) r.cols = runColumns(r.text, r.start, breaks || [], tabbed);
        out.push({ ...r, line: L.n, text: expandTabs ? r.text.replace(/\t/g, '    ') : r.text });
      };
      // The whole line is scanned in one piece, notes masked, so emphasis can span a note.
      const notesAt = new Map();
      let scan = '', cursor = a;
      for (const nt of L.notes) {
        if (nt.b <= a || nt.a >= b) continue;
        const start = Math.max(nt.a, a), end = Math.min(nt.b, b);
        scan += L.text.slice(cursor, start) + NOTE_MASK.repeat(end - start);
        notesAt.set(start, { end, run: { text: L.text.slice(nt.a, nt.b), start: nt.a, end: nt.b, note: true, noteIndex: nt.index } });
        cursor = end;
      }
      scan += L.text.slice(cursor, b);
      emphasis(scan, a, { italic: false, bold: false, underline: false }, notesAt, push, report);
    }
    return out;
  };

  // ---- element helpers -------------------------------------------------------
  const elements = [];
  // single-line element built from the masked (note-free) text
  const single = (type, L, text, extraProps = {}) => {
    const a = firstNonSpace(L.cls), b = endOfText(L.cls);
    elements.push({ type, text, loc: range(L, a, L, b), ...extraProps });
  };
  const multi = (type, ls, textLines, runOpts, extraProps = {}) => {
    const first = ls[0], last = ls[ls.length - 1];
    const a = runOpts.trimStart ? firstNonSpace(first.text) : 0;
    elements.push({ type, text: textLines.join('\n'), runs: runs(ls, runOpts),
      loc: range(first, a, last, endOfText(last.text)), ...extraProps });
  };

  const cueParts = (t) => {
    const i = t.indexOf('(');
    const name = (i < 0 ? t : t.slice(0, i)).trim();
    const ext = i < 0 ? '' : t.slice(i);
    return { name, ext, extensions: [...ext.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]) };
  };
  const looksLikeCue = (t) => {
    const { name, ext } = cueParts(stripCaret(t));
    return !!name && /\p{L}/u.test(name) && name === name.toUpperCase() && (!ext || ext.endsWith(')'));
  };
  // A name-shaped cue: letters, spaces, `.`, `'`, `-`, up to 4 words, optional extension. This
  // is what makes CUE_NO_BLANK_BEFORE fire; `The door SLAMS.` and `BANG!` stay silent.
  const looksLikeName = (t) => {
    if (HEADING.test(t) || !looksLikeCue(t)) return false;
    const { name, ext } = cueParts(stripCaret(t));
    if (ext && !/^(?:\s*\([^()]*\))+$/.test(ext)) return false;
    return NAME_SHAPE.test(name) && name.split(/\s+/).length <= 4;
  };
  const isMarker = (t) => t[0] === '#' || t[0] === '=' || t[0] === '~' || CENTERED.test(t);
  const isSynopsis = (t) => t[0] === '=' && !/^={3,}$/.test(t);
  const unclosedParen = (t) => t[0] === '(' && !t.includes(')');

  function marker(L) {
    const t = L.cls.trim();
    const a = firstNonSpace(L.cls);
    if (t[0] === '#') {
      const m = /^(#+)\s*(.*)$/s.exec(t);
      single('section', L, m[2], { depth: m[1].length });
    } else if (/^={3,}$/.test(t)) single('page_break', L, '');
    else if (t[0] === '=') single('synopsis', L, t.slice(1).trim());
    else if (t[0] === '~') {
      elements.push({ type: 'lyric', text: t.slice(1).trim(),
        runs: runs([{ ...L, text: L.text.slice(0, a) + ' ' + L.text.slice(a + 1) }], { trimStart: true }),
        loc: range(L, a, L, endOfText(L.cls)) });
    } else {
      const b = endOfText(L.cls);
      elements.push({ type: 'centered', text: CENTERED.exec(t)[1].trim(),
        runs: runs([{ ...L, text: L.text.slice(0, a) + ' ' + L.text.slice(a + 1, b - 1) + ' ' + L.text.slice(b) }], { trimStart: true }),
        loc: range(L, a, L, b) });
    }
  }

  function dialogue(block, i) {
    const L = block[i];
    let t = L.cls.trim();
    const forced = t[0] === '@';
    let gap = 0;
    if (forced) {
      gap = t.length - 1 - t.slice(1).trimStart().length;
      t = t.slice(1).trim();
    }
    const dual = t.endsWith('^');
    t = stripCaret(t);
    const { name, extensions } = cueParts(t);
    single('character', L, t, { name, extensions, forced, dual: dual ? 'right' : null,
      ...(gap && { textCol: firstNonSpace(L.cls) + 1 + gap }) });
    if (block.length - i === 1) problem('info', 'CUE_NO_DIALOGUE', L.n, 'Character cue has no dialogue below it.');
    let group = [];
    const flush = () => {
      // two-space lines are kept inside a speech; at its edges they say nothing, so they are dropped
      let from = 0, to = group.length;
      while (from < to && group[from].text.trim() === '') from++;
      while (to > from && group[to - 1].text.trim() === '') to--;
      group = group.slice(from, to);
      if (group.length) multi('dialogue', group, group.map((g) => g.text.trim()), { trimStart: true });
      group = [];
    };
    for (let k = i + 1; k < block.length; k++) {
      const M = block[k], t2 = M.cls.trim();
      if (M.text.trim() === '') {
        group.push(M);
        const nxt = block[k + 1];
        if (nxt && block[k + 2] && looksLikeCue(nxt.cls.trim()) && !/^\(/.test(nxt.cls.trim()))
          problem('warning', 'SPACE_LINE_RUNON', nxt.n,
            'This all-caps line follows a two-space line, so it stays dialogue. Remove the spaces and add an empty line if it is a new cue.');
      } else if (/^\(.*\)$/s.test(t2)) { flush(); single('parenthetical', M, t2); }
      else if (t2[0] === '~') { flush(); marker(M); }
      else {
        if (unclosedParen(t2)) problem('warning', 'PAREN_UNCLOSED', M.n, 'This parenthetical is not closed with ).', firstNonSpace(M.cls));
        group.push(M);
      }
    }
    flush();
  }

  // Lines of the first block that the title page did not take: say why (they are read as action).
  function titleLeftovers(rest) {
    for (const L of rest) {
      const t = L.cls.trim();
      if (isIndented(L.text) || (!/^\s/.test(L.text) && keyLine(L.cls))) continue;
      if (KEY_WITHOUT_COLON.test(t)) problem('warning', 'TITLE_KEY_NO_COLON', L.n, 'This looks like a title page key but has no colon after it.', firstNonSpace(L.cls));
      else problem('warning', 'TITLE_VALUE_NOT_INDENTED', L.n, 'A title page value on its own line needs 3 spaces or a tab in front of it.', firstNonSpace(L.cls));
    }
  }

  // How many lines of the first block the title page takes. A first line that is only `FADE IN:`
  // takes none, so the block reads as it would anywhere lower down.
  function titlePage(block) {
    const head = block[0].cls.trim(); // notes and boneyard are masked, so they do not count
    if (HEADING.test(head) || OPENING_FADE.test(head) || /^\s/.test(block[0].text)) return 0;
    const first = keyLine(block[0].cls);
    if (!first || first.value.trim().startsWith('//')) return 0;
    const entries = [];
    let i = 0, entry = null;
    for (; i < block.length; i++) {
      const L = block[i];
      const km = /^\s/.test(L.text) ? null : keyLine(L.cls);
      if (km) {
        const { key, value: v } = km;
        entry = { key, name: key.toLowerCase(), values: [], loc: null };
        entries.push(entry);
        entry._start = pos(L, 0);
        if (v.trim()) entry.values.push({ text: v.trim(), loc: range(L, L.cls.indexOf(':') + 1 + firstNonSpace(v), L, endOfText(L.cls)) });
        if (!KNOWN_KEYS.has(entry.name)) problem('info', 'TITLE_UNKNOWN_KEY', L.n, `Unrecognised title page key "${key}" (kept as metadata).`);
      } else if (entry && isIndented(L.text)) {
        entry.values.push({ text: L.cls.trim(), loc: range(L, firstNonSpace(L.cls), L, endOfText(L.cls)) });
      } else break;
      entry._end = pos(L, endOfText(L.text));
    }
    for (const e of entries) { e.loc = { start: e._start, end: e._end }; delete e._start; delete e._end; }
    const last = block[i - 1];
    elements.push({ type: 'title_page', text: '', entries, loc: { start: entries[0].loc.start, end: pos(last, endOfText(last.text)) } });

    const names = entries.map((e) => e.name);
    const prose = entries.some((e) => e.values.some((v) => v.text.split(/\s+/).length > 12));
    if (names.some((n) => !KNOWN_KEYS.has(n)) || !names.includes('title') || prose) {
      problem('warning', 'TITLE_PAGE_SUSPECT', block[0].n,
        'The first lines of the file read as a title page, but it has an unknown key, no Title, or a long value. Is it a note to yourself? Use [[ ]] for notes.', 0);
    }
    titleLeftovers(block.slice(i));
    return i;
  }

  // First block that looks like a title page whose keys lack their colons: stays action.
  function titleLookalike(block) {
    const shaped = (L) => isIndented(L.text) || keyLine(L.cls) || KEY_WITHOUT_COLON.test(L.cls.trim());
    if (!KEY_WITHOUT_COLON.test(block[0].cls.trim()) || !block.every(shaped)) return;
    // A single line that ends like a sentence is prose ("Title page of the world."), not a key.
    if (block.length === 1 && /[.!?]$/.test(block[0].cls.trim())) return;
    for (const L of block) {
      if (KEY_WITHOUT_COLON.test(L.cls.trim()) && !keyLine(L.cls)) {
        problem('warning', 'TITLE_KEY_NO_COLON', L.n, 'This looks like a title page key but has no colon after it.', firstNonSpace(L.cls));
      }
    }
  }

  function parseBlock(block, isFirst) {
    let i = 0;
    if (isFirst) {
      i = titlePage(block);
      if (i === 0) titleLookalike(block);
    }
    const n = block.length;
    let atStart = true;
    while (i < n) {
      const L = block[i], t = L.cls.trim();
      const remaining = n - i;
      if (atStart) {
        atStart = false;
        if (t[0] === '!') {
          const rest = block.slice(i);
          const a = firstNonSpace(L.cls);
          const lt = rest.map((x, k) => (k === 0 ? x.text.slice(0, a) + x.text.slice(a + 1) : x.text).replace(/\t/g, '    ').trimEnd());
          const f = { ...rest[0], text: rest[0].text.slice(0, a) + ' ' + rest[0].text.slice(a + 1) };
          multi('action', [f, ...rest.slice(1)], lt, { trimStart: false, expandTabs: true }, { forced: true });
          const loc = elements[elements.length - 1].loc;
          const lastL = rest[rest.length - 1];
          loc.start.col = a;
          loc.start.offset = L.offset + a;
          loc.end = pos(lastL, endOfText(lastL.text)); // not the masked copy, so a lone `!` is covered
          return;
        }
        if (t[0] === '.' && /^\.[\p{L}\p{N}]/u.test(t)) { heading(L, t.slice(1).trim(), true); i++; continue; }
        if (t[0] === '@') { dialogue(block, i); return; }
        if (isMarker(t)) { marker(L); synopsisCheck(block, i); i++; continue; }
        if (t[0] === '>') { single('transition', L, t.slice(1).trim(), { forced: true }); i++; continue; }
        if (HEADING.test(t)) {
          if (remaining === 1) { heading(L, t, false); i++; continue; }
          problem('warning', 'HEAD_NO_BLANK_AFTER', L.n, 'A scene heading needs an empty line after it; this line is treated as action.');
        } else if (remaining === 1 && /TO:$/.test(L.cls.trimStart()) && t === t.toUpperCase() && /\p{L}/u.test(t)) {
          single('transition', L, t, { forced: false }); i++; continue;
        } else if (remaining >= 2 && looksLikeCue(t)) { dialogue(block, i); return; }
        else if (remaining === 1 && n === 1 && LONE_CUE_SHAPE.test(t) && t === t.toUpperCase())
          problem('info', 'CUE_BLANK_AFTER', L.n, 'An all-caps line with an empty line below it is action, not a character cue. A cue needs its dialogue directly below.');
      } else if (isMarker(t)) { marker(L); synopsisCheck(block, i); i++; continue; }
      // action: gather until a marker line
      const ls = [];
      for (let k = i; k < n && (k === i || !isMarker(block[k].cls.trim())); k++) {
        ls.push(block[k]);
        const tk = block[k].cls.trim();
        if (k > i && k < n - 1 && looksLikeName(tk) && !isMarker(block[k + 1].cls.trim()))
          problem('warning', 'CUE_NO_BLANK_BEFORE', block[k].n, 'This all-caps line has no empty line above it, so it stays action. Add an empty line to make it a character cue.');
        if (k > i && unclosedParen(tk) && looksLikeCue(block[k - 1].cls.trim()))
          problem('warning', 'PAREN_UNCLOSED', block[k].n, 'This parenthetical is not closed with ).', firstNonSpace(block[k].cls));
      }
      multi('action', ls, ls.map((x) => x.text.replace(/\t/g, '    ').trimEnd()), { trimStart: false, expandTabs: true });
      i += ls.length;
    }
  }

  function synopsisCheck(block, i) {
    const t = block[i].cls.trim();
    if (isSynopsis(t) && i + 1 < block.length && !isMarker(block[i + 1].cls.trim())) {
      problem('warning', 'SYNOPSIS_MULTILINE', block[i].n, 'A synopsis is one line. The line below it is read as action; put the whole synopsis on one line.');
    }
  }

  function heading(L, text, forced) {
    let sceneNumber = null;
    const num = sceneNumberOf(text);
    if (num) { sceneNumber = num.number; text = text.slice(0, num.index); }
    const pm = forced ? null : HEADING_PREFIX.exec(text);
    single('scene_heading', L, text, { forced, sceneNumber, prefix: pm ? pm[1].toUpperCase() : null });
  }

  blocks.forEach((b, idx) => parseBlock(b, idx === 0));
  for (const rec of standalone) elements.push({ type: rec.type, text: rec.text, loc: rec.loc });
  elements.sort((x, y) => x.loc.start.offset - y.loc.start.offset);

  // dual dialogue: mark the previous speaker as the left side
  elements.forEach((el, k) => {
    if (el.type !== 'character' || el.dual !== 'right') return;
    for (let j = k - 1; j >= 0; j--) {
      const t = elements[j].type;
      // A speaker that is itself a right-hand partner has no free left side: DUAL_NO_PREV.
      if (t === 'character') { if (elements[j].dual === 'right') break; elements[j].dual = 'left'; return; }
      if (t !== 'dialogue' && t !== 'parenthetical' && t !== 'note' && t !== 'boneyard' && t !== 'lyric') break;
    }
    problem('warning', 'DUAL_NO_PREV', el.loc.start.line, 'Dual dialogue (^) needs a dialogue block directly before it.');
  });

  const titleEl = elements.find((e) => e.type === 'title_page') || null;
  if (titleEl) {
    for (const nt of notes) {
      if (nt.loc.start.offset >= titleEl.loc.start.offset && nt.loc.start.offset < titleEl.loc.end.offset) {
        problem('info', 'NOTE_IN_TITLE_PAGE', nt.loc.start.line, 'A note inside a title page value is not handled; move it out of the title page.', nt.loc.start.col);
      }
    }
  }

  problems.sort((x, y) => x.line - y.line || (x.col ?? -1) - (y.col ?? -1));
  return { elements, titlePage: titleEl, notes, boneyards, problems, lineCount: lines.length };
}
