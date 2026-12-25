/** The Fountain text editor: a plain <textarea> over a layer that holds one block per line (the line number and,
 * with transparent text, the underlines and space dots). Both sit in one scroll box, so numbers, marks and text
 * cannot drift apart however lines wrap. The learner's text is written only by `setValue` (a document load);
 * every other change goes through `execCommand`, which keeps the native undo stack. It imports no parser, check or
 * bridge code: problems and the title-page block arrive as data (`setModel`, or the injected `analyze`). */
import { h } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { announce } from '../core/util.js';
import {
  checkChange, checkEdit, cleanMarkers, cleanRange, createDeriver, diffLines, editorCommand, indent,
  insertPageBreak, isOversize, isSpaceOnly, lineColToOffset, lineRanges, buildSegments, normalizeLocked,
  normalizeText, offsetToLineCol, shiftMarkers, toggleNote, worstSeverity, wrapSelection,
} from './editor-model.js';

let nextId = 1;
const WRAPS = { bold: '**', italic: '*', underline: '_' };
const SUMMARY_LIMIT = 20;

/**
 * @typedef {object} EditorModel
 * @property {import('./editor-model.js').Marker[]} [markers] problems (line 1-based, col 0-based)
 * @property {{from:number, to:number}|null} [titlePage] lines of the title-page block, 1-based
 */

/**
 * @typedef {object} EditorOptions
 * @property {string} [value='']
 * @property {string} [label] accessible name of the text area (default `editor.label`)
 * @property {boolean} [readOnly=false]
 * @property {boolean} [wrap=true]
 * @property {boolean} [showWhitespace=false]
 * @property {Array<number|{from:number,to:number}>} [lockedLines]
 * @property {(text:string) => (EditorModel|Promise<EditorModel>)} [analyze] run on the debounce and by `runNow`;
 *   its `markers` and `titlePage` are shown unless the text has changed since
 * @property {(result:any, info:{text:string, generation:number}) => void} [onResult] a fresh `analyze` result
 * @property {(text:string) => void} [onChange] after every edit (not after `setValue`)
 * @property {(run:{text:string, generation:number, result:any}) => void} [onCheck] Ctrl+Enter; without it the key
 *   is left to the shell
 * @property {(run:{text:string, generation:number, result:any}) => void} [onSave] Ctrl+S; without it the key is
 *   left to the shell
 * @property {number} [delay=120] debounce in ms
 * @property {{setTimeout:Function, clearTimeout:Function}} [timers] for tests
 */

/**
 * Create an editor inside `root` (its contents are replaced and it is owned until `destroy()`).
 * @param {HTMLElement} root
 * @param {EditorOptions} [opts]
 */
