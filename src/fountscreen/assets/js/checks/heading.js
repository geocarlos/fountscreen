// `heading.*`: scene headings, read from the model.

import { clip, fold, locate, lower, wholeWord } from './text.js';
import { at, issue } from './util.js';
import { locatorIssue } from './element.js';

// Codes that say a line meant as a heading is not one, or the other way round. The format layer
// adds HEAD_NOT_RECOGNIZED and ACTION_AS_HEADING to the registry's problems.
const HEADING_CODES = new Set(['HEAD_NO_BLANK_AFTER', 'HEAD_NOT_RECOGNIZED', 'ACTION_AS_HEADING']);

const headings = (elements) => elements.filter((el) => el.type === 'scene_heading');
const count = { type: 'int', min: 0 };

// The heading a check is about: the located one, otherwise the first one in scope.
function target(env, locator) {
  const list = headings(env.elements);
  if (!locator) return { element: list[0] };
  const hit = locate(list, locator);
  return hit.element ? { element: hit.element } : { issue: locatorIssue(locator, hit) };
}

function textCheck({ name, summary, argName, matches, example }) {
  const key = `check.${name}.wrong`;
  return {
    name,
    summary,
    args: { at: { type: 'locator' }, [argName]: { type: 'string', required: true } },
    example,
    scoped: true,
    requires: 'scenes',
    messages: [key, 'check.locator.missing'],
    run: (ctx, args, env) => {
      const t = target(env, args.at);
      if (t.issue) return [t.issue];
      return matches(fold(t.element.text), fold(args[argName])) ? []
        : [issue(key, { expected: args[argName], found: clip(t.element.text) }, at(t.element))];
    },
  };
}

function distinct(name, field) {
  const key = `check.${name}.tooFew`;
  return {
    name,
    args: { min: { type: 'int', min: 1, required: true } },
    example: { min: 2 },
    requires: 'scenes',
    messages: [key],
    run: (ctx, args) => {
      const found = new Set(ctx.script.scenes.map((s) => s[field]).filter(Boolean)).size;
      return found >= args.min ? [] : [issue(key, { expected: args.min, found })];
    },
  };
}

function both(name, values, has) {
  const key = `check.${name}.missing`;
  return {
    name,
    args: {},
    example: {},
    requires: 'scenes',
    messages: [key],
    run: (ctx) => values.filter((v) => !ctx.script.scenes.some((s) => has(s, v)))
      .map((v) => issue(key, { expected: v })),
  };
}

export const headingFamily = {
  name: 'heading',
  checks: [
    {
      name: 'heading.valid',
      summary: 'every heading is recognised',
      args: {},
      example: {},
      scoped: true,
      requires: 'scenes',
      messages: ['check.heading.valid.problem'],
      run: (ctx, args, env) => env.problems()
        .filter((p) => HEADING_CODES.has(p.code))
        .filter((p) => !env.scene || (p.line >= env.scene.startLine && p.line <= env.scene.endLine))
        .map((p) => issue('check.heading.valid.problem', { found: clip(ctx.text.split('\n')[p.line - 1] ?? '') },
          { line: p.line }, { code: p.code })),
    },
    {
      name: 'heading.count',
      args: { min: { ...count, required: true }, max: count },
      example: { min: 1 },
      requires: 'elements',
      messages: ['check.heading.count.tooFew', 'check.heading.count.tooMany'],
      run: (ctx, args) => {
        const { scenes } = ctx.script;
        if (scenes.length < args.min) return [issue('check.heading.count.tooFew', { expected: args.min, found: scenes.length })];
        if (args.max !== undefined && scenes.length > args.max) {
          return [issue('check.heading.count.tooMany', { expected: args.max, found: scenes.length },
            { line: scenes[args.max].startLine })];
        }
        return [];
      },
    },
    textCheck({
      name: 'heading.startsWith',
      summary: 'the heading starts with this (without `at`: the first heading in scope)',
      argName: 'prefix',
      matches: (text, want) => text.startsWith(want),
      example: { prefix: 'EXT' },
    }),
    textCheck({
      name: 'heading.contains',
      summary: 'the heading has these words, whole (without `at`: the first heading in scope)',
      argName: 'text',
      matches: (text, want) => wholeWord(text, want) >= 0,
      example: { text: 'NIGHT' },
    }),
    distinct('heading.locations', 'location'),
    distinct('heading.times', 'time'),
    // an INT./EXT. heading counts as both
    both('heading.hasIntAndExt', ['INT', 'EXT'], (s, v) => s.kind === v || s.kind === 'INT/EXT'),
    both('heading.hasDayAndNight', ['DAY', 'NIGHT'], (s, v) => s.time === v),
    {
      name: 'heading.number',
      summary: 'the located heading has this scene number',
      args: { at: { type: 'locator', required: true }, is: { type: 'string', required: true } },
      example: { at: { text: 'KITCHEN' }, is: '1' },
      scoped: true,
      requires: 'scenes',
      messages: ['check.heading.number.wrong', 'check.heading.number.none', 'check.locator.missing'],
      run: (ctx, args, env) => {
        const t = target(env, args.at);
        if (t.issue) return [t.issue];
        const found = t.element.sceneNumber ?? null;
        if (found !== null && lower(found) === lower(args.is)) return [];
        return [issue(found === null ? 'check.heading.number.none' : 'check.heading.number.wrong',
          { expected: args.is, found, name: clip(t.element.text) }, at(t.element))];
      },
    },
  ],
};
