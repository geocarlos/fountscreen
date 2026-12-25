/** Hash routes (app plan 3.3): `#/home`, `#/lesson/<id>/<step>`, `#/sandbox`, `#/library`, `#/project/<name>`,
 * `#/prompts`, `#/cheatsheet` (optionally `/<sheet>`) and `#/settings`. */

// Same bounds as progress.py: module and lesson numbers are 1 to 99.
const LESSON_ID = /^m[1-9][0-9]?-(l[1-9][0-9]?|cp)$/;
const SHEET = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SIMPLE = ['home', 'sandbox', 'library', 'prompts', 'settings'];

/** A project folder name from the address, or `null`. Only a shape check: the bridge is what judges names. */
function projectName(part) {
  let name;
  try { name = decodeURIComponent(part); } catch { return null; }
  return name && [...name].length <= 80 && name !== '.' && name !== '..' && !/[\\/\x00-\x1f\x7f]/.test(name) ? name : null;
}

/**
 * @typedef {{name: 'home'|'sandbox'|'library'|'prompts'|'settings'}
 *   | {name: 'lesson', id: string, step: number}
 *   | {name: 'project', project: string}
 *   | {name: 'cheatsheet', sheet: string|null}} Route
 */

/**
 * Parse a location hash. Anything unknown or malformed falls back to `home`.
 * @param {string} hash e.g. `#/lesson/m3-l2/2`
 * @returns {Route}
 */
export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter((p) => p !== '');
  const [head, id, step] = parts;
  if (parts.length === 1 && SIMPLE.includes(head)) return { name: head };
  if (head === 'cheatsheet' && parts.length === 1) return { name: head, sheet: null };
  if (head === 'cheatsheet' && parts.length === 2 && SHEET.test(id)) return { name: head, sheet: id };
  if (head === 'project' && parts.length === 2) {
    const project = projectName(id);
    if (project !== null) return { name: head, project };
  }
  if (head === 'lesson' && parts.length <= 3 && LESSON_ID.test(id || '')) {
    if (step === undefined) return { name: head, id, step: 1 };
    if (/^[1-9]\d{0,3}$/.test(step)) return { name: head, id, step: Number(step) };
  }
  return { name: 'home' };
}

/**
 * Format a route as a hash (the inverse of `parseRoute`).
 * @param {Route} route
 * @returns {string}
 */
export function formatRoute(route) {
  if (route.name === 'cheatsheet') return route.sheet ? `#/cheatsheet/${route.sheet}` : '#/cheatsheet';
  if (route.name === 'lesson') return `#/lesson/${route.id}/${route.step || 1}`;
  if (route.name === 'project') return `#/project/${encodeURIComponent(route.project)}`;
  return `#/${SIMPLE.includes(route.name) ? route.name : 'home'}`;
}

/**
 * Connect the router to a window-like object (`location`, `addEventListener`).
 * @param {{location: {hash: string, replace?: (url: string) => void}, addEventListener: Function, removeEventListener: Function}} win
 * @param {(route: Route) => void} onRoute called on start and after every change
 * @param {{canLeave?: (next: Route) => boolean|Promise<boolean>, dismiss?: () => void}} [opts] `canLeave` runs before a
 *   change of route (not on start); when it answers false the address is put back and `onRoute` is not called (the
 *   unsaved-changes prompt). Only one question is open at a time: a later address replaces the destination. `dismiss`
 *   closes what is open over the page: before a change away from the current page (and so before `canLeave` opens its own
 *   dialog), and when the address returns to the current page while the question is open.
 * @returns {{start(): void, navigate(route: Route): void, stop(): void}}
 */
export function createRouter(win, onRoute, { canLeave, dismiss } = {}) {
  let last = null;
  let asking = null; // {route} while the guard's question is open: the destination, the latest address asked for
  // A malformed hash is rewritten in place (no extra history entry); with a guard, only after it said yes.
  const rewrite = () => {
    const hash = win.location.hash;
    const canonical = formatRoute(parseRoute(hash));
    if (hash && hash !== canonical && win.location.replace) win.location.replace(canonical);
  };
  const commit = (route) => { last = formatRoute(route); onRoute(route); rewrite(); };
  const handler = () => {
    const route = parseRoute(win.location.hash);
    if (formatRoute(route) === last) { // our own rewrite, or back to where we are: nothing left to ask
      if (asking) { asking = null; dismiss?.(); }
      rewrite();
      return;
    }
    if (asking) { asking.route = route; return; }
    if (last !== null) dismiss?.();
    if (!canLeave || last === null) { commit(route); return; }
    const question = asking = { route };
    const back = last;
    Promise.resolve().then(() => canLeave(route)).then((ok) => ok, () => false).then((ok) => {
      if (asking !== question) return; // the address went back while the question was open
      asking = null;
      if (ok) commit(question.route);
      else if (win.location.replace) win.location.replace(back); // the hashchange this causes equals `last`
      else win.location.hash = back;
    });
  };
  return {
    start() { win.addEventListener('hashchange', handler); handler(); },
    navigate(route) { win.location.hash = formatRoute(route); },
    stop() { win.removeEventListener('hashchange', handler); },
  };
}
