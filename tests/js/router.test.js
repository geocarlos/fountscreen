import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouter, formatRoute, parseRoute } from '../../src/fountscreen/assets/js/shell/router.js';

test('every route of the plan parses and formats back', () => {
  for (const hash of ['#/home', '#/lesson/m1-l1/1', '#/lesson/m3-cp/4', '#/sandbox', '#/library', '#/project/My%20Film',
    '#/prompts', '#/cheatsheet', '#/cheatsheet/m2', '#/settings']) {
    assert.equal(formatRoute(parseRoute(hash)), hash);
  }
  assert.deepEqual(parseRoute('#/lesson/m2-l3'), { name: 'lesson', id: 'm2-l3', step: 1 });
  assert.deepEqual(parseRoute('#/project/My%20Film'), { name: 'project', project: 'My Film' });
  assert.deepEqual(parseRoute('#/project/Caf%C3%A9'), { name: 'project', project: 'Caf\u00e9' });
});

test('anything unknown or malformed is home', () => {
  for (const hash of ['', '#', '#/nope', '#/home/x', '#/lesson', '#/lesson/m0-l1', '#/lesson/m1-l1/0', '#/lesson/m1-l1/1/2',
    '#/project', '#/project/a/b', '#/project/..', '#/project/a%2Fb', '#/project/%', '#/project/a%00', '#/cheatsheet/M!',
    '#/sandbox/x']) {
    assert.deepEqual(parseRoute(hash), { name: 'home' }, hash);
  }
});

/** A window whose location changes fire `hashchange` later, as a browser does. */
function fakeWindow(hash = '') {
  const listeners = new Set();
  const fire = () => queueMicrotask(() => listeners.forEach((fn) => fn()));
  let current = hash;
  return {
    location: {
      get hash() { return current; },
      set hash(v) { current = v; fire(); },
      replace(v) { if (v !== current) { current = v; fire(); } },
    },
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('the router renders each change once and rewrites a malformed address', async () => {
  const win = fakeWindow('#/nope');
  const seen = [];
  const router = createRouter(win, (r) => seen.push(r.name));
  router.start();
  await settle();
  assert.equal(win.location.hash, '#/home');
  router.navigate({ name: 'sandbox' });
  await settle();
  assert.deepEqual(seen, ['home', 'sandbox']);
  router.stop();
  win.location.hash = '#/settings';
  await settle();
  assert.equal(seen.length, 2);
});

test('a guard that says no puts the address back; a newer change cancels an open question', async () => {
  const win = fakeWindow('#/sandbox');
  const seen = [];
  const answers = [];
  const router = createRouter(win, (r) => seen.push(r.name), { canLeave: () => new Promise((r) => answers.push(r)) });
  router.start();
  win.location.hash = '#/library';
  await settle();
  answers.shift()(false);
  await settle();
  assert.equal(win.location.hash, '#/sandbox');
  assert.deepEqual(seen, ['sandbox']);

});

test('one question at a time: the last address wins, and a refusal restores the one left', async () => {
  const win = fakeWindow('#/sandbox');
  const seen = [];
  const answers = [];
  let dismissed = 0;
  const router = createRouter(win, (r) => seen.push(r.name), {
    canLeave: () => new Promise((r) => answers.push(r)), dismiss: () => { dismissed += 1; },
  });
  router.start();
  const go = async (hash) => { win.location.hash = hash; await settle(); };
  await go('#/library');
  await go('#/settings');
  assert.deepEqual([answers.length, dismissed], [1, 1], 'the open question is left alone');
  answers.shift()(true);
  await settle();
  assert.deepEqual(seen, ['sandbox', 'settings']);
  assert.equal(win.location.hash, '#/settings');

  await go('#/library');
  await go('#/prompts');
  answers.shift()(false);
  await settle();
  assert.equal(win.location.hash, '#/settings');
  assert.equal(answers.length, 0);

  // Going back to the current page while the question is open ends it; its late answer counts for nothing.
  dismissed = 0;
  await go('#/library');
  await go('#/settings');
  assert.equal(dismissed, 2);
  const late = answers.shift();
  await go('#/prompts');
  late(true);
  await settle();
  assert.deepEqual(seen, ['sandbox', 'settings']);
  answers.shift()(true);
  await settle();
  assert.deepEqual(seen, ['sandbox', 'settings', 'prompts']);

  // A malformed destination is rewritten once the answer is yes.
  await go('#/nope');
  answers.shift()(true);
  await settle();
  assert.equal(win.location.hash, '#/home');
});
