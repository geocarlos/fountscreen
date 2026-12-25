/** A tiny observable key/value store for app state (current lesson, step, theme, progress). */

/**
 * `subscribe('*', fn)` listens to every key. Listeners run only when a value changes (`Object.is`),
 * and a throwing listener never blocks the others.
 * @param {Record<string, any>} [initial]
 * @returns {{get(key: string): any, set(key: string, value: any): boolean,
 *   update(values: Record<string, any>): void, snapshot(): Record<string, any>,
 *   subscribe(key: string, fn: (value: any, key: string) => void): () => void}}
 */
export function createStore(initial = {}) {
  const data = { ...initial };
  const listeners = new Map(); // key -> Set<fn>

  function emit(key, value) {
    for (const k of [key, '*']) {
      for (const fn of [...(listeners.get(k) || [])]) {
        if (!listeners.get(k).has(fn)) continue; // unsubscribed by an earlier listener in this emit
        try { fn(value, key); } catch (e) { console.error('store listener failed', e); }
      }
    }
  }

  function set(key, value) {
    if (Object.is(data[key], value)) return false;
    data[key] = value;
    emit(key, value);
    return true;
  }

  return {
    get: (key) => data[key],
    set,
    update(values) { for (const [k, v] of Object.entries(values)) set(k, v); },
    snapshot: () => ({ ...data }),
    subscribe(key, fn) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return () => listeners.get(key).delete(fn);
    },
  };
}
