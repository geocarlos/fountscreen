// The unsaved-work flag (shell/unsaved.js) is what arms the native close prompt: a flag that is lost means a lost buffer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createUnsaved } from '../../src/fountscreen/assets/js/shell/unsaved.js';
import { fakeClock, tick } from './helpers/clock.js';

/** A `set_unsaved` whose calls are answered by hand. */
function bridge() {
  const sent = [];
  const answers = [];
  const send = (v) => new Promise((resolve, reject) => { sent.push(v); answers.push({ resolve, reject }); });
  const answer = async (res = { ok: true }) => { answers.shift().resolve(res); await tick(); };
  return { sent, answers, send, answer };
}

test('the flag is true while any owner has unsaved work, and is sent only when that changes', async () => {
  const b = bridge();
  const unsaved = createUnsaved(b.send, { timers: fakeClock() });
  unsaved.set('sandbox', true);
  assert.equal(unsaved.unsaved, true);
  await tick();
  await b.answer();
  unsaved.set('prompts', true);
  unsaved.set('sandbox', false);
  await tick();
  assert.deepEqual(b.sent, [true], 'another owner still has work');
  unsaved.set('prompts', false);
  assert.equal(unsaved.unsaved, false);
  await tick();
  await b.answer();
  assert.deepEqual(b.sent, [true, false]);
});

test('a change while a call is in flight is sent when it answers, one call at a time', async () => {
  const b = bridge();
  const unsaved = createUnsaved(b.send, { timers: fakeClock() });
  unsaved.set('sandbox', true);
  await tick();
  unsaved.set('sandbox', false);
  await tick();
  assert.deepEqual(b.sent, [true]);
  await b.answer();
  assert.deepEqual(b.sent, [true, false]);
});

test('sync sends the current state even when nothing changed', async () => {
  const b = bridge();
  const unsaved = createUnsaved(b.send, { timers: fakeClock() });
  unsaved.sync();
  await tick();
  await b.answer();
  unsaved.set('sandbox', false);
  unsaved.sync();
  await tick();
  assert.deepEqual(b.sent, [false, false]);
});

for (const [what, fail] of [
  ['refused', (b) => b.answers.shift().resolve({ ok: false, error: 'no' })],
  ['rejected', (b) => b.answers.shift().reject(new Error('x'))],
  ['unanswered', (b, clock) => clock.advance(10000)],
]) {
  test(`a ${what} report is sent again after a pause, a limited number of times`, async () => {
    const b = bridge();
    const clock = fakeClock();
    const unsaved = createUnsaved(b.send, { timers: clock, retryMs: [100, 200] });
    unsaved.set('sandbox', true);
    await tick();
    for (const [pause, count] of [[100, 2], [200, 3]]) {
      fail(b, clock);
      await tick();
      clock.advance(pause - 1);
      await tick();
      assert.equal(b.sent.length, count - 1, 'no tight loop');
      clock.advance(1);
      await tick();
      assert.equal(b.sent.length, count);
    }
    fail(b, clock);
    await tick();
    clock.advance(1e6);
    await tick();
    assert.deepEqual(b.sent, [true, true, true], 'bounded');
    unsaved.set('sandbox', true); // the next report tries again
    await tick();
    assert.equal(b.sent.length, 4);
  });
}

test('after a failed report the flag is unknown: going back to the old state is sent too', async () => {
  const b = bridge();
  const clock = fakeClock();
  const unsaved = createUnsaved(b.send, { timers: clock, retryMs: [] });
  unsaved.sync();
  await tick();
  await b.answer();
  unsaved.set('sandbox', true);
  await tick();
  clock.advance(10000); // may have arrived all the same
  unsaved.set('sandbox', false);
  await tick();
  assert.deepEqual(b.sent, [false, true, false]);
});

test('a late answer to a call given up on is ignored', async () => {
  const b = bridge();
  const clock = fakeClock();
  const unsaved = createUnsaved(b.send, { timers: clock, retryMs: [100] });
  unsaved.set('sandbox', true);
  await tick();
  clock.advance(10000);
  clock.advance(100);
  await tick();
  assert.equal(b.sent.length, 2);
  await b.answer(); // the first call, late
  unsaved.set('sandbox', false);
  await tick();
  assert.equal(b.sent.length, 2, 'the second call is still the one in flight');
});
