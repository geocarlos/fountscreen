// Issues, message placeholders and the problem codes. Pure: no DOM, no globals.

import { PARSER_CODES } from '../fountain/parser.js';
import { MODEL_CODES } from '../fountain/model.js';

/** The content plan's 25 format codes (app plan 5.4, code table). */
export const FORMAT_CODES = Object.freeze([
  'HEAD_NO_BLANK_AFTER', 'HEAD_NOT_RECOGNIZED', 'ACTION_AS_HEADING', 'CUE_NO_BLANK_BEFORE', 'CUE_BLANK_AFTER',
  'CUE_LOWERCASE', 'CAPS_ACTION_AS_CUE', 'SPACE_LINE_RUNON', 'DIALOGUE_SPLIT', 'PAREN_UNCLOSED',
  'PAREN_AS_ACTION', 'TRANS_NOT_FORCED', 'EMPH_UNCLOSED', 'EMPH_ACCIDENTAL', 'DUAL_NO_PREV', 'NOTE_UNCLOSED',
  'BONEYARD_UNCLOSED', 'SYNOPSIS_MULTILINE', 'TITLE_KEY_NO_COLON', 'TITLE_VALUE_NOT_INDENTED',
  'TITLE_PAGE_SUSPECT', 'SCENE_NUM_DUPLICATE', 'CUE_INCONSISTENT', 'CUE_NOT_INTRODUCED', 'CHAT_STYLE_CUE',
]);

/** Codes of the AI-output flow (`fountain/cleanup.js`), outside the 25. */
export const CLEANUP_CODES = Object.freeze(['CODE_FENCE', 'CHATTER', 'NO_HEADINGS']);

/** The codes a check argument may name. */
export const CHECK_CODES = Object.freeze([...FORMAT_CODES, ...CLEANUP_CODES]);

/** Internal info codes: never used in content and never compared (app plan 4.6 and 5.4). */
export const IGNORED_CODES = Object.freeze(['TITLE_UNKNOWN_KEY', 'NOTE_IN_TITLE_PAGE', 'CUE_NO_DIALOGUE',
  'DUAL_TOO_TALL', 'CONTROL_CHAR']);

/** Problems of the parser and of the model, as problem sources of the registry. */
export const PARSER_SOURCE = Object.freeze({ codes: PARSER_CODES, find: (ctx) => ctx.parse.problems });
export const MODEL_SOURCE = Object.freeze({ codes: MODEL_CODES, find: (ctx) => ctx.script.problems });

/**
 * One list from several problem sources: internal info codes left out, one entry per code and
 * position, ordered by line, column and code.
 * @param {object[][]} lists
 * @returns {object[]}
 */
export function mergeProblems(lists) {
  const ignored = new Set(IGNORED_CODES);
  const byKey = new Map();
  for (const list of lists) {
    for (const p of list) {
      const key = `${p.code}\n${p.line}\n${p.col ?? ''}`;
      if (!ignored.has(p.code) && !byKey.has(key)) byKey.set(key, p);
    }
  }
  return [...byKey.values()].sort((a, b) => a.line - b.line || (a.col ?? -1) - (b.col ?? -1)
    || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

/**
 * Build one issue. `severity` says whether it fails the check ('error') or only informs.
 * @param {string} messageKey a key of strings/en.json starting with `check.`
 * @param {Record<string, unknown>} [params] placeholders; the only way learner text gets in
 * @param {{line?: number, col?: number, scene?: number}|null} [location] null for the whole script
 * @param {{code?: string, severity?: 'error'|'warning'|'info'}} [extra]
 * @returns {{code: string, severity: string, line: number, col?: number, params: object,
 *   messageKey: string, location: object|null}}
 */
export function issue(messageKey, params = {}, location = null, extra = {}) {
  const line = location?.line ?? 1;
  const out = { code: extra.code ?? messageKey.replace(/^check\./, ''), severity: extra.severity ?? 'error', line,
    params: { line, ...params }, messageKey, location: location ? { ...location } : null };
  if (location?.col !== undefined) out.col = location.col;
  return out;
}

/** The location of an element (optionally on one of its later lines). */
export function at(element, line = element.loc.start.line) {
  return line === element.loc.start.line ? { line, col: element.loc.start.col } : { line };
}

/** `scene_heading` as `scene heading`. */
export const typeName = (type) => String(type).replace(/_/g, ' ');
