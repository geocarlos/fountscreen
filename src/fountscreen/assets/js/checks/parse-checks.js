// `parse.*` and `source.*`: problems of the text, and change against the start text.

import { CHECK_CODES, MODEL_SOURCE, PARSER_SOURCE, at, issue } from './util.js';
import { normalise } from './text.js';
import { diffLines } from './diff.js';

const LEVELS = ['error', 'warning', 'info'];
const GATING = ['error', 'warning'];
const levelsArg = { type: 'string[]', enum: LEVELS };
const codeKey = (code) => `check.code.${code}`;
const CODE_MESSAGES = [...CHECK_CODES, 'OTHER'].map(codeKey);

function problemIssue(p) {
  const key = CHECK_CODES.includes(p.code) ? codeKey(p.code) : codeKey('OTHER');
  const location = p.col === undefined ? { line: p.line } : { line: p.line, col: p.col };
  return issue(key, { ...p.params, level: p.level, found: p.params?.found ?? p.code }, location, { code: p.code });
}

const inScope = (env) => (p) => !env.scene || (p.line >= env.scene.startLine && p.line <= env.scene.endLine);
const selected = (env, levels) => {
  const wanted = new Set(levels ?? GATING);
  return env.problems().filter(inScope(env)).filter((p) => wanted.has(p.level));
};

// A line as it is compared: trailing spaces are not a change; a two-space line is content.
const comparableLine = (l) => (l.trim() === '' ? (l.length >= 2 ? '  ' : '') : l.trimEnd());

// The problems of `ctx` that the start text did not have. An old problem of the same code excuses
// one new problem, and only when it is the same one:
// 1. on a line that is unchanged, the line it was on;
// 2. moved, with the line and both its neighbours as they were (blocks swapped);
// 3. in the same changed region (a defective line edited and still defective).
// So fixing one defect does not allow a new one of the same code anywhere else.
function newProblems(ctx, env, levels) {
  const wanted = new Set(levels ?? GATING);
  let left = env.problems().filter((p) => wanted.has(p.level));
  if (!left.length) return left;
  let old = env.problems(ctx.original).filter((p) => wanted.has(p.level));
  const oldLines = ctx.original.text.split('\n'), nowLines = ctx.text.split('\n');
  const diff = diffLines(oldLines.map(comparableLine), nowLines.map(comparableLine));
  const context = (lines, i) => [lines[i - 1], lines[i], lines[i + 1]].map((l) => (l ?? '').trim()).join('\n');

  // drop the new problems that share a key with an old one; each old problem is used once
  const excuse = (oldKey, newKey) => {
    const pool = new Map();
    for (const p of old) {
      const key = oldKey(p.line - 1);
      if (key === null) continue;
      const k = `${p.code}\n${key}`;
      if (!pool.has(k)) pool.set(k, []);
      pool.get(k).push(p);
    }
    const used = new Set();
    left = left.filter((p) => {
      const key = newKey(p.line - 1);
      const match = key === null ? undefined : pool.get(`${p.code}\n${key}`)?.pop();
      if (match) used.add(match);
      return !match;
    });
    old = old.filter((p) => !used.has(p));
  };
  excuse((i) => (diff.toB[i] >= 0 ? diff.toB[i] : null), (i) => (diff.toA[i] >= 0 ? i : null));
  excuse((i) => context(oldLines, i), (i) => context(nowLines, i));
  if (diff.complete) {
    excuse((i) => (diff.toB[i] >= 0 ? null : diff.regionA[i]), (i) => (diff.toA[i] >= 0 ? null : diff.regionB[i]));
  }
  return left;
}

// Final empty lines are not a change either.
const comparable = (text) => normalise(text).split('\n').map(comparableLine).join('\n').replace(/\n+$/, '');

export const parseFamily = {
  name: 'parse',
  problems: {
    codes: [...PARSER_SOURCE.codes, ...MODEL_SOURCE.codes],
    find: (ctx) => [...PARSER_SOURCE.find(ctx), ...MODEL_SOURCE.find(ctx)],
  },
  checks: [
    {
      name: 'parse.clean',
      summary: 'no problems at the given levels (default: errors and warnings)',
      args: { levels: levelsArg },
      example: {},
      scoped: true,
      requires: 'elements',
      messages: CODE_MESSAGES,
      run: (ctx, args, env) => selected(env, args.levels).map(problemIssue),
    },
    {
      name: 'parse.noNewProblems',
      summary: 'no problem that the start text did not have',
      args: { levels: levelsArg },
      example: {},
      requires: 'elements',
      requiresOriginal: true,
      messages: CODE_MESSAGES,
      run: (ctx, args, env) => newProblems(ctx, env, args.levels).map(problemIssue),
    },
    {
      name: 'parse.codes',
      summary: 'these codes are present, or absent (any level)',
      args: { absent: { type: 'string[]', enum: CHECK_CODES }, present: { type: 'string[]', enum: CHECK_CODES } },
      example: { absent: ['CUE_NO_BLANK_BEFORE'] },
      validate: (args) => {
        if (!args.absent && !args.present) return [{ arg: 'absent', problem: 'or present is required' }];
        const both = args.absent?.find((c) => args.present?.includes(c));
        return both ? [{ arg: 'present', problem: `and absent both name ${both}` }] : [];
      },
      scoped: true,
      requires: 'elements',
      messages: [...CODE_MESSAGES, 'check.parse.codes.missing', 'check.parse.codes.unavailable'],
      run: (ctx, args, env) => {
        const asked = [...(args.absent ?? []), ...(args.present ?? [])];
        // a code that nothing here can detect would pass `absent` for any text
        const unknown = asked.filter((c) => !env.availableCodes.has(c));
        if (unknown.length) return unknown.map((c) => issue('check.parse.codes.unavailable', { expected: c }));
        const found = env.problems().filter(inScope(env));
        const absent = new Set(args.absent ?? []);
        return [
          ...found.filter((p) => absent.has(p.code)).map(problemIssue),
          ...(args.present ?? []).filter((c) => !found.some((p) => p.code === c))
            .map((c) => issue('check.parse.codes.missing', { expected: c })),
        ];
      },
    },
    {
      name: 'parse.problemCount',
      summary: 'at most `max` problems at the given levels',
      args: { max: { type: 'int', min: 0, required: true }, levels: levelsArg },
      example: { max: 0 },
      scoped: true,
      requires: 'elements',
      messages: ['check.parse.problemCount.tooMany'],
      run: (ctx, args, env) => {
        const found = selected(env, args.levels);
        return found.length <= args.max ? [] : [issue('check.parse.problemCount.tooMany',
          { expected: args.max, found: found.length }, at({ loc: { start: found[args.max] } }))];
      },
    },
    {
      name: 'source.changed',
      summary: 'the text differs from the start text',
      args: {},
      example: {},
      requires: 'elements',
      requiresOriginal: true,
      messages: ['check.source.changed.same'],
      run: (ctx) => (comparable(ctx.text) === comparable(ctx.original.text) ? [issue('check.source.changed.same')] : []),
    },
    {
      name: 'source.differs',
      summary: 'the text differs from the given one',
      args: { from: { type: 'string', required: true } },
      example: { from: 'A blank page.' },
      requires: 'elements',
      messages: ['check.source.differs.same'],
      run: (ctx, args) => (comparable(ctx.text) === comparable(args.from) ? [issue('check.source.differs.same')] : []),
    },
  ],
};
