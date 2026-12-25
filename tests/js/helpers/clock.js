// A clock for tests: timers fire only when `advance` passes them, so nothing waits for real.

/** Let every queued promise callback run. */
export const tick = () => new Promise((r) => setTimeout(r, 0));

/** @returns {{setTimeout(fn: Function, ms: number): number, clearTimeout(id: number): void, advance(ms: number): void}} */
export function fakeClock() {
  let now = 0;
  let next = 0;
  const timers = new Map();
  return {
    setTimeout(fn, ms) { timers.set(++next, { at: now + ms, fn }); return next; },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const [id, timer] = [...timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || [];
        if (!timer) break;
        timers.delete(id);
        now = timer.at;
        timer.fn();
      }
      now = end;
    },
  };
}
