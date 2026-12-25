// `npm run smoke`: loads the app in headless Edge from the real server, under the real Content-Security-Policy, with
// the in-memory bridge (`?mock=1`), and drives it over the DevTools protocol. It fails on any console error, uncaught
// exception, failed load or `securitypolicyviolation`. Run by hand and by the reviewer, not part of CI.
//
// It starts its own server and its own Edge with a temporary profile, prints their PIDs and stops only those.
// Usage: node tools/smoke-cdp.mjs [--browser <msedge.exe>] [--shots <folder for screenshots>]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BROWSERS = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'];
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = arg('--shots');

// The server runs until its stdin closes, so it cannot outlive this script.
const SERVER = 'import os, sys\nfrom fountscreen.server import AppServer\ns = AppServer(); s.start()\n'
  + 'print(os.getpid(), s.page_url(), flush=True)\nsys.stdin.read()\ns.stop()\n';

async function until(what, fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}

function startServer() {
  const venv = path.join(root, '.venv', 'Scripts', 'python.exe');
  const child = spawn(fs.existsSync(venv) ? venv : 'python', ['-c', SERVER],
    { cwd: root, env: { ...process.env, PYTHONPATH: path.join(root, 'src') }, stdio: ['pipe', 'pipe', 'inherit'] });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`the server exited early (${code})`)));
    child.stdout.once('data', (data) => {
      const [pid, url] = String(data).trim().split(' ');
      resolve({ child, pid, url });
    });
  });
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('DevTools connection failed')); });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } else listeners.forEach((fn) => fn(m));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { send, on: (fn) => listeners.push(fn), close: () => ws.close() };
}

