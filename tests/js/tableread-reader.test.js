import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseFountain } from '../../src/fountscreen/assets/js/fountain/parser.js';
import { buildModel } from '../../src/fountscreen/assets/js/fountain/model.js';
import { scriptToTurns } from '../../src/fountscreen/assets/js/tableread/turns.js';
import { createReader, MESSAGES, STALL_BASE_MS, STALL_MAX_MS, STALL_PER_CHAR_MS, STALL_QUIET_MAX_MS, VOICE_WAIT_MS } from '../../src/fountscreen/assets/js/tableread/reader.js';
import { FakeSynth, FakeUtterance, voice } from './fake-speech.js';
import { fakeClock } from './helpers/clock.js';

const SOURCE = 'INT. SHED - DAY\n\nMARTA\nWho is there?\n\nOTTO\nOnly me.\n\nRain falls.';
const turns = scriptToTurns(buildModel(parseFountain(SOURCE)), { source: SOURCE });
const [a, b, c] = [voice('Aster'), voice('Birch'), voice('Cedar')];

function setup({ voices = [a, b, c], late = false, load = true, onEvent } = {}) {
  const synth = new FakeSynth(voices, { late });
  const clock = fakeClock();
  const events = [];
  let reader;
  reader = createReader({ synth, UtteranceCtor: FakeUtterance, getVoices: () => synth.getVoices(), clock,
    onEvent: (e) => { events.push(e); onEvent?.(e, reader); } });
  if (load) reader.load(turns);
  const of = (type) => events.filter((e) => e.type === type);
  return { synth, clock, events, reader, of, said: () => synth.spoken.map((u) => u.text) };
}

/** Fire every handler of an old utterance, as a late engine would. */
function ghost(u) {
  u.onstart?.({});
  u.onboundary?.({ name: 'word', charIndex: 0, charLength: 3 });
  u.onend?.({});
  u.onerror?.({ error: 'synthesis-failed' });
}

test('reads the turns in order with their voices, then is done', () => {
  const { synth, reader, of, said } = setup();
  assert.equal(reader.state, 'idle');
  reader.start();
  for (let i = 0; i < turns.length; i++) { assert.equal(reader.turn, i); synth.start(); synth.end(); }
  assert.equal(reader.state, 'done');
  assert.deepEqual(said(), turns.map((t) => t.text));
  assert.deepEqual(of('turn').map((e) => [e.turn, e.speaker, e.line]), [[0, null, 1], [1, 'MARTA', 4], [2, 'OTTO', 7], [3, null, 9]]);
  assert.equal(of('end').length, 1);
  const [narrator, marta, otto, last] = synth.spoken;
  assert.deepEqual([narrator.voice, narrator.rate, narrator.pitch, last.voice], [a, 1, 1, a]);
  assert.ok(marta.voice !== narrator.voice || marta.rate !== 1);
  assert.ok(marta.voice !== otto.voice || marta.rate !== otto.rate);
  reader.start();
  assert.equal(reader.turn, 0);
});

test('word events map to the source, inside a substituted heading too', () => {
  const { synth, reader, of } = setup();
  reader.start();
  synth.word(0, 9);
  synth.word(10, 4);
  synth.word(0, 0, 'sentence');
  synth.word(99, 2);
  synth.word(-1, 2);
  assert.deepEqual(of('word').map((e) => [e.line, e.col, e.length, e.charIndex]), [[1, 0, 15, 0], [1, 5, 4, 10]]);
  synth.end();
  synth.word(4); // no length: up to the next space
  assert.deepEqual([of('word').at(-1).line, of('word').at(-1).col, of('word').at(-1).length], [4, 4, 2]);
});

