// The mock's rules and reply shapes, on the case table that tests/test_bridge_cases.py runs against the real Python
// bridge: a change on either side that the other does not mirror fails here or there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMockApi } from '../../src/fountscreen/assets/js/bridge-mock.js';

const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/bridge-cases.json', import.meta.url), 'utf8'));

/** `$<step>.<field>` is a value of an earlier reply; `{$repeat: [text, n]}` is a long string. */
function fill(value, results) {
  if (typeof value === 'string') {
    const m = /^\$(\d+)\.(\w+)$/.exec(value);
    return m ? results[Number(m[1])][m[2]] : value;
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, results));
  if (!value || typeof value !== 'object') return value;
  if (value.$repeat) return value.$repeat[0].repeat(value.$repeat[1]);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, results)]));
}

/** `expected` is a subset of `actual`: listed keys must match, arrays in full length. */
function subset(actual, expected, where) {
  if (Array.isArray(expected)) {
    assert.equal(actual?.length, expected.length, `${where}: ${JSON.stringify(actual)}`);
    expected.forEach((v, i) => subset(actual[i], v, `${where}[${i}]`));
  } else if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', `${where}: ${JSON.stringify(actual)}`);
    for (const [k, v] of Object.entries(expected)) subset(actual[k], v, `${where}.${k}`);
  } else assert.equal(actual, expected, where);
}

for (const scenario of cases) {
  test(`mock: ${scenario.name}`, async () => {
    const api = createMockApi(`?mock=1${scenario.cancel ? '&cancel=1' : ''}${scenario.readonly ? '&readonly=1' : ''}`);
    const results = [];
    for (const [i, step] of scenario.steps.entries()) {
      const res = await api[step.call](...fill(step.args, results));
      results.push(res);
      const where = `step ${i} ${step.call} ${JSON.stringify(res)}`;
      subset(res, fill(step.expect, results), where);
      if (step.keys) assert.deepEqual(Object.keys(res).sort(), step.keys, where);
    }
  });
}

test('the mock copies arguments and replies, and turns undefined into null as the transport does', async () => {
  const api = createMockApi('?mock=1');
  const made = await api.script_save(undefined, 'x\n', 'a');
  assert.equal(made.id, 'scripts/a.fountain');
  const state = await api.get_state();
  state.settings.theme = 'broken';
  assert.equal((await api.get_state()).settings.theme, 'auto');
});

test('flags: notice, built, preview and theme', async () => {
  const state = await createMockApi('?mock=1&notice=1&built=1&preview=1&theme=dark').get_state();
  assert.match(state.progress.notice, /could not be read/);
  assert.equal(state.content_hash, 'mock');
  assert.equal(state.preview, true);
  assert.equal(state.settings.theme, 'dark');
});
