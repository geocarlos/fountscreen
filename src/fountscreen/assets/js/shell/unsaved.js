/** The shell's "unsaved work" flag. Tools (sandbox, prompt workshop) report `setUnsaved(owner, bool)`; the native window-close
 * prompt reads the aggregate (any owner unsaved). The bridge is called only when the aggregate changes, one call at a time.
 * A failed or unanswered call leaves the app's flag unknown, so it is sent again: a few times with growing pauses, and
 * after that with the next change. */

/**
 * @param {(unsaved: boolean) => Promise<{ok?: boolean}>} send reports the aggregate to the app (`set_unsaved`)
 * @param {{timeoutMs?: number, retryMs?: number[], timers?: {setTimeout: Function, clearTimeout: Function}}} [opts] a call
 *   that has not answered after `timeoutMs` counts as failed; `retryMs` are the pauses before the automatic retries
 * @returns {{set: (owner: string, unsaved: boolean) => void, sync: () => void, readonly unsaved: boolean}}
 *   `sync` sends the current state even if nothing changed (boot: start from a clean flag)
 */
export function createUnsaved(send, { timeoutMs = 10000, retryMs = [1000, 3000, 10000], timers = globalThis } = {}) {
  const owners = new Set();
  let reported = null; // what the app last confirmed (null: unknown)
  let sending = false;
  let failures = 0;
  let retry = null;
  function flush() {
    const want = owners.size > 0;
    if (sending || reported === want) return;
    timers.clearTimeout(retry);
    sending = true;
    let done = false;
    const finish = (ok) => {
      if (done) return; // answered or timed out already: a late answer is ignored
      done = true; timers.clearTimeout(timer); sending = false;
      if (ok) {
        reported = want;
        failures = 0;
        flush(); // the state may have moved on while in flight
        return;
      }
      reported = null; // the call may or may not have arrived
      if (failures < retryMs.length) retry = timers.setTimeout(flush, retryMs[failures++]);
    };
    const timer = timers.setTimeout(() => finish(false), timeoutMs);
    Promise.resolve().then(() => send(want)).then((res) => finish(!!(res && res.ok)), () => finish(false));
  }
  return {
    set(owner, unsaved) {
      if (unsaved) owners.add(owner); else owners.delete(owner);
      failures = 0;
      flush();
    },
    sync() { reported = null; failures = 0; flush(); },
    get unsaved() { return owners.size > 0; },
  };
}