for (const late of [false, true]) {
  test(`cancel race (${late ? 'late' : 'synchronous'} error): stale events never advance or emit`, () => {
    const { synth, reader, events } = setup({ late });
    const check = (act, state, speaking) => {
      const old = synth.current;
      act();
      synth.flush();
      const before = events.length;
      const count = synth.spoken.length;
      ghost(old);
      assert.equal(events.length, before);
      assert.equal(synth.spoken.length, count);
      assert.equal(reader.state, state);
      assert.equal(synth.current?.text ?? null, speaking);
    };
    reader.start();
    check(() => reader.start(2), 'speaking', turns[2].text);
    check(() => reader.seek(1), 'speaking', turns[1].text);
    check(() => reader.stop(), 'stopped', null);
    reader.start();
    check(() => reader.load(turns.slice(0, 2)), 'stopped', null);
    reader.start();
    check(() => reader.dispose(), 'stopped', null);
    assert.equal(synth.listeners.size, 0);
    reader.start();
    assert.equal(synth.current, null);
  });
}

test('pause, resume, pause just before end, seek while paused, resume after stop', () => {
  const { synth, reader, said } = setup();
  reader.start();
  reader.pause();
  assert.deepEqual([reader.state, synth.paused], ['paused', true]);
  synth.word(0, 3);
  reader.resume();
  assert.deepEqual([reader.state, synth.paused], ['speaking', false]);
  reader.pause();
  synth.end(); // the end was already on its way
  assert.deepEqual([reader.state, reader.turn, said().length], ['paused', 1, 1]);
  reader.resume();
  assert.deepEqual(said(), [turns[0].text, turns[1].text]);
  reader.pause();
  reader.seek(3);
  assert.deepEqual([reader.state, reader.turn, synth.current], ['paused', 3, null]);
  reader.resume();
  assert.equal(synth.current.text, turns[3].text);
  reader.pause();
  reader.stop();
  assert.deepEqual([reader.state, synth.paused], ['stopped', false]);
  reader.resume();
  assert.equal(reader.state, 'stopped');
  reader.start();
  assert.equal(synth.current.text, turns[0].text);
  reader.pause();
  reader.start(2); // a new run from paused must not stay muted
  assert.deepEqual([reader.state, synth.paused, synth.current.text], ['speaking', false, turns[2].text]);
});

test('pause before the last end finishes; seek when stopped sets where to start; bad indexes clamp', () => {
  const { synth, reader } = setup();
  reader.start(99);
  assert.equal(reader.turn, 3);
  reader.pause();
  synth.end();
  assert.deepEqual([reader.state, synth.paused], ['done', false]);
  reader.seek(2);
  assert.equal(synth.current, null);
  reader.start();
  assert.equal(synth.current.text, turns[2].text);
  reader.start(-5);
  assert.equal(reader.turn, 0);
});

test('a real error ends the run with the text alternative and never retries', () => {
  for (const code of ['synthesis-failed', 'audio-busy', 'not-allowed', undefined]) {
    const { synth, clock, reader, of, said } = setup();
    reader.start(1);
    synth.error(code);
    clock.advance(10 * STALL_BASE_MS);
    assert.deepEqual([reader.state, reader.turn, said().length], ['error', 1, 1]);
    assert.equal(of('state').at(-1).message, MESSAGES.error);
    reader.start(); // the learner presses Play: from the failed turn
    assert.equal(synth.current.text, turns[1].text);
  }
});

test('interrupted or canceled from outside is a stop; speak() throwing is an error', () => {
  for (const code of ['interrupted', 'canceled']) {
    const { synth, reader, said } = setup();
    reader.start();
    synth.error(code);
    assert.deepEqual([reader.state, said().length], ['stopped', 1]);
  }
  const { synth, reader } = setup();
  synth.throwOnSpeak = true;
  reader.start();
  assert.equal(reader.state, 'error');
});

test('an engine that goes silent is reported, not retried', () => {
  const { synth, clock, reader, of, said } = setup();
  reader.start();
  synth.start();
  clock.advance(STALL_BASE_MS);
  assert.equal(reader.state, 'speaking');
  synth.word(0, 3);
  reader.pause();
  clock.advance(100 * STALL_BASE_MS); // a pause is not a stall
  assert.equal(reader.state, 'paused');
  reader.resume();
  clock.advance(100 * STALL_BASE_MS);
  assert.deepEqual([reader.state, reader.turn, said().length, synth.current], ['error', 0, 1, null]);
  assert.equal(of('state').at(-1).message, MESSAGES.stalled);
});

