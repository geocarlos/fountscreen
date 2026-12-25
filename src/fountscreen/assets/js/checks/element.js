// `element.*`: what a line became.

import { characterKey } from '../fountain/model.js';
import { ELEMENT_TYPES, clip, fold, isHidden, isPrinted, locate, visibleLines, visibleText } from './text.js';
import { at, issue, typeName } from './util.js';

const typeArg = { type: 'string', enum: ELEMENT_TYPES, required: true };
const locatorArg = { type: 'locator', required: true };
const hiddenType = (type) => type === 'note' || type === 'boneyard';
const need = (type) => (hiddenType(type) ? 'text' : 'elements');

/** The issue for a locator that matched nothing (or fewer elements than `nth`). */
export function locatorIssue(locator, hit) {
  return issue('check.locator.missing', {
    expected: locator.line === undefined ? clip(locator.text) : `line ${locator.line}`,
    nth: locator.nth ?? 1,
    found: hit.count,
  });
}

export const elementFamily = {
  name: 'element',
  checks: [
    {
      name: 'element.type',
      summary: 'the located line is this element type',
      args: { at: locatorArg, is: typeArg },
      example: { at: { text: 'MARA' }, is: 'character' },
      scoped: true,
      requires: (args) => need(args.is),
      messages: ['check.element.type.wrong', 'check.locator.missing'],
      run: (ctx, args, env) => {
        const hit = locate(env.elements, args.at);
        if (!hit.element) return [locatorIssue(args.at, hit)];
        return hit.element.type === args.is ? [] : [issue('check.element.type.wrong', {
          expected: typeName(args.is), found: typeName(hit.element.type), name: clip(visibleText(hit.element)),
        }, at(hit.element, hit.line))];
      },
    },
    {
      name: 'element.count',
      summary: 'how many elements of a type there are, or (unit lines) how many non-blank lines they '
        + 'have; startsWith keeps those that begin with it',
      args: {
        type: typeArg,
        unit: { type: 'string', enum: ['elements', 'lines'] },
        startsWith: { type: 'string' },
        min: { type: 'int', min: 0 },
        max: { type: 'int', min: 0 },
      },
      example: { type: 'transition', min: 1 },
      validate: (args) => (args.min === undefined && args.max === undefined
        ? [{ arg: 'min', problem: 'or max is required' }] : []),
      scoped: true,
      requires: (args) => need(args.type),
      messages: ['', 'Lines', 'Starting'].flatMap((form) => [`check.element.count.tooFew${form}`,
        `check.element.count.tooMany${form}`]),
      run: (ctx, args, env) => {
        const unit = args.unit ?? 'elements';
        const prefix = args.startsWith === undefined ? '' : fold(args.startsWith).trimStart();
        const found = []; // one {element, line} per thing counted
        for (const element of env.elements) {
          if (element.type !== args.type) continue;
          // a line holding only a note or boneyard has no visible text, so it is not counted
          const lines = visibleLines(element).map((l) => ({ line: l.line, text: fold(l.text).trim() })).filter((l) => l.text);
          const counted = unit === 'lines' ? lines : [lines[0] ?? { line: element.loc.start.line, text: '' }];
          for (const l of counted) if (l.text.startsWith(prefix)) found.push({ element, line: l.line });
        }
        const form = prefix ? 'Starting' : unit === 'lines' ? 'Lines' : '';
        const params = { name: typeName(args.type), unit, prefix: clip(args.startsWith ?? ''), found: found.length };
        if (args.min !== undefined && found.length < args.min) {
          return [issue(`check.element.count.tooFew${form}`, { ...params, expected: args.min })];
        }
        if (args.max !== undefined && found.length > args.max) {
          const extra = found[args.max];
          return [issue(`check.element.count.tooMany${form}`, { ...params, expected: args.max }, at(extra.element, extra.line))];
        }
        return [];
      },
    },
    {
      name: 'element.sequence',
      summary: 'these element types appear in this order (gaps allowed)',
      args: { types: { type: 'string[]', enum: ELEMENT_TYPES, required: true } },
      example: { types: ['scene_heading', 'action'] },
      scoped: true,
      requires: 'elements',
      messages: ['check.element.sequence.missing', 'check.element.sequence.none'],
      run: (ctx, args, env) => {
        let next = 0;
        let last = null;
        for (const el of env.elements) {
          if (el.type === args.types[next]) { next++; last = el; }
        }
        if (next === args.types.length) return [];
        const key = last ? 'check.element.sequence.missing' : 'check.element.sequence.none';
        return [issue(key, { expected: typeName(args.types[next]), found: next }, last ? at(last) : null)];
      },
    },
    {
      name: 'element.between',
      summary: 'an element of a type stands between two anchors (locators, or element types: then the '
        + 'widest window, from the first of `after` to the last of `before`)',
      args: { type: typeArg, after: { type: 'anchor', required: true }, before: { type: 'anchor', required: true } },
      example: { type: 'transition', after: 'scene_heading', before: 'scene_heading' },
      scoped: true,
      requires: (args) => need(args.type),
      messages: ['check.element.between.missing', 'check.locator.missing'],
      run: (ctx, args, env) => {
        // the first place the window can start, and the last place it can end
        const edge = (anchor, last) => {
          if (typeof anchor !== 'string') {
            const hit = locate(env.elements, anchor);
            return hit.element ? { index: env.elements.indexOf(hit.element) } : { issue: locatorIssue(anchor, hit) };
          }
          const is = (el) => el.type === anchor;
          return { index: last ? env.elements.findLastIndex(is) : env.elements.findIndex(is) };
        };
        const from = edge(args.after, false), to = edge(args.before, true);
        if (from.issue || to.issue) return [from.issue, to.issue].filter(Boolean);
        const ok = from.index >= 0 && env.elements.slice(from.index + 1, Math.max(to.index, 0))
          .some((el) => el.type === args.type);
        const describe = (a) => (typeof a === 'string' ? typeName(a) : clip(a.text ?? `line ${a.line}`));
        return ok ? [] : [issue('check.element.between.missing', {
          name: typeName(args.type), after: describe(args.after), before: describe(args.before),
        }, from.index >= 0 ? at(env.elements[from.index]) : null)];
      },
    },
    {
      name: 'element.afterLine',
      summary: 'at least `min` elements of a type come after the located line; distinct: cues of different characters',
      args: { at: locatorArg, type: typeArg, min: { type: 'int', min: 1 }, distinct: { type: 'bool' } },
      example: { at: { text: 'INTERCUT' }, type: 'scene_heading' },
      validate: (args) => (args.distinct && args.type !== 'character'
        ? [{ arg: 'distinct', problem: 'only works with type character' }] : []),
      scoped: true,
      requires: (args) => need(args.type),
      messages: ['check.element.afterLine.missing', 'check.element.afterLine.sameSpeaker', 'check.locator.missing'],
      run: (ctx, args, env) => {
        const hit = locate(env.elements, args.at);
        if (!hit.element) return [locatorIssue(args.at, hit)];
        const after = env.elements.slice(env.elements.indexOf(hit.element) + 1).filter((el) => el.type === args.type);
        const found = args.distinct ? new Set(after.map((el) => characterKey(el.name))).size : after.length;
        const expected = args.min ?? 1;
        const key = args.distinct ? 'check.element.afterLine.sameSpeaker' : 'check.element.afterLine.missing';
        return found >= expected ? [] : [issue(key, { name: typeName(args.type), expected, found }, at(hit.element, hit.line))];
      },
    },
    {
      name: 'element.last',
      summary: 'the last printed element is of this type',
      args: { type: typeArg },
      example: { type: 'action' },
      scoped: true,
      requires: (args) => need(args.type),
      messages: ['check.element.last.wrong'],
      run: (ctx, args, env) => {
        const last = env.elements.findLast((el) => el.type === args.type || (isPrinted(el) && !isHidden(el)));
        return last?.type === args.type ? [] : [issue('check.element.last.wrong', {
          expected: typeName(args.type), found: last ? typeName(last.type) : 'nothing printed',
        }, last ? at(last) : null)];
      },
    },
  ],
};
