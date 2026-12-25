// A fake speechSynthesis for tests: nothing is heard and nothing happens until the test says so.
// It keeps the engine's habits the reader has to survive: `cancel()` fires `error:'interrupted'`
// (at once, or later with `late: true`) and leaves a paused engine paused, so a later `speak`
// only queues until `resume()`.

/** A voice object. Names are invented: the code must never depend on real ones. */
export const voice = (name, lang = 'en-US', localService = true) => ({ name, lang, localService, voiceURI: `fake:${name}` });

export class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.voice = null;
    this.rate = 1;
    this.pitch = 1;
  }
}

export class FakeSynth {
  constructor(voices = [], { late = false } = {}) {
    this.voices = voices;
    this.late = late;
    this.queue = [];
    this.spoken = []; // every utterance ever given to speak()
    this.held = []; // events waiting for flush() when late
    this.paused = false;
    this.listeners = new Set();
    this.cancels = 0;
    this.throwOnSpeak = false;
  }

  getVoices() { return this.voices.slice(); }
  addEventListener(type, fn) { if (type === 'voiceschanged') this.listeners.add(fn); }
  removeEventListener(type, fn) { this.listeners.delete(fn); }

  setVoices(voices) {
    this.voices = voices;
    for (const fn of [...this.listeners]) fn({ type: 'voiceschanged' });
  }

  get speaking() { return this.queue.length > 0; }
  get pending() { return this.queue.length > 1; }
  get current() { return this.queue[0] ?? null; }

  speak(utterance) {
    if (this.throwOnSpeak) throw new Error('speak failed');
    this.spoken.push(utterance);
    this.queue.push(utterance);
  }

  cancel() {
    this.cancels++;
    const gone = this.queue.splice(0);
    for (const u of gone) {
      const fire = () => u.onerror?.({ error: 'interrupted' });
      if (this.late) this.held.push(fire); else fire();
    }
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; }
  flush() { for (const fire of this.held.splice(0)) fire(); }

  // ---- what the engine would do on its own ----

  start() { this.current?.onstart?.({}); }
  word(charIndex, charLength, name = 'word') { this.current?.onboundary?.({ name, charIndex, charLength }); }
  end() { this.queue.shift()?.onend?.({}); }
  error(error) { this.queue.shift()?.onerror?.({ error }); }
}
