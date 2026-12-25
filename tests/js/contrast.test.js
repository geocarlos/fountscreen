import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkContrast, PAIRS, readBlock, readThemes, ratio, TEXT } from '../../tools/a11y-contrast.mjs';

const css = fs.readFileSync(new URL('../../src/fountscreen/assets/tokens.css', import.meta.url), 'utf8');

test('every colour pair passes in both themes', () => {
  const bad = checkContrast().filter((r) => !r.ok).map((r) => `${r.theme} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)}`);
  assert.deepEqual(bad, []);
  assert.ok(Math.abs(ratio('#000000', '#ffffff') - 21) < 0.01);
});

// The pairs above say which colours are fine together; this says which colours each button really gets in each state.
const appCss = fs.readFileSync(new URL('../../src/fountscreen/assets/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Each kind of button or control with a label: its tag and classes, and the surfaces it sits on. */
const KINDS = {
  button: { tag: 'button', classes: ['btn'], on: ['bg', 'surface'] },
  primary: { tag: 'a', classes: ['btn', 'primary'], on: ['bg', 'surface'] },
  danger: { tag: 'button', classes: ['btn', 'danger'], on: ['bg', 'surface'] },
  nav: { tag: 'a', classes: ['nav-item'], on: ['bar'] },
  toastClose: { tag: 'button', classes: ['toast-close'], on: ['surface'] },
  skipLink: { tag: 'a', classes: ['skip-link'], on: ['bg'] },
};
const STATES = ['', ':hover', ':active', ':focus', '[aria-pressed="true"]', '[aria-current="page"]'];

/** Every rule of app.css with a single compound selector, in order, with its specificity. */
const RULES = [...appCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m, order) => m[1].split(',').map((s) => s.trim())
  .filter((s) => /^[a-z]*(\.[\w-]+|:[a-z-]+|\[[^\]]+\])*$/i.test(s))
  .map((selector) => {
    const [tag] = /^[a-z]*/i.exec(selector);
    const parts = selector.slice(tag.length).match(/\.[\w-]+|:[a-z-]+|\[[^\]]+\]/g) || [];
    return { tag, parts, body: m[2], weight: parts.length * 1000 + (tag ? 1 : 0), order };
  }));

function colours(kind, state) {
  const has = (part) => (part.startsWith('.') ? kind.classes.includes(part.slice(1)) : part === state);
  const found = RULES.filter((r) => (!r.tag || r.tag === kind.tag) && r.parts.every(has)).sort((a, b) => a.weight - b.weight || a.order - b.order);
  const out = {};
  for (const { body } of found) {
    for (const [, prop, value] of body.matchAll(/(?:^|;)\s*(color|background)\s*:\s*([^;]+)/g)) out[prop] = value.trim();
  }
  const token = (v) => (v === undefined || v === 'transparent' ? null : /^var\(--([\w-]+)\)$/.exec(v)?.[1] ?? assert.fail(`not a token: ${v}`));
  return { fg: token(out.color), bg: token(out.background) };
}

test('every button kind keeps 4.5:1 text in every state, in both themes', () => {
  const themes = readThemes();
  const bad = [];
  for (const [name, kind] of Object.entries(KINDS)) {
    for (const state of STATES) {
      const { fg, bg } = colours(kind, state);
      for (const [theme, tokens] of [['light', themes.light], ['dark', themes.dark]]) {
        for (const back of bg ? [bg] : kind.on) {
          const r = ratio(tokens[fg || 'text'], tokens[back]);
          if (!(r >= TEXT)) bad.push(`${theme} ${name}${state}: ${fg} on ${back} ${r.toFixed(2)}`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(colours(KINDS.primary, ':hover'), { fg: 'on-accent', bg: 'accent-fill-hover' });
});

test('no hover or active rule is left out of the check above', () => {
  const checked = new Set([...Object.values(KINDS).flatMap((k) => k.classes.map((c) => `.${c}`)), '#splitter']); // the splitter has no text
  for (const [selector] of appCss.matchAll(/[^\s,{}][^,{}]*:(?:hover|active)\b/g)) {
    const subject = selector.trim().split(/\s+/).at(-1);
    assert.ok([...checked].some((c) => subject.startsWith(`${c}:`) || subject.startsWith(`${c}.`)), selector);
  }
});

test('the page pairs are covered', () => {
  for (const [fg, bg] of [['ink', 'paper'], ['ink', 'page-read'], ['page-error', 'paper'], ['page-warn', 'paper'], ['page-info', 'paper']]) {
    assert.ok(PAIRS.some((p) => p[0] === fg && p[1] === bg), `${fg} on ${bg}`);
  }
});

test('paper, ink and the page marks are the same in both themes: no dark block redeclares them', () => {
  for (const selector of [':root[data-theme="dark"]', ':root[data-theme="auto"]']) {
    assert.deepEqual(Object.keys(readBlock(css, selector)).filter((k) => /^(paper|ink|page-)/.test(k)), [], selector);
  }
  assert.equal(css.match(/--paper:/g).length, 1);
  assert.equal(css.match(/--ink:/g).length, 1);
  const { light, dark } = readThemes();
  assert.deepEqual([light.paper, light.ink], [dark.paper, dark.ink]);
});

test('the two dark blocks are identical', () => {
  assert.deepEqual(readBlock(css, ':root[data-theme="dark"]'), readBlock(css, ':root[data-theme="auto"]'));
  assert.notEqual(readBlock(css, ':root').bg, readBlock(css, ':root[data-theme="dark"]').bg);
});
