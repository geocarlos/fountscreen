// `titlepage.*`: the title page as the parser read it (app plan 5.4). Its defects
// (TITLE_KEY_NO_COLON, TITLE_VALUE_NOT_INDENTED, TITLE_PAGE_SUSPECT) are parser problems, graded
// with `parse.codes`. Pure: no DOM, no globals.

import { MAX_PATTERN_LINE, patternProblem } from './inline.js';
import { clip } from './text.js';
import { issue } from './util.js';

// `Author` and `Authors` are one key (content plan, m8-l1).
const keyOf = (name) => {
  const key = name.trim().toLowerCase();
  return key === 'authors' ? 'author' : key;
};
// The entry for a key: the first one that has a value, else the first one.
const entryOf = (page, key) => {
  const same = page.entries.filter((e) => keyOf(e.name) === keyOf(key));
  return same.find(valueOf) ?? same[0];
};

// The value lines without the emphasis marks around them.
const plain = (value) => {
  let from = 0, to = value.length;
  while (from < to && '*_'.includes(value[from])) from++;
  while (to > from && '*_'.includes(value[to - 1])) to--;
  return value.slice(from, to);
};
const valueOf = (entry) => entry.values.map((v) => plain(v.text)).join(' ').trim();

export const titlePageFamily = {
  name: 'titlepage',
  checks: [
    {
      name: 'titlepage.has',
      summary: 'the title page has these keys, each with a value',
      args: { keys: { type: 'string[]', required: true } },
      example: { keys: ['Title', 'Author'] },
      requires: 'titlePage',
      messages: ['check.titlepage.has.missing', 'check.titlepage.has.empty'],
      run: (ctx, args) => {
        const page = ctx.parse.titlePage;
        return args.keys.flatMap((key) => {
          const entry = entryOf(page, key);
          if (!entry) return [issue('check.titlepage.has.missing', { expected: clip(key) }, { line: page.loc.start.line })];
          return valueOf(entry) ? []
            : [issue('check.titlepage.has.empty', { expected: clip(key) }, { line: entry.loc.start.line })];
        });
      },
    },
    {
      name: 'titlepage.first',
      summary: 'the file starts with a title page',
      args: {},
      example: {},
      requires: 'printed',
      messages: ['check.titlepage.first.none', 'check.titlepage.first.late'],
      run: (ctx) => {
        const page = ctx.parse.titlePage;
        if (!page) return [issue('check.titlepage.first.none')];
        const { line } = page.loc.start;
        return line === 1 ? [] : [issue('check.titlepage.first.late', {}, { line })];
      },
    },
    {
      name: 'titlepage.value',
      summary: 'the value of a title page key matches the pattern (ignoring case unless caseSensitive)',
      args: {
        key: { type: 'string', required: true },
        matches: { type: 'string', required: true },
        caseSensitive: { type: 'bool' },
      },
      example: { key: 'Draft date', matches: '\\d{4}' },
      validate: (args) => patternProblem(args.matches).map((p) => ({ ...p, arg: 'matches' })),
      requires: 'titlePage',
      messages: ['check.titlepage.has.missing', 'check.titlepage.value.wrong'],
      run: (ctx, args) => {
        const page = ctx.parse.titlePage;
        const entry = entryOf(page, args.key);
        if (!entry) return [issue('check.titlepage.has.missing', { expected: clip(args.key) }, { line: page.loc.start.line })];
        const value = valueOf(entry);
        const pattern = new RegExp(args.matches, args.caseSensitive ? 'u' : 'iu');
        return value && value.length <= MAX_PATTERN_LINE && pattern.test(value) ? []
          : [issue('check.titlepage.value.wrong', { name: clip(entry.key), found: clip(value) }, { line: entry.loc.start.line })];
      },
    },
    {
      name: 'titlepage.blankAfter',
      summary: 'an empty line ends the title page',
      args: {},
      example: {},
      requires: 'titlePage',
      messages: ['check.titlepage.blankAfter.missing'],
      run: (ctx) => {
        const after = ctx.parse.titlePage.loc.end.line; // 0-based index of the next line
        const hidden = [...ctx.parse.notes, ...ctx.parse.boneyards].filter((r) => r.standalone);
        const lines = ctx.text.split('\n');
        let i = after;
        // lines that hold only a note or boneyard are not there for the page
        while (i < lines.length && hidden.some((r) => r.loc.start.line <= i + 1 && i + 1 <= r.loc.end.line)) i++;
        return i >= lines.length || lines[i] === '' ? []
          : [issue('check.titlepage.blankAfter.missing', {}, { line: i + 1 })];
      },
    },
  ],
};
