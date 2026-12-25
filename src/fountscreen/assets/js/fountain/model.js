// The script model built on top of the parser: scenes, characters, outline, dual dialogue,
// statistics and the model-layer problems. Plain ES module, no DOM, no globals, no I/O.
//
// Names and scene numbers are learner input: they are only ever keys of a Map and are never
// turned into a regular expression. Every step is linear (or n log n) in the size of the text.
// Where a rule is a heuristic it is documented next to its code and in tests/js/model.test.js.
// Pages and minutes come from the paginator, not from here.

/**
 * Words that are read as the time of day when they are the last ` - ` segment of a heading.
 * @type {ReadonlyArray<string>}
 */
export const TIMES = Object.freeze(['DAY', 'NIGHT', 'DAWN', 'DUSK', 'MORNING', 'AFTERNOON', 'EVENING',
  'LATER', 'CONTINUOUS', 'SAME', 'SAME TIME', 'MOMENTS LATER', 'SUNRISE', 'SUNSET', 'NOON', 'MIDNIGHT']);

/** Every problem code the model can emit. @type {ReadonlyArray<string>} */
export const MODEL_CODES = Object.freeze(['SCENE_NUM_DUPLICATE', 'CUE_INCONSISTENT', 'CUE_NOT_INTRODUCED']);

