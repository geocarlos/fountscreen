// Seeded random Fountain-like text, shared by the fuzz tests. Test-only.

// mulberry32: small, fast, good enough for test input.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TOKENS = ['INT. ', 'EXT. ', 'EST. ', 'I/E ', 'INT ', 'MARA', 'DEV', 'JOE (V.O.)', 'JOE (O.S.', "(cont'd)", 'Hello there.', 'He waits.', 'CUT TO:', 'FADE OUT.',
  ' - DAY', ' #1A#', '*', '**', '***', '_', '\\*', '\\', '^', '@', '!', '.', '..', '#', '##', '=', '===', '~', '>', '<', '> ', '(', ')', '(beat)', '[[', ']]', '/*', '*/',
  'Title:', 'Author: A', 'Note: x', 'Draft date 2026', '    ', '\t', '\u0020\u0020', ' ', 'é', '😀', '\f', '\u0001', '\uFEFF', 'R2D2', 'The door SLAMS.', 'BANG!', ': ', '"', '\u2028', '\u2029', '\u0085'];
const GLUE = ['', '', '', ' ', ''];
export const BREAKS = ['\n', '\n', '\n\n', '\n\n', '\r\n', '\r', '\n\u0020\u0020\n', '\n'];

export function randomText(rand) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  let out = '';
  const pieces = 1 + Math.floor(rand() * 40);
  for (let i = 0; i < pieces; i++) {
    out += pick(TOKENS) + pick(GLUE);
    if (rand() < 0.35) out += pick(BREAKS);
  }
  return out;
}

export function mutate(text, rand) {
  let s = text;
  const edits = 1 + Math.floor(rand() * 4);
  for (let i = 0; i < edits; i++) {
    const at = Math.floor(rand() * (s.length + 1));
    const r = rand();
    if (r < 0.4) s = s.slice(0, at) + s.slice(at + 1 + Math.floor(rand() * 3));
    else if (r < 0.8) s = s.slice(0, at) + TOKENS[Math.floor(rand() * TOKENS.length)] + s.slice(at);
    else s = s.slice(0, at) + BREAKS[Math.floor(rand() * BREAKS.length)] + s.slice(at);
  }
  return s;
}
