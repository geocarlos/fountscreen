/** Small shared helpers: DOM shortcuts, debounce, focus and live announcements. Importing this module is safe in Node. */

/**
 * @param {string} sel
 * @param {ParentNode} [root]
 * @returns {Element|null}
 */
export const $ = (sel, root = document) => root.querySelector(sel);

/**
 * Trailing debounce. The returned function has `.flush()` and `.cancel()`.
 * @param {Function} fn
 * @param {number} ms
 * @returns {Function & {flush(): void, cancel(): void}}
 */
export function debounce(fn, ms) {
  let timer = null;
  let lastArgs = null;
  const run = () => { timer = null; fn(...lastArgs); };
  const wrapped = (...args) => { lastArgs = args; clearTimeout(timer); timer = setTimeout(run, ms); };
  wrapped.cancel = () => { clearTimeout(timer); timer = null; };
  wrapped.flush = () => { if (timer !== null) { clearTimeout(timer); run(); } };
  return wrapped;
}

/**
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 * @returns {number}
 */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * True when the element is a text-entry control, so letter shortcuts must not fire.
 * @param {Element|null} el
 * @returns {boolean}
 */
export function isTyping(el) {
  return !!el && (!!el.isContentEditable || (!!el.matches && el.matches('textarea, select, input:not([type="range"]):not([type="color"]):not([type="checkbox"]):not([type="radio"])')));
}

/**
 * Move keyboard focus to an element that is not normally focusable (a heading, a region).
 * @param {HTMLElement|null} el
 */
export function focusElement(el) {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/**
 * Say something to screen readers through the polite live region (`#live`).
 * @param {string} message
 */
export function announce(message) {
  if (typeof document === 'undefined') return;
  const region = document.getElementById('live');
  if (!region) return;
  region.textContent = '';
  // A short gap makes assistive tech re-read a repeated message.
  setTimeout(() => { region.textContent = String(message); }, 50);
}
