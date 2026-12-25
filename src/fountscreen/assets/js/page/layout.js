// Every number of the page layout (app plan 5.3). Plain ES module, no DOM, no globals, no I/O.
// Columns and widths are in cells (Courier 12 pt: one UTF-16 unit is one cell), rows in lines.
// The layout is the common US Letter one; A4 exists only in the PDF writer, on the same grid.

/** The page grid: 85 x 66 cells, `cell` and `row` in points, `topRows` above the body. */
export const GRID = Object.freeze({ cell: 7.2, row: 12, cols: 85, pageRows: 66, topRows: 6, bottomRows: 6 });

/** Body rows per page. The only place this number is written (review 02a finding 2). */
export const LINES_PER_PAGE = 54;

const box = (col, width) => Object.freeze({ col, width });

/** Left edge and width of each element. */
export const BOXES = Object.freeze({
  action: box(15, 60),
  scene_heading: box(15, 60),
  character: box(37, 38),
  dialogue: box(25, 35),
  lyric: box(25, 35),
  parenthetical: box(31, 24),
  centered: box(15, 60), // centred on column 45
});

/** Transitions are right-aligned: `right` is the right-edge cell. */
export const TRANSITION = Object.freeze({ right: 71, width: 16 });

/** Column of `(MORE)`: the character-cue column. */
export const MORE_COL = 37;

/** Dual dialogue: two boxes; cue and parenthetical are offsets from the box's left edge. */
export const DUAL = Object.freeze({ leftCol: 15, rightCol: 45, width: 28, cueOffset: 9, parenOffset: 4, parenWidth: 20 });

/**
 * Scene numbers: left cell of each copy, and the longest number printed. A left number too long
 * to end before `leftEnd` starts further left.
 */
export const SCENE_NUMBER = Object.freeze({ leftCol: 9, leftEnd: 14, rightCol: 76, maxLength: 9 });

/** `N.` right-aligned in the header, from page `firstPage` on. */
export const PAGE_NUMBER = Object.freeze({ right: 75, row: -3, firstPage: 2 });

/** Blank rows before each element (a whole speech is spaced as its cue). Others have none. */
export const SPACE_BEFORE = Object.freeze({
  scene_heading: 2, action: 1, character: 1, transition: 1, centered: 1, dual: 1, lyric: 1,
});

/**
 * Title page. `row` is the title's body row, `gap` the row distance from one centred block to the
 * next. Contact and other keys sit bottom-left, the draft date bottom-right; `leftWidth` applies
 * when there is a draft date to leave room for.
 */
export const TITLE_PAGE = Object.freeze({ row: 16, gap: 2, left: 15, leftWidth: 39, width: 60, right: 75, rightWidth: 20 });

/** A tab is printed as this many spaces. */
export const TAB_SPACES = 4;
