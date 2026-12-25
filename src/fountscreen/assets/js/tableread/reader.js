// The table-read state machine. Plain ES module: the speech engine and the clock are injected,
// nothing here touches the DOM or a global.
//
//   idle | loading | speaking | paused | stopped | done | unavailable | error
//
// Every run has a token and every utterance handler checks both the token and that its
// utterance is still the current one, so a late `end`, `error` or `boundary` (after cancel,
// seek, stop, a second start or a new script) does nothing. Whoever changes the run bumps the
// token BEFORE calling `synth.cancel()`, which may fire its error at once.

import { assign, comboCount, narratorCombo, pickVoices } from './voices.js';
import { locate } from './highlight.js';

/** How long to wait for `voiceschanged` before giving up on an empty voice list. */
export const VOICE_WAIT_MS = 1500;
/** Silence after which the engine is taken to be stuck: this plus STALL_PER_CHAR_MS per unit left. */
export const STALL_BASE_MS = 10000;
export const STALL_PER_CHAR_MS = 200;
/** The longest wait for a voice that has reported words before: its events come all the time. */
export const STALL_MAX_MS = 30000;
/** The longest wait for a voice that never has: it may be silent through a whole long speech. */
export const STALL_QUIET_MAX_MS = 300000;

/** Keys of strings/en.json that events and `info()` hand to the UI. */
export const MESSAGES = Object.freeze({
  unavailable: 'tableread.unavailable',
  error: 'tableread.error',
  stalled: 'tableread.stalled',
  fewVoices: 'tableread.fewVoices',
  voicesReused: 'tableread.voicesReused',
});

const ACTIVE = new Set(['speaking', 'paused']);

/**
 * Events: `{type: 'state'|'turn'|'word'|'end', state, turn, line, col, length}`; `turn` is an
 * index into the loaded turns, `line`/`col`/`length` a stretch of one source line (null when
 * there is no turn). `turn` events add `role` and `speaker`, `word` events `charIndex`,
 * `state` events `message` (a strings key) for unavailable and error.
 * `clock` is `window`, or wrappers that call its timers: an object holding the bare browser
 * functions throws "Illegal invocation".
 * @param {{synth: SpeechSynthesis, UtteranceCtor: typeof SpeechSynthesisUtterance,
 *   getVoices: () => SpeechSynthesisVoice[],
 *   clock: {setTimeout: Function, clearTimeout: Function},
 *   onEvent?: (event: object) => void}} deps
 */
