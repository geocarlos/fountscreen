/** UI strings: `t('nav.settings')` or `t('shell.routeChanged', {title})`. Strings live in `strings/en.json`. */

let strings = {};
/** @type {boolean|null} null = decide from the environment */
let strictOverride = null;

/**
 * Force strict mode (a missing key throws) on or off; `null` goes back to the automatic choice.
 * @param {boolean|null} value
 */
export function setStrict(value) {
  strictOverride = value === null || value === undefined ? null : !!value;
}

/**
 * Whether a missing key throws. Automatic: true under the Node test runner, false everywhere else, so a gap in the
 * browser shows the key instead of breaking the page.
 * @returns {boolean}
 */
export function isStrict() {
  if (strictOverride !== null) return strictOverride;
  const env = typeof process !== 'undefined' && process && process.env ? process.env : null;
  return !!(env && (env.NODE_ENV === 'test' || env.NODE_TEST_CONTEXT));
}

/**
 * Replace the string table (used by tests and by `loadStrings`).
 * @param {object} table nested object of strings
 */
export function setStrings(table) {
  strings = table && typeof table === 'object' ? table : {};
}

/**
 * Fetch `strings/en.json` (relative to the page) and install it.
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<void>}
 */
export async function loadStrings(fetchFn = fetch) {
  const res = await fetchFn('strings/en.json');
  if (!res.ok) throw new Error('strings/en.json: ' + res.status);
  setStrings(await res.json());
}

/**
 * Look up a string by dotted key and fill `{name}` placeholders. A missing key throws in strict mode (tests)
 * and returns the key itself otherwise (production).
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @returns {string}
 * @throws {Error} when the key is missing and strict mode is on
 */
export function t(key, params) {
  // A flat dotted key first (validators and checks use those), then the nested lookup.
  let value = Object.hasOwn(strings, String(key)) ? strings[String(key)] : strings;
  if (value === strings) {
    for (const part of String(key).split('.')) {
      value = value && typeof value === 'object' && Object.hasOwn(value, part) ? value[part] : undefined;
    }
  }
  if (typeof value !== 'string') {
    if (isStrict()) throw new Error(`missing string: ${String(key)}`);
    return String(key);
  }
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

/**
 * Fill every `[data-i18n]` (text) and `[data-i18n-label]` (aria-label) element under `root`.
 * @param {ParentNode} root
 */
export function translateDom(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.getAttribute('data-i18n'));
  for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.getAttribute('data-i18n-label')));
}
