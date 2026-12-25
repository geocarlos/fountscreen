/** Shell boot: strings, bridge, state, theme, router, splitter, notices and keyboard. Loaded by `index.html`;
 * importing it in a page without a DOM does nothing. */
import { waitForBridge, call } from '../bridge.js';
import { createStore } from '../core/store.js';
import { loadStrings, t, translateDom } from '../core/i18n.js';
import { h, button } from '../core/dom.js';
import { $, announce, clamp, debounce, focusElement, isTyping } from '../core/util.js';
import { showToast } from '../components/toast.js';
import { cancelDialogs } from '../components/dialog.js';
import { createRouter } from './router.js';
import { createNav } from './nav.js';
import { renderView } from './views.js';
import { mountProgressNotice } from './progress-notice.js';
import { createUnsaved } from './unsaved.js';
import { toggleShortcutsPanel } from './shortcuts-help.js';

const LESSON_WIDTH_RANGE = [200, 2000];
const SPLITTER_STEP = 24;
/** The UI scale range; `settings.py` validates the same bounds. */
export const ZOOM_RANGE = [0.8, 1.5];

/** Handlers that later tasks register by name: check, hint, next, previous, save. */
export const shortcuts = {};

/**
 * Collect Content-Security-Policy violations and report them to the app's log, once per directive. Only the event
 * name and the directive are sent: the blocked address and the sample could quote the learner's text.
 * @returns {{report(event: {effectiveDirective?: string, violatedDirective?: string}): void, connect(send: (msg: string) => void): void}}
 */
export function createViolationReporter() {
  const seen = new Set();
  const waiting = [];
  let send = null;
  return {
    report(event) {
      const directive = String(event.effectiveDirective || event.violatedDirective || '').split(' ')[0];
      if (seen.has(directive)) return;
      seen.add(directive);
      const msg = `securitypolicyviolation: ${directive}`;
      if (send) send(msg);
      else waiting.push(msg);
    },
    connect(fn) {
      send = fn;
      waiting.splice(0).forEach(fn);
    },
  };
}

// Listening from the start: what happens before the bridge is there waits for it.
const violations = createViolationReporter();
if (typeof document !== 'undefined') document.addEventListener('securitypolicyviolation', (e) => violations.report(e));

/**
 * Name the shortcut a key press stands for, or `null`.
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean}} e
 * @param {boolean} typing whether focus is in a text-entry control
 * @returns {string|null}
 */
export function shortcutFor(e, typing) {
  const ctrl = !!(e.ctrlKey || e.metaKey);
  const key = String(e.key).toLowerCase();
  if (ctrl && !e.altKey) return key === 'enter' ? 'check' : key === 's' ? 'save' : null;
  if (e.altKey && !ctrl) return { h: 'hint', n: 'next', p: 'previous' }[key] || null;
  if (ctrl || typing) return null; // AltGr arrives as Ctrl+Alt
  return e.key === '?' ? 'shortcuts' : null;
}

/**
 * Decide what a key press means for the shell. Pure, so the guards can be tested without a page.
 * Zoom (Ctrl +/-/0) works everywhere. While a modal dialog is open nothing else fires (Escape and Tab belong to the
 * dialog), except `?`, which closes the shortcuts list it opened. A key something else already handled is left alone.
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, defaultPrevented?: boolean}} e
 * @param {{typing: boolean, dialog?: 'shortcuts'|'other'|null}} state
 * @returns {{type: 'zoom', delta: number}|{type: 'shortcut', name: string}|null}
 */
export function keyAction(e, { typing, dialog = null }) {
  if (e.defaultPrevented) return null;
  const ctrl = !!(e.ctrlKey || e.metaKey);
  if (ctrl && !e.altKey && ['=', '+', '-', '_', '0'].includes(e.key)) {
    return { type: 'zoom', delta: e.key === '0' ? 0 : e.key === '-' || e.key === '_' ? -0.1 : 0.1 };
  }
  const name = shortcutFor(e, typing);
  if (!name || (dialog && name !== dialog)) return null;
  return { type: 'shortcut', name };
}

/**
 * The UI scale after a zoom key: `delta` 0 resets to 100%, else the scale moves by `delta`, rounded to 0.1 and kept in range.
 * @param {number} current
 * @param {number} delta
 * @returns {number}
 */
export function nextZoom(current, delta) {
  return delta === 0 ? 1 : clamp(Math.round((current + delta) * 10) / 10, ...ZOOM_RANGE);
}

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The page's copy of a settings change: like `Settings.apply`, a nested object keeps the keys the change does not name. */
function mergeSettings(settings, partial) {
  const merged = { ...settings, ...partial };
  for (const [key, value] of Object.entries(partial)) {
    if (isPlainObject(value) && isPlainObject(settings[key])) merged[key] = { ...settings[key], ...value };
  }
  return merged;
}

/**
 * Settings updates, optimistic: the page changes at once, bridge calls run one after another, and only the newest
 * request may overwrite the page state with its answer or roll it back.
 * @param {{store: object, send: (partial: object) => Promise<object>, apply: (settings: object) => void, onError: (message: string) => void}} deps
 * @returns {(partial: object) => Promise<void>}
 */
