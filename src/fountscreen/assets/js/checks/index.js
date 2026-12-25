// The app's check registry. To add a family: write a module that exports a family object (see
// registry.js), then add it to FAMILIES here.

import { createRegistry } from './registry.js';
import { parseFamily } from './parse-checks.js';
import { elementFamily } from './element.js';
import { headingFamily } from './heading.js';
import { inlineFamily } from './inline.js';
import { dialogueFamily } from './dialogue.js';
import { formatFamily } from './format.js';
import { titlePageFamily } from './titlepage.js';

export { createContext, createRegistry, VOCABULARY } from './registry.js';

const FAMILIES = [parseFamily, elementFamily, headingFamily, inlineFamily, dialogueFamily,
  formatFamily, titlePageFamily];

/** The registry with every family. */
export const registry = createRegistry();
for (const family of FAMILIES) registry.registerFamily(family);

export const { runCheck, validateArgs, assertCheck, listChecks, getCheck, messageKeys, problems } = registry;
