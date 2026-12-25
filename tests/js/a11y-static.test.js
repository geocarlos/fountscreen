// There is no browser here: the shell's own DOM code runs against a small fake DOM. Each view must have exactly one
// primary action, a heading that can take focus, and no control without a name. `npm run smoke` checks the same in Edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFakeDom } from './helpers/fake-dom.js';
import { setStrings } from '../../src/fountscreen/assets/js/core/i18n.js';
import { createStore } from '../../src/fountscreen/assets/js/core/store.js';
import { createMockApi } from '../../src/fountscreen/assets/js/bridge-mock.js';
import { resolveReducedMotion } from '../../src/fountscreen/assets/js/core/motion.js';
import { createSettingsUpdater, createViolationReporter, keyAction, nextZoom, shortcutFor } from '../../src/fountscreen/assets/js/shell/app.js';
import { SHORTCUT_ROWS } from '../../src/fountscreen/assets/js/shell/shortcuts-model.js';

const en = JSON.parse(fs.readFileSync(new URL('../../src/fountscreen/assets/strings/en.json', import.meta.url), 'utf8'));
setStrings(en);
const dom = installFakeDom();
test.after(() => dom.restore());

const { renderView } = await import('../../src/fountscreen/assets/js/shell/views.js');
const { createNav } = await import('../../src/fountscreen/assets/js/shell/nav.js');
const { toggleShortcutsPanel } = await import('../../src/fountscreen/assets/js/shell/shortcuts-help.js');
const { mountProgressNotice } = await import('../../src/fountscreen/assets/js/shell/progress-notice.js');
const { openDialog } = await import('../../src/fountscreen/assets/js/components/dialog.js');
const { confirmDialog } = await import('../../src/fountscreen/assets/js/shell/confirm.js');

/** Controls without an accessible name: no text, label, aria-label or aria-labelledby. */
function unnamed(root) {
  const labelled = new Set(root.querySelectorAll('label').map((l) => l.getAttribute('for')));
  return root.querySelectorAll('a[href], button, input, select, textarea')
    .filter((el) => !(el.textContent.trim() && el.tagName !== 'select') && !el.getAttribute('aria-label') && !labelled.has(el.id))
    .map((el) => el.outerHTML);
}

const ROUTES = [
  { name: 'home' }, { name: 'lesson', id: 'm1-l1', step: 1 }, { name: 'sandbox' }, { name: 'library' },
  { name: 'project', project: 'My <b>Film</b>' }, { name: 'prompts' }, { name: 'cheatsheet', sheet: null }, { name: 'settings' },
];

for (const contentHash of [null, 'abc']) {
  test(`every view has one primary action, a focusable heading and named controls (content ${contentHash})`, async () => {
    const state = await createMockApi().get_state();
    const store = createStore({ settings: state.settings, contentHash });
    for (const route of ROUTES) {
      const lessonPane = dom.document.createElement('aside');
      const main = dom.document.createElement('main');
      const view = renderView(route, { lessonPane, main, store, updateSettings() {} });
      // The lesson pane is hidden in the single layout, so it must be empty there.
      if (view.layout === 'single') assert.equal(lessonPane.childNodes.length, 0, route.name);
      const all = [...lessonPane.querySelectorAll('.primary'), ...main.querySelectorAll('.primary')];
      assert.equal(all.length, 1, route.name);
      assert.equal(view.heading.getAttribute('tabindex'), '-1', route.name);
      assert.ok(view.title && view.heading.textContent === view.title, route.name);
      assert.deepEqual([...unnamed(lessonPane), ...unnamed(main)], [], route.name);
      const notice = [lessonPane, main].some((el) => el.textContent.includes(en.view.courseNotBuilt));
      assert.equal(notice, contentHash === null && ['home', 'lesson'].includes(route.name), route.name);
      view.dispose();
    }
    assert.equal(dom.document.querySelector('b'), null);
  });
}

test('the appearance selects send their setting and follow the store', () => {
  const store = createStore({ settings: { theme: 'auto', reduced_motion: 'auto' } });
  const sent = [];
  const main = dom.document.createElement('main');
  const view = renderView({ name: 'settings' }, { lessonPane: dom.document.createElement('aside'), main, store, updateSettings: (p) => sent.push(p) });
  const select = main.querySelector('#setting-theme');
  select.value = 'dark';
  select.dispatchEvent({ type: 'change' });
  assert.deepEqual(sent, [{ theme: 'dark' }]);
  store.set('settings', { theme: 'light', reduced_motion: 'on' });
  assert.equal(select.value, 'light');
  view.dispose();
  store.set('settings', { theme: 'dark', reduced_motion: 'on' });
  assert.equal(select.value, 'light');
});

