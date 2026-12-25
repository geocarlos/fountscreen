// `boot()` itself, on the fake DOM with a fake window, bridge and clock: the wiring no unit test of a part can see.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './helpers/fake-dom.js';
import { fakeClock, tick } from './helpers/clock.js';
import { setStrings } from '../../src/fountscreen/assets/js/core/i18n.js';
import { createMockApi } from '../../src/fountscreen/assets/js/bridge-mock.js';
// Imported before there is a `document`, so importing it does not boot.
import { boot } from '../../src/fountscreen/assets/js/shell/app.js';
import { openDialog } from '../../src/fountscreen/assets/js/components/dialog.js';
import { confirmDialog } from '../../src/fountscreen/assets/js/shell/confirm.js';
import { toggleShortcutsPanel } from '../../src/fountscreen/assets/js/shell/shortcuts-help.js';

const en = JSON.parse(fs.readFileSync(new URL('../../src/fountscreen/assets/strings/en.json', import.meta.url), 'utf8'));
setStrings(en);

/** The page of index.html, a window whose address fires `hashchange` as a browser does, and a clock. */
function page(t) {
  const dom = installFakeDom();
  const had = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} };
  t.after(() => { globalThis.ResizeObserver = had; dom.restore(); });
  const doc = dom.document;
  for (const [tag, id] of [['a', 'skip-link'], ['nav', 'nav'], ['div', 'notices'], ['div', 'panes'], ['aside', 'lesson-pane'], ['div', 'splitter'], ['main', 'main']]) {
    const el = doc.createElement(tag);
    el.id = id;
    doc.body.append(el);
  }
  const listeners = new Map();
  const emit = (type) => queueMicrotask(() => (listeners.get(type) || []).forEach((fn) => fn({ type })));
  let hash = '';
  const win = {
    location: {
      search: '',
      get hash() { return hash; },
      set hash(v) { hash = v; emit('hashchange'); },
      replace(v) { if (v !== hash) { hash = v; emit('hashchange'); } },
    },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]); },
    removeEventListener() {},
  };
  return { doc, win, emit, clock: fakeClock(), main: doc.querySelector('#main') };
}

/** The mock bridge, recording what the flag was set to. */
async function recordingApi() {
  const api = createMockApi();
  const flags = [];
  const setUnsaved = api.set_unsaved;
  api.set_unsaved = (v) => { flags.push(v); return setUnsaved(v); };
  return { api, flags };
}

const settle = async () => { for (let i = 0; i < 4; i += 1) await tick(); };

/** Views that only record what the shell does with them. */
function views() {
  const shown = [];
  const render = (route, ctx) => {
    const view = { route, ctx, disposed: 0 };
    shown.push(view);
    const heading = document.createElement('h1');
    ctx.main.replaceChildren(heading);
    return { title: route.name, layout: 'single', heading, dispose: () => { view.disposed += 1; } };
  };
  return { shown, render };
}

async function started(t) {
  const p = page(t);
  const { api, flags } = await recordingApi();
  p.win.pywebview = { api };
  const v = views();
  await boot({ win: p.win, loadStrings: async () => {}, render: v.render, timers: p.clock });
  await settle();
  return { ...p, ...v, api, flags };
}

test('boot clears the flag, and a view\'s unsaved work reaches the app', async (t) => {
  const { shown, flags } = await started(t);
  assert.deepEqual(flags, [false]);
  shown[0].ctx.setUnsaved('sandbox', true);
  await settle();
  assert.deepEqual(flags, [false, true]);
});

test('a view\'s leave guard is asked, a refusal keeps the view, and leaving disposes it', async (t) => {
  const { shown, win } = await started(t);
  let agree = false;
  let asked = 0;
  shown[0].ctx.setLeaveGuard(() => { asked += 1; return agree; });
  win.location.hash = '#/sandbox';
  await settle();
  assert.equal(asked, 1);
  assert.equal(win.location.hash, '#/home', 'the address is put back');
  assert.equal(shown.length, 1);
  assert.equal(shown[0].disposed, 0);
  agree = true;
  win.location.hash = '#/library';
  await settle();
  assert.deepEqual(shown.map((v) => [v.route.name, v.disposed]), [['home', 1], ['library', 0]]);
  win.location.hash = '#/settings';
  await settle();
  assert.equal(asked, 2, 'the guard goes with its view');
  assert.equal(shown[1].disposed, 1);
});

