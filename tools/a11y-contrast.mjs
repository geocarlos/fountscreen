#!/usr/bin/env node
// Contrast ratios of the design-token colour pairs, for both themes, plus the marks drawn on the
// white page. Text pairs need 4.5:1 (WCAG 1.4.3), UI components, focus rings, marks need 3:1
// (WCAG 1.4.11). `tests/js/contrast.test.js` fails when a pair is below its minimum.
//   node tools/a11y-contrast.mjs        prints the table and exits 1 when a pair fails
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKENS_CSS = fileURLToPath(new URL('../src/fountscreen/assets/tokens.css', import.meta.url));

/** Text on a background: 4.5:1. UI and graphics: 3:1. */
export const TEXT = 4.5;
export const UI = 3;
/** Two colours that must be told apart by lightness as well as hue. */
export const DISTINCT = 1.5;

/** [foreground token, background token, minimum ratio, what it is]. */
export const PAIRS = [
  ['text', 'bg', TEXT, 'body text'], ['text', 'surface', TEXT, 'text on panels'], ['text', 'surface-2', TEXT, 'text on raised panels'],
  ['text-muted', 'bg', TEXT, 'muted text'], ['text-muted', 'surface', TEXT, 'muted text on panels'], ['text-muted', 'surface-2', TEXT, 'muted text on raised panels'],
  ['accent', 'bg', TEXT, 'links'], ['accent', 'surface', TEXT, 'links on panels'], ['accent', 'surface-2', TEXT, 'links on raised panels'],
  ['on-accent', 'accent-fill', TEXT, 'primary buttons, skip link, selected buttons (navy on amber in dark, white on the deep brand orange in light)'],
  ['on-accent', 'accent-fill-hover', TEXT, 'primary buttons under the pointer'],
  ['accent-fill-hover', 'bg', UI, 'hovered primary button fill against the page'], ['accent-fill-hover', 'surface', UI, 'hovered primary button fill on panels'],
  ['accent-fill', 'bg', UI, 'primary button fill against the page'], ['accent-fill', 'surface', UI, 'primary button fill on panels'],
  // The top bar has its own surface token (--bar); --brand is the bright #ff5722, used only for graphics that carry no text.
  ['text', 'bar', TEXT, 'top bar text'], ['text-muted', 'bar', TEXT, 'muted text in the top bar'], ['accent', 'bar', TEXT, 'links in the top bar'],
  ['brand', 'bar', UI, 'active-tab underline in the top bar'], ['accent-fill', 'bar', UI, 'primary button fill in the top bar'],
  ['border-ui', 'bar', UI, 'control borders in the top bar'], ['focus', 'bar', UI, 'focus ring in the top bar'],
  ['brand', 'bg', UI, 'progress ring arc on the page'], ['brand', 'surface', UI, 'progress ring arc on a module card'],
  // The primary button's edge is its --accent border: it carries the boundary where the deep fill alone is under 3:1 (dark raised panels).
  ['accent', 'surface', UI, 'primary button border on panels'], ['accent', 'surface-2', UI, 'primary button border on raised panels'], ['accent', 'bar', UI, 'primary button border in the top bar'],
  ['text-muted', 'bg', UI, 'no-sound notice icon on the page'], ['text-muted', 'surface', UI, 'no-sound notice icon on panels'],
  ['danger', 'bg', TEXT, 'error text'], ['danger', 'surface', TEXT, 'error text on panels'], ['danger', 'surface-2', TEXT, 'error text on raised panels'],
  ['success', 'bg', TEXT, 'success text'], ['success', 'surface', TEXT, 'success text on panels'], ['success', 'surface-2', TEXT, 'success text on raised panels'],
  ['warning', 'bg', TEXT, 'warning text'], ['warning', 'surface', TEXT, 'warning text on panels'], ['warning', 'surface-2', TEXT, 'warning text on raised panels'],
  // Distinctness (not WCAG): danger must not read as the accent or as body text.
  ['danger', 'accent', DISTINCT, 'danger apart from the accent'], ['danger', 'text', DISTINCT, 'danger apart from body text'],
  ['border-ui', 'bg', UI, 'control borders'], ['border-ui', 'surface', UI, 'control borders on panels'], ['border-ui', 'surface-2', UI, 'control borders on raised panels'],
  ['focus', 'bg', UI, 'focus ring'], ['focus', 'surface', UI, 'focus ring on panels'], ['focus', 'surface-2', UI, 'focus ring on raised panels'],
  // Decorative marks taken from the video tutorials: the bar beside headings and the speaker colours on lesson boxes.
  ['mark', 'bg', UI, 'heading bar on the page'], ['mark', 'surface', UI, 'heading bar in the lesson pane'],
  ['tone-def', 'surface', UI, 'key point edge'], ['tone-def', 'surface-2', UI, 'key point edge on its raised panel'],
  ['tone-tip', 'bg', UI, 'hint edge'], ['tone-tip', 'surface', UI, 'hint edge on panels'],
  ['tone-intro', 'surface', UI, 'objectives edge in the lesson pane'], ['tone-intro', 'bg', UI, 'objectives edge on the page'],
  // The speakers' round letter badges, the boxes' tinted fills, and the module colours (card strip and progress arc).
  ['on-tone', 'tone-def', TEXT, 'Finch badge letter'], ['on-tone', 'tone-tip', TEXT, 'Leo badge letter'], ['on-tone', 'tone-intro', TEXT, 'Aria badge letter'],
  ['tone-def', 'tint-def', UI, 'key point bar on its fill'], ['tone-tip', 'tint-tip', UI, 'hint bar on its fill'], ['tone-intro', 'tint-intro', UI, 'objectives bar on its fill'],
  ['text', 'tint-def', TEXT, 'key point text'], ['text', 'tint-tip', TEXT, 'hint text'], ['text', 'tint-intro', TEXT, 'objectives text'],
  ['text-muted', 'tint-def', TEXT, 'muted text in a key point'], ['accent', 'tint-def', TEXT, 'links in a key point'],
  ['accent', 'tint-tip', TEXT, 'links in a hint'], ['accent', 'tint-intro', TEXT, 'links in the objectives'],
  ['hue-1', 'surface', UI, 'module colour 1 on a card'], ['hue-2', 'surface', UI, 'module colour 2 on a card'], ['hue-3', 'surface', UI, 'module colour 3 on a card'],
  ['hue-4', 'surface', UI, 'module colour 4 on a card'], ['hue-5', 'surface', UI, 'module colour 5 on a card'], ['hue-6', 'surface', UI, 'module colour 6 on a card'],
  ['accent-fill', 'surface-2', UI, 'primary button fill on raised panels'], ['on-tone', 'success', TEXT, 'done-step pill text'],
  // The page preview: white paper with black ink in both themes (these tokens are declared once).
  ['ink', 'paper', TEXT, 'page text'], ['page-muted', 'paper', TEXT, '(MORE) and (CONT\'D) on the page'],
  ['ink', 'page-read', TEXT, 'read-along highlight'], ['ink', 'page-caret', TEXT, 'caret line highlight'],
  ['page-error', 'paper', UI, 'error mark on the page'], ['page-warn', 'paper', UI, 'warning mark on the page'],
  ['page-info', 'paper', UI, 'info mark on the page'], ['page-focus', 'paper', UI, 'focus ring on the page'],
];