test('a refused settings change rolls back to what the app last confirmed, and only the newest answer is shown', async () => {
  const store = createStore({ settings: { theme: 'auto', zoom: 1 } });
  const errors = [];
  const answers = [];
  const update = createSettingsUpdater({
    store, apply() {}, onError: (m) => errors.push(m), send: () => new Promise((r) => answers.push(r)),
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  update({ theme: 'dark' });
  const second = update({ zoom: 1.2 });
  await tick();
  answers.shift()({ ok: false, error: 'no' });
  await tick();
  assert.deepEqual(store.get('settings'), { theme: 'dark', zoom: 1.2 }, 'a newer change is pending');
  answers.shift()({ ok: false, error: 'no' });
  await second;
  assert.deepEqual(store.get('settings'), { theme: 'auto', zoom: 1 });
  assert.equal(errors.length, 2);
  const third = update({ theme: 'light' });
  await tick();
  answers.shift()({ ok: true, settings: { theme: 'light', zoom: 1 }, settings_saved: false });
  await third;
  assert.equal(store.get('settings').theme, 'light');
  assert.equal(errors.at(-1), en.shell.settingsNotSaved);
});

test('a reply without settings, or a failing page update, does not stop later changes from being sent', async () => {
  const store = createStore({ settings: { theme: 'auto' } });
  const sent = [];
  const errors = [];
  const replies = [{ ok: true }, { ok: true, settings: { theme: 'light' } }, { ok: true, settings: { theme: 'dark' } }];
  let breaks = false;
  const update = createSettingsUpdater({
    store, onError: (m) => errors.push(m), send: async (p) => { sent.push(p.theme); return replies.shift(); },
    apply: () => { if (breaks) throw new Error('apply failed'); },
  });
  await update({ theme: 'dark' });
  assert.deepEqual(store.get('settings'), { theme: 'auto' }, 'not confirmed, so rolled back');
  assert.deepEqual(errors, [en.shell.settingsNotSaved]);
  const logged = [];
  const { error } = console;
  console.error = (e) => logged.push(e.message);
  try {
    const second = update({ theme: 'light' });
    breaks = true;
    await second;
  } finally { console.error = error; }
  breaks = false;
  await update({ theme: 'dark' });
  assert.deepEqual(sent, ['dark', 'light', 'dark']);
  assert.deepEqual(logged, ['apply failed']);
});

test('a nested change keeps its siblings, and a rollback keeps what was changed elsewhere', async () => {
  const store = createStore({ settings: { theme: 'auto', editor: { font_size: 14, wrap: true }, workspace_dir: 'a' } });
  let reply;
  const update = createSettingsUpdater({ store, apply() {}, onError() {}, send: async () => reply });
  reply = { ok: true, settings: { theme: 'dark', editor: { font_size: 14, wrap: true }, workspace_dir: 'a' } };
  await update({ theme: 'dark' });
  store.set('settings', { ...store.get('settings'), workspace_dir: 'b' }); // a folder was chosen
  reply = { ok: false, error: 'no' };
  const refused = update({ editor: { font_size: 16 } });
  assert.deepEqual(store.get('settings').editor, { font_size: 16, wrap: true });
  await refused;
  assert.deepEqual(store.get('settings'), { theme: 'dark', editor: { font_size: 14, wrap: true }, workspace_dir: 'b' });
});

test('a dialog finishes once: a second cancel does not move focus again', async () => {
  const opener = dom.document.createElement('button');
  const other = dom.document.createElement('button');
  dom.document.body.append(opener, other);
  opener.focus();
  const asked = openDialog({ title: 'T', buttons: [{ label: 'OK', value: 'ok' }], cancelValue: 'no' });
  const dialog = dom.document.querySelector('dialog');
  dialog.querySelector('button').click();
  assert.equal((await asked).value, 'ok');
  other.focus();
  dialog.dispatchEvent({ type: 'cancel' });
  assert.equal(dom.document.activeElement, other);
  opener.remove();
  other.remove();
});

test('nav, shortcuts dialog and dialogs are named; focus goes in and comes back', async () => {
  const nav = dom.document.createElement('nav');
  dom.document.body.append(nav);
  let opened = 0;
  const bar = createNav(nav, { onShortcuts: () => { opened += 1; } });
  assert.deepEqual(unnamed(nav), []);
  assert.equal(nav.querySelectorAll('.primary').length, 0);
  // A narrow bar hides the labels on screen only: each item keeps its name and shows it as a tooltip.
  for (const item of nav.querySelectorAll('.nav-item')) assert.equal(item.getAttribute('title'), item.querySelector('.nav-label').textContent);
  bar.setActive('project');
  assert.equal(nav.querySelector('[aria-current="page"]').getAttribute('href'), '#/library');
  const opener = nav.querySelector('button');
  opener.click();
  assert.equal(opened, 1);

  opener.focus();
  toggleShortcutsPanel();
  const panel = dom.document.querySelector('dialog.shortcuts-panel');
  assert.ok(panel.open && panel.getAttribute('aria-labelledby'));
  assert.ok(panel.contains(dom.document.activeElement));
  panel.dispatchEvent({ type: 'cancel' });
  assert.equal(dom.document.querySelector('dialog'), null);
  assert.equal(dom.document.activeElement, opener);

  const asked = confirmDialog({ title: 'T', body: 'B', confirmLabel: 'Delete', cancelLabel: 'Keep' });
  assert.equal(dom.document.activeElement.textContent, 'Keep', 'focus starts on the safe choice');
  dom.document.querySelector('dialog').dispatchEvent({ type: 'cancel' });
  assert.equal(await asked, false);
  const named = openDialog({ title: 'T', input: { label: 'Name', value: 'x' }, buttons: [{ label: 'OK', value: 'ok', submit: true }] });
  const dialog = dom.document.querySelector('dialog');
  assert.deepEqual(unnamed(dialog), []);
  dialog.querySelector('button').click();
  assert.deepEqual(await named, { value: 'ok', text: 'x' });
  assert.equal(dom.document.activeElement, opener);
});

test('a dialog without cancelValue never resolves to one of its buttons when it is dismissed', async () => {
  const { cancelDialogs } = await import('../../src/fountscreen/assets/js/components/dialog.js');
  const buttons = [{ label: 'Delete', value: 'delete' }, { label: 'Keep', value: 'keep' }];
  const byEscape = openDialog({ title: 'T', buttons });
  dom.document.querySelector('dialog').dispatchEvent({ type: 'cancel' });
  assert.deepEqual(await byEscape, { value: null, text: '' });
  const byNavigation = openDialog({ title: 'T', buttons });
  cancelDialogs();
  assert.deepEqual(await byNavigation, { value: null, text: '' });
});

test('the notice bar shows the recovery notice once, with a dismiss button, and the read-only fact after it', () => {
  const store = createStore({ progress: { notice: '<i>reset</i>', read_only: true }, version: '1', preview: false });
  const host = dom.document.createElement('div');
  let dismissed = 0;
  const off = mountProgressNotice(host, { store, onDismiss: () => { dismissed += 1; } });
  assert.equal(host.querySelectorAll('[role="alert"]').length, 1);
  assert.equal(host.querySelectorAll('.notice').length, 1);
  assert.equal(host.querySelector('i'), null);
  host.querySelector('button').click();
  assert.equal(dismissed, 1);
  store.set('progress', { notice: '', read_only: true });
  assert.equal(host.querySelector('button'), null);
  assert.equal(host.textContent, en.notice.progressReadOnly);
  store.set('progress', { notice: '', read_only: false });
  assert.equal(host.hidden, true);
  off();
});

test('the listed shortcuts are the ones the shell handles', () => {
  for (const row of SHORTCUT_ROWS.filter((r) => r.name)) {
    assert.equal(shortcutFor(row.event, false), row.name, row.id);
  }
});

test('shortcut guards: typing, dialogs, AltGr and keys already handled', () => {
  const idle = { typing: false };
  assert.equal(keyAction({ key: '?' }, { typing: true }), null);
  assert.equal(keyAction({ key: '?' }, { typing: false, dialog: 'other' }), null);
  assert.deepEqual(keyAction({ key: '?' }, { typing: false, dialog: 'shortcuts' }), { type: 'shortcut', name: 'shortcuts' });
  assert.equal(keyAction({ key: 'Enter', ctrlKey: true }, { typing: true, dialog: 'other' }), null);
  assert.equal(keyAction({ key: 'n', ctrlKey: true, altKey: true }, idle), null);
  assert.equal(keyAction({ key: '/', ctrlKey: true }, idle), null, 'Ctrl+/ belongs to the editor');
  assert.equal(keyAction({ key: 's', ctrlKey: true, defaultPrevented: true }, idle), null);
  assert.deepEqual(keyAction({ key: '-', ctrlKey: true }, { typing: true, dialog: 'other' }), { type: 'zoom', delta: -0.1 });
  assert.equal(nextZoom(1.5, 0.1), 1.5);
  assert.equal(nextZoom(1.2, 0), 1);
  assert.equal(resolveReducedMotion('auto', true), true);
  assert.equal(resolveReducedMotion('off', true), false);
});

test('a policy violation is reported once per directive, with the directive only', () => {
  const reporter = createViolationReporter();
  const sent = [];
  const event = { effectiveDirective: 'style-src-attr', blockedURI: 'inline', sample: 'secret line' };
  reporter.report(event);
  reporter.connect((m) => sent.push(m));
  reporter.report(event);
  reporter.report({ violatedDirective: "img-src 'self' data:" });
  assert.deepEqual(sent, ['securitypolicyviolation: style-src-attr', 'securitypolicyviolation: img-src']);
});
