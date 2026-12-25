// The app's UI strings for tests, resolved by the app's own `t` (core/i18n.js). Under the Node
// test runner a missing key throws. Test-only.

import fs from 'node:fs';
import { setStrings, t } from '../../../src/fountscreen/assets/js/core/i18n.js';

export const STRINGS = JSON.parse(fs.readFileSync(new URL('../../../src/fountscreen/assets/strings/en.json', import.meta.url), 'utf8'));
setStrings(STRINGS);

export { t };