export function createSettingsUpdater({ store, send, apply, onError }) {
  let latest = 0;
  let pending = 0;
  let queue = Promise.resolve();
  let confirmed = null; // the last settings the app answered with
  const show = (settings) => { store.set('settings', settings); apply(settings); };
  return (partial) => {
    const token = ++latest;
    // With nothing on its way the store is the app's own state, including what something else (a folder choice) put there.
    if (!pending) confirmed = store.get('settings');
    pending += 1;
    show(mergeSettings(store.get('settings'), partial));
    queue = queue.then(async () => {
      const res = await send(partial);
      if (res.ok && res.settings) {
        confirmed = res.settings;
        if (res.settings_saved === false) onError(t('shell.settingsNotSaved'));
      } else onError(res.error || t('shell.settingsNotSaved'));
      // Rolling back goes to what the app last confirmed, not to an earlier change that it also refused.
      if (token === latest) show(confirmed);
    }).catch((e) => console.error(e)) // one failure must not stop the later changes from being sent
      .finally(() => { pending -= 1; });
    return queue;
  };
}

// A drag or a pending save owns the lesson pane's width, so settings echoes must not move it.
let lessonWidth = 0;
let dragging = false;
let widthPending = false;

/** Apply settings to the page. The width is applied at boot, or when it differs and nothing is changing it. */
function applySettings(s, boot = false) {
  const root = document.documentElement;
  root.dataset.theme = ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto';
  root.dataset.motion = ['auto', 'on', 'off'].includes(s.reduced_motion) ? s.reduced_motion : 'auto';
  if (typeof s.zoom === 'number') root.style.setProperty('--ui-scale', String(s.zoom));
  if (typeof s.editor_width === 'number' && (boot || (!dragging && !widthPending && Math.round(s.editor_width) !== lessonWidth))) {
    setLessonWidth(s.editor_width);
  }
}

function widthMax() {
  const panes = $('#panes');
  const room = panes.clientWidth ? panes.clientWidth - 328 : LESSON_WIDTH_RANGE[1];
  return clamp(room, ...LESSON_WIDTH_RANGE);
}

function setLessonWidth(px) {
  lessonWidth = Math.round(clamp(px, ...LESSON_WIDTH_RANGE));
  document.documentElement.style.setProperty('--lesson-w', lessonWidth + 'px');
  $('#splitter').setAttribute('aria-valuenow', String(lessonWidth));
  return lessonWidth;
}

function setupSplitter(persistWidth) {
  const panes = $('#panes');
  const lessonPane = $('#lesson-pane');
  const splitter = $('#splitter');
  new ResizeObserver(() => splitter.setAttribute('aria-valuemax', String(Math.round(widthMax())))).observe(panes);
  splitter.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add('dragging');
    document.body.classList.add('resizing');
  });
  splitter.addEventListener('pointermove', (e) => {
    if (splitter.hasPointerCapture(e.pointerId)) setLessonWidth(e.clientX - panes.getBoundingClientRect().left);
  });
  const end = (e) => {
    if (!splitter.hasPointerCapture(e.pointerId)) return;
    dragging = false;
    splitter.releasePointerCapture(e.pointerId);
    splitter.classList.remove('dragging');
    document.body.classList.remove('resizing');
    persistWidth(Math.round(lessonPane.getBoundingClientRect().width));
  };
  splitter.addEventListener('pointerup', end);
  splitter.addEventListener('pointercancel', end);
  splitter.addEventListener('keydown', (e) => {
    const current = lessonPane.getBoundingClientRect().width;
    const target = { ArrowLeft: current - SPLITTER_STEP, ArrowRight: current + SPLITTER_STEP,
      Home: LESSON_WIDTH_RANGE[0], End: widthMax() }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    persistWidth(setLessonWidth(Math.min(target, widthMax())));
  });
}

function setupKeyboard(win) {
  win.addEventListener('keydown', (e) => {
    const open = document.querySelector('dialog[open]');
    const dialog = open ? (open.classList.contains('shortcuts-panel') ? 'shortcuts' : 'other') : null;
    // Ctrl+S must never open the browser's "save page", whoever handles it.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.altKey && dialog) e.preventDefault();
    const action = keyAction(e, { typing: isTyping(document.activeElement), dialog });
    if (!action) return;
    if (action.type === 'zoom') { e.preventDefault(); shortcuts.zoom?.(action.delta); return; }
    if (action.name === 'save') e.preventDefault();
    if (shortcuts[action.name]) {
      e.preventDefault();
      shortcuts[action.name]();
    }
  });
}

/** A plain message where the page should be, with a button to try again when there is something to try. */
function showFatal(message, retry) {
  const p = h('p', { cls: 'notice error', text: message, attrs: { role: 'alert' } });
  $('#main').replaceChildren(h('div', { cls: 'view' }, p, retry ? h('p', null, button(t('shell.retry'), retry, 'btn primary')) : null));
}

