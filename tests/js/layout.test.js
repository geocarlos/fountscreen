import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as layout from '../../src/fountscreen/assets/js/page/layout.js';

const PAGE_DIR = new URL('../../src/fountscreen/assets/js/page/', import.meta.url);

test('the grid is 85 x 66 cells with 6 rows above and below 54 body rows', () => {
  assert.deepEqual(layout.GRID, { cell: 7.2, row: 12, cols: 85, pageRows: 66, topRows: 6, bottomRows: 6 });
  assert.equal(layout.LINES_PER_PAGE, 54);
  assert.equal(layout.GRID.topRows + layout.LINES_PER_PAGE + layout.GRID.bottomRows, layout.GRID.pageRows);
});

test('element columns and widths', () => {
  const boxes = Object.fromEntries(Object.entries(layout.BOXES).map(([k, b]) => [k, [b.col, b.col + b.width]]));
  assert.deepEqual(boxes, {
    action: [15, 75], scene_heading: [15, 75], character: [37, 75], dialogue: [25, 60], lyric: [25, 60],
    parenthetical: [31, 55], centered: [15, 75],
  });
  assert.equal(layout.BOXES.centered.col + layout.BOXES.centered.width / 2, 45);
  assert.deepEqual([layout.TRANSITION.right - layout.TRANSITION.width, layout.TRANSITION.right], [55, 71]);
  assert.equal(layout.MORE_COL, 37);
  assert.deepEqual(layout.DUAL, { leftCol: 15, rightCol: 45, width: 28, cueOffset: 9, parenOffset: 4, parenWidth: 20 });
  assert.deepEqual([layout.SCENE_NUMBER.leftCol, layout.SCENE_NUMBER.rightCol], [9, 76]);
  assert.equal(layout.SCENE_NUMBER.rightCol + layout.SCENE_NUMBER.maxLength, layout.GRID.cols);
  assert.deepEqual(layout.PAGE_NUMBER, { right: 75, row: -3, firstPage: 2 });
});

test('vertical spacing and title page rows', () => {
  assert.deepEqual(layout.SPACE_BEFORE,
    { scene_heading: 2, action: 1, character: 1, transition: 1, centered: 1, dual: 1, lyric: 1 });
  assert.deepEqual(layout.TITLE_PAGE,
    { row: 16, gap: 2, left: 15, leftWidth: 39, width: 60, right: 75, rightWidth: 20 });
  assert.equal(layout.TAB_SPACES, 4);
});

test('the page length is written once, in layout.js', () => {
  for (const file of fs.readdirSync(PAGE_DIR)) {
    const found = fs.readFileSync(new URL(file, PAGE_DIR), 'utf8').match(/\b5[45]\b/g) || [];
    // layout.js: LINES_PER_PAGE, and nothing else
    assert.deepEqual(found, file === 'layout.js' ? ['54'] : [], file);
  }
});
