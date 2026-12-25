// Lays a Script out on pages (app plan 5.3). Plain ES module, no DOM, no globals, no I/O.
//
// Three stages: each printed element becomes a block of rows without a row number (speeches,
// lyric stanzas and dual dialogue are one block each); the blocks are put on pages; the title
// page is laid out on its own. The page break rules are not here yet.
//
// Printed text never contains notes or boneyard. Action, dialogue, lyric and centred elements
// have the parser's runs, where notes are marked; the other elements have their masked text
// only. So the masked ranges are read from `script.notes` and `script.boneyards`.
//
// The columns of the printed text are exact: the parser's runs say where their characters were
// typed, and the other elements are one source line.

import { parseFountain } from '../fountain/parser.js';
import { characterKey } from '../fountain/model.js';
import {
  BOXES, DUAL, LINES_PER_PAGE, PAGE_NUMBER, SCENE_NUMBER, SPACE_BEFORE, TITLE_PAGE, TRANSITION,
} from './layout.js';
import { TAB, addedRun, createLine, modelGrid, sliceRuns, wrap } from './page-model.js';

const CONTD = " (CONT'D)";
const HAS_CONTD = /(?<!\p{L})CONT(?:['’]D|D(?!\p{L})|INUED)/iu;
const UNPRINTED = new Set(['title_page', 'section', 'synopsis', 'note', 'boneyard']);

// ---- source text to logical lines -------------------------------------------

// The ranges that never print, in source order (they do not overlap).
function maskedRanges(script) {
  return [...script.notes, ...script.boneyards]
    .map((r) => r.loc)
    .sort((a, b) => a.start.offset - b.start.offset);
}

const before = (line, col, pos) => line < pos.line || (line === pos.line && col < pos.col);

// Index of the first range that ends after (line, col).
function firstRange(masks, line, col) {
  let lo = 0, hi = masks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (before(line, col, masks[mid].end)) hi = mid; else lo = mid + 1;
  }
  return lo;
}

// Push a piece that starts at (attrs.line, attrs.col), leaving out what is masked (which the
// parser turned into spaces). A fixed piece (a tab) is one source column.
function pushVisible(out, masks, text, attrs, fixed) {
  const { line, col } = attrs;
  const width = fixed ? 1 : text.length;
  let from = 0;
  for (let i = firstRange(masks, line, col); i < masks.length; i++) {
    const { start, end } = masks[i];
    if (!before(start.line, start.col, { line, col: col + width })) break;
    const a = start.line < line ? 0 : Math.max(0, start.col - col);
    const b = end.line > line ? width : Math.min(width, end.col - col);
    if (a > from) out.push(text.slice(from, a), { ...attrs, col: col + from }, fixed);
    out.cut();
    from = b;
  }
  if (from >= width) return;
  out.push(fixed ? text : text.slice(from), { ...attrs, col: col + from }, fixed);
}

// The parts of a parser run with their source columns: plain text, whose columns count up, and
// tabs, each a fixed piece. `run.cols` is there when the columns do not count up from the start.
function runPieces(run, emit) {
  const { text } = run;
  const columns = run.cols || [[0, run.start]];
  columns.forEach(([at, col, tabs], i) => {
    const end = i + 1 < columns.length ? columns[i + 1][0] : text.length;
    if (tabs) {
      for (let k = at; k < end; k += TAB.length) emit(TAB, col++, true);
      return;
    }
    // a tab the parser left as it is
    text.slice(at, end).split('\t').forEach((part, n) => {
      if (n) emit(TAB, col++, true);
      if (part) emit(part, col, false);
      col += part.length;
    });
  });
}

// Push the pieces of a run, without the character at column `skip`: the space that stands for
// the `!` of forced action.
function pushRun(out, masks, run, attrs, shift = 0, skip = -1) {
  runPieces(run, (text, col, fixed) => {
    const at = fixed ? -1 : skip - col;
    const push = (part, from) => {
      if (part) pushVisible(out, masks, part, { ...attrs, col: from + shift }, fixed);
    };
    if (at < 0 || at >= text.length) push(text, col);
    else {
      push(text.slice(0, at), col);
      push(text.slice(at + 1), col + at + 1);
    }
  });
}

const style = (run) => ({
  ...(run.bold && { bold: true }), ...(run.italic && { italic: true }), ...(run.underline && { underline: true }),
});

// The logical lines of an element that has runs, one per source line of its text; a two-space
// line of a speech or a paragraph has no text and gives null (a blank row).
function runLines(element, masks) {
  const groups = [];
  for (const run of element.runs) {
    const group = groups[groups.length - 1];
    if (group && group[0].line === run.line) group.push(run);
    else groups.push([run]);
  }
  // `!` of forced action is a space in the runs
  const marker = element.type === 'action' && element.forced ? element.loc.start : null;
  // a lyric or centred line that holds only a note prints nothing, not an empty row
  if ((element.type === 'lyric' || element.type === 'centered') && !element.text.trim()) return [];
  let next = 0;
  return element.text.split('\n').map((source) => {
    if (!source.trim() || next >= groups.length) return null;
    const out = createLine();
    for (const run of groups[next++]) {
      if (run.note) { out.cut(); continue; }
      const skip = marker && run.line === marker.line ? marker.col : -1;
      pushRun(out, masks, run, { ...style(run), line: run.line }, 0, skip);
    }
    return out;
  });
}

// A one-line string with no runs (heading, cue, parenthetical, transition, title value), whose
// character k is at column `col + k`. Emphasis and escapes are read by the parser itself, as for
// a line of forced action.
function textLine(text, line, col, masks) {
  const out = createLine();
  const action = /[*_\\\t]/.test(text) ? parseFountain(`!${text}`).elements[0] : null;
  if (!action?.runs) {
    pushVisible(out, masks, text, { line, col }, false);
    return out;
  }
  // column 0 of the parsed string is the `!`, so its column c is column `col + c - 1` here
  for (const run of action.runs) pushRun(out, masks, run, { ...style(run), line }, col - 1, 0);
  return out;
}

// Capitals that keep every character in its cell (`ß` stays).
function capitals(text) {
  const upper = text.toUpperCase();
  if (upper.length === text.length) return upper;
  return Array.from(text, (c) => (c.toUpperCase().length === c.length ? c.toUpperCase() : c)).join('');
}

// ---- logical lines to rows ---------------------------------------------------

// Wrap a logical line into rows (without their row number).
function layLine(out, line, { kind, col, width, elementIndex, align, hang, keepLead, centre, upper, italic }) {
  if (!line) return;
  let text = line.text();
  if (upper) text = capitals(text);
  const cursor = { i: 0 };
  const hanging = hang && text.trimStart().startsWith('(') ? 1 : 0;
  wrap(text, width, width - hanging, keepLead).forEach(([from, to], i) => {
    const runs = sliceRuns(line, text, from, to, cursor);
    if (italic) for (const run of runs) run.italic = true;
    const first = runs.find((run) => run.line !== undefined);
    let left = col + (i ? hanging : 0);
    if (centre) left = col + Math.floor((width - (to - from)) / 2);
    out.push({
      kind, col: left, ...(align && { align }), text: text.slice(from, to), runs,
      src: first ? { line: first.line, col: first.col, elementIndex } : null, flags: [],
    });
  });
}

// Lay logical lines out; a null line is a blank row. Blank rows at the edges are dropped.
function layLines(rows, lines, options) {
  for (const line of lines) {
    if (line) layLine(rows, line, options);
    else rows.push(null);
  }
}

function trimBlank(rows) {
  let from = 0, to = rows.length;
  while (from < to && !rows[from]) from++;
  while (to > from && !rows[to - 1]) to--;
  return rows.slice(from, to);
}

// Several left-aligned rows that share a line, padded into one, left to right.
function compose(parts, kind) {
  const present = parts.filter(Boolean);
  if (!present.length) return null;
  const first = present[0];
  let text = '';
  const runs = [];
  for (const part of present) {
    const pad = part.col - first.col - text.length;
    if (pad > 0) { text += ' '.repeat(pad); runs.push(addedRun(' '.repeat(pad))); }
    text += part.text;
    for (const run of part.runs) runs.push({ ...run, part: run.part ?? part.kind });
  }
  return { kind, col: first.col, text, runs, src: present.find((part) => part.src)?.src ?? null,
    flags: [...new Set(present.flatMap((part) => part.flags))] };
}

// ---- elements to blocks ------------------------------------------------------

// The single line of a heading, cue, parenthetical or transition.
function singleLine(element, masks) {
  const { start, end } = element.loc;
  // a transition ends its line, so its text is counted from the end (`>` may be followed by
  // spaces); a forced cue says where its text starts when `@` is followed by spaces
  const col = element.type === 'transition' ? end.col - element.text.length
    : element.textCol ?? start.col + (element.forced ? 1 : 0);
  return textLine(element.text, start.line, col, masks);
}

function headingRows(element, elementIndex, masks, number, warnings) {
  const rows = [];
  layLine(rows, singleLine(element, masks), { kind: 'scene_heading', ...BOXES.scene_heading, elementIndex, upper: true });
  if (number && rows.length) {
    const text = number.slice(0, SCENE_NUMBER.maxLength);
    if (text !== number) {
      warnings.push({ code: 'SCENE_NUMBER_CUT', line: element.loc.start.line,
        message: `Scene number ${number} does not fit on the page and is printed as ${text}.` });
    }
    const copy = (col) => ({ kind: 'scene_number', col, text, runs: [addedRun(text, 'scene_number')], src: null, flags: [] });
    const left = Math.min(SCENE_NUMBER.leftCol, SCENE_NUMBER.leftEnd - text.length);
    const heading = rows[0];
    rows[0] = compose([copy(left), heading, copy(SCENE_NUMBER.rightCol)], 'scene_heading');
    // the heading's own runs need no label
    for (const run of rows[0].runs) if (run.part === 'scene_heading') delete run.part;
  }
  return rows;
}

// The rows of one speaker's block: cue, then parentheticals, dialogue and lyrics.
function speechRows(elements, indexes, masks, boxes, contd) {
  const rows = [];
  for (const i of indexes) {
    const element = elements[i];
    const options = { kind: element.type, ...boxes[element.type], elementIndex: i };
    if (element.type === 'character') {
      const line = singleLine(element, masks);
      const added = contd && line.text().trim() !== '';
      if (added) line.push(CONTD, { part: 'contd' });
      const from = rows.length;
      layLine(rows, line, options);
      if (added) for (let k = from; k < rows.length; k++) rows[k].flags.push('contd');
    } else if (element.type === 'parenthetical') {
      layLine(rows, singleLine(element, masks), { ...options, hang: true });
    } else {
      layLines(rows, runLines(element, masks), { ...options, italic: element.type === 'lyric' });
    }
  }
  return rows;
}

const SPEECH_BOXES = {
  character: BOXES.character, parenthetical: BOXES.parenthetical, dialogue: BOXES.dialogue, lyric: BOXES.lyric,
};

const dualBoxes = (col) => ({
  character: { col: col + DUAL.cueOffset, width: DUAL.width - DUAL.cueOffset },
  parenthetical: { col: col + DUAL.parenOffset, width: DUAL.parenWidth },
  dialogue: { col, width: DUAL.width },
  lyric: { col, width: DUAL.width },
});

function dualRows(elements, group, masks) {
  const left = trimBlank(speechRows(elements, group.left.elementIndexes, masks, dualBoxes(DUAL.leftCol), false));
  const right = trimBlank(speechRows(elements, group.right.elementIndexes, masks, dualBoxes(DUAL.rightCol), false));
  const rows = [];
  for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push(compose([left[i], right[i]], 'dual'));
  return rows;
}

// The dual groups that can be set side by side, by the index of their left cue: nothing
// printed may lie between the two speakers' elements.
function dualByCue(elements, groups) {
  const byCue = new Map();
  for (const group of groups || []) {
    const own = new Set([...group.left.elementIndexes, ...group.right.elementIndexes]);
    const last = group.right.elementIndexes[group.right.elementIndexes.length - 1];
    let whole = true;
    for (let k = group.left.cueIndex; k <= last && whole; k++) whole = own.has(k) || UNPRINTED.has(elements[k].type);
    if (whole) byCue.set(group.left.cueIndex, { ...group, last });
  }
  return byCue;
}

// The element indexes of the speech that starts at cue `from` (the same rule as the model's).
function speechIndexes(elements, from) {
  const indexes = [from];
  let lastLine = elements[from].loc.end.line;
  for (let i = from + 1; i < elements.length; i++) {
    const el = elements[i];
    if (el.type === 'dialogue' || el.type === 'parenthetical'
      || (el.type === 'lyric' && el.loc.start.line === lastLine + 1)) indexes.push(i);
    else if (el.type !== 'note' && el.type !== 'boneyard') break;
    lastLine = el.loc.end.line;
  }
  return indexes;
}

/**
 * A block is what spacing and page breaks work on: `{type, before, lines}` where `lines` are
 * rows without a `row` number and null is a blank row. `{type: 'page_break'}` forces a page.
 */
function buildBlocks(script, masks, { contdAfterAction, showSceneNumbers }, warnings) {
  const { elements } = script;
  const duals = dualByCue(elements, script.dualGroups);
  const blocks = [];
  const add = (type, rows, spacing = type) => {
    const lines = trimBlank(rows);
    if (!lines.length) return false;
    blocks.push({ type, before: SPACE_BEFORE[spacing], lines });
    return true;
  };
  let speaker = null, actionSince = false; // for CONT'D after action
  let scene = 0;
  let stanza = null; // the open lyric block
  let lastLine = 0;

  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    const { type } = element;
    const adjacent = element.loc.start.line <= lastLine + 1;
    lastLine = element.loc.end.line;
    if (UNPRINTED.has(type)) continue;

    if (type === 'lyric') {
      const rows = [];
      layLines(rows, runLines(element, masks), { kind: 'lyric', ...BOXES.lyric, elementIndex: i, italic: true });
      if (stanza && adjacent && blocks[blocks.length - 1] === stanza) {
        for (const row of trimBlank(rows)) stanza.lines.push(row);
        speaker = null;
      } else if (add('lyric', rows)) {
        stanza = blocks[blocks.length - 1];
        speaker = null;
      } else if (!adjacent) stanza = null;
      continue;
    }
    stanza = null;

    if (type === 'action') {
      const rows = [];
      layLines(rows, runLines(element, masks), { kind: 'action', ...BOXES.action, elementIndex: i, keepLead: true });
      if (add('action', rows)) actionSince = speaker !== null;
    } else if (type === 'character') {
      const dual = duals.get(i);
      if (dual) {
        add('dual', dualRows(elements, dual, masks));
        speaker = null;
        i = dual.last;
        lastLine = elements[i].loc.end.line;
        continue;
      }
      const indexes = speechIndexes(elements, i);
      const key = characterKey(element.name || '');
      const contd = contdAfterAction && actionSince && key === speaker
        && !HAS_CONTD.test((element.extensions || []).join(' '));
      add('speech', speechRows(elements, indexes, masks, SPEECH_BOXES, contd), 'character');
      speaker = indexes.length > 1 ? key : null;
      actionSince = false;
      i = indexes[indexes.length - 1];
      lastLine = elements[i].loc.end.line;
    } else if (type === 'dialogue' || type === 'parenthetical') {
      // a speech whose cue is missing
      add('speech', speechRows(elements, [i], masks, SPEECH_BOXES, false), 'character');
    } else if (type === 'scene_heading') {
      const own = element.sceneNumber ?? null;
      scene++;
      const number = showSceneNumbers === 'off' ? null
        : own ?? (showSceneNumbers === 'on' ? String(scene) : null);
      add(type, headingRows(element, i, masks, number, warnings));
      speaker = null;
    } else if (type === 'transition') {
      const rows = [];
      layLine(rows, singleLine(element, masks),
        { kind: type, col: TRANSITION.right, width: TRANSITION.width, align: 'right', elementIndex: i });
      // every wrapped row ends at the same right edge
      for (const row of rows) row.col = TRANSITION.right;
      if (add(type, rows)) speaker = null;
    } else if (type === 'centered') {
      const rows = [];
      layLines(rows, runLines(element, masks), { kind: type, ...BOXES.centered, elementIndex: i, centre: true });
      if (add(type, rows)) speaker = null;
    } else if (type === 'page_break') {
      blocks.push({ type });
      speaker = null;
    }
  }
  return blocks;
}

