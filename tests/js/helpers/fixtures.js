// Fountain fixture loader for tests. Test-only: it reads files, so nothing under src/ may import it.
//
// autocrlf can turn a fixture into CRLF at checkout on Windows, which silently changes
// Fountain's blank-line rules, so every fixture is normalised first (BOM dropped, CRLF and lone
// CR become LF) and the three twins are generated from that one text.
//
// Fixture files never contain trailing whitespace. A line that is exactly `<SP2>` stands for a
// line of two spaces (Fountain's "empty line inside dialogue"), so no formatter can damage it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'fountain');

/** A line of two spaces, written without literal trailing spaces. */
export const TWO_SPACES = '\u0020\u0020';

/**
 * Normalise text the way every reader does: drop a leading BOM, CRLF and lone CR to LF.
 * @param {string} text
 * @returns {string}
 */
export function normalise(text) {
  return String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/**
 * LF, CRLF and BOM+LF twins of a text (normalised first). `<SP2>` lines become two-space lines.
 * @param {string} text
 * @returns {{lf: string, crlf: string, bom: string}}
 */
export function twins(text) {
  const lf = normalise(text).split('\n').map((l) => (l === '<SP2>' ? TWO_SPACES : l)).join('\n');
  return { lf, crlf: lf.replace(/\n/g, '\r\n'), bom: `\uFEFF${lf}` };
}

/**
 * Load a fixture by name (relative to tests/js/fixtures/fountain, without the extension).
 * @param {string} name e.g. `02-scene-heading` or `conformance/m2-l2-heading-no-blank`
 * @returns {{lf: string, crlf: string, bom: string}}
 */
export function loadFixture(name) {
  return twins(fs.readFileSync(path.join(FIXTURE_DIR, `${name}.fountain`), 'utf8'));
}

/**
 * Fixture names in a sub-folder ('' for the top folder), sorted.
 * @param {string} [sub]
 * @returns {string[]}
 */
export function listFixtures(sub = '') {
  return fs.readdirSync(path.join(FIXTURE_DIR, sub))
    .filter((f) => f.endsWith('.fountain'))
    .map((f) => (sub ? `${sub}/` : '') + f.slice(0, -'.fountain'.length))
    .sort();
}
