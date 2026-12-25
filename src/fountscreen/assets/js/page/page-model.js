// The PageModel: its shape, the builders paginate.js uses, the line lookup and a validator.
// Plain ES module, no DOM, no globals, no I/O.
//
// The model is the one truth for the screen, the page estimate and the PDF, so it is plain JSON
// and neither renderer needs a layout rule: each row says where it goes.

import { GRID, TAB_SPACES } from './layout.js';

/**
 * A stretch of a row in one style from one place in the source. The runs of a row concatenate to
 * the row's text. `line` (1-based) and `col` (0-based UTF-16, on LF-normalised text) are where the
 * run's first character was typed, and character k of the run was typed at `col + k`. The spaces of an expanded tab are a run of their own, all
 * at the tab's column. Runs the page adds (padding, `(CONT'D)`, numbers) have no `line` and no
 * `col`. `part` is set on added runs (`contd`, `scene_number`) and on the runs of a row that holds
 * two things (the kind of each).
 * @typedef {{text: string, line?: number, col?: number, bold?: true, italic?: true,
 *   underline?: true, part?: string}} Run
 *
 * One printed line. `row` is the body row from 0 (header rows are negative); blank rows are not
 * stored. `col` is the left cell, or the right-edge cell when `align` is 'right' (the left cell
 * is then `col - text.length`). `src` is null on rows that come from no source line.
 * `elementIndex` indexes `Script.elements`. There is at most one row per row index on a page:
 * dual dialogue, scene numbers and the two bottom blocks of the title page are composed into one
 * row, padded with spaces.
 * @typedef {{row: number, kind: string, col: number, align?: 'right', text: string, runs: Run[],
 *   src: {line: number, col: number, elementIndex: number}|null, flags: string[]}} Row
 *
 * `number` starts at 1; the title page is not one of `pages`. `pageCount` counts pages with
 * content, `lastPageRows` the body rows used on the last one, `pages` is
 * `pageCount - 1 + lastPageRows / bodyRows` to one decimal, `minutes` equals `pages`, and
 * `rowsTotal` sums the body rows used (blank ones between rows included) over all pages.
 * @typedef {{grid: {cell: number, row: number, topRows: number, bodyRows: number, cols: number},
 *   pages: {number: number, rows: Row[]}[], titlePage: {rows: Row[]}|null,
 *   stats: {pageCount: number, lastPageRows: number, pages: number, minutes: number, rowsTotal: number},
 *   warnings: {code: string, line: number, message: string}[]}} PageModel
 */

/** Every row kind. `more` and `contd` are the rows a page split adds. @type {ReadonlyArray<string>} */
export const ROW_KINDS = Object.freeze([
  'scene_heading', 'action', 'character', 'dialogue', 'parenthetical', 'lyric', 'transition',
  'centered', 'dual', 'page_number', 'more', 'contd',
  'title', 'credit', 'author', 'source', 'contact', 'draft_date', 'meta',
]);

const STYLES = ['bold', 'italic', 'underline'];

// ---- logical lines ---------------------------------------------------------

/**
 * One source line as it prints: text plus the source position of every part of it.
 * `push` adds a piece; `cut` records that something was masked out at this point, so that the
 * spaces around it do not add up to two.
 */
export function createLine() {
  const chunks = [];
  const segments = [];
  let length = 0, last = '', masked = false;
  return {
    segments,
    get length() { return length; },
    text: () => chunks.join(''),
    cut() { masked = true; },
    /**
     * @param {string} text
     * @param {object} attrs style flags, `part`, `line`, `col`
     * @param {boolean} [fixed] every character comes from `attrs.col` (an expanded tab)
     */
    push(text, attrs, fixed = false) {
      let value = text.replace(/[\u2028\u2029]/g, ' ');
      let { col } = attrs;
      if (masked && value) {
        // a tab keeps its width
        if (!fixed && (!length || last === ' ') && value[0] === ' ') {
          value = value.slice(1);
          if (col !== undefined) col++;
        }
        masked = false;
      }
      if (!value) return;
      chunks.push(value);
      segments.push({ ...attrs, ...(col === undefined ? {} : { col }), at: length, len: value.length, fixed });
      length += value.length;
      last = value[value.length - 1];
    },
  };
}

/** The runs of one source-free string (padding, added text). */
export const addedRun = (text, part) => (part ? { text, part } : { text });

/**
 * The runs covering `[from, to)` of a line. `cursor` is `{i}`, kept between calls with growing
 * `from`, so that cutting a long line into rows stays linear.
 * @returns {Run[]}
 */
export function sliceRuns(line, text, from, to, cursor) {
  const { segments } = line;
  while (cursor.i < segments.length && segments[cursor.i].at + segments[cursor.i].len <= from) cursor.i++;
  const runs = [];
  let previous = null;
  for (let i = cursor.i; i < segments.length && segments[i].at < to; i++) {
    const s = segments[i];
    const a = Math.max(from, s.at), b = Math.min(to, s.at + s.len);
    const run = { text: text.slice(a, b) };
    if (s.line !== undefined) { run.line = s.line; run.col = s.fixed ? s.col : s.col + (a - s.at); }
    for (const style of STYLES) if (s[style]) run[style] = true;
    if (s.part) run.part = s.part;
    if (previous && !s.fixed && !previous.fixed && run.line === previous.run.line && run.part === previous.run.part
      && STYLES.every((style) => run[style] === previous.run[style])
      && (run.col === undefined || run.col === previous.run.col + previous.run.text.length)) {
      previous.run.text += run.text;
    } else {
      runs.push(run);
      previous = { run, fixed: s.fixed };
    }
  }
  return runs;
}

