// A bounded line diff, to tell which lines of the start text are still there. Pure.

// Limits that keep a rewrite of a huge text quick. Beyond them only the common start and end of
// the two texts count as unchanged, which is the strict side for the caller.
const MAX_CHANGES = 1000; // inserted plus deleted lines
const MAX_STEPS = 5e6; // equal lines walked

/**
 * Pairs of equal lines of a minimal edit (Myers), or none when a limit is reached.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {[number, number][]|null}
 */
function myers(a, b) {
  const max = Math.min(a.length + b.length, MAX_CHANGES);
  const v = new Int32Array(2 * max + 3);
  const mid = max + 1;
  const trace = [];
  let steps = 0;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(mid - d, mid + d + 1)); // the state before this round
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[mid + k - 1] < v[mid + k + 1]) ? v[mid + k + 1] : v[mid + k - 1] + 1;
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) { x++; y++; steps++; }
      v[mid + k] = x;
      if (x >= a.length && y >= b.length) return backtrack(trace, a.length, b.length);
    }
    if (steps > MAX_STEPS) break;
  }
  return null;
}

function backtrack(trace, x, y) {
  const pairs = [];
  for (let d = trace.length - 1; d > 0; d--) {
    const before = trace[d], k = x - y;
    const at = (i) => before[i + d];
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevX = at(down ? k + 1 : k - 1);
    const prevY = prevX - (down ? k + 1 : k - 1);
    const startX = down ? prevX : prevX + 1;
    while (x > startX) pairs.push([--x, --y]);
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) pairs.push([--x, --y]);
  return pairs;
}

/**
 * Which lines of `a` are unchanged in `b`. `toB[i]` is the line of `b` that line i of `a` became,
 * or -1; `toA` is the reverse. `regionA` and `regionB` number the changed regions: lines with the
 * same number lie between the same two unchanged lines. `complete` is false when a limit was
 * reached: the regions then say nothing.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {{toA: Int32Array, toB: Int32Array, regionA: Int32Array, regionB: Int32Array, complete: boolean}}
 */
export function diffLines(a, b) {
  const shortest = Math.min(a.length, b.length);
  let head = 0;
  while (head < shortest && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < shortest - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;

  const toB = new Int32Array(a.length).fill(-1);
  const toA = new Int32Array(b.length).fill(-1);
  const pair = (i, j) => { toB[i] = j; toA[j] = i; };
  for (let i = 0; i < head; i++) pair(i, i);
  for (let i = 0; i < tail; i++) pair(a.length - 1 - i, b.length - 1 - i);
  const middle = myers(a.slice(head, a.length - tail), b.slice(head, b.length - tail));
  for (const [i, j] of middle ?? []) pair(head + i, head + j);

  const regions = (map) => {
    const out = new Int32Array(map.length);
    let seen = 0;
    map.forEach((other, i) => {
      out[i] = seen;
      if (other >= 0) seen++;
    });
    return out;
  };
  return { toA, toB, regionA: regions(toB), regionB: regions(toA), complete: middle !== null };
}