test('a change of address closes an open dialog as cancelled, before the view changes', async (t) => {
  const { doc, win, shown } = await started(t);
  const asked = confirmDialog({ title: 'T', body: 'B', confirmLabel: 'Delete', cancelLabel: 'Keep' });
  const input = openDialog({ title: 'N', input: { label: 'Name' }, cancelValue: 'no', buttons: [{ label: 'OK', value: 'ok' }] });
  toggleShortcutsPanel();
  assert.equal(doc.querySelectorAll('dialog').length, 3);
  win.location.hash = '#/library';
  await settle();
  assert.equal(await asked, false);
  assert.equal((await input).value, 'no');
  assert.equal(doc.querySelectorAll('dialog').length, 0);
  assert.equal(shown.at(-1).route.name, 'library');
  toggleShortcutsPanel(); // closed for good: it opens again
  assert.equal(doc.querySelectorAll('dialog').length, 1);
  toggleShortcutsPanel();
});

test('one leave question at a time: the last address wins, and going back closes the question', async (t) => {
  const { doc, win, shown } = await started(t);
  let asked = 0;
  shown[0].ctx.setLeaveGuard(() => { asked += 1; return confirmDialog({ title: 'T', body: 'B', confirmLabel: 'Leave', cancelLabel: 'Stay' }); });
  const press = (label) => doc.querySelectorAll('dialog button').find((b) => b.textContent === label).click();
  win.location.hash = '#/library';
  await settle();
  win.location.hash = '#/settings';
  await settle();
  assert.deepEqual([asked, doc.querySelectorAll('dialog').length], [1, 1]);
  win.location.hash = ''; // Back to where we are
  await settle();
  assert.equal(doc.querySelectorAll('dialog').length, 0);
  assert.equal(shown.length, 1);
  win.location.hash = '#/prompts';
  await settle();
  win.location.hash = '#/settings';
  await settle();
  press('Leave');
  await settle();
  assert.deepEqual(shown.map((v) => v.route.name), ['home', 'settings']);
  assert.equal(win.location.hash, '#/settings');
});

const retryButton = (main) => main.querySelectorAll('button').find((b) => b.textContent === en.shell.retry);

test('without a bridge the window says so and offers a retry; a late bridge still works', async (t) => {
  const { win, emit, clock, main } = page(t);
  const { api } = await recordingApi();
  const v = views();
  const done = boot({ win, loadStrings: async () => {}, render: v.render, timers: clock });
  await settle();
  clock.advance(9999);
  assert.equal(main.textContent, '');
  clock.advance(1);
  assert.ok(main.textContent.includes(en.shell.noAnswer));
  retryButton(main).click(); // still nothing: said again after another wait
  clock.advance(10000);
  assert.ok(retryButton(main));
  win.pywebview = { api };
  emit('pywebviewready');
  await done;
  assert.equal(v.shown.length, 1);
  assert.ok(!main.textContent.includes(en.shell.noAnswer));
  clock.advance(1e6);
  assert.ok(!main.textContent.includes(en.shell.noAnswer), 'no timer left to cover the page');
});

test('retry finds a bridge whose ready event was missed', async (t) => {
  const { win, clock, main } = page(t);
  const { api } = await recordingApi();
  const v = views();
  const done = boot({ win, loadStrings: async () => {}, render: v.render, timers: clock });
  await settle();
  clock.advance(10000);
  win.pywebview = { api };
  retryButton(main).click();
  await done;
  assert.equal(v.shown.length, 1);
});

test('a ready event without a usable bridge is reported with a retry', async (t) => {
  const { win, emit, clock, main } = page(t);
  boot({ win, loadStrings: async () => {}, render: views().render, timers: clock });
  await settle();
  emit('pywebviewready');
  await settle();
  assert.ok(main.textContent.includes(en.shell.bridgeMissing));
  assert.ok(retryButton(main));
});

for (const which of ['the first call, late', 'the retried call']) {
  test(`get_state without an answer is said, and ${which} starts the app`, async (t) => {
    const { win, clock, main } = page(t);
    const { api } = await recordingApi();
    const answers = [];
    const real = api.get_state;
    api.get_state = () => new Promise((r) => answers.push(async () => r(await real())));
    win.pywebview = { api };
    const v = views();
    const done = boot({ win, loadStrings: async () => {}, render: v.render, timers: clock });
    await settle();
    clock.advance(10000);
    assert.ok(main.textContent.includes(en.shell.noAnswer));
    retryButton(main).click();
    await settle();
    assert.equal(answers.length, 2);
    await answers[which === 'the retried call' ? 1 : 0]();
    await done;
    await answers[which === 'the retried call' ? 0 : 1]();
    await settle();
    assert.equal(v.shown.length, 1, 'one start only');
  });
}

test('a refused get_state shows its message with a retry', async (t) => {
  const { win, clock, main } = page(t);
  const { api } = await recordingApi();
  const real = api.get_state;
  api.get_state = async () => ({ ok: false, error: 'Broken for now.' });
  win.pywebview = { api };
  const v = views();
  const done = boot({ win, loadStrings: async () => {}, render: v.render, timers: clock });
  await settle();
  assert.ok(main.textContent.includes('Broken for now.'));
  api.get_state = real;
  retryButton(main).click();
  await done;
  assert.equal(v.shown.length, 1);
});