export function createEditor(root, opts = {}) {
  let alive = true;
  const id = nextId++;
  const events = []; // what the textarea listens to, to move over to a fresh one
  const on = (type, fn) => {
    events.push([type, fn]);
    ta.addEventListener(type, fn);
  };

  /* ---- DOM ------------------------------------------------------------------------------------ */
  const mirror = h('div', { cls: 'ed-mirror', attrs: { 'aria-hidden': 'true' } });
  const makeInput = () => /** @type {HTMLTextAreaElement} */ (h('textarea', {
    cls: 'ed-input',
    attrs: {
      'aria-label': opts.label || t('editor.label'), 'aria-describedby': `ed-hint-${id} ed-summary-${id}`,
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false',
    },
  }));
  let ta = makeInput();
  const scroller = h('div', { cls: 'ed-scroll' }, h('div', { cls: 'ed-stack' }, mirror, ta));
  const noteScroll = () => root.style.setProperty('--ed-scrolled', `${scroller.scrollLeft || 0}px`);
  scroller.addEventListener('scroll', noteScroll);
  const here = h('p', { cls: 'ed-here' }); // the problems of the caret's line, for those who cannot hover
  const size = h('p', { cls: 'ed-size', attrs: { role: 'status' } });
  const hint = h('p', { cls: 'ed-hint', text: t('editor.tabHint'), attrs: { id: `ed-hint-${id}` } });
  const summary = h('div', { cls: 'sr-only', attrs: { id: `ed-summary-${id}` } });
  root.replaceChildren(scroller, here, size, hint, summary);
  root.classList.add('ed');

  /* ---- State ---------------------------------------------------------------------------------- */
  let value = normalizeText(opts.value); // the text as last accepted
  let lines = value.split('\n');
  const signatures = []; // what each line block shows, to repaint only what changed
  let markers = [];
  let titlePage = null;
  let locked = normalizeLocked(opts.lockedLines, lines.length);
  let showWhitespace = !!opts.showWhitespace;
  let predicted = null; // what the pending `beforeinput` says it will do
  let composing = false;
  let tabMovesFocus = false;
  let own = false; // inside one of our own execCommand calls
  let refusal = null; // why the last action did nothing, shown until the text or the caret changes

  const deriver = createDeriver({
    getText: () => ta.value,
    derive: opts.analyze || (() => undefined),
    publish(result, info) {
      if (!opts.analyze) return;
      showModel(result || {});
      opts.onResult?.(result, info);
    },
    onError: () => console.error('editor analysis failed'), // never the error: it may quote the script
    delay: opts.delay ?? 120,
    timers: opts.timers,
  });

  /* ---- Painting --------------------------------------------------------------------------------- */

  function lineState(i, byLine) {
    const list = byLine.get(i + 1) || [];
    const inTitle = !!titlePage && i + 1 >= titlePage.from && i + 1 <= titlePage.to;
    return { list, inTitle, first: inTitle && i + 1 === titlePage.from, isLocked: locked.includes(i + 1) };
  }

  function lineBlock() {
    return h('div', { cls: 'ed-line' }, h('span', { cls: 'ed-no' }));
  }

  function paintLine(block, text, { list, inTitle, first, isLocked }) {
    const classes = ['ed-line'];
    const notes = [];
    if (isLocked) { classes.push('ed-line--locked'); notes.push(t('editor.lockedLine')); }
    if (inTitle) { classes.push('ed-line--title'); notes.push(t('editor.titlePage')); }
    if (first) classes.push('ed-line--title-first');
    if (isSpaceOnly(text)) { classes.push('ed-line--spaces'); notes.push(t('editor.spaceOnly')); }
    if (list.length) {
      classes.push(`ed-line--${worstSeverity(list)}`);
      for (const m of list) notes.push(t('editor.problem', { severity: t(`editor.severity.${m.severity}`), message: m.message }));
    }
    block.className = classes.join(' ');
    const number = block.firstElementChild;
    if (notes.length) number.title = notes.join('\n'); else number.removeAttribute('title');
    const ranges = lineRanges(text, list, showWhitespace);
    block.replaceChildren(number, ...buildSegments(text, ranges).map((s) => (s.cls.length
      ? h('span', { cls: s.cls.join(' '), text: s.text }) : document.createTextNode(s.text))));
  }

  /** Bring the line blocks in line with `lines`, `markers`, the locks and the title block. */
  function paint() {
    const byLine = new Map();
    for (const m of markers) (byLine.get(m.line) || byLine.set(m.line, []).get(m.line)).push(m);
    const blocks = mirror.children;
    for (let i = 0; i < lines.length; i++) {
      const state = lineState(i, byLine);
      const signature = JSON.stringify([lines[i], state, showWhitespace]);
      if (signatures[i] === signature) continue;
      signatures[i] = signature;
      paintLine(blocks[i], lines[i], state);
    }
    root.style.setProperty('--ed-digits', String(Math.max(2, String(lines.length).length)));
    paintSummary();
    paintHere();
  }

  /** Splice the line blocks for a new text, so that only changed lines are rebuilt. */
  function setLines(next) {
    const change = diffLines(lines, next);
    markers = shiftMarkers(markers, change);
    const { from, removed, added } = change;
    for (let i = 0; i < removed; i++) mirror.children[from].remove();
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < added; i++) fragment.appendChild(lineBlock());
    mirror.insertBefore(fragment, mirror.children[from] || null);
    signatures.splice(from, removed, ...new Array(added).fill(undefined));
    lines = next;
    titlePage = cleanRange(titlePage, lines.length);
  }

  function describe(m) {
    return t('editor.problemAt', { line: m.line, severity: t(`editor.severity.${m.severity}`), message: m.message });
  }

  let summaryText = null;
  function paintSummary() {
    const parts = [];
    if (titlePage) parts.push(t('editor.titlePageLines', { from: titlePage.from, to: titlePage.to }));
    if (locked.length) parts.push(t('editor.lockedList', { lines: locked.join(', ') }));
    if (markers.length) parts.push(t(markers.length === 1 ? 'editor.problemsOne' : 'editor.problemsMany', { count: markers.length }));
    for (const m of markers.slice(0, SUMMARY_LIMIT)) parts.push(describe(m));
    const text = parts.join(' ');
    if (text !== summaryText) { summaryText = text; summary.textContent = text; }
    if (markers.some((m) => m.severity === 'error')) ta.setAttribute('aria-invalid', 'true'); else ta.removeAttribute('aria-invalid');
  }

  function paintHere() {
    if (refusal) {
      if (refusal.value === value && refusal.start === ta.selectionStart && refusal.end === ta.selectionEnd) return;
      refusal = null;
    }
    const { line } = offsetToLineCol(value, ta.selectionStart || 0);
    const parts = markers.filter((m) => m.line === line).map(describe);
    if (isSpaceOnly(lines[line - 1] || '')) parts.push(t('editor.spaceOnlyAt', { line }));
    const text = parts.join(' ');
    if (here.textContent !== text) here.textContent = text;
  }

  function paintSize() {
    const text = isOversize(value) ? t('editor.tooLarge') : '';
    if (size.textContent !== text) size.textContent = text;
  }

  function showModel(model) {
    markers = cleanMarkers(model.markers, lines.length);
    titlePage = cleanRange(model.titlePage, lines.length);
    paint();
  }

  /**
   * Without wrapping, scroll sideways to the caret: the browser only scrolls the textarea itself, which must stay
   * put over the line blocks. (Up and down it scrolls the outer box by itself.)
   */
  function followCaret() {
    if (!root.classList.contains('ed--nowrap') || !document.createRange) return;
    const { line, col } = offsetToLineCol(ta.value, ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd);
    const block = mirror.children[line - 1];
    if (!block) return;
    const number = block.firstElementChild;
    let left = col;
    let x = number.getBoundingClientRect().right;
    const range = document.createRange();
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (left <= node.length) {
        range.setStart(node, left);
        x = range.getBoundingClientRect().left;
        break;
      }
      left -= node.length;
    }
    const box = scroller.getBoundingClientRect();
    const low = box.left + number.offsetWidth + 16;
    const high = box.left + scroller.clientWidth - 16;
    if (x > high) scroller.scrollLeft += x - high + scroller.clientWidth / 4;
    else if (x < low) scroller.scrollLeft -= low - x + (col ? scroller.clientWidth / 4 : 0);
    noteScroll();
  }

  /* ---- Edits ------------------------------------------------------------------------------------ */

  function refuse(key) {
    const message = t(key);
    refusal = { value, start: ta.selectionStart, end: ta.selectionEnd };
    here.textContent = message;
    announce(message);
  }

  /** Accept the textarea's text as the new one. */
  function accept(next, nextLocked) {
    value = next;
    locked = nextLocked;
    setLines(next.split('\n'));
    paint();
    paintSize();
    followCaret();
    deriver.touch();
    opts.onChange?.(next);
  }

  /** An edit changed a locked line after the fact: take it back through the undo stack. */
  function revert(inputType) {
    const caret = ta.selectionStart;
    own = true;
    try { document.execCommand(inputType === 'historyUndo' ? 'redo' : 'undo'); } finally { own = false; }
    if (ta.value !== value) { // the last resort loses the undo history, never the text
      ta.value = value;
      ta.setSelectionRange(Math.min(caret, value.length), Math.min(caret, value.length));
    }
    // While an IME composes, the line blocks follow its text: take that back too.
    if (lines.join('\n') !== value) {
      setLines(value.split('\n'));
      paint();
      deriver.touch();
    }
    refuse('editor.lockedRefused');
  }

  function commit(inputType) {
    const next = ta.value;
    const edit = predicted;
    predicted = null;
    if (next === value) return;
    let result = { ok: true, locked };
    if (locked.length) {
      const exact = edit && value.slice(0, edit.start) + edit.insert + value.slice(edit.end) === next;
      result = exact ? checkEdit(value, edit, locked) : checkChange(value, next, locked, ta.selectionEnd);
    }
    if (result.ok) accept(next, result.locked);
    else revert(inputType);
  }

  /** The edit a `beforeinput` event stands for, or null when only the result can tell. */
  function predict(e) {
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const at = (insert, a = start, b = end) => ({ start: a, end: b, insert: normalizeText(insert) });
    switch (e.inputType) {
      case 'insertText': return at(e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
      case 'insertLineBreak': case 'insertParagraph': return at('\n');
      case 'insertFromPaste': case 'insertFromPasteAsQuotation': case 'insertFromYank': {
        const s = e.data ?? e.dataTransfer?.getData('text/plain');
        return typeof s === 'string' ? at(s) : null;
      }
      case 'deleteByCut': return at('');
      case 'deleteContentBackward': return start === end ? (start === 0 ? null : at('', start - 1, end)) : at('');
      case 'deleteContentForward': return start === end ? (end >= value.length ? null : at('', start, end + 1)) : at('');
      default: return null;
    }
  }

  on('beforeinput', (e) => {
    predicted = null;
    if (own || e.isComposing || composing || !locked.length) return;
    predicted = predict(e);
    if (predicted && !checkEdit(value, predicted, locked).ok) {
      predicted = null;
      e.preventDefault();
      refuse('editor.lockedRefused');
    }
  });

  on('input', (e) => {
    if (own) return; // `run` and `revert` handle their own result
    if (composing || e.isComposing) { // never touch the textarea while an IME is composing
      const next = ta.value;
      setLines(next.split('\n'));
      paint();
      deriver.touch(); // results for older text are stale now
      return;
    }
    commit(e.inputType);
  });
  on('compositionstart', () => { composing = true; });
  on('compositionend', () => {
    composing = false;
    // Lines were painted as composed; the lock check still compares with the text before the composition.
    if (ta.value === value) { setLines(value.split('\n')); paint(); deriver.touch(); } else commit('insertCompositionText');
  });

  // With locked lines there is no dragging: a move is a delete and an insert, and refusing only one loses text.
  for (const type of ['dragstart', 'dragover', 'drop']) {
    on(type, (e) => {
      if (!locked.length) return;
      e.preventDefault();
      if (type === 'drop') refuse('editor.noDrag');
    });
  }

  /**
   * Make one replacement as a user edit.
   * @param {import('./editor-model.js').ShortcutResult} result
   * @returns {boolean} whether the text changed
   */
  function run(result) {
    if (!alive || ta.readOnly || composing) return false;
    if (result.refused) {
      refuse({ empty: 'editor.nothingSelected', marker: 'editor.wouldBreak', long: 'editor.tooManyLines' }[result.refused]);
      return false;
    }
    const { start, end, insert } = result.edit;
    if (start === end && !insert) return false; // "delete" with nothing selected would take a character
    const checked = checkEdit(value, result.edit, locked);
    if (!checked.ok) { refuse('editor.lockedRefused'); return false; }
    const expected = value.slice(0, start) + insert + value.slice(end);
    if (document.activeElement !== ta) ta.focus();
    ta.setSelectionRange(start, end);
    own = true;
    try {
      // Without execCommand (no WebView2 lacks it today) the edit still happens, but cannot be undone.
      const done = document.execCommand(insert ? 'insertText' : 'delete', false, insert);
      if (!done || ta.value !== expected) ta.setRangeText(insert, start, done ? ta.selectionStart : end, 'end');
      if (ta.value !== expected) ta.value = expected;
    } finally { own = false; }
    ta.setSelectionRange(...result.selection);
    accept(expected, checked.locked);
    followCaret();
    reveal(offsetToLineCol(expected, result.selection[1]).line);
    return true;
  }

  /* ---- Keys ------------------------------------------------------------------------------------- */

  function setTabMode(moves, say = true) {
    if (moves === tabMovesFocus) return;
    tabMovesFocus = moves;
    hint.textContent = t(moves ? 'editor.tabMovesFocus' : 'editor.tabHint');
    if (say) announce(t(moves ? 'editor.tabMovesFocus' : 'editor.tabIndents'));
  }

  /** Run `analyze` on the current text at once. @returns {{text:string, generation:number, result:any}} */
  function runNow() {
    return deriver.runNow() || { text: ta.value, generation: deriver.generation, result: undefined };
  }

  on('keydown', (e) => {
    const command = editorCommand(e);
    if (command === 'escape') { setTabMode(true); return; }
    if (command === 'tabMode') { e.preventDefault(); setTabMode(!tabMovesFocus); return; }
    if (command === 'tab') {
      if (tabMovesFocus || ta.readOnly || e.ctrlKey || e.metaKey) return; // the browser moves focus
      e.preventDefault();
      run(indent(value, ta.selectionStart, ta.selectionEnd));
      return;
    }
    // Any other key returns to indenting, except a modifier held for the next one.
    if (!['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'Tab'].includes(e.key)) setTabMode(false, false);
    if (!command) return;
    if (command === 'check' || command === 'save') {
      const handler = command === 'check' ? opts.onCheck : opts.onSave;
      if (!handler) return;
      e.preventDefault();
      if (!e.repeat) handler(runNow());
      return;
    }
    e.preventDefault(); // Ctrl+U and friends must never reach the browser
    if (WRAPS[command]) run(wrapSelection(value, ta.selectionStart, ta.selectionEnd, WRAPS[command]));
    else if (command === 'note') run(toggleNote(value, ta.selectionStart, ta.selectionEnd));
    else run(insertPageBreak(value, ta.selectionEnd));
  });
  on('blur', () => setTabMode(false, false));
  for (const type of ['keyup', 'click', 'focus', 'select']) on(type, () => paintHere());
  on('keyup', followCaret);
  // The textarea is as tall as its text; only the outer box scrolls.
  on('scroll', () => { ta.scrollTop = 0; ta.scrollLeft = 0; });

  /* ---- Public ----------------------------------------------------------------------------------- */

  /** Scroll line `line` (1-based) into view without moving the caret or the focus. */
  function reveal(line) {
    const block = mirror.children[Math.min(Math.max(1, line), lines.length) - 1];
    if (!block) return;
    const top = block.offsetTop;
    const room = scroller.clientHeight;
    if (top < scroller.scrollTop || top + block.offsetHeight > scroller.scrollTop + room) {
      scroller.scrollTop = Math.max(0, top - room / 3);
    }
  }

  function load(text) {
    refusal = null;
    value = text;
    lines = text.split('\n');
    markers = [];
    titlePage = null;
    signatures.length = 0;
    mirror.replaceChildren(...lines.map(lineBlock));
    paint();
    paintSize();
  }

  /**
   * A new textarea for a new document. The browser's undo history outlives an assignment to `value`, and undoing
   * an old step would then edit the new document; steps of a removed element do nothing.
   */
  function freshInput() {
    const old = ta;
    const focused = document.activeElement === old;
    ta = makeInput();
    for (const name of ['wrap', 'aria-invalid']) {
      if (old.hasAttribute(name)) ta.setAttribute(name, old.getAttribute(name));
    }
    ta.readOnly = old.readOnly;
    for (const [type, fn] of events) {
      old.removeEventListener(type, fn);
      ta.addEventListener(type, fn);
    }
    old.parentNode.insertBefore(ta, old);
    old.remove();
    if (focused) ta.focus({ preventScroll: true });
  }

  function setValue(text, o = {}) {
    if (!alive) return;
    const next = normalizeText(text);
    composing = false;
    predicted = null;
    freshInput();
    ta.value = next;
    ta.setSelectionRange?.(0, 0);
    locked = normalizeLocked(o.lockedLines ?? opts.lockedLines, next.split('\n').length);
    load(next);
    scroller.scrollTop = 0;
    scroller.scrollLeft = 0;
    deriver.touch();
    deriver.runNow();
  }

  function setWrap(wrap) {
    ta.setAttribute('wrap', wrap ? 'soft' : 'off');
    root.classList.toggle('ed--nowrap', !wrap);
  }

  function destroy() {
    if (!alive) return;
    alive = false;
    deriver.destroy();
    scroller.removeEventListener('scroll', noteScroll);
    for (const [type, fn] of events) ta.removeEventListener(type, fn);
    root.replaceChildren();
    root.classList.remove('ed', 'ed--nowrap', 'ed--readonly');
  }

  ta.value = value;
  setWrap(opts.wrap !== false);
  ta.readOnly = !!opts.readOnly;
  root.classList.toggle('ed--readonly', ta.readOnly);
  load(value);
  deriver.runNow();

  return {
    /** The learner's text, "\n" line breaks. */
    getValue: () => ta.value,
    /** Load a document (locks: `o.lockedLines`, else those of the options). Not an edit: no `onChange`; the undo history starts again, in a new textarea element. */
    setValue,
    /**
     * Show problems and the title-page block. Never moves focus or the caret.
     * @param {EditorModel} model
     * @param {{generation?:number}} [o] a model made for an older generation is ignored
     */
    setModel(model, { generation } = {}) {
      if (!alive || (generation !== undefined && generation !== deriver.generation)) return false;
      showModel(model || {});
      return true;
    },
    /** Grows with every change of the text. */
    get generation() { return deriver.generation; },
    runNow,
    /** Put the caret on a line (1-based) and column (0-based), scroll there and focus: for a learner's click. */
    jumpTo(line, col = 0) {
      if (!alive) return;
      const at = lineColToOffset(value, line, col);
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(at, at);
      reveal(line);
      followCaret();
      paintHere();
    },
    reveal,
    /** Insert text at the caret as a user edit (undoable). */
    insertText(text) {
      const [a, b] = [ta.selectionStart, ta.selectionEnd];
      const insert = normalizeText(text);
      return run({ edit: { start: a, end: b, insert }, selection: [a + insert.length, a + insert.length] });
    },
    setLockedLines(spec) { locked = normalizeLocked(spec, lines.length); paint(); },
    getLockedLines: () => locked.slice(),
    setReadOnly(flag) { ta.readOnly = !!flag; root.classList.toggle('ed--readonly', !!flag); },
    setWrap,
    setShowWhitespace(flag) { showWhitespace = !!flag; paint(); },
    focus: () => ta.focus(),
    get textarea() { return ta; },
    destroy,
  };
}