test('the stall wait restarts on start and word events, and allows for a slow rate', () => {
  const { synth, clock, reader } = setup();
  reader.setRate(0.75);
  reader.start();
  const plain = STALL_BASE_MS + turns[0].text.length * STALL_PER_CHAR_MS;
  const slow = STALL_BASE_MS + Math.ceil((turns[0].text.length * STALL_PER_CHAR_MS) / 0.75);
  clock.advance(plain + 1);
  assert.equal(reader.state, 'speaking');
  synth.start();
  clock.advance(slow - 1);
  assert.equal(reader.state, 'speaking');
  synth.word(0, 3);
  clock.advance(slow - 1);
  assert.equal(reader.state, 'speaking');
  clock.advance(1);
  assert.equal(reader.state, 'error');
});

test('a very long speech is still found silent', () => {
  const source = `@A\n${'word '.repeat(5000)}`;
  const long = scriptToTurns(buildModel(parseFountain(source)), { source });
  const { synth, clock, reader } = setup();
  reader.load(long);
  reader.start();
  clock.advance(STALL_QUIET_MAX_MS - 1);
  assert.equal(reader.state, 'speaking');
  clock.advance(1);
  assert.equal(reader.state, 'error');
  reader.start();
  synth.word(0, 4);
  clock.advance(STALL_MAX_MS);
  assert.equal(reader.state, 'error');
});

test('a shared engine: idle, loading and cancelled readers leave the others alone', () => {
  for (const late of [false, true]) {
    const synth = new FakeSynth([a], { late });
    const make = () => {
      const reader = createReader({ synth, UtteranceCtor: FakeUtterance, getVoices: () => synth.getVoices(), clock: fakeClock() });
      reader.load(turns);
      return reader;
    };
    const [first, second, idle] = [make(), make(), make()];
    first.start();
    idle.stop();
    idle.dispose();
    assert.equal(synth.cancels, 1);
    second.start(1); // cancels the first, whose error may come late
    synth.flush();
    assert.deepEqual([first.state, second.state, synth.current.text], ['stopped', 'speaking', turns[1].text]);
    first.dispose();
    assert.equal(synth.current.text, turns[1].text);
  }
});

test('while paused no word is reported', () => {
  const { synth, reader, of } = setup();
  reader.start();
  reader.pause();
  synth.word(0, 3);
  assert.deepEqual(of('word'), []);
});

test('load() and seek() while waiting for voices', () => {
  const loaded = setup({ voices: [] });
  loaded.reader.start(1);
  loaded.reader.load(turns.slice(0, 2));
  loaded.synth.setVoices([a]);
  assert.deepEqual([loaded.reader.state, loaded.said()], ['idle', []]);
  const sought = setup({ voices: [] });
  sought.reader.start();
  sought.reader.seek(2);
  sought.synth.setVoices([a]);
  assert.deepEqual(sought.said(), [turns[2].text]);
});

test('stop and dispose drop the wait for voices', () => {
  const { clock, reader } = setup({ voices: [] });
  reader.start();
  reader.stop();
  clock.advance(VOICE_WAIT_MS);
  assert.equal(reader.state, 'stopped'); // the timer would have said unavailable
  const live = new Set();
  const counted = { setTimeout: (fn) => { live.add(fn); return fn; }, clearTimeout: (fn) => live.delete(fn) };
  const synth = new FakeSynth([]);
  createReader({ synth, UtteranceCtor: FakeUtterance, getVoices: () => [], clock: counted }).dispose();
  assert.equal(live.size, 0);
});

test('listeners may call back into the reader, or throw', () => {
  const stops = setup({ onEvent: (e, r) => { if (e.type === 'turn' && e.turn === 1) r.stop(); } });
  stops.reader.start();
  stops.synth.end();
  assert.deepEqual([stops.reader.state, stops.said().length], ['stopped', 1]);
  const jumps = setup({ onEvent: (e, r) => { if (e.type === 'turn' && e.turn === 0) r.seek(2); } });
  jumps.reader.start();
  assert.deepEqual([jumps.said(), jumps.reader.turn], [[turns[2].text], 2]);
  const throws = setup({ onEvent: () => { throw new Error('ui bug'); } });
  throws.reader.start();
  throws.synth.end();
  assert.equal(throws.reader.turn, 1);
});

