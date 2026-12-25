// From a position in a spoken turn to the source, and from the source to the page rows. Plain
// ES module: no DOM, no globals, no I/O (task 37 adds the DOM side).

/**
 * A stretch of one source line: columns [col, col + length).
 * @typedef {{line: number, col: number, length: number, elementIndex: number}} SourceRange
 */

/** Index of the first segment that ends after spoken character `k`. */
function segmentAt(map, k) {
  let lo = 0, hi = map.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (map[mid].to <= k) lo = mid + 1; else hi = mid;
  }
  return lo;
}

const isHigh = (c) => c >= 0xD800 && c <= 0xDBFF;
const isLow = (c) => c >= 0xDC00 && c <= 0xDFFF;

/**
 * The spoken stretch a `boundary` event means: inside the text, not splitting a surrogate pair,
 * and reaching to the next space when the engine gives no length.
 * @param {string} text
 * @param {number} charIndex
 * @param {number} [charLength]
 * @returns {[number, number]|null} `[from, to)`, or null when the index is not in the text
 */
export function spokenSpan(text, charIndex, charLength) {
  if (!Number.isInteger(charIndex) || charIndex < 0 || charIndex >= text.length) return null;
  let from = charIndex;
  if (from && isLow(text.charCodeAt(from)) && isHigh(text.charCodeAt(from - 1))) from--;
  let to;
  if (Number.isInteger(charLength) && charLength > 0) to = Math.min(text.length, charIndex + charLength);
  else {
    to = text.indexOf(' ', charIndex);
    if (to < 0) to = text.length;
    if (to <= from) to = from + 1;
  }
  if (to < text.length && isLow(text.charCodeAt(to)) && isHigh(text.charCodeAt(to - 1))) to++;
  return [from, to];
}

/**
 * Where a spoken stretch of a turn was typed. A stretch that runs over several lines is cut to
 * the first one.
 * @param {import('./turns.js').Turn} turn
 * @param {number} charIndex
 * @param {number} [charLength]
 * @returns {SourceRange|null}
 */
export function locate(turn, charIndex, charLength) {
  const span = spokenSpan(turn.text, charIndex, charLength);
  if (!span) return null;
  const [from, to] = span;
  const { map } = turn;
  let i = segmentAt(map, from);
  if (i === map.length) i--; // a synthesised full stop at the very end
  if (i < 0) return null;
  const first = map[i];
  const col = first.whole || from <= first.from ? first.col
    : Math.min(first.endCol - 1, first.col + (from - first.from));
  let end = col + 1;
  for (; i < map.length && map[i].line === first.line && (map[i] === first || map[i].from < to); i++) {
    const s = map[i];
    end = Math.max(end, s.whole || to >= s.to ? s.endCol : s.col + (to - s.from));
  }
  return { line: first.line, col, length: end - col, elementIndex: first.elementIndex };
}

/**
 * Everything a turn was typed as, one range per source line.
 * @param {import('./turns.js').Turn} turn
 * @returns {SourceRange[]}
 */
export function turnRanges(turn) {
  const ranges = [];
  for (const s of turn.map) {
    const last = ranges[ranges.length - 1];
    if (last && last.line === s.line) {
      const end = Math.max(last.col + last.length, s.endCol);
      last.col = Math.min(last.col, s.col);
      last.length = end - last.col;
    } else ranges.push({ line: s.line, col: s.col, length: s.endCol - s.col, elementIndex: s.elementIndex });
  }
  return ranges;
}

/**
 * The page runs by source line, so that looking up a word does not walk every page. Build it
 * once for a PageModel. The title page is page 0.
 * @param {{titlePage?: {rows: object[]}|null, pages: {number: number, rows: object[]}[]}} model
 * Runs of spaces only are left out (an expanded tab is several cells typed at one column);
 * `blank` counts the cells of those just before a run.
 * @returns {Map<number, {page: number, row: number, col: number, at: number, length: number,
 *   blank: number}[]>}
 */
export function pageIndex(model) {
  const index = new Map();
  const add = (page, rows) => {
    for (const row of rows) {
      let at = 0; // offset in row.text: the runs make up the text
      let blank = 0;
      for (const run of row.runs) {
        if (run.line !== undefined && !run.text.trim()) blank += run.text.length;
        else {
          if (run.line !== undefined) {
            let list = index.get(run.line);
            if (!list) index.set(run.line, list = []);
            list.push({ page, row: row.row, col: run.col, at, length: run.text.length, blank });
          }
          blank = 0;
        }
        at += run.text.length;
      }
    }
  };
  if (model.titlePage) add(0, model.titlePage.rows);
  for (const page of model.pages) add(page.number, page.rows);
  return index;
}

/**
 * The page stretches that show a source range: characters [from, to) of a row's text. Empty
 * when the range is not printed.
 * @param {ReturnType<typeof pageIndex>} index
 * @param {SourceRange} range
 * @returns {{page: number, row: number, from: number, to: number}[]}
 */
export function pageRanges(index, range) {
  const found = [];
  const end = range.col + range.length;
  for (const run of index.get(range.line) || []) {
    const a = Math.max(range.col, run.col), b = Math.min(end, run.col + run.length);
    if (a >= b) continue;
    const from = run.at + a - run.col, to = run.at + b - run.col;
    const last = found[found.length - 1];
    // join across the blank cells between two runs of one row
    if (last && last.page === run.page && last.row === run.row
      && (last.to === from || (from === run.at && last.to === from - run.blank))) last.to = to;
    else found.push({ page: run.page, row: run.row, from, to });
  }
  return found;
}
