/** The bridge to Python: `window.pywebview.api` in the app, an in-memory mock with `?mock=1` in a browser.
 * Every bridge method resolves to `{ok: true, ...}` or `{ok: false, error}`; go through `call`, never the api directly. */
import { t } from './core/i18n.js';

function bridgeReady(win) {
  return !!(win.pywebview && win.pywebview.api && win.pywebview.api.get_state);
}

/**
 * Resolve with the bridge object: `window.pywebview.api` (after `pywebviewready`), or with `?mock=1` the in-memory
 * implementation from `bridge-mock.js`.
 * @param {{win?: Window, timeoutMs?: number}} [opts] a `timeoutMs` of 0 waits for as long as it takes
 * @returns {Promise<object>} rejects with `Error('no-bridge')` when nothing appears in time
 */
export function waitForBridge({ win = window, timeoutMs = 10000 } = {}) {
  if (bridgeReady(win)) return Promise.resolve(win.pywebview.api);
  if (new URLSearchParams(win.location.search).get('mock') === '1') {
    return import('./bridge-mock.js').then((m) => m.createMockApi(win.location.search));
  }
  return new Promise((resolve, reject) => {
    const timer = timeoutMs ? setTimeout(() => reject(new Error('no-bridge')), timeoutMs) : null;
    win.addEventListener('pywebviewready', () => {
      clearTimeout(timer);
      if (bridgeReady(win)) resolve(win.pywebview.api);
      else reject(new Error('no-bridge'));
    }, { once: true });
  });
}

/** Methods whose order matters per draft slot (the first argument). pywebview runs calls on separate threads, so a
 * write that is still running could otherwise finish after a later discard and bring the discarded draft back. */
const SLOT_METHODS = new Set(['autosave_write', 'autosave_discard', 'autosave_read']);
const queues = new WeakMap(); // api -> Map(slot -> promise of the last call)

async function send(api, method, args) {
  try {
    const res = await api[method](...args);
    if (res && typeof res === 'object' && typeof res.ok === 'boolean') return res;
    return { ok: false, error: t('bridge.unexpected') };
  } catch {
    return { ok: false, error: t('bridge.unreachable') };
  }
}

/**
 * Call a bridge method and never throw: a transport failure becomes `{ok: false, error}`.
 *
 * `undefined` never travels: pywebview would turn it into Python `None`, which means something (a `None` id creates a
 * new script). Trailing `undefined` arguments are left out, so Python's defaults apply; one before a given argument
 * refuses the call. Pass `null` when `None` is meant.
 * @param {object} api
 * @param {string} method
 * @param {...any} args
 * @returns {Promise<{ok: boolean, error?: string, cancelled?: boolean, conflict?: boolean, [k: string]: any}>}
 */
export function call(api, method, ...args) {
  while (args.length && args[args.length - 1] === undefined) args.pop();
  if (args.includes(undefined)) return Promise.resolve({ ok: false, error: t('bridge.badCall') });
  if (!SLOT_METHODS.has(method)) return send(api, method, args);
  let slots = queues.get(api);
  if (!slots) queues.set(api, slots = new Map());
  const slot = String(args[0]);
  const next = (slots.get(slot) || Promise.resolve()).then(() => send(api, method, args));
  slots.set(slot, next);
  next.then(() => { if (slots.get(slot) === next) slots.delete(slot); });
  return next;
}
