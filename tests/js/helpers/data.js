// The course word lists (content/data/*.yml), loaded for `ctx.data` in tests. Test-only.

import fs from 'node:fs';
import yaml from 'js-yaml';

/** The parsed file, or undefined while no task has written it. */
export function loadData(name) {
  const file = new URL(`../../../content/data/${name}.yml`, import.meta.url);
  return fs.existsSync(file) ? yaml.load(fs.readFileSync(file, 'utf8')) : undefined;
}