// ---- blocks to pages ---------------------------------------------------------

// Temporary: fills each page to the last body row and cuts there, with no break rules.
// Task 13 replaces this function.
function PLACEHOLDER_CUT(blocks, bodyRows) {
  const pages = [];
  let rows = [], next = 0;
  const newPage = () => {
    if (rows.length) pages.push(rows);
    rows = [];
    next = 0;
  };
  for (const block of blocks) {
    if (block.type === 'page_break') { newPage(); continue; }
    let blank = block.before;
    for (const line of block.lines) {
      if (!line) { blank++; continue; }
      if (rows.length && next + blank >= bodyRows) newPage();
      const row = rows.length ? next + blank : 0; // no blank rows at the top of a page
      rows.push({ row, ...line });
      next = row + 1;
      blank = 0;
    }
  }
  newPage();
  return pages;
}

// ---- title page --------------------------------------------------------------

const TITLE_KEYS = {
  title: 'title', credit: 'credit', author: 'author', authors: 'author', source: 'source',
  contact: 'contact', 'draft date': 'draft_date', date: 'draft_date',
};

function titleRows(element, elementIndex, masks, bodyRows, warnings) {
  const values = {};
  for (const entry of element.entries) {
    const kind = Object.hasOwn(TITLE_KEYS, entry.name) ? TITLE_KEYS[entry.name] : 'meta';
    const list = values[kind] || (values[kind] = []);
    for (const value of entry.values) list.push(value);
  }
  const lay = (kind, box) => {
    const rows = [];
    for (const { text, loc } of values[kind] || []) {
      layLine(rows, textLine(text, loc.start.line, loc.start.col, masks), { kind, ...box, elementIndex });
    }
    return rows;
  };
  const centred = { col: TITLE_PAGE.left, width: TITLE_PAGE.width, centre: true };

  const top = [];
  for (const kind of ['title', 'credit', 'author', 'source']) {
    const rows = lay(kind, { ...centred, upper: kind === 'title' });
    if (!rows.length) continue;
    if (top.length) for (let i = 1; i < TITLE_PAGE.gap; i++) top.push(null);
    for (const row of rows) top.push(row);
  }
  const date = lay('draft_date', { col: TITLE_PAGE.right, width: TITLE_PAGE.rightWidth, align: 'right' });
  const leftBox = { col: TITLE_PAGE.left, width: date.length ? TITLE_PAGE.leftWidth : TITLE_PAGE.width };
  const left = lay('meta', leftBox);
  for (const row of lay('contact', leftBox)) left.push(row);

  // one page only: the bottom block leaves the top one room, and the top one moves up to fit
  const wanted = Math.max(left.length, date.length);
  const bottom = Math.min(wanted, Math.max(bodyRows - top.length - 1, Math.floor(bodyRows / 2)));
  const room = bodyRows - (bottom ? bottom + 1 : 0);
  const shown = Math.min(top.length, room);
  if (bottom < wanted || shown < top.length) {
    warnings.push({ code: 'TITLE_PAGE_OVERFLOW', line: element.loc.start.line,
      message: 'The title page does not fit on one page; the rest of it is left out.' });
  }
  const start = Math.max(0, Math.min(TITLE_PAGE.row, room - shown));
  const rows = [];
  for (let i = 0; i < shown; i++) if (top[i]) rows.push({ row: start + i, ...top[i] });

  const l = left.slice(0, bottom), d = date.slice(0, bottom);
  for (let i = 0; i < bottom; i++) {
    const a = l[i - (bottom - l.length)], b = d[i - (bottom - d.length)];
    const row = bodyRows - bottom + i;
    if (a && b) {
      const placed = { ...b, col: b.col - b.text.length };
      delete placed.align;
      rows.push({ row, ...compose([a, placed], a.kind) });
    } else if (a || b) rows.push({ row, ...(a || b) });
  }
  return rows;
}

