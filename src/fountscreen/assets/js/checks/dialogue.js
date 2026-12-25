// `cue.extension`, `dialogue.lines`, `dual.*`, `lyric.has`, `parenthetical.count`.

import { characterKey } from '../fountain/model.js';
import { clip, locate, visibleLines } from './text.js';
import { at, issue } from './util.js';
import { locatorIssue } from './element.js';

// `(V.O., filtered)` gives VO and FILTERED; `V. O.`, `VO` and `V.O.` are the same.
const extensionWords = (s) => String(s).toUpperCase().replace(/[.()'’]/g, '')
  .replace(/(?<![\p{L}\p{N}])([VO])\s+([OSC])(?![\p{L}\p{N}])/gu, '$1$2').split(/[\s,;:/]+/).filter(Boolean);

// The spoken (and sung) lines of each speaker among these elements.
function speeches(elements) {
  const speakers = new Map(); // key -> {name, lines, cue}
  let speaker = null;
  let lastLine = 0;
  for (const el of elements) {
    if (el.type === 'character') {
      const key = characterKey(el.name);
      if (!speakers.has(key)) speakers.set(key, { name: el.name, lines: 0, cue: el });
      speaker = speakers.get(key);
    } else if (speaker && (el.type === 'dialogue' || (el.type === 'lyric' && el.loc.start.line === lastLine + 1))) {
      speaker.lines += visibleLines(el).filter((l) => l.text.trim()).length;
    } else if (el.type !== 'parenthetical' && el.type !== 'note' && el.type !== 'boneyard') {
      speaker = null;
    }
    lastLine = el.loc.end.line;
  }
  return speakers;
}

const dualsIn = (ctx, env) => ctx.script.dualGroups.filter((d) => !env.scene || d.sceneIndex === env.scene.index);
const count = { type: 'int', min: 0 };

export const dialogueFamily = {
  name: 'dialogue',
  checks: [
    {
      name: 'cue.extension',
      summary: 'the located cue has this extension',
      args: { at: { type: 'locator', required: true }, has: { type: 'string', required: true } },
      example: { at: { text: 'ROSA' }, has: 'V.O.' },
      validate: (args) => (extensionWords(args.has).length ? [] : [{ arg: 'has', problem: 'names no extension' }]),
      scoped: true,
      requires: 'cues',
      messages: ['check.cue.extension.missing', 'check.locator.missing'],
      run: (ctx, args, env) => {
        const hit = locate(env.elements.filter((el) => el.type === 'character'), args.at);
        if (!hit.element) return [locatorIssue(args.at, hit)];
        const have = new Set(hit.element.extensions.flatMap(extensionWords));
        return extensionWords(args.has).every((w) => have.has(w)) ? [] : [issue('check.cue.extension.missing',
          { name: clip(hit.element.name), expected: args.has }, at(hit.element))];
      },
    },
    {
      name: 'dialogue.lines',
      summary: 'at least `min` lines of dialogue, in all or for each speaker',
      args: { min: { type: 'int', min: 1, required: true }, perSpeaker: { type: 'bool' } },
      example: { min: 2 },
      scoped: true,
      requires: 'cues',
      messages: ['check.dialogue.lines.total', 'check.dialogue.lines.speaker'],
      run: (ctx, args, env) => {
        const speakers = [...speeches(env.elements).values()];
        if (args.perSpeaker) {
          return speakers.filter((s) => s.lines < args.min).map((s) => issue('check.dialogue.lines.speaker',
            { name: clip(s.name), expected: args.min, found: s.lines }, at(s.cue)));
        }
        const found = speakers.reduce((n, s) => n + s.lines, 0);
        return found >= args.min ? [] : [issue('check.dialogue.lines.total', { expected: args.min, found })];
      },
    },
    {
      name: 'dual.pairs',
      summary: 'how many dual dialogue pairs there are',
      args: { min: count, max: count },
      example: { min: 1 },
      validate: (args) => (args.min === undefined && args.max === undefined
        ? [{ arg: 'min', problem: 'or max is required' }] : []),
      scoped: true,
      requires: 'cues',
      messages: ['check.dual.pairs.tooFew', 'check.dual.pairs.tooMany'],
      run: (ctx, args, env) => {
        const found = dualsIn(ctx, env).length;
        if (args.min !== undefined && found < args.min) {
          return [issue('check.dual.pairs.tooFew', { expected: args.min, found })];
        }
        if (args.max !== undefined && found > args.max) {
          return [issue('check.dual.pairs.tooMany', { expected: args.max, found })];
        }
        return [];
      },
    },
    {
      // The page part comes with the page checks (task 16); until then this never passes.
      name: 'dual.shown',
      summary: 'the page puts the pair in two columns',
      args: {},
      example: {},
      scoped: true,
      requires: 'cues',
      requiresPages: true,
      messages: ['check.dual.shown.none', 'check.dual.shown.unavailable'],
      run: (ctx, args, env) => [issue(dualsIn(ctx, env).length ? 'check.dual.shown.unavailable' : 'check.dual.shown.none')],
    },
    {
      name: 'lyric.has',
      args: {},
      example: {},
      scoped: true,
      requires: 'elements',
      messages: ['check.lyric.has.none'],
      run: (ctx, args, env) => (env.elements.some((el) => el.type === 'lyric') ? [] : [issue('check.lyric.has.none')]),
    },
    {
      name: 'parenthetical.count',
      args: { max: { ...count, required: true } },
      example: { max: 1 },
      scoped: true,
      requires: 'cues',
      messages: ['check.parenthetical.count.tooMany'],
      run: (ctx, args, env) => {
        const found = env.elements.filter((el) => el.type === 'parenthetical');
        return found.length <= args.max ? [] : [issue('check.parenthetical.count.tooMany',
          { expected: args.max, found: found.length }, at(found[args.max]))];
      },
    },
  ],
};