test('voices arriving late: a start waits for them', () => {
  const { synth, clock, reader, said } = setup({ voices: [] });
  assert.equal(reader.state, 'loading'); // load() does not give up the wait
  reader.start(1);
  clock.advance(15);
  synth.setVoices([]);
  assert.equal(reader.state, 'loading');
  synth.setVoices([b]);
  assert.deepEqual([reader.state, said()], ['speaking', [turns[1].text]]);
  synth.setVoices([b]);
  clock.advance(VOICE_WAIT_MS);
  assert.equal(said().length, 1);
});

test('no local English voice: unavailable, and recovery', () => {
  const { synth, clock, reader, of, said } = setup({ voices: [] });
  reader.start();
  clock.advance(VOICE_WAIT_MS);
  assert.equal(reader.state, 'unavailable');
  assert.equal(of('state').at(-1).message, MESSAGES.unavailable);
  reader.start();
  assert.deepEqual([reader.state, said()], ['unavailable', []]);
  synth.setVoices([a]);
  assert.deepEqual([reader.state, said()], ['idle', []]); // nothing starts by itself
  for (const list of [[voice('Dona', 'pt-BR')], [voice('Cloud', 'en-US', false)], []]) {
    synth.setVoices(list);
    assert.equal(reader.state, 'unavailable');
    synth.setVoices([a]);
    assert.equal(reader.state, 'idle');
  }
  const poll = setup({ voices: [] });
  poll.synth.voices = [a]; // no event: the wait finds them
  poll.clock.advance(VOICE_WAIT_MS);
  assert.equal(poll.reader.state, 'idle');
});

test('stop while waiting for voices starts nothing later', () => {
  const { synth, clock, reader, said } = setup({ voices: [] });
  reader.start();
  reader.stop();
  synth.setVoices([a]);
  clock.advance(VOICE_WAIT_MS);
  assert.deepEqual([reader.state, said()], ['stopped', []]);
});

test('voiceschanged during a run is picked up by the next run only', () => {
  const { synth, reader } = setup();
  reader.start();
  synth.setVoices([voice('Zed')]);
  synth.end();
  assert.notEqual(synth.current.voice.name, 'Zed');
  synth.setVoices([]);
  assert.equal(reader.state, 'speaking');
  synth.setVoices([voice('Zed')]);
  reader.start();
  assert.equal(synth.current.voice.name, 'Zed');
});

test('rate, one voice for all, and what to tell the learner', () => {
  const { synth, reader } = setup({ voices: [a] });
  reader.setRate(9);
  reader.setRate('x');
  reader.start(1);
  assert.equal(synth.current.voice, a);
  assert.ok(synth.current.rate > 1.3);
  reader.start(0); // the narrator's own rate is 1
  assert.equal(synth.current.rate, 1.5);
  reader.start(1);
  reader.setMultiVoice(false);
  reader.setRate(0.75);
  synth.end();
  assert.deepEqual([synth.current.rate, synth.current.pitch], [0.75, 1]);
  assert.deepEqual(reader.info(), { voiceCount: 1, fewVoices: true, reused: false, messages: [MESSAGES.fewVoices] });
  const many = scriptToTurns(buildModel(parseFountain('@A\nx\n\n@B\nx\n\n@C\nx')), { source: '@A\nx\n\n@B\nx\n\n@C\nx' });
  reader.load(many);
  assert.deepEqual(reader.info().messages, [MESSAGES.fewVoices, MESSAGES.voicesReused]);
});

test('nothing to read, and every message key has a string', () => {
  const { reader, of, said } = setup({ load: false });
  reader.start();
  assert.deepEqual([reader.state, of('end').length, said()], ['done', 1, []]);
  const strings = JSON.parse(fs.readFileSync(new URL('../../src/fountscreen/assets/strings/en.json', import.meta.url), 'utf8'));
  for (const key of Object.values(MESSAGES)) {
    const [section, name] = key.split('.');
    assert.equal(typeof strings[section][name], 'string');
  }
});