/** Spaces for a tab. */
export const TAB = ' '.repeat(TAB_SPACES);

// ---- wrapping --------------------------------------------------------------

const isHigh = (c) => c >= 0xD800 && c <= 0xDBFF;
const isLow = (c) => c >= 0xDC00 && c <= 0xDFFF;

/**
 * Greedy wrapping at spaces. A word longer than the width is broken at the width (never inside
 * a surrogate pair). Trailing spaces are dropped; leading spaces are kept only with `keepLead`,
 * and an indentation as wide as the row is dropped. Linear in the length of the text.
 * @param {string} text
 * @param {number} width cells of the first row
 * @param {number} [nextWidth] cells of the following rows
 * @param {boolean} [keepLead]
 * @returns {[number, number][]} `[from, to)` of each row
 */
export function wrap(text, width, nextWidth = width, keepLead = false) {
  let end = text.length;
  while (end > 0 && text[end - 1] === ' ') end--;
  const skip = (p) => { while (p < end && text[p] === ' ') p++; return p; };
  const rows = [];
  let pos = keepLead ? 0 : skip(0);
  let w = width;
  while (pos < end) {
    let first = pos;
    while (first < pos + w && text[first] === ' ') first++;
    if (first === pos + w) { pos = skip(first); continue; }
    if (end - pos <= w) { rows.push([pos, end]); break; }
    let k = pos + w;
    while (k > first && text[k] !== ' ') k--;
    let to;
    if (k > first) {
      to = k;
      while (text[to - 1] === ' ') to--;
      rows.push([pos, to]);
      pos = skip(k);
    } else {
      to = pos + w;
      if (isHigh(text.charCodeAt(to - 1)) && isLow(text.charCodeAt(to))) to--;
      rows.push([pos, to]);
      pos = to;
    }
    w = nextWidth;
  }
  return rows;
}

// ---- lookup and validation -------------------------------------------------

const onLine = (row, line) => row.src?.line === line || row.runs.some((run) => run.line === line);

/**
 * The rows that show a source line, in page order. The title page is page 0.
 * A line that prints nothing gives an empty list.
 * @param {PageModel} model
 * @param {number} line 1-based source line
 * @returns {{page: number, row: number}[]}
 */
export function rowsForLine(model, line) {
  const found = [];
  const look = (page, rows) => {
    for (const row of rows) if (onLine(row, line)) found.push({ page, row: row.row });
  };
  if (model.titlePage) look(0, model.titlePage.rows);
  for (const page of model.pages) look(page.number, page.rows);
  return found;
}

/**
 * The stats bar text. Pass the localised template. A script with anything on a page never reads
 * as nothing: the smallest shown is `0.1 pages, about 1 min`.
 * @param {{pages: number, pageCount?: number}} stats
 * @param {string} [template]
 * @returns {string} e.g. `4.6 pages, about 5 min`
 */
export function formatEstimate(stats, template = '{pages} pages, about {minutes} min') {
  const pages = stats.pageCount > 0 ? Math.max(0.1, stats.pages) : stats.pages;
  const minutes = pages > 0 ? Math.max(1, Math.round(pages)) : 0;
  return template.replace('{pages}', pages.toFixed(1)).replace('{minutes}', String(minutes));
}

/**
 * Check a PageModel against the rules the renderers rely on (the PDF writer checks the same).
 * @param {PageModel} model
 * @returns {string[]} what is wrong; empty when the model is sound
 */
export function validatePageModel(model) {
  const errors = [];
  const { grid } = model;
  const check = (rows, where) => {
    let previous = -Infinity;
    for (const row of rows) {
      const at = `${where}, row ${row.row}`;
      if (!Number.isInteger(row.row) || row.row < -grid.topRows || row.row >= grid.bodyRows) errors.push(`${at}: row out of range`);
      if (row.row <= previous) errors.push(`${at}: rows not in order or not unique`);
      previous = row.row;
      if (!ROW_KINDS.includes(row.kind)) errors.push(`${at}: unknown kind ${row.kind}`);
      if (row.align !== undefined && row.align !== 'right') errors.push(`${at}: unknown align`);
      const left = row.align === 'right' ? row.col - row.text.length : row.col;
      if (!row.text) errors.push(`${at}: empty row`);
      if (!Number.isInteger(row.col) || left < 0 || left + row.text.length > grid.cols) errors.push(`${at}: outside the page`);
      if (row.runs.map((run) => run.text).join('') !== row.text) errors.push(`${at}: runs do not make the text`);
    }
  };
  if (model.titlePage) check(model.titlePage.rows, 'title page');
  model.pages.forEach((page, i) => {
    if (page.number !== i + 1) errors.push(`page ${i + 1}: wrong number`);
    check(page.rows, `page ${i + 1}`);
  });
  if (model.stats.pageCount !== model.pages.length) errors.push('pageCount does not match the pages');
  return errors;
}

/** The grid header of a model. */
export const modelGrid = (bodyRows) => ({
  cell: GRID.cell, row: GRID.row, topRows: GRID.topRows, bodyRows, cols: GRID.cols,
});