const TIME_SET = new Set(TIMES);
const PREFIX = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)(?:\.|\s|$)/i;
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;
const POSSESSIVE = /['’]s$/i;
const INTERCUT_ANY = /(?<![\p{L}\p{N}])INTERCUT(?![\p{L}\p{N}])/iu;
const INTERCUT_CAPS = /(?<![\p{L}\p{N}])INTERCUT(?![\p{L}\p{N}])/u;
const MONTAGE_ANY = /(?<![\p{L}\p{N}])(?:MONTAGE|SERIES\s+OF\s+SHOTS)(?![\p{L}\p{N}])/iu;
const MONTAGE_CAPS = /(?<![\p{L}\p{N}])(?:MONTAGE|SERIES\s+OF\s+SHOTS)(?![\p{L}\p{N}])/u;
const DIGIT = /\p{N}/u;

// Limits that keep hostile input linear. Real scripts stay far below all of them.
const MAX_VARIANTS = 20; // near-duplicates listed (and compared) per name
const MAX_EDIT_LENGTH = 60; // code points; longer names are not compared by edit distance
const MAX_NAME_WORDS = 12; // longer names are not searched for in action

const collapse = (s) => s.trim().split(/\s+/).join(' ');

/**
 * The identity of a character name: NFC, whitespace collapsed, straight apostrophes, upper
 * case. Pass the `name` of a `character` element to find its Character.
 * @param {string} name
 * @returns {string}
 */
export function characterKey(name) {
  return collapse(String(name)).normalize('NFC').replace(/’/g, "'").toUpperCase();
}

/**
 * Split a heading (scene number already removed) into kind, location and time.
 * The time is the last ` - ` segment when it is one of TIMES, otherwise null and that segment
 * stays part of the location.
 * @param {string} text
 * @returns {{kind: 'INT'|'EXT'|'INT/EXT'|'EST'|null, location: string, time: string|null}}
 */
export function splitHeading(text) {
  let rest = collapse(String(text));
  let kind = null;
  const m = PREFIX.exec(rest);
  if (m) {
    const p = m[1].toUpperCase();
    kind = p === 'INT' || p === 'EXT' || p === 'EST' ? p : 'INT/EXT';
    rest = rest.slice(m[0].length).trim();
  }
  const parts = rest.split(' - ');
  let time = null;
  if (parts.length > 1) {
    let last = parts[parts.length - 1].toUpperCase();
    while (last.endsWith('.')) last = last.slice(0, -1);
    if (TIME_SET.has(last)) { time = last; parts.pop(); }
  }
  return { kind, location: parts.join(' - ').toUpperCase(), time };
}

/** The visible text of an element, line by line: emphasis marks gone, notes replaced by a space. */
function visibleLines(element) {
  const lines = new Map();
  for (const run of element.runs || []) {
    let parts = lines.get(run.line);
    if (!parts) lines.set(run.line, parts = []);
    parts.push(run.note ? ' ' : run.text);
  }
  return [...lines].map(([line, parts]) => ({ line, text: parts.join('') }));
}

const countWords = (text) => (text.match(WORD) || []).length;

// ---- scenes ----------------------------------------------------------------

// A scene runs from its heading to the next heading. Sections that close the run (with the
// synopses, notes and so on after them) introduce what comes next and are left out.
const TRAILERS = new Set(['section', 'synopsis', 'note', 'boneyard', 'page_break']);

function buildScenes(elements, notes) {
  const starts = [];
  elements.forEach((el, i) => { if (el.type === 'scene_heading') starts.push(i); });
  let nextNote = 0; // notes are in source order, so one pointer walks them all
  return starts.map((from, index) => {
    const to = index + 1 < starts.length ? starts[index + 1] : elements.length;
    let end = to;
    for (let k = to - 1; k > from && TRAILERS.has(elements[k].type); k--) {
      if (elements[k].type === 'section') end = k;
    }
    const heading = elements[from];
    const own = elements.slice(from, end);
    const limit = end < elements.length ? elements[end].loc.start.offset : Infinity;
    const sceneNotes = [];
    while (nextNote < notes.length && notes[nextNote].loc.start.offset < heading.loc.start.offset) nextNote++;
    while (nextNote < notes.length && notes[nextNote].loc.start.offset < limit) sceneNotes.push(notes[nextNote++]);
    let endLine = heading.loc.end.line;
    for (const el of own) endLine = Math.max(endLine, el.loc.end.line);
    return {
      index,
      headingIndex: from,
      headingText: heading.text,
      ...splitHeading(heading.text),
      number: heading.sceneNumber ?? null,
      forced: !!heading.forced,
      startLine: heading.loc.start.line,
      endLine,
      elements: own,
      synopses: own.filter((el) => el.type === 'synopsis'),
      notes: sceneNotes,
    };
  });
}

// ---- outline ---------------------------------------------------------------

function buildOutline(elements) {
  const roots = [];
  const stack = [];
  let scene = 0;
  for (const el of elements) {
    const top = stack[stack.length - 1];
    if (el.type === 'section') {
      const node = { type: 'section', depth: el.depth, text: el.text, startLine: el.loc.start.line,
        children: [], synopses: [], sceneIndexes: [] };
      while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop();
      (stack.length ? stack[stack.length - 1].children : roots).push(node);
      stack.push(node);
    } else if (el.type === 'synopsis') {
      if (top) top.synopses.push(el);
    } else if (el.type === 'scene_heading') {
      if (top) top.sceneIndexes.push(scene);
      scene++;
    }
  }
  return roots;
}

// ---- speeches and dual dialogue --------------------------------------------

// One group per character cue: the cue, then its parentheticals, dialogue and lyrics. A lyric
// belongs to the speech only when it follows on the next line.
function buildGroups(elements) {
  const groups = [];
  let group = null;
  let lastLine = 0;
  let scene = -1;
  elements.forEach((el, i) => {
    if (el.type === 'scene_heading') scene++;
    if (el.type === 'character') {
      group = { cue: el, cueIndex: i, sceneIndex: scene < 0 ? null : scene, speech: [], indexes: [i] };
      groups.push(group);
    } else if (group && (el.type === 'dialogue' || el.type === 'parenthetical'
      || (el.type === 'lyric' && el.loc.start.line === lastLine + 1))) {
      group.indexes.push(i);
      if (el.type !== 'parenthetical') group.speech.push(el);
    } else if (el.type !== 'note' && el.type !== 'boneyard') {
      group = null;
      return;
    }
    lastLine = el.loc.end.line;
  });
  return groups;
}

function buildDualGroups(groups) {
  const side = (g) => ({ name: collapse(g.cue.name || ''), cueIndex: g.cueIndex, elementIndexes: g.indexes });
  const duals = [];
  for (let i = 1; i < groups.length; i++) {
    const left = groups[i - 1], right = groups[i];
    if (right.cue.dual === 'right' && left.cue.dual === 'left') {
      duals.push({ sceneIndex: right.sceneIndex, left: side(left), right: side(right) });
    }
  }
  return duals;
}

// ---- characters ------------------------------------------------------------

function buildCharacters(groups) {
  const byKey = new Map(); // insertion order is the order of first appearance
  for (const g of groups) {
    const key = characterKey(g.cue.name || '');
    if (!key) continue;
    let c = byKey.get(key);
    if (!c) {
      c = { name: collapse(g.cue.name), cues: [], variants: [], firstLine: g.cue.loc.start.line,
        firstSceneIndex: g.sceneIndex, speakingLines: 0, words: 0, introducedInCaps: false };
      byKey.set(key, c);
    }
    c.cues.push({ line: g.cue.loc.start.line, col: g.cue.loc.start.col, elementIndex: g.cueIndex,
      sceneIndex: g.sceneIndex, text: g.cue.text, extensions: [...(g.cue.extensions || [])], dual: g.cue.dual ?? null });
    for (const el of g.speech) {
      for (const { text } of visibleLines(el)) {
        if (!text.trim()) continue;
        c.speakingLines++;
        c.words += countWords(text);
      }
    }
  }
  return byKey;
}

// "Written in capitals" is judged part by part (words and the pieces of hyphenated and
// apostrophe words). A part counts when it is upper case (an `ß` after a capital is allowed, it
// has no single upper-case letter: `GROß`), or a name particle followed by capitals only
// (`McCOY`, `DaSILVA`), or a lower-case particle with more of the name after it (`van BEEK`,
// `d'ARCY`). Ordinary title case (`Dasilva`, `Van Beek`, `Groß`) does not count.
const PARTICLE_CAPS = /^(?:Mc|Mac|De|Da|Di|Du|La|Le|Lo|Van|Von|St|Fitz)\p{Lu}[^\p{Ll}]*$/u;
const LOWER_PARTICLES = new Set(['d', 'da', 'de', 'del', 'den', 'der', 'di', 'du', 'la', 'le', 'van', 'von']);
function inCapitals(match) {
  const parts = match.split(/[\s'’.-]+/).filter(Boolean);
  return parts.every((part, i) => {
    if (i < parts.length - 1 && LOWER_PARTICLES.has(part)) return true;
    const plain = part.replace(/(\p{Lu})ß+/gu, '$1');
    return plain === plain.toUpperCase() || PARTICLE_CAPS.test(plain);
  });
}

// The first time each name is mentioned in action, found in one pass over the action text with a
// word trie, so thousands of names cost the same as one. A mention is the whole words of the
// name, any case; a possessive (`MARA'S`) counts; a part of `ANNE-MARIE` or `O'BRIEN` does not.
function firstMentions(elements, byKey) {
  const root = new Map();
  for (const key of byKey.keys()) {
    const tokens = [...key.matchAll(WORD)];
    if (!tokens.length || tokens.length > MAX_NAME_WORDS) continue;
    let level = root, node = null;
    tokens.forEach((t, i) => {
      const gap = i ? key.slice(tokens[i - 1].index + tokens[i - 1][0].length, t.index) : '';
      const edge = `${gap}\n${t[0]}`;
      node = level.get(edge);
      if (!node) level.set(edge, node = { next: new Map(), keys: [] });
      level = node.next;
    });
    node.keys.push(key);
  }

  const found = new Map();
  if (!root.size) return found;
  elements.forEach((el, elementIndex) => {
    if (el.type !== 'action') return;
    for (const { line, text } of visibleLines(el)) {
      const nfc = text.normalize('NFC');
      const tokens = [...nfc.matchAll(WORD)];
      const up = (s) => s.replace(/’/g, "'").toUpperCase();
      for (let i = 0; i < tokens.length; i++) {
        let level = root;
        for (let j = i; level.size && j < tokens.length; j++) {
          const word = tokens[j][0];
          let gap = '';
          if (j > i) gap = nfc.slice(tokens[j - 1].index + tokens[j - 1][0].length, tokens[j].index).replace(/\s+/g, ' ');
          const report = (node, length) => {
            if (!node || !node.keys.length) return;
            const caps = inCapitals(nfc.slice(tokens[i].index, tokens[j].index + length));
            for (const key of node.keys) found.set(key, { line, elementIndex, caps });
            // All names of a node are found together: never walk them again, or many names that
            // differ only in punctuation (`BOB.`, `BOB!`) would make every mention cost them all.
            node.keys = [];
          };
          const node = level.get(`${gap}\n${up(word)}`);
          report(node, word.length);
          if (POSSESSIVE.test(word)) report(level.get(`${gap}\n${up(word.slice(0, -2))}`), word.length - 2);
          if (!node) break;
          level = node.next;
        }
      }
    }
  });
  return found;
}

// The number a name ends in (`GUARD 2`, `COP #2`, `GUARD2`), without leading zeros, and the stem
// before it and before any spaces or `#`. A name with no number, or only a number, is all stem.
function splitNumber(key) {
  let digits = key.length;
  while (digits > 0 && DIGIT.test(key[digits - 1])) digits--;
  let end = digits;
  while (end > 0 && (key[end - 1] === ' ' || key[end - 1] === '#')) end--;
  if (digits === key.length || end === 0) return { stem: key, number: '' };
  return { stem: key.slice(0, end), number: key.slice(digits).replace(/^0+(?!$)/, '') };
}

// What the comparison needs to know about each name. `stem` is an id shared by the names with the
// same stem.
function nameInfos(byKey) {
  const stems = new Map();
  return new Map([...byKey].map(([key, c]) => {
    const { stem, number } = splitNumber(key);
    if (!stems.has(stem)) stems.set(stem, stems.size);
    return [key, { key, stem: stems.get(stem), number, introduced: c.introducedInCaps }];
  }));
}

// Two people, however alike the names: both were introduced in capitals, or the names differ only
// by the number at the end (`GUARD` and `GUARD 2`; `GUARD 1` and `GUARD #1` are not told apart).
const told = (a, b) => (a.introduced && b.introduced) || (a.stem === b.stem && a.number !== b.number);

// Near-duplicate names: one is the start of the other (`SAM`, `SAMMY`), or both have 4 or more
// letters and differ by one inserted, removed or replaced character. Calls `pair(a, b)` with the
// keys. Names that are `told` apart are never paired and never use up a MAX_VARIANTS limit.
function similarNames(infos, pair) {
  const names = [...infos.values()];
  // prefixes: in sorted order the prefixes of a key are exactly what is left on the stack. Its
  // depth is at most the length of the key, so passing over the names told apart stays linear.
  const stack = [];
  for (const name of [...names].sort((a, b) => (a.key < b.key ? -1 : 1))) {
    while (stack.length && !name.key.startsWith(stack[stack.length - 1].key)) stack.pop();
    for (let i = stack.length - 1, left = MAX_VARIANTS; i >= 0 && left; i--) {
      if (!told(stack[i], name)) { pair(stack[i].key, name.key); left--; }
    }
    stack.push(name);
  }

  // edit distance 1: two names meet when deleting one character from them gives the same text
  const long = (key) => (key.match(/\p{L}/gu) || []).length >= 4;
  // A slot keeps the names not introduced apart from the introduced ones, and each by stem, so
  // that a crowd of names told apart from the next one cannot fill it.
  const buckets = new Map();
  for (const name of names) {
    const { key } = name;
    if (!long(key) || key.length > 2 * MAX_EDIT_LENGTH) continue;
    const chars = [...key];
    if (chars.length > MAX_EDIT_LENGTH) continue;
    for (let i = 0; i < chars.length; i++) {
      const rest = chars.slice(0, i).join('') + chars.slice(i + 1).join('');
      const shorter = infos.get(rest); // one character inserted
      if (shorter && long(rest) && !told(shorter, name)) pair(shorter.key, name.key);
      const id = `${i}\n${rest}`; // same place, one character replaced
      let slot = buckets.get(id);
      if (!slot) buckets.set(id, slot = [new Map(), new Map()]);
      for (const list of name.introduced ? [slot[0]] : slot) {
        let left = MAX_VARIANTS;
        for (const group of list.values()) {
          for (const other of group) {
            if (left && !told(other, name)) { pair(other.key, name.key); left--; }
          }
          if (!left) break;
        }
      }
      const own = slot[name.introduced ? 1 : 0];
      let group = own.get(name.stem);
      // one stem more than the limit: enough partners are left when the next name's own is skipped
      if (!group && own.size <= MAX_VARIANTS) own.set(name.stem, group = []);
      if (group && group.length < MAX_VARIANTS) group.push(name);
    }
  }
}

// Adds `variants` and returns the CUE_INCONSISTENT problems. Of two similar names the one that
// was introduced in capitals is taken as right, otherwise the one that speaks first; the other
// one is reported, once, on its first cue. Similar names form groups (MARTA, MARTHA, MARTHE),
// and the reports in a group recommend the same name: the best of the group by that order,
// which is never one of the reported names. A group can hold names that are told apart (`GUARD 1`,
// `GUARD A`, `GUARD 2`): one is never recommended for the other. Then the best similar name that
// is not itself reported is recommended, and with none there is no report until the rest is fixed.
function inconsistentCues(byKey) {
  const infos = nameInfos(byKey);
  const order = new Map([...byKey.keys()].map((key, i) => [key, i]));
  const better = (a, b) => {
    const ia = byKey.get(a).introducedInCaps, ib = byKey.get(b).introducedInCaps;
    return ia === ib ? order.get(a) < order.get(b) : ia;
  };
  const parent = new Map(); // union-find; the root of a group is its best name
  const find = (key) => {
    while (parent.has(key)) {
      const up = parent.get(key);
      if (parent.has(up)) parent.set(key, parent.get(up));
      key = up;
    }
    return key;
  };
  const variants = new Map();
  const wrong = new Set();
  const add = (a, b) => {
    let set = variants.get(a);
    if (!set) variants.set(a, set = new Set());
    if (set.size < MAX_VARIANTS) set.add(b);
  };
  similarNames(infos, (a, b) => {
    add(a, b);
    add(b, a);
    wrong.add(better(a, b) ? b : a);
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    if (better(ra, rb)) parent.set(rb, ra);
    else parent.set(ra, rb);
  });

  for (const [key, set] of variants) {
    byKey.get(key).variants = [...set].sort((a, b) => order.get(a) - order.get(b)).map((k) => byKey.get(k).name);
  }
  const apart = (a, b) => told(infos.get(a), infos.get(b));
  const fallback = new Map();
  if ([...wrong].some((key) => apart(key, find(key)))) {
    const offer = (key, other) => {
      if (!wrong.has(key) || wrong.has(other)) return; // an unreported partner is a better one
      if (!fallback.has(key) || better(other, fallback.get(key))) fallback.set(key, other);
    };
    similarNames(infos, (a, b) => { offer(a, b); offer(b, a); });
  }
  return [...wrong].flatMap((key) => {
    const best = apart(key, find(key)) ? fallback.get(key) : find(key);
    if (best === undefined) return [];
    const c = byKey.get(key), name = c.name, other = byKey.get(best).name;
    return problem('CUE_INCONSISTENT', c.firstLine, `"${name}" and "${other}" look like one person; use one name in every cue.`,
      { col: c.cues[0].col, params: { name, other } });
  });
}

// ---- statistics ------------------------------------------------------------

// `V.O.` or `VO` as a word of an extension: `(V.O.)`, `(V.O., filtered)`, `(V.O. CONT'D)`.
// (`\s*(?:\.\s*)?` has only one way to match a run of spaces, so it stays linear.)
const VOICE_OVER = /(?<![\p{L}\p{N}])V\s*(?:\.\s*)?O(?![\p{L}\p{N}])/iu;

function buildStats(parse, scenes, characters, groups, dualGroups) {
  const { elements } = parse;
  let dialogueWords = 0, actionWords = 0, hasIntercut = false, hasMontage = false;
  for (const g of groups) {
    for (const el of g.speech) for (const l of visibleLines(el)) dialogueWords += countWords(l.text);
  }
  for (const el of elements) {
    // Detection helpers for `structure.has`, not parsing rules. A transition or a heading may be
    // typed in any case; in action the word counts only in capitals ("a montage of photos" is prose).
    if (el.type === 'action') {
      for (const { text } of visibleLines(el)) {
        actionWords += countWords(text);
        hasIntercut ||= INTERCUT_CAPS.test(text);
        hasMontage ||= MONTAGE_CAPS.test(text);
      }
    } else if (el.type === 'transition') {
      hasIntercut ||= INTERCUT_ANY.test(el.text);
    } else if (el.type === 'scene_heading') {
      hasIntercut ||= INTERCUT_ANY.test(el.text);
      hasMontage ||= MONTAGE_ANY.test(el.text);
    }
  }
  const has = (type) => elements.some((el) => el.type === type);
  return {
    scenes: scenes.length,
    speakingCharacters: characters.filter((c) => c.speakingLines > 0).length,
    locations: [...new Set(scenes.map((s) => s.location).filter(Boolean))],
    times: [...new Set(scenes.map((s) => s.time).filter(Boolean))],
    words: dialogueWords + actionWords,
    dialogueWords,
    actionWords,
    hasDual: dualGroups.length > 0,
    hasIntercut,
    hasMontage,
    hasVO: elements.some((el) => el.type === 'character'
      && (el.extensions || []).some((x) => VOICE_OVER.test(x))),
    hasCentered: has('centered'),
    hasLyric: has('lyric'),
    hasNote: parse.notes.length > 0,
    hasBoneyard: parse.boneyards.length > 0,
    hasPageBreak: has('page_break'),
    hasSceneNumbers: scenes.some((s) => s.number !== null),
  };
}

// ---- model -----------------------------------------------------------------

function problem(code, line, message, extra) {
  return { level: 'warning', code, line, message, ...extra };
}

/**
 * @typedef {import('./parser.js').ParseResult} ParseResult
 * @typedef {import('./parser.js').Element} Element
 * @typedef {{index: number, headingIndex: number, headingText: string,
 *   kind: 'INT'|'EXT'|'INT/EXT'|'EST'|null, location: string, time: string|null, number: string|null,
 *   forced: boolean, startLine: number, endLine: number, elements: Element[], synopses: Element[],
 *   notes: object[]}} Scene `elements` starts with the heading; `headingIndex` indexes `parse.elements`.
 * @typedef {{line: number, col: number, elementIndex: number, sceneIndex: number|null, text: string,
 *   extensions: string[], dual: 'left'|'right'|null}} Cue
 * @typedef {{name: string, cues: Cue[], variants: string[], firstLine: number,
 *   firstSceneIndex: number|null, speakingLines: number, words: number, introducedInCaps: boolean}} Character
 * @typedef {{type: 'section', depth: number, text: string, startLine: number, children: Outline[],
 *   synopses: Element[], sceneIndexes: number[]}} Outline
 * @typedef {{name: string, cueIndex: number, elementIndexes: number[]}} DualSide
 * @typedef {{sceneIndex: number|null, left: DualSide, right: DualSide}} DualGroup
 * @typedef {{level: 'warning', code: string, line: number, col?: number, message: string,
 *   params: object}} ModelProblem
 * @typedef {{titlePage: Element|null, elements: Element[], scenes: Scene[], characters: Character[],
 *   outline: Outline[], dualGroups: DualGroup[], stats: object, problems: ModelProblem[],
 *   notes: object[], boneyards: object[]}} Script
 *
 * `Script.elements` is the whole element list of the parse (the same array and objects), so it
 * also holds what is in no scene: the text before the first heading, a script with no headings,
 * a section that closes a scene. Every `elementIndex`, `cueIndex` and `headingIndex` indexes it.
 *
 * `Script.notes` and `Script.boneyards` are likewise the parse's own arrays: every note and
 * boneyard in source order, including those inside a line, which are not in `elements`. The
 * paginator needs their ranges to leave them off the page.
 *
 * `Script.problems` holds only the MODEL_CODES. A consumer that wants every problem of a text
 * must merge in `parseResult.problems`.
 *
 * `Character.introducedInCaps` is true when the first mention of the name in action is in
 * capitals and comes before the first cue. False therefore covers a mention not in capitals
 * (also reported as CUE_NOT_INTRODUCED), a name never mentioned in action, and a name mentioned
 * only after its first cue; the last two have no problem.
 *
 * `Character.variants` lists the near-duplicate names (see `similarNames`), capped at 20. Names
 * that both have `introducedInCaps`, or that differ only by a number at the end, are not
 * near-duplicates, neither there nor in CUE_INCONSISTENT.
 */

/**
 * Build the script model from a parse. Pure and total: the input is not changed, and an empty
 * or refused (TOO_LARGE) parse gives an empty model. `problems` holds only the model layer's
 * codes: merge in `parseResult.problems` for the parser's.
 * @param {ParseResult} parseResult
 * @returns {Script}
 */
export function buildModel(parseResult) {
  const { elements, notes, boneyards } = parseResult;
  const scenes = buildScenes(elements, notes);
  const groups = buildGroups(elements);
  const byKey = buildCharacters(groups);
  const problems = [];

  const mentions = firstMentions(elements, byKey);
  for (const [key, c] of byKey) {
    const m = mentions.get(key);
    if (!m) continue; // never named in action: nothing to say
    c.introducedInCaps = m.caps && m.elementIndex < c.cues[0].elementIndex;
    if (!m.caps) {
      problems.push(problem('CUE_NOT_INTRODUCED', m.line,
        `"${c.name}" speaks, but the first mention in action is not in capitals.`, { params: { name: c.name } }));
    }
  }
  for (const p of inconsistentCues(byKey)) problems.push(p);

  const numbers = new Map();
  for (const s of scenes) {
    if (s.number === null) continue;
    const key = s.number.toUpperCase();
    if (!numbers.has(key)) numbers.set(key, s.startLine);
    else {
      problems.push(problem('SCENE_NUM_DUPLICATE', s.startLine,
        `Scene number ${s.number} is already used on line ${numbers.get(key)}.`,
        { params: { found: s.number, first: numbers.get(key) } }));
    }
  }
  problems.sort((a, b) => a.line - b.line || (a.col ?? -1) - (b.col ?? -1));

  const characters = [...byKey.values()];
  const dualGroups = buildDualGroups(groups);
  return {
    titlePage: parseResult.titlePage,
    elements,
    notes,
    boneyards,
    scenes,
    characters,
    outline: buildOutline(elements),
    dualGroups,
    stats: buildStats(parseResult, scenes, characters, groups, dualGroups),
    problems,
  };
}
