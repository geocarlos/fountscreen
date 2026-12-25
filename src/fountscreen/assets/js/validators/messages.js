// Renders issues into plain-language messages. Pure: the translator (`t` of core/i18n.js, or the
// `ctx.t` the checks use) is passed in, so Node tests, the content lint and the app share the code.

/**
 * A string by key, or '' when there is no translator or no such string.
 * @param {((key: string, params?: object) => string)|null|undefined} t
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @returns {string}
 */
export function say(t, key, params = {}) {
  if (typeof t !== 'function') return '';
  try {
    const out = t(key, params);
    return typeof out === 'string' && out !== key ? out : '';
  } catch {
    return ''; // a missing key throws under the test runner
  }
}

/**
 * Render one issue. An exercise may replace the text of a problem code (app plan 4.5 `feedback`,
 * map of code to string); its `{line}`-style placeholders are filled from the issue. Never throws;
 * without a string it falls back to the code.
 * @param {{code?: string, messageKey?: string, params?: object, location?: object|null}} issue
 * @param {(key: string, params?: object) => string} [t]
 * @param {Record<string, string>} [overrides] problem code to text
 * @returns {string}
 */
export function render(issue, t, overrides) {
  const code = String(issue?.code ?? '');
  const params = { line: issue?.location?.line, col: issue?.location?.col, ...issue?.params };
  const own = overrides && Object.hasOwn(overrides, code) ? overrides[code] : null;
  if (typeof own === 'string') {
    return own.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined ? m : String(params[k])));
  }
  const text = typeof issue?.messageKey === 'string' ? say(t, issue.messageKey, params) : '';
  return text || code;
}