/**
 * Wait for the app without ever leaving the window blank: after `slowMs` without an answer, or on a failed one, say so
 * and offer another attempt. Earlier attempts stay in the race, so an answer that comes late still counts.
 * @param {() => Promise<any>} attempt resolves with the answer; rejects with the message to show
 * @param {{slowMs: number, timers: {setTimeout: Function, clearTimeout: Function}}} opts
 * @returns {Promise<any>} the first answer
 */
function patient(attempt, { slowMs, timers }) {
  return new Promise((resolve) => {
    let done = false;
    let timer = null;
    const run = () => {
      if (done) return;
      timers.clearTimeout(timer);
      timer = timers.setTimeout(() => showFatal(t('shell.noAnswer'), run), slowMs);
      attempt().then((value) => {
        if (done) return;
        done = true;
        timers.clearTimeout(timer);
        $('#main').replaceChildren();
        resolve(value);
      }, (e) => {
        if (done) return;
        timers.clearTimeout(timer);
        showFatal(e.message, run);
      });
    };
    run();
  });
}

/**
 * Start the shell.
 * @param {{win?: Window, loadStrings?: () => Promise<void>, render?: typeof renderView,
 *   timers?: {setTimeout: Function, clearTimeout: Function}, slowMs?: number}} [deps] replaced by tests
 * @returns {Promise<void>}
 */
export async function boot({ win = window, loadStrings: strings = loadStrings, render = renderView, timers = globalThis, slowMs = 10000 } = {}) {
  const main = $('#main');
  try {
    await strings();
  } catch {
    showFatal('The app could not load its text. Please restart it.'); // the one string that cannot come from en.json
    return;
  }
  translateDom(document);

  const wait = { slowMs, timers };
  const api = await patient(() => waitForBridge({ win, timeoutMs: 0 }).catch(() => { throw new Error(t('shell.bridgeMissing')); }), wait);
  violations.connect((msg) => { call(api, 'log_client_error', msg); });
  const state = await patient(() => call(api, 'get_state').then((res) => {
    if (!res.ok) throw new Error(res.error || t('shell.startFailed'));
    return res;
  }), wait);

  // A reload while a tool held unsaved work would leave the app's close prompt armed: start from a clean flag.
  const unsaved = createUnsaved((v) => call(api, 'set_unsaved', v), { timers });
  unsaved.sync();

  const store = createStore({
    route: null, settings: state.settings, settingsReadOnly: !!state.settings_read_only, progress: state.progress,
    workspace: state.workspace, version: state.version, contentHash: state.content_hash, preview: !!state.preview,
  });
  applySettings(state.settings, true);
  const onError = (message) => showToast(message, { kind: 'error' });
  const updateSettings = createSettingsUpdater({
    store, apply: applySettings, onError, send: (partial) => call(api, 'settings_update', partial),
  });
  let widthSeq = 0;
  const savePending = debounce((px) => {
    const mine = widthSeq;
    updateSettings({ editor_width: px }).finally(() => { if (mine === widthSeq) widthPending = false; });
  }, 300);
  setupSplitter((px) => { widthPending = true; widthSeq += 1; savePending(px); });
  shortcuts.zoom = (delta) => {
    const next = nextZoom(store.get('settings').zoom || 1, delta);
    announce(t('shell.zoomChanged', { percent: Math.round(next * 100) }));
    updateSettings({ zoom: next });
  };

  let current = null; // the view on screen
  mountProgressNotice($('#notices'), {
    store,
    onDismiss: async () => {
      const res = await call(api, 'progress_dismiss_notice');
      if (!res.ok) { onError(res.error); return; }
      store.set('progress', res.progress);
      focusElement(current?.heading); // the button is gone: do not leave focus on nothing
    },
  });

  shortcuts.shortcuts = toggleShortcutsPanel;
  const nav = createNav($('#nav'), { onShortcuts: toggleShortcutsPanel });
  setupKeyboard(win);
  $('#skip-link').addEventListener('click', (e) => { e.preventDefault(); focusElement(main); });

  // A view with unsaved work registers a guard; the router asks it before the route changes.
  let leaveGuard = null;
  const router = createRouter(win, (route) => {
    store.set('route', route);
    current?.dispose();
    leaveGuard = null;
    current = render(route, {
      lessonPane: $('#lesson-pane'), main, store, updateSettings, shortcuts, api,
      setLeaveGuard: (fn) => { leaveGuard = fn; },
      setUnsaved: (owner, on) => unsaved.set(owner, on),
    });
    $('#panes').dataset.layout = current.layout;
    nav.setActive(route.name);
    document.title = `${current.title} - ${t('shell.appName')}`;
    // The first screen keeps the browser's own focus; later ones move it to the new heading and say where we are.
    if (document.body.dataset.ready) {
      focusElement(current.heading);
      announce(t('shell.routeChanged', { title: current.title }));
    }
    document.body.dataset.ready = 'true';
  }, { canLeave: () => (leaveGuard ? leaveGuard() : true), dismiss: cancelDialogs });
  router.start();
}

if (typeof document !== 'undefined') {
  boot().catch((e) => {
    console.error(e);
    showFatal('The app could not start.');
  });
}