/**
 * Read the colour tokens of one `tokens.css` block.
 * @param {string} css
 * @param {string} selector e.g. `:root` or `:root[data-theme="dark"]`
 * @returns {Record<string,string>}
 */
export function readBlock(css, selector) {
  const start = css.indexOf(selector + ' {');
  if (start < 0) throw new Error(`tokens.css has no block ${selector}`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** @param {string} hex `#rrggbb` @returns {number} relative luminance (WCAG 2.x) */
export function luminance(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @returns {number} contrast ratio, 1 to 21 */
export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Both themes' token maps. A dark block only overrides: what it does not declare (paper, ink, page marks) comes from `:root`.
 * @param {string} [css] defaults to the real `tokens.css`
 * @returns {{light: Record<string,string>, dark: Record<string,string>, auto: Record<string,string>}}
 */
export function readThemes(css = fs.readFileSync(TOKENS_CSS, 'utf8')) {
  const light = readBlock(css, ':root');
  return { light, dark: { ...light, ...readBlock(css, ':root[data-theme="dark"]') }, auto: { ...light, ...readBlock(css, ':root[data-theme="auto"]') } };
}

/**
 * Every pair in both themes.
 * @param {{light: Record<string,string>, dark: Record<string,string>}} [themes]
 * @returns {Array<{theme:string, fg:string, bg:string, min:number, what:string, ratio:number, ok:boolean}>}
 */
export function checkContrast(themes = readThemes()) {
  const rows = [];
  for (const theme of ['light', 'dark']) {
    for (const [fg, bg, min, what] of PAIRS) {
      const r = ratio(themes[theme][fg], themes[theme][bg]);
      rows.push({ theme, fg, bg, min, what, ratio: r, ok: r >= min });
    }
  }
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = checkContrast();
  for (const r of rows) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.theme.padEnd(5)} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} (needs ${r.min}) ${r.what}`);
  }
  const bad = rows.filter((r) => !r.ok);
  console.log(bad.length ? `${bad.length} pair(s) below target` : `all ${rows.length} pairs pass`);
  process.exit(bad.length ? 1 : 0);
}
