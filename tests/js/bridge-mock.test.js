// The mock's surface, and the wrapper every call to the bridge goes through (bridge.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMockApi, sanitizeName } from '../../src/fountscreen/assets/js/bridge-mock.js';
import { call, waitForBridge } from '../../src/fountscreen/assets/js/bridge.js';
import { setStrings } from '../../src/fountscreen/assets/js/core/i18n.js';

const json = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
setStrings(json('../../src/fountscreen/assets/strings/en.json'));

test('the mock has exactly the methods of the Python Api', () => {
  assert.deepEqual(Object.keys(createMockApi()).sort(), json('./fixtures/api-methods.json'));
});

test('every method answers junk with {ok, error} and never rejects', async () => {
  const api = createMockApi('?mock=1');
  const junk = [null, undefined, true, -1, 1.5, NaN, '', 'x', '\ud800', [], {}, { __proto__: null }, 'scripts/x.fountain', 'projects/x'];
  for (const [name, fn] of Object.entries(api)) {
    for (const value of junk) {
      for (const args of [[value], [value, value], [value, value, value]]) {
        const res = await fn(...args);
        assert.equal(typeof res.ok, 'boolean', name);
        assert.notEqual(res.error, 'Something went wrong.', `${name}(${JSON.stringify(value)})`);
      }
    }
  }
});

test('sanitizeName never returns a name the workspace refuses', () => {
  assert.equal(sanitizeName(`${'a'.repeat(79)}.x`), 'a'.repeat(79));
  assert.equal(sanitizeName('...'), 'Untitled');
  assert.equal(sanitizeName('LPT1'), 'LPT1_');
  assert.equal([...sanitizeName('\u{1F3AC}'.repeat(90))].length, 80);
});

test('call() leaves trailing undefined out and refuses one before an argument', async () => {
  const seen = [];
  const api = { m: async (...args) => { seen.push(args); return { ok: true }; } };
  await call(api, 'm', 'a', undefined, undefined);
  await call(api, 'm', 'a', null);
  assert.deepEqual(seen, [['a'], ['a', null]]);
  const res = await call(api, 'm', undefined, 'text');
  assert.equal(res.ok, false);
  assert.equal(seen.length, 2);
});

test('a missing version never overwrites', async () => {
  const api = createMockApi('?mock=1');
  const { id } = await call(api, 'script_save', null, 'mine\n', 'a');
  const file = {}; // a caller that lost the version
  assert.equal((await call(api, 'script_save', id, 'other\n', '', file.version)).ok, false);
  assert.equal((await call(api, 'script_read', id)).text, 'mine\n');
});

test('call() turns a rejection, a throw, an odd answer and a missing method into {ok:false}', async () => {
  const api = { rejects: async () => { throw new Error('secret text'); }, throws: () => { throw new Error('x'); }, odd: async () => 'yes' };
  for (const method of ['rejects', 'throws', 'odd', 'nothing']) {
    const res = await call(api, method);
    assert.equal(res.ok, false, method);
    assert.ok(res.error && !res.error.includes('secret'));
  }
});

/** A bridge whose calls finish only when released, like Python threads finishing in any order. */
function slowApi() {
  const started = [];
  const release = [];
  const make = (name) => (slot) => new Promise((resolve, reject) => {
    started.push(`${name} ${slot}`);
    release.push((fail) => (fail ? reject(new Error('x')) : resolve({ ok: true })));
  });
  return { api: { autosave_write: make('write'), autosave_discard: make('discard'), other: make('other') }, started, release };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('autosave calls of one slot run one after another, so a late write cannot bring back a discarded draft', async () => {
  const { api, started, release } = slowApi();
  const write = call(api, 'autosave_write', 's', 'text');
  const discard = call(api, 'autosave_discard', 's');
  call(api, 'autosave_write', 'other', 'text');
  await tick();
  assert.deepEqual(started, ['write s', 'write other']);
  release[0](true); // a failed write does not block the slot
  assert.equal((await write).ok, false);
  await tick();
  assert.deepEqual(started, ['write s', 'write other', 'discard s']);
  release[2]();
  assert.equal((await discard).ok, true);
  call(api, 'other', 's');
  call(api, 'other', 's');
  await tick();
  assert.equal(started.filter((x) => x === 'other s').length, 2);
});

test('waitForBridge gives the mock with ?mock=1, the pywebview api when there, and times out otherwise', async () => {
  const mock = await waitForBridge({ win: { location: { search: '?mock=1' } } });
  assert.equal((await mock.get_state()).version, 'mock');
  const api = { get_state() {} };
  assert.equal(await waitForBridge({ win: { pywebview: { api }, location: { search: '?mock=1' } } }), api);
  const listeners = [];
  const win = { location: { search: '' }, addEventListener: (_, fn) => listeners.push(fn) };
  const later = waitForBridge({ win });
  win.pywebview = { api };
  listeners[0]();
  assert.equal(await later, api);
  await assert.rejects(waitForBridge({ win: { location: { search: '' }, addEventListener() {} }, timeoutMs: 5 }), /no-bridge/);
});
