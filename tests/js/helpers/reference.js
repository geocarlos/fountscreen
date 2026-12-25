// Loader for the fixtures ported from nyousefi/Fountain (tests/js/fixtures/fountain/nyousefi).
//
// Each file starts with a boneyard holding the source and the MIT attribution, so it is still
// valid Fountain. The loader cuts that block off before parsing: left in, it would add an element
// and shift every line, and the fixtures would no longer test what upstream tests.
//
// Fixture files hold no trailing whitespace: `<SP1>` or `<SP2>` at the end of a line stands for
// one or two spaces (a line that is only `<SP2>` is expanded by the shared `twins` helper).

import fs from 'node:fs';
import path from 'node:path';
import { FIXTURE_DIR, normalise, twins } from './fixtures.js';

export const REFERENCE_DIR = path.join(FIXTURE_DIR, 'nyousefi');

const HEADER = /^\/\*\nPorted from nyousefi\/Fountain, [^*]*MIT License\. Copyright \(c\) 2012 Nima Yousefi & John August\.[^*]*\*\/\n/;

/**
 * @param {string} name e.g. `Dialogue`
 * @returns {{raw: string, lf: string, crlf: string, bom: string}} `raw` keeps header and markers
 */
export function loadReference(name) {
  const raw = fs.readFileSync(path.join(REFERENCE_DIR, `${name}.fountain`), 'utf8');
  const text = normalise(raw);
  if (!HEADER.test(text)) throw new Error(`${name}: missing source and attribution header`);
  const body = text.replace(HEADER, '')
    .replace(/(?<=[^\n])<SP2>$/gm, '\u0020\u0020')
    .replace(/<SP1>$/gm, '\u0020');
  return { raw, ...twins(body) };
}