// ---- model -------------------------------------------------------------------

function pageNumberRow(number) {
  const text = `${number}.`;
  return { row: PAGE_NUMBER.row, kind: 'page_number', col: PAGE_NUMBER.right, align: 'right', text,
    runs: [addedRun(text)], src: null, flags: [] };
}

function sceneNumberMode(value) {
  if (value === true || value === 'on') return 'on';
  return value === false || value === 'off' ? 'off' : 'auto';
}

/**
 * Lay a script out on pages. Pure and deterministic: the script is not changed.
 * @param {import('../fountain/model.js').Script} script
 * @param {{contdAfterAction?: boolean, showSceneNumbers?: boolean|'auto'|'on'|'off',
 *   linesPerPage?: number}} [options] `contdAfterAction` (default true) adds `(CONT'D)` to a cue
 *   that resumes after action. `showSceneNumbers`: 'auto' (default) prints the numbers typed,
 *   'on' numbers every heading, 'off' prints none. `linesPerPage` is for tests.
 * @returns {import('./page-model.js').PageModel}
 */
export function paginate(script, options = {}) {
  const bodyRows = options.linesPerPage ?? LINES_PER_PAGE;
  const masks = maskedRanges(script);
  const warnings = [];
  const blocks = buildBlocks(script, masks, {
    contdAfterAction: options.contdAfterAction !== false,
    showSceneNumbers: sceneNumberMode(options.showSceneNumbers),
  }, warnings);
  const body = PLACEHOLDER_CUT(blocks, bodyRows);
  const used = body.map((rows) => rows[rows.length - 1].row + 1);
  const pages = body.map((rows, i) => ({
    number: i + 1,
    rows: i + 1 >= PAGE_NUMBER.firstPage ? [pageNumberRow(i + 1), ...rows] : rows,
  }));
  const index = script.elements.findIndex((element) => element.type === 'title_page');
  const title = index < 0 ? [] : titleRows(script.elements[index], index, masks, bodyRows, warnings);

  const lastPageRows = used.length ? used[used.length - 1] : 0;
  const estimate = used.length ? Math.round((used.length - 1 + lastPageRows / bodyRows) * 10) / 10 : 0;
  return {
    grid: modelGrid(bodyRows),
    pages,
    titlePage: title.length ? { rows: title } : null,
    stats: {
      pageCount: pages.length,
      lastPageRows,
      pages: estimate,
      minutes: estimate,
      rowsTotal: used.reduce((sum, rows) => sum + rows, 0),
    },
    warnings,
  };
}
