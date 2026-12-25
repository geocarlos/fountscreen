// Text that must not enter this repository: the two copyrighted scripts in the reference parser's
// repository (by title), and distinctive lines of the examples on fountain.io/syntax that were
// once in tests/ and were replaced (task 10, THIRD-PARTY-NOTICES.md). Every file name and file
// under tests/ is searched. The title words are split and the lines are stored only as hashes,
// so nothing here spells them out; this file itself is skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const TESTS = path.dirname(path.dirname(SELF));

const GAP = '[\\s._-]*';
const JOINT = "(?:&amp;|&|\\+|and|['\u2019]?n['\u2019]?)?";
const TITLES = [[['bi', 'g'], ['fi', 'sh']], [['bri', 'ck'], ['ste', 'el']]]
  .map((words) => words.map((p) => p.join('')));
const MARKERS = TITLES.map((words) => new RegExp(words.join(`${GAP}${JOINT}${GAP}`), 'i'));

// [number of words, SHA-256 of those words, lower case, joined by one space]
const LINES = [
  [4, '68909f809623800f1d8278f061c620390675b22725a48b0683b775861803ea17'],
  [3, '12b620667fc9c7f2ec2bcf683c47aad2e956ae284a7c7e9573857a18ea2ff08d'],
  [3, '274366f198f3a2b4b084190ab76bff73af51f352a39f92113f1bc4e007f3a0a6'],
  [2, 'd38b7422c0a14fe72aa31b8b11804c1183f576b18fbbedd6a246fb16bd779355'],
  [1, 'fe2b258c2131df6275f265a041508a47e8d2a431a509c2d5a03ef37ed135cf57'],
  [2, '6db8c63e2e51d23bef8f22bf7961e746848e76331d08570418c7997ca37f0f17'],
];

const sha = (text) => createHash('sha256').update(text).digest('hex');
// Escapes such as \n in a source string are white space, not part of the next word.
const wordsOf = (text) => text.replace(/\\[nrt]/g, ' ').toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)*/g) || [];

function hasForbiddenLine(text) {
  const words = wordsOf(text);
  return LINES.some(([n, hash]) => words.some((_, i) => i + n <= words.length && sha(words.slice(i, i + n).join(' ')) === hash));
}
const hasTitle = (text) => MARKERS.some((m) => m.test(text));
const isForbidden = (text) => hasTitle(text) || hasForbiddenLine(text);

// UTF-8, or UTF-16 with a byte order mark (which Windows editors write).
function decode(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return bytes.toString('utf16le', 2);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return Buffer.from(bytes.subarray(2, bytes.length - (bytes.length % 2))).swap16().toString('utf16le');
  }
  return bytes.toString('utf8');
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__pycache__') return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

test('the title markers match the spellings a copy would use', () => {
  for (const words of TITLES) {
    for (const sep of [' ', '_', '-', '', '\n']) assert.ok(hasTitle(words.join(sep).toUpperCase()), JSON.stringify(sep));
    for (const joint of [' and ', ' & ', ' &amp; ', " 'n' ", ' n ', 'And', '_and_']) assert.ok(hasTitle(words.join(joint)), joint);
  }
  assert.ok(!hasTitle('A big brick, a fish and a steel door.'));
});

test('quotes around a string are not part of its words', () => {
  assert.deepEqual(wordsOf("parse('.LOW TIDE'), don't"), ['parse', 'low', 'tide', "don't"]);
});

test('UTF-16 text is decoded before it is searched', () => {
  const text = TITLES[1].join(' and ');
  const le = Buffer.from(`\uFEFF${text}`, 'utf16le');
  assert.equal(decode(le), text);
  assert.equal(decode(Buffer.from(le).swap16()), text);
});

test('no file under tests/ names or quotes the forbidden text', () => {
  const files = walk(TESTS).filter((f) => f !== SELF);
  assert.ok(files.length > 50, `only ${files.length} files scanned`);
  const found = files.filter((f) => isForbidden(path.relative(TESTS, f)) || isForbidden(decode(fs.readFileSync(f))))
    .map((f) => path.relative(TESTS, f));
  assert.deepEqual(found, []);
});
