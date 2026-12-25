import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setStrings, setStrict, t, translateDom } from '../../src/fountscreen/assets/js/core/i18n.js';
import { SHORTCUT_ROWS } from '../../src/fountscreen/assets/js/shell/shortcuts-model.js';
import { messageKeys } from '../../src/fountscreen/assets/js/checks/index.js';

const assets = fileURLToPath(new URL('../../src/fountscreen/assets/', import.meta.url));
const read = (p) => fs.readFileSync(path.join(assets, p), 'utf8');
const en = JSON.parse(read('strings/en.json'));

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? jsFiles(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
}

/** Keys built at run time, listed here so a missing one still fails. */
const BUILT = [
  ...messageKeys(), // the check messages; check-messages.test.js holds them to the registry
  ...SHORTCUT_ROWS.map((r) => `shortcuts.row.${r.id}`),
  ...['auto', 'light', 'dark'].map((v) => `settings.theme.${v}`),
  ...['auto', 'on', 'off'].map((v) => `settings.reduced_motion.${v}`),
  'settings.theme.label', 'settings.reduced_motion.label',
  ...['home', 'sandbox', 'library', 'prompts', 'cheatsheet', 'settings'].map((v) => `view.${v}.title`),
  ...['sandbox', 'library', 'project', 'prompts', 'cheatsheet'].map((v) => `view.${v}.body`),
  ...['error', 'info', 'warning'].map((v) => `editor.severity.${v}`),
];

test('every string key used by the shell exists, and every string is used', () => {
  setStrings(en);
  const sections = Object.keys(en).join('|');
  const used = new Set(BUILT);
  const sources = [read('index.html'), ...jsFiles(path.join(assets, 'js')).filter((f) => !f.includes('fountain')).map((f) => fs.readFileSync(f, 'utf8'))];
  for (const src of sources) {
    for (const m of src.matchAll(new RegExp(`['"]((?:${sections})(?:\\.\\w+)+)['"]`, 'g'))) used.add(m[1]);
  }
  for (const key of used) assert.notEqual(t(key), key);
  const flat = (o, prefix) => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [prefix + k] : flat(v, `${prefix}${k}.`)));
  assert.deepEqual(flat(en, '').filter((k) => !used.has(k)), []);
});

test('keys are sorted, so parallel tasks rarely collide', () => {
  const check = (o, where) => {
    assert.deepEqual(Object.keys(o), Object.keys(o).sort(), where);
    for (const [k, v] of Object.entries(o)) if (typeof v === 'object') check(v, `${where}.${k}`);
  };
  check(en, 'en');
});

test('no text claims the machine sends nothing', () => {
  assert.doesNotMatch(read('strings/en.json'), /(machine|computer|device) sends|nothing leaves/i);
});

test('t() fills placeholders, takes flat keys, and returns the key for a gap outside tests', () => {
  setStrings({ a: { b: 'Hi {name}, {n} left, {x}' }, 'c.d': 'flat' });
  assert.equal(t('a.b', { name: 'Ann', n: 3 }), 'Hi Ann, 3 left, {x}');
  assert.equal(t('c.d'), 'flat');
  assert.throws(() => t('a.missing'), /missing string/);
  assert.throws(() => t('toString'), /missing string/);
  setStrict(false);
  try {
    assert.equal(t('a.missing'), 'a.missing');
    assert.equal(t('a'), 'a');
  } finally { setStrict(null); }
});

test('translateDom fills text and aria-label', () => {
  setStrings({ x: 'Hello', y: 'Nav' });
  const el = (attrs) => ({ attrs, textContent: '', getAttribute: (k) => attrs[k], setAttribute(k, v) { attrs[k] = v; } });
  const a = el({ 'data-i18n': 'x' });
  const b = el({ 'data-i18n-label': 'y' });
  translateDom({ querySelectorAll: (sel) => (sel === '[data-i18n]' ? [a] : [b]) });
  assert.equal(a.textContent, 'Hello');
  assert.equal(b.attrs['aria-label'], 'Nav');
});