export function createReader({ synth, UtteranceCtor, getVoices, clock, onEvent }) {
  let state = 'idle';
  let turns = [];
  let index = 0; // the turn being read, or the one the next start() takes
  let token = 0;
  let current = null; // the utterance being spoken; null while paused between two
  let owns = false; // whether the shared engine holds speech (or a pause) of this reader
  const reporting = new Set(); // voices that have sent word events
  let pending = null; // the turn to start once voices arrive
  let voices = [];
  let cast = new Map();
  let multiVoice = true;
  let rate = 1;
  let voiceTimer = null;
  let stallTimer = null;
  let disposed = false;

  function emit(type, extra) {
    const turn = turns[index] ? index : null;
    // a word event brings its own place: finding the whole turn for each word would be quadratic
    const place = turn === null || extra?.line ? null : locate(turns[index], 0, turns[index].text.length);
    const event = { type, state, turn, line: place?.line ?? null, col: place?.col ?? null,
      length: place?.length ?? null, ...extra };
    // a listener that throws must not leave the machine half way
    try { onEvent?.(event); } catch { /* the listener's own problem */ }
  }

  function setState(next, message) {
    if (state === next && !message) return;
    state = next;
    emit('state', message ? { message } : undefined);
  }

  const disarm = () => {
    if (stallTimer !== null) clock.clearTimeout(stallTimer);
    stallTimer = null;
  };

  const stopWaiting = () => {
    if (voiceTimer !== null) clock.clearTimeout(voiceTimer);
    voiceTimer = null;
  };

  /** Makes every handler of the current utterance stale. */
  function release() {
    token++;
    current = null;
    disarm();
  }

  /**
   * Ends the run's speech. The engine is shared, so it is left alone unless it holds something
   * of this reader, or `force` (about to speak). Cancel leaves a paused engine paused.
   */
  function silence(force = false) {
    release();
    if (!owns && !force) return;
    owns = false;
    try {
      synth.cancel();
      synth.resume();
    } catch { /* nothing left to stop */ }
  }

  function fail(message) {
    silence();
    setState('error', message);
  }

  function arm(remaining) {
    disarm();
    const run = token, utterance = current;
    const cap = reporting.has(utterance.voice) ? STALL_MAX_MS : STALL_QUIET_MAX_MS;
    const wait = STALL_BASE_MS + Math.ceil((remaining * STALL_PER_CHAR_MS) / Math.min(1, utterance.rate));
    stallTimer = clock.setTimeout(() => {
      stallTimer = null;
      if (run === token && utterance === current && state === 'speaking') fail(MESSAGES.stalled);
    }, Math.min(cap, wait));
  }

  function finish() {
    release();
    owns = false; // the last utterance has ended
    if (state === 'paused') synth.resume();
    index = turns.length - 1;
    setState('done');
    if (state !== 'done') return;
    emit('end');
    if (state === 'done') index = 0;
  }

  /** Speaks turn `index` of the current run. */
  function speak() {
    const run = token;
    const turn = turns[index];
    current = null;
    emit('turn', { role: turn.role, speaker: turn.speaker });
    if (run !== token || state !== 'speaking' || current) return; // the listener moved on
    const combo = (turn.role === 'character' && multiVoice && cast.get(turn.key)) || narratorCombo(voices);
    let utterance;
    const mine = () => run === token && utterance === current;
    try {
      utterance = new UtteranceCtor(turn.text);
      utterance.voice = combo.voice;
      utterance.lang = combo.voice.lang;
      utterance.rate = Math.min(10, Math.max(0.1, combo.rate * rate));
      utterance.pitch = combo.pitch;
      utterance.onstart = () => { if (mine() && state === 'speaking') arm(turn.text.length); };
      utterance.onboundary = (e) => {
        if (!mine() || state !== 'speaking' || (e.name && e.name !== 'word')) return;
        const place = locate(turn, e.charIndex, e.charLength);
        if (!place) return;
        reporting.add(utterance.voice);
        arm(turn.text.length - e.charIndex);
        emit('word', { line: place.line, col: place.col, length: place.length, charIndex: e.charIndex });
      };
      utterance.onend = () => {
        if (!mine()) return;
        disarm();
        current = null;
        if (index + 1 >= turns.length) finish();
        else {
          index++;
          // an end that arrives after pause() waits for resume()
          if (state === 'speaking') speak();
        }
      };
      utterance.onerror = (e) => {
        if (!mine()) return;
        // cancelled by someone else: a normal stop, and nothing advances
        if (e?.error === 'interrupted' || e?.error === 'canceled') {
          // whoever cancelled may be speaking already: do not cancel again
          release();
          owns = false;
          if (state === 'paused') synth.resume();
          setState('stopped');
        } else fail(MESSAGES.error);
      };
      current = utterance;
      arm(turn.text.length);
      owns = true;
      synth.speak(utterance);
    } catch {
      if (run === token) fail(MESSAGES.error);
    }
  }

  /** A new run from turn `from`, with the voices as they are now (they are not empty). */
  function begin(from) {
    silence(true);
    const run = token;
    pending = null;
    index = from;
    cast = assign(turns.filter((t) => t.role === 'character').map((t) => t.key), voices);
    setState('speaking');
    if (run === token && state === 'speaking') speak();
  }

  /** Reads the voice list. Returns 'ready', 'none' (no local English voice) or 'empty'. */
  function refresh() {
    let all = [];
    try { all = Array.from(getVoices() || []); } catch { /* treated as empty */ }
    voices = pickVoices(all);
    return voices.length ? 'ready' : all.length ? 'none' : 'empty';
  }

  function unavailable() {
    stopWaiting();
    pending = null;
    if (state !== 'unavailable') setState('unavailable', MESSAGES.unavailable);
  }

  function wait() {
    if (voiceTimer === null) {
      voiceTimer = clock.setTimeout(() => {
        voiceTimer = null;
        arrived(true);
      }, VOICE_WAIT_MS);
    }
    setState('loading');
  }

  /** `voiceschanged` or the end of the wait. */
  function arrived(last) {
    if (disposed || ACTIVE.has(state)) return; // voices are only picked between runs
    const found = refresh();
    if (found === 'ready') {
      stopWaiting();
      if (pending !== null) begin(pending);
      else if (state === 'loading' || state === 'unavailable') setState('idle');
    } else if (found === 'none' || last || state !== 'loading') unavailable();
  }

  const onVoicesChanged = () => arrived(false);
  if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', onVoicesChanged);
  else synth.onvoiceschanged = onVoicesChanged;

  const clamp = (i) => Math.min(turns.length - 1, Math.max(0, Math.trunc(Number(i)) || 0));

  const api = {
    get state() { return state; },
    get turn() { return index; },

    /** A new script (or changed text): stops any run and keeps the turns for the next start(). */
    load(list) {
      if (disposed) return;
      const busy = ACTIVE.has(state);
      if (busy) silence();
      pending = null; // while loading, keep waiting for voices but start nothing
      turns = Array.from(list || []);
      index = 0;
      if (busy || state === 'done' || state === 'error') setState('stopped');
    },

    /** Reads from turn `from` (default: the last seek, else the start). Cancels a current run. */
    start(from) {
      if (disposed) return;
      silence();
      if (!turns.length) {
        setState('done');
        emit('end');
        return;
      }
      const at = clamp(from ?? index);
      const found = refresh();
      if (found === 'ready') {
        stopWaiting();
        begin(at);
      } else if (found === 'none' || state === 'unavailable') {
        stopWaiting();
        pending = null;
        setState('unavailable', MESSAGES.unavailable);
      } else {
        index = at;
        pending = at;
        wait();
      }
    },

    pause() {
      if (state !== 'speaking') return;
      disarm();
      setState('paused');
      if (state === 'paused') synth.pause();
    },

    resume() {
      if (state !== 'paused') return;
      const run = token;
      setState('speaking');
      if (run !== token || state !== 'speaking') return;
      synth.resume();
      if (current) arm(turns[index].text.length);
      else speak();
    },

    stop() {
      if (!ACTIVE.has(state) && state !== 'loading') return;
      silence();
      pending = null;
      stopWaiting();
      index = 0;
      setState('stopped');
    },

    /** Jumps to a turn: a run goes on (or stays paused) from there; otherwise start() will. */
    seek(to) {
      if (disposed || !turns.length) return;
      const at = clamp(to);
      if (state === 'speaking') begin(at);
      else {
        if (state === 'paused') silence();
        index = at;
        if (pending !== null) pending = at;
        emit('turn', { role: turns[at].role, speaker: turns[at].speaker });
      }
    },

    /** Speed multiplier, 0.75 to 1.5. Applies from the next utterance. */
    setRate(value) {
      const n = Number(value);
      if (Number.isFinite(n)) rate = Math.min(1.5, Math.max(0.75, n));
    },

    /** False: every part is read by the narrator's voice. Applies from the next utterance. */
    setMultiVoice(value) { multiVoice = !!value; },

    /** What the UI tells the learner about the voices. `messages` are strings keys. */
    info() {
      const speakers = new Set(turns.filter((t) => t.role === 'character' && t.key).map((t) => t.key)).size;
      const fewVoices = voices.length === 1;
      const reused = voices.length > 0 && speakers > comboCount(voices);
      return { voiceCount: voices.length, fewVoices, reused,
        messages: [...(fewVoices ? [MESSAGES.fewVoices] : []), ...(reused ? [MESSAGES.voicesReused] : [])] };
    },

    /** Route change, unmount or window close: stops and lets go of the engine. */
    dispose() {
      if (disposed) return;
      api.stop();
      disposed = true;
      stopWaiting();
      if (typeof synth.removeEventListener === 'function') synth.removeEventListener('voiceschanged', onVoicesChanged);
      else if (synth.onvoiceschanged === onVoicesChanged) synth.onvoiceschanged = null;
    },
  };

  const found = refresh();
  if (found === 'empty') wait();
  else if (found === 'none') unavailable();
  return api;
}
