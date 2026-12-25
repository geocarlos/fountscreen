// Static rules for the shipped page: the strict CSP (no inline style or script), no HTML-string writing outside the
// compiled-lesson renderer (not written yet), nothing remote, and every UI string from en.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = fileURLToPath(new URL('../../src/fountscreen/assets/', import.meta.url));
const read = (p) => fs.readFileSync(path.join(assets, p), 'utf8');
const html = read('index.html');

function files(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full, ext) : ext.some((x) => e.name.endsWith(x)) ? [full] : [];
  });
}
// content/ is generated: its own lint covers it.
const shipped = files(assets, ['.js', '.html']).filter((f) => !path.relative(assets, f).startsWith('content'));

/** The one file that may write HTML strings (task 29); it does not exist yet. */
const HTML_WRITERS = [];
const FORBIDDEN = [
  ['setAttribute of style', /setAttribute(NS)?\([^)]*['"`]style['"`]/],
  ['built attribute name', /setAttribute(NS)?\(\s*['"`][^'"`)]*['"`]\s*\+/],
  ['built property name', /\[\s*['"`]\w*['"`]\s*\+\s*['"`]/],
  ['style by property', /\[\s*['"`]style['"`]\s*\]|\.style\s*=(?!=)/],
  ['unquoted style attribute', /<[a-z][^<>]*\sstyle\s*=/i],
  ['filter on an element', /\.style\.filter|setProperty\(\s*['"`](backdrop-)?filter/],
  ['style attribute', /\sstyle\s*=\s*["'`]/i],
  ['cssText', /cssText/],
  ['<style>', /<style[\s>/]|createElement\(\s*['"`]style['"`]/i],
  ['remote URL', /(https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9-]+\.[a-z]{2,}/i],
  ['eval', /\beval\s*\(|new Function\b/],
];
const HTML_STRINGS = /innerHTML|outerHTML|setHTMLUnsafe|parseHTMLUnsafe|insertAdjacentHTML|createContextualFragment|document\.write|DOMParser/;

test('shipped JS and HTML break none of the static rules', () => {
  assert.ok(shipped.length > 20, `only ${shipped.length} files`);
  for (const f of shipped) {
    const src = fs.readFileSync(f, 'utf8');
    for (const [what, re] of FORBIDDEN) assert.doesNotMatch(src, re, `${what} in ${f}`);
    if (!HTML_WRITERS.includes(path.relative(assets, f).replaceAll('\\', '/'))) assert.doesNotMatch(src, HTML_STRINGS, f);
  }
});

test('the static rules catch what they are for', () => {
  const bad = ["el['style'] = v", 'el.style = v', "el.setAttribute('sty' + 'le', v)", "el['inner' + 'HTML'] = v", '<p style=color:red>',
    "el.style.filter = 'brightness(2)'", "el.setAttribute('style', x)", '<p style="x">', 'el.style.cssText = y', '<style>', "createElement('style')",
    "fetch('https://example.com/x')", "src: url('//fonts.example.com/a')", 'eval(x)'];
  for (const sample of bad) assert.ok(FORBIDDEN.some(([, re]) => re.test(sample)), sample);
  for (const sample of ['el.setHTMLUnsafe(v)', 'Document.parseHTMLUnsafe(v)']) assert.match(sample, HTML_STRINGS);
  for (const fine of ["el.setAttribute('href', '#i-' + id)", 'if (a.style === b)', "el.style.setProperty('--w', w)", '// a comment', "'http://www.w3.org/2000/svg'"]) {
    assert.ok(!FORBIDDEN.some(([, re]) => re.test(fine)), fine);
  }
});

/** UI text written into a script instead of en.json: a literal with a letter in it, given to something that shows it. */
const ENGLISH = new RegExp('(?:\\b(?:textContent|title|placeholder|alt|ariaLabel)\\s*=(?!=)|\\b(?:text|confirmLabel|cancelLabel|body):'
  + '|\\b(?:createTextNode|showToast|announce|showFatal|alert|confirm)\\(|setAttribute\\(\\s*[\'"](?:aria-label|title|placeholder|alt)[\'"]\\s*,)'
  + '\\s*([\'"`])(?:(?!\\1|\\$\\{).)*[A-Za-z]{2}(?:(?!\\1).)*\\1', 'g');
/** The two messages that must work when en.json cannot be had. */
const FALLBACKS = ['The app could not load its text. Please restart it.', 'The app could not start.'];

/** Text a reader would see in the markup itself. */
function htmlText(markup) {
  const bare = markup.replace(/<!--[\s\S]*?-->|<title>FountScreen<\/title>/g, '');
  return [...bare.matchAll(/>([^<>]*[A-Za-z][^<>]*)</g), ...bare.matchAll(/\s(?:aria-label|title|alt|placeholder)="([^"]*[A-Za-z][^"]*)"/g)]
    .map((m) => m[1].trim());
}

test('shipped JS and HTML hold no UI text of their own', () => {
  assert.deepEqual(htmlText(html), []);
  for (const f of shipped.filter((x) => x.endsWith('.js') && !x.endsWith('bridge-mock.js'))) {
    // a check's `example:` line is arguments for the registry's tests and the spec, never shown
    let src = fs.readFileSync(f, 'utf8');
    if (path.relative(assets, f).replaceAll('\\', '/').startsWith('js/checks/')) src = src.replace(/^\s*example: .*$/gm, '');
    const found = [...src.matchAll(ENGLISH)].map((m) => m[0]).filter((s) => !FALLBACKS.some((ok) => s.includes(ok)));
    assert.deepEqual(found, [], f);
  }
});

test('the text rules catch what they are for', () => {
  for (const bad of ["el.textContent = 'Save'", "h('p', { text: 'No scripts yet' })", "showToast('Saved.')", 'announce(`Zoom ${p}%`)',
    "el.setAttribute('aria-label', 'Close')", "{ confirmLabel: 'Delete' }"]) assert.match(bad, new RegExp(ENGLISH.source), bad);
  for (const fine of ["el.textContent = ''", "h('p', { text: t('a.b') })", "button.textContent = '\\u00d7'", 'h("p", { text: `${n}%` })',
    "if (el.title === 'x')"]) assert.doesNotMatch(fine, new RegExp(ENGLISH.source), fine);
  assert.deepEqual(htmlText('<p data-i18n="a"></p><button title="Close">Save</button>'), ['Save', 'Close']);
});

test('no stylesheet filters an element: a filter changes text colours the contrast test cannot see', () => {
  for (const f of files(assets, ['.css'])) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /(^|[;{\s])(backdrop-)?filter\s*:/m, f);
});

test('stylesheets load nothing remote', () => {
  for (const f of files(assets, ['.css'])) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /@import|url\(\s*["']?(https?:)?\/\//i, f);
});

test('index.html has no inline script or handler, only module scripts, and every file it names exists', () => {
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /type="module"/);
    assert.match(attrs, /\bsrc="[^"]+"/);
    assert.equal(body.trim(), '');
  }
  for (const [, ref] of html.matchAll(/(?:href|src)="([^"#:]+)"/g)) assert.ok(fs.existsSync(path.join(assets, ref)), ref);
  for (const [, ref] of read('tokens.css').matchAll(/url\("([^"]+)"\)/g)) assert.ok(fs.existsSync(path.join(assets, ref)), ref);
  assert.ok(fs.existsSync(path.join(assets, 'fonts', 'OFL.txt')));
});

test('index.html has the landmarks and the live region', () => {
  for (const re of [/<header\b/, /<nav\b/, /<main\b/, /<aside\b/, /id="live"[^>]*aria-live="polite"/, /class="skip-link"/]) assert.match(html, re);
});

test('only the chrome is unselectable', () => {
  const rules = [...read('app.css').matchAll(/([^{}]+)\{[^}]*user-select:\s*none/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim());
  assert.deepEqual(rules, ['body.resizing', '#topbar, #splitter, button, .btn, summary']);
});

test('the pure part of core/ and the router import no DOM at load', async () => {
  for (const f of ['js/shell/router.js', 'js/core/i18n.js', 'js/core/store.js', 'js/core/motion.js', 'js/bridge.js', 'js/bridge-mock.js', 'js/shell/app.js']) {
    await import(new URL(`../../src/fountscreen/assets/${f}`, import.meta.url));
  }
});
