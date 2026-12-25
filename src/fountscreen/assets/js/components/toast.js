/** Short messages that fade after a few seconds ("Saved.", "Imported."). One stack in the page corner; a polite live
 * region for information, an assertive one for errors, so screen readers hear them without moving focus.
 * A message never takes focus and can be dismissed. Text is set with `textContent`. */
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';

const MS = { info: 4000, error: 9000 };
let regions = null;

/** Two live regions that exist before any message is put in them (so screen readers announce it reliably). */
function host() {
  if (regions && regions.stack.isConnected) return regions;
  const polite = h('div', { cls: 'toasts-live', attrs: { role: 'status', 'aria-live': 'polite' } });
  const assertive = h('div', { cls: 'toasts-live', attrs: { role: 'alert', 'aria-live': 'assertive' } });
  const stack = h('div', { cls: 'toasts' }, polite, assertive);
  document.body.append(stack);
  regions = { stack, polite, assertive };
  return regions;
}

/**
 * @param {string} text
 * @param {{kind?: 'info'|'error', ms?: number}} [opts]
 * @returns {() => void} dismiss
 */
export function showToast(text, { kind = 'info', ms } = {}) {
  const toast = h('div', { cls: `toast toast--${kind}` },
    h('span', { text }));
  const close = h('button', { cls: 'toast-close', text: '\u00d7', attrs: { type: 'button', 'aria-label': t('toast.dismiss') } });
  toast.append(close);
  let timer = null;
  const dismiss = () => { clearTimeout(timer); toast.remove(); };
  close.addEventListener('click', dismiss);
  const regs = host();
  (kind === 'error' ? regs.assertive : regs.polite).append(toast);
  timer = setTimeout(dismiss, ms || MS[kind] || MS.info);
  return dismiss;
}

// Create the live regions at load, so the very first message is announced too.
if (typeof document !== 'undefined' && document.body) host();