const browserPath = arg('--browser') || BROWSERS.find((p) => fs.existsSync(p));
if (!browserPath) { console.error('no Edge found: pass --browser <path to msedge.exe>'); process.exit(1); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fountscreen-smoke-'));
let server;
let edge;
let page;
let failed = false;
const errors = []; // console errors, exceptions, failed loads
const consoleLines = [];
const started = Date.now();

try {
  server = await startServer();
  edge = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', 'about:blank'], { stdio: 'ignore' });
  console.log(`server PID ${server.pid}, Edge PID ${edge.pid}`);

  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await until('the DevTools port', () => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  const target = await until('a page', async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'));
  page = await connect(target.webSocketDebuggerUrl);

  page.on((m) => {
    const p = m.params;
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = p.args.map((a) => a.value ?? a.description ?? '').join(' ');
      consoleLines.push(text);
      if (p.type === 'error' || p.type === 'assert') errors.push(`console.${p.type}: ${text}`);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push(`exception: ${p.exceptionDetails.exception?.description || p.exceptionDetails.text}`);
    } else if (m.method === 'Log.entryAdded' && p.entry.level === 'error') {
      errors.push(`${p.entry.source}: ${p.entry.text} ${p.entry.url || ''}`);
    }
  });
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Page.enable');
  // Injected by DevTools, so the page's policy does not apply to it; it sees violations from the first byte on.
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.effectiveDirective));',
  });

  const run = async (expression) => {
    const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  };
  const check = (ok, what) => { if (!ok) throw new Error(`check failed: ${what}`); console.log(`ok  ${what}`); };
  const size = (width, height) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const key = async (k, code, vk, text) => {
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  };
  const open = async (query) => {
    await page.send('Page.navigate', { url: `${server.url}${query}` });
    await until(`the app at ${query}`, () => run('!!document.body && document.body.dataset.ready === "true"').catch(() => false));
    await run('document.fonts.ready.then(() => true)');
  };
  const go = async (hash) => {
    await run(`location.hash = ${JSON.stringify(hash)}`);
    await until(hash, () => run(`location.hash === ${JSON.stringify(hash)}`));
    await sleep(80);
  };
  const violations = () => run('window.__csp.join(",")');
  const rootStyle = (name) => run(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim()`);
  const bodyBg = () => run('getComputedStyle(document.body).backgroundColor');

  await size(1280, 800);
  await open('?mock=1');
  const csp = await fetch(server.url).then((r) => r.headers.get('content-security-policy'));
  check(/style-src 'self';/.test(csp), 'the page is served with the strict policy');
  check(await run('document.fonts.check(\'16px "Plus Jakarta Sans"\') && [...document.fonts].some((f) => f.status === "loaded")'), 'the UI font is loaded');
  check(await run('document.querySelector("h1").textContent === "Course" && /not built/.test(document.querySelector("#main .notice").textContent)'), 'home shows the "course not built" notice');
  check(await run('getComputedStyle(document.querySelector("#topbar")).userSelect === "none" && getComputedStyle(document.querySelector("#main h1")).userSelect !== "none"'), 'chrome is unselectable, content is selectable');

  const routes = ['#/lesson/m1-l1/1', '#/sandbox', '#/library', '#/project/My%20Film', '#/prompts', '#/cheatsheet', '#/settings', '#/home'];
  for (const hash of routes) {
    await go(hash);
    const state = await run('({primary: document.querySelectorAll("#panes .btn.primary").length, focus: document.activeElement.tagName, title: document.title})');
    check(state.primary === 1 && state.focus === 'H1', `${hash}: one primary action, heading focused (${state.title})`);
  }
  await run('location.hash = "#/settings"');
  await run('location.hash = "#/nonsense"');
  await sleep(150);
  check(await run('location.hash === "#/home" && document.querySelector("h1").textContent === "Course"'), 'an unknown address shows the course');

  // Themes: the chrome changes, the paper does not.
  await go('#/settings');
  const pick = (value) => run(`(() => { const s = document.getElementById('setting-theme'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  const seen = {};
  for (const theme of ['light', 'dark']) {
    await pick(theme);
    await sleep(80);
    check(await run(`document.documentElement.dataset.theme === '${theme}'`), `theme ${theme} applies`);
    seen[theme] = { bg: await bodyBg(), paper: await rootStyle('--paper'), ink: await rootStyle('--ink') };
    await shot(`settings-${theme}`);
    await go('#/home');
    await shot(`home-${theme}`);
    await go('#/settings');
  }
  check(seen.light.bg !== seen.dark.bg, 'light and dark backgrounds differ');
  check(seen.light.paper === seen.dark.paper && seen.light.ink === seen.dark.ink && seen.dark.paper === '#ffffff', 'paper and ink are the same in both themes');
  for (const scheme of ['light', 'dark']) {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await pick('auto');
    await sleep(80);
    check(await bodyBg() === seen[scheme].bg, `theme auto follows a ${scheme} system`);
  }

  // Keyboard: the shortcuts dialog takes focus and gives it back; zoom keys work.
  await go('#/home');
  await run('document.querySelector("#nav button").focus()');
  await key('Enter', 'Enter', 13, '\r');
  check(await run('!!document.querySelector("dialog.shortcuts-panel[open]") && !!document.activeElement.closest("dialog")'), 'the shortcuts dialog opens with focus inside');
  await shot('shortcuts-dialog');
  await key('Escape', 'Escape', 27);
  check(await run('!document.querySelector("dialog") && document.activeElement === document.querySelector("#nav button")'), 'Escape closes it and focus returns');
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '=', code: 'Equal', windowsVirtualKeyCode: 187, modifiers: 2 });
  await sleep(80);
  check(await rootStyle('--ui-scale') === '1.1', 'Ctrl+Plus zooms');

  // The lesson layout has two panes and a keyboard splitter.
  await go('#/lesson/m1-l1/1');
  const width = () => run('document.querySelector("#lesson-pane").getBoundingClientRect().width');
  const before = await width();
  await run('document.querySelector("#splitter").focus()');
  await key('ArrowRight', 'ArrowRight', 39);
  check(await width() > before, 'the splitter moves with the arrow keys');
  await shot('lesson-wide');

  // Narrow window: stacked, nothing wider than the window.
  for (const [w, h] of [[760, 700], [640, 420]]) {
    await size(w, h);
    await sleep(150);
    check(await run('document.documentElement.scrollWidth <= window.innerWidth && getComputedStyle(document.querySelector("#splitter")).display === "none"'), `stacked layout at ${w}x${h}`);
    await shot(`lesson-${w}`);
    await go('#/home');
    await shot(`home-${w}`);
    await go('#/lesson/m1-l1/1');
  }
  await size(1280, 800);
  check(await violations() === '', 'no policy violation so far');

  // The editor, mounted here by the script (no view uses it until task 28): real keys, undo and layout.
  const ta = 'window.__ed.textarea';
  const value = () => run('window.__ed.getValue()');
  // modifiers: 2 Ctrl, 8 Shift. `commands` asks the browser for the editing command a real key would run.
  const press = async (k, code, vk, modifiers = 0, commands) => {
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, commands });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
  };
  const undo = () => press('z', 'KeyZ', 90, 2, ['undo']);
  const type = (text) => page.send('Input.insertText', { text });
  const select = (a, b = a) => run(`${ta}.focus(); ${ta}.setSelectionRange(${a}, ${b})`);
  const load = (text, options = {}) => run(`window.__ed.setValue(${JSON.stringify(text)}, ${JSON.stringify(options)}); ${ta}.focus()`);
  await go('#/sandbox');
  await run(`(async () => {
    const { createEditor } = await import('./js/editor/editor.js');
    const host = document.createElement('div');
    host.style.setProperty('height', '480px');
    document.querySelector('#main').replaceChildren(host);
    window.__calls = { change: [], check: [], save: [] };
    window.__ed = createEditor(host, {
      analyze: (text) => ({ seen: text }),
      onChange: (text) => window.__calls.change.push(text),
      onCheck: (run) => window.__calls.check.push([run.text, run.result.seen]),
      onSave: (run) => window.__calls.save.push([run.text, run.result.seen]),
    });
  })()`);
  const said = () => run('document.querySelector(".ed-here").textContent');
  // Callbacks: every edit is reported (autosave will hang on it); Check and Save get the text of this very moment.
  await load('a');
  await select(1);
  await run('window.__calls.change.length = 0');
  await type('b');
  await press('Enter', 'Enter', 13, 2);
  await press('s', 'KeyS', 83, 2);
  await undo();
  check(await run('JSON.stringify(window.__calls)') === JSON.stringify({ change: ['ab', 'a'], check: [['ab', 'ab']], save: [['ab', 'ab']] }),
    'editor: onChange reports each edit and undo; Ctrl+Enter and Ctrl+S carry the current text before the debounce ran');
  await load('word');
  check(await run('window.__calls.change.length') === 2, 'editor: loading a document is not a change');

  // A refused action says why, and the message stays after the key is let go.
  await select(4);
  await press('b', 'KeyB', 66, 2);
  await sleep(150);
  check(await said() === 'Select some text on a line first.', 'editor: a refusal stays on screen after the key is released');
  await press('ArrowLeft', 'ArrowLeft', 37);
  check(await said() === '', 'editor: and goes when the caret moves');

  // Read-only, the size warning, and no edit of ours while an IME composes.
  await run('window.__ed.setReadOnly(true); window.__calls.change.length = 0');
  await select(0, 4);
  await press('b', 'KeyB', 66, 2);
  await press('Tab', 'Tab', 9);
  await select(0);
  await key('x', 'KeyX', 88, 'x');
  check(await value() === 'word' && await run('window.__calls.change.length === 0 && window.__ed.insertText("y") === false'), 'editor: read-only takes no edit');
  await run('window.__ed.setReadOnly(false)');
  await load('x'.repeat(600000));
  check(await run('/larger than 500 KB/.test(document.querySelector(".ed-size").textContent)'), 'editor: a very large script is warned about');
  await load('ab');
  check(await run('document.querySelector(".ed-size").textContent') === '', 'editor: and the warning goes with it');
  const warned = () => run('document.querySelector(".ed-size").textContent !== ""');
  await load(`${'x'.repeat(99)}\n`.repeat(5120)); // exactly the limit
  await select(512000);
  const atLimit = await warned();
  await type('y');
  const past = await warned();
  await undo();
  check(!atLimit && past && !await warned(), 'editor: the warning comes when typing crosses the limit, and goes with undo');
  await load('ab');
  await select(2);
  await page.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
  check(await run('window.__ed.insertText("!")') === false && await value() === 'abka', 'editor: no edit of its own during a composition');
  await type('K');
  const odd = 'BOB\n\u0020\u0020\ntab\there  \u2028sep \u{1F600} \uD800 end';
  await load(odd.replaceAll('\n', '\r\n'));
  await select(0);
  await type('Z');
  await undo();
  check(await value() === odd, 'editor: CRLF input is held as LF and every other character survives typing and undo');
  for (const [name, k, code, vk, mods, expected] of [
    ['Ctrl+B', 'b', 'KeyB', 66, 2, 'one **two**\n  '], ['Ctrl+I', 'i', 'KeyI', 73, 2, 'one *two*\n  '],
    ['Ctrl+U', 'u', 'KeyU', 85, 2, 'one _two_\n  '], ['Ctrl+/', '/', 'Slash', 191, 2, '[[one two]]\n  '],
    ['Ctrl+Shift+Enter', 'Enter', 'Enter', 13, 10, 'one two\n\n===\n\n  '], ['Tab', 'Tab', 'Tab', 9, 0, 'one     \n  '],
  ]) {
    await load('one two\n  ');
    await select(4, 7);
    await press(k, code, vk, mods);
    const after = await value();
    await undo();
    check(after === expected && await value() === 'one two\n  ', `editor: ${name} edits and one undo takes it back`);
  }
  await select(4, 7);
  await press('b', 'KeyB', 66, 3);
  check(await value() === 'one two\n  ', 'editor: AltGr (Ctrl+Alt) is not a shortcut');
  await load('abc');
  await select(3);
  await type('def');
  await load('new document');
  await undo();
  check(await value() === 'new document', 'editor: undo cannot reach into the document loaded before');
  await select(0);
  await press('Escape', 'Escape', 27);
  await press('Tab', 'Tab', 9);
  check(await run(`document.activeElement !== ${ta}`) && await value() === 'new document', 'editor: Esc then Tab leaves the editor');
  await select(0);
  await press('m', 'KeyM', 77, 2);
  await press('Tab', 'Tab', 9);
  check(await run(`document.activeElement !== ${ta}`), 'editor: Ctrl+M then Tab leaves the editor');
  await load('ab');
  await select(2);
  await page.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
  await press('b', 'KeyB', 66, 2);
  await sleep(200);
  await type('\u304b');
  check(await value() === 'ab\u304b', 'editor: an IME composition is not disturbed');

  const lockedText = 'free\nLOCKED\nmore';
  await load(lockedText, { lockedLines: [2] });
  const intact = async (what) => check(await value() === lockedText, `editor: a locked line survives ${what}`);
  const layer = () => run(`[...${ta}.previousElementSibling.children].map((c) => c.textContent).join('\\n')`);
  await select(7);
  await type('x');
  await intact('typing');
  await select(5);
  await press('Backspace', 'Backspace', 8);
  await intact('a join by Backspace');
  await select(0, lockedText.length);
  await type('x');
  await intact('select all and type');
  await run('document.execCommand("cut")');
  await intact('cut');
  await select(12);
  await press('Backspace', 'Backspace', 8, 2);
  await intact('a word delete');
  await select(7);
  await page.send('Input.imeSetComposition', { text: 'ka', selectionStart: 2, selectionEnd: 2 });
  await type('KKK');
  await intact('an IME composition');
  check(await layer() === lockedText, 'editor: and the line layer does not keep the refused composition');
  await select(7);
  await key('x', 'KeyX', 88, 'x');
  check(await said() === 'That line is locked, so it was not changed.', 'editor: a locked line says why after a real key');
  await intact('a real key press');
  check(await run(`['dragstart', 'dragover', 'drop'].every((type) => !${ta}.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() })))`),
    'editor: dragging and dropping are blocked while lines are locked');
  await page.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await run('navigator.clipboard.writeText("CLIP\\r\\nTWO")');
  await select(7);
  await press('v', 'KeyV', 86, 2, ['paste']);
  await intact('paste');
  await load('free\nLOCKED', { lockedLines: [2] });
  await select(11);
  await press('Enter', 'Enter', 13, 0, ['insertNewline']);
  await type('more');
  check(await value() === 'free\nLOCKED\nmore', 'editor: a line can be added after a locked last line');
  await undo();
  await undo();
  check(await value() === 'free\nLOCKED', 'editor: and undone');
  await load('free\nLOCKED', { lockedLines: [] });
  check(await run(`${ta}.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true }))`), 'editor: without locks dragging is the browser\'s');
  await select(9);
  await type('!');
  await run('window.__ed.setLockedLines([2])');
  await undo();
  check(await value() === 'free\nLOCK!ED', 'editor: undo cannot change a line that is locked now');

  // The line blocks and the textarea wrap alike, whatever the characters and the zoom.
  const hard = ['word '.repeat(60), 'x'.repeat(300), `spaces${' '.repeat(120)}`, '\u{1F600} '.repeat(60), '\u6f22\u5b57'.repeat(90), '\t\ty '.repeat(60), 'a\u2028b', '  ', ''].join('\n');
  const heights = () => run(`(() => { const t = ${ta}; const m = t.previousElementSibling; t.style.setProperty('height', '0px'); const h = t.scrollHeight; t.style.removeProperty('height'); return [h, Math.round(m.getBoundingClientRect().height)]; })()`);
  await load(hard);
  for (const [w, scale] of [[1280, '1'], [640, '1.5']]) {
    await size(w, 800);
    await run(`document.documentElement.style.setProperty('--ui-scale', '${scale}')`);
    const [a, b] = await heights();
    check(Math.abs(a - b) <= 1, `editor: numbers and text stay aligned at ${w}px, zoom ${scale} (${a}/${b})`);
    await shot(`editor-${w}`);
  }
  await size(1280, 800);
  await run(`document.documentElement.style.setProperty('--ui-scale', '1'); window.__ed.setWrap(false)`);
  await load(hard);
  await select(0);
  await press('End', 'End', 35);
  check(await run(`${ta}.closest('.ed-scroll').scrollLeft > 0 && ${ta}.scrollLeft === 0`), 'editor: without wrapping the view follows the caret');
  await run(`window.__ed.setWrap(true); window.__ed.setModel({ markers: [{ line: 1, col: 0, length: 4, severity: 'error', message: 'Example problem' }, { line: 99, severity: 'error', message: 'gone' }], titlePage: { from: 1, to: 2 } })`);
  check(await run('document.querySelectorAll(".ed-line--error").length === 1 && /Line 1, error: Example problem/.test(document.querySelector(".ed .sr-only").textContent)'), 'editor: a problem is shown in the gutter and in words');
  await shot('editor-marks');

  // One keystroke in a script of about 120 pages.
  await run(`window.__ed.setValue('INT. KITCHEN - DAY\\n\\nThe kettle boils while nobody watches it, and the window fogs over.\\n\\nALEX\\nPut the kettle on.\\n\\n'.repeat(940))`);
  await select(100);
  await sleep(300);
  const ms = await run(`(async () => { const times = []; for (let i = 0; i < 5; i++) { const start = performance.now(); document.execCommand('insertText', false, 'a'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); times.push(performance.now() - start); } return Math.round(times.sort((a, b) => a - b)[2]); })()`);
  check(ms < 250, `editor: a keystroke in a 120-page script reaches the screen in ${ms} ms`);
  await run('window.__ed.destroy()');

  // Recovery notice and read-only warnings.
  await open('?mock=1&notice=1&readonly=1&preview=1');
  check(await run('!!document.querySelector("#notices [role=alert]") && document.querySelectorAll("#notices .notice").length === 4'), 'preview, mock, recovery and read-only notices show');
  await shot('notices');
  await run('document.querySelector("#notices button").click()');
  await until('the notice to go', () => run('!document.querySelector("#notices [role=alert]")'));
  check(await run('document.activeElement.tagName === "H1"'), 'dismissing moves focus to the heading');
  await size(640, 420);
  await sleep(150);
  check(await run('document.querySelector("#main").getBoundingClientRect().height > 100'), 'a tall notice bar does not hide the page');
  check(await violations() === '', 'no policy violation with notices');
  check(errors.length === 0, 'no console error, exception or failed load');

  // Negative control, last: a violation must be seen, and the app must report it by directive only.
  await run('document.querySelector("h1").setAttribute("sty" + "le", "color: red")');
  await until('the app to report the violation', () => consoleLines.some((l) => l.includes('securitypolicyviolation: style-src-attr')));
  check((await violations()).includes('style-src-attr'), 'an inline style is caught and reported');
  console.log(`smoke passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
} catch (e) {
  failed = true;
  console.error(e.message);
  errors.forEach((line) => console.error(line));
} finally {
  try { page?.close(); } catch { /* already closed */ }
  // Only the two process trees started above.
  for (const child of [edge, server?.child]) {
    if (child && child.exitCode === null) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  }
  for (let i = 0; i < 20; i += 1) {
    try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(200); }
  }
  if (fs.existsSync(profile)) console.error(`could not remove the temporary profile ${profile}`);
}
process.exit(failed ? 1 : 0);
