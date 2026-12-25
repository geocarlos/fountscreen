import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageKeys } from '../../src/fountscreen/assets/js/checks/index.js';
import { STRINGS } from './helpers/strings.js';

test('every message key the registry can emit is in en.json', () => {
  assert.deepEqual(messageKeys().filter((key) => typeof STRINGS[key] !== 'string'), []);
});

test('en.json has no check.* key that nothing emits', () => {
  const used = new Set(messageKeys());
  assert.deepEqual(Object.keys(STRINGS).filter((k) => k.startsWith('check.') && !used.has(k)), []);
});
