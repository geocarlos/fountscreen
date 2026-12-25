// Ported from the sibling project.
// A very small DOM for tests: enough of `document`, elements, text nodes, events and simple selectors to MOUNT the app's own
// widgets and serialise what they build to an HTML string (the accessibility test scans that string). It is not a browser:
// there is no layout, no parsing of HTML strings (and no CSS.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');

class FakeText {
  constructor(text) { this.nodeType = 3; this.data = String(text); this.parentNode = null; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}

// "tag.class#id[attr=value][attr]:not(:disabled)" without combinators
function matchSimple(el, sel) {
  let rest = sel.trim();
  const tag = /^[a-z][a-z0-9-]*/i.exec(rest);
  if (tag) { if (el.tagName !== tag[0].toLowerCase()) return false; rest = rest.slice(tag[0].length); }
  while (rest) {
    let m;
    if ((m = /^\.([\w-]+)/.exec(rest))) { if (!el.classList.contains(m[1])) return false; }
    else if ((m = /^#([\w-]+)/.exec(rest))) { if (el.id !== m[1]) return false; }
    else if ((m = /^\[([\w-]+)(?:([~^$*]?=)"?([^\]"]*)"?)?\]/.exec(rest))) {
      const v = el.getAttribute(m[1]);
      if (v === null) return false;
      if (m[2] === '=' && v !== m[3]) return false;
    } else if ((m = /^:not\(([^)]*(?:\([^)]*\))?[^)]*)\)/.exec(rest))) { if (matchSimple(el, m[1])) return false; }
    else if ((m = /^:disabled/.exec(rest))) { if (!el.hasAttribute('disabled')) return false; }
    else if ((m = /^:(?:focus-visible|focus|checked)/.exec(rest))) return false;
    else return false;
    rest = rest.slice(m[0].length);
  }
  return true;
}
function matches(el, selector) {
  return selector.split(/,(?![^(]*\))/).some((part) => {
    const chain = part.trim().split(/\s+/);
    if (!matchSimple(el, chain[chain.length - 1])) return false;
    let node = el.parentNode;
    for (let i = chain.length - 2; i >= 0; i--) {
      while (node && !(node.nodeType === 1 && matchSimple(node, chain[i]))) node = node.parentNode;
      if (!node) return false;
      node = node.parentNode;
    }
    return true;
  });
}

export class FakeElement {
  constructor(tag, doc) {
    this.nodeType = 1; this.tagName = tag.toLowerCase(); this.ownerDocument = doc;
    this.attrs = new Map(); this.childNodes = []; this.parentNode = null; this.listeners = new Map();
    const self = this;
    this.classList = {
      add: (...c) => self.#setClasses([...self.#classes(), ...c]),
      remove: (...c) => self.#setClasses(self.#classes().filter((x) => !c.includes(x))),
      contains: (c) => self.#classes().includes(c),
      toggle(c, force) { const on = force === undefined ? !this.contains(c) : !!force; if (on) this.add(c); else this.remove(c); return on; },
    };
    this.dataset = new Proxy({}, {
      get: (_, k) => { const v = self.getAttribute('data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())); return v === null ? undefined : v; },
      set: (_, k, v) => { self.setAttribute('data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v); return true; },
      deleteProperty: (_, k) => { self.removeAttribute('data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())); return true; },
    });
    this.style = { setProperty() {}, removeProperty() {} };
  }
  #classes() { return (this.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  #setClasses(list) { this.setAttribute('class', [...new Set(list)].join(' ')); }
  // reflected properties
  get id() { return this.getAttribute('id') || ''; } set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; } set className(v) { this.setAttribute('class', v); }
  get type() { return this.getAttribute('type') || (this.tagName === 'button' ? 'submit' : 'text'); } set type(v) { this.setAttribute('type', v); }
  get name() { return this.getAttribute('name') || ''; } set name(v) { this.setAttribute('name', v); }
  get title() { return this.getAttribute('title') || ''; } set title(v) { this.setAttribute('title', v); }
  get href() { return this.getAttribute('href') || ''; } set href(v) { this.setAttribute('href', v); }
  get htmlFor() { return this.getAttribute('for') || ''; } set htmlFor(v) { this.setAttribute('for', v); }
  get hidden() { return this.hasAttribute('hidden'); } set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get disabled() { return this.hasAttribute('disabled'); } set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
  get checked() { return this._checked !== undefined ? this._checked : this.hasAttribute('checked'); } set checked(v) { this._checked = !!v; }
  get value() { return this._value !== undefined ? this._value : (this.getAttribute('value') || ''); } set value(v) { this._value = String(v); }
  get tabIndex() { const v = this.getAttribute('tabindex'); return v === null ? -1 : Number(v); } set tabIndex(v) { this.setAttribute('tabindex', v); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement || n === this.ownerDocument.body; }
  get open() { return this.hasAttribute('open'); } set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = []; if (v !== '' && v != null) this.append(String(v)); }
  get selectedOptions() { const o = this.querySelectorAll('option'); return o.filter((x) => x.value === this.value).slice(0, 1); }
  // attributes
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  setAttributeNS(_ns, k, v) { this.setAttribute(k, v); }
  removeAttributeNS(_ns, k) { this.removeAttribute(k); }
  getAttributeNS(_ns, k) { return this.getAttribute(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  hasAttribute(k) { return this.attrs.has(k); }
  // tree
  #adopt(n) { const node = typeof n === 'string' || typeof n === 'number' ? new FakeText(n) : n; if (node.parentNode) node.parentNode.removeChild(node); node.parentNode = this; return node; }
  #flat(c) { return c.flatMap((n) => (n && n.tagName === '#fragment' ? n.childNodes.splice(0) : [n])); }
  append(...c) { for (const n of this.#flat(c)) if (n !== null && n !== undefined) this.childNodes.push(this.#adopt(n)); }
  appendChild(n) { this.append(n); return n; }
  prepend(...c) { this.childNodes.unshift(...this.#flat(c).map((n) => this.#adopt(n))); }
  replaceChildren(...c) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = []; this.append(...c); }
  insertBefore(n, ref) { if (n && n.tagName === '#fragment') { for (const x of n.childNodes.splice(0)) this.insertBefore(x, ref); return n; } const node = this.#adopt(n); const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(node); else this.childNodes.splice(i, 0, node); return node; }
  after(n) { const p = this.parentNode; p.insertBefore(n, p.childNodes[p.childNodes.indexOf(this) + 1] || null); }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) { this.childNodes.splice(i, 1); n.parentNode = null; } return n; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  // queries
  querySelectorAll(sel) { const out = []; const walk = (el) => { for (const c of el.childNodes) if (c.nodeType === 1) { if (matches(c, sel)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  // events and focus
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
  removeEventListener(type, fn) { const l = this.listeners.get(type); if (l) this.listeners.set(type, l.filter((x) => x !== fn)); }
  dispatchEvent(ev) {
    ev.target = ev.target || this; ev.currentTarget = this;
    ev.preventDefault ||= () => { ev.defaultPrevented = true; }; ev.stopPropagation ||= () => { ev.stopped = true; };
    for (const fn of this.listeners.get(ev.type) || []) fn(ev);
    if (!ev.stopped && this.parentNode && this.parentNode.dispatchEvent) this.parentNode.dispatchEvent(ev);
    return !ev.defaultPrevented;
  }
  click() { if (!this.disabled) this.dispatchEvent({ type: 'click', button: 0 }); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  select() {}
  showModal() { this.setAttribute('open', ''); }
  show() { this.showModal(); }
  close() { this.removeAttribute('open'); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  scrollIntoView() {}
  // serialisation
  get outerHTML() {
    const attrs = [...this.attrs].map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${escAttr(v)}"`)).join('');
    if (VOID.has(this.tagName)) return `<${this.tagName}${attrs}>`;
    const inner = this.childNodes.map((n) => (n.nodeType === 1 ? n.outerHTML : esc(n.data))).join('');
    return `<${this.tagName}${attrs}>${inner}</${this.tagName}>`;
  }
  get innerHTML() { return this.childNodes.map((n) => (n.nodeType === 1 ? n.outerHTML : esc(n.data))).join(''); }
}

/**
 * Install `document`, `window` and friends as globals. Returns `{document, restore, html}`; call `restore()` when done.
 * @returns {{document: object, window: object, restore: () => void, html: (el: FakeElement) => string}}
 */
export function installFakeDom() {
  const keep = {};
  const doc = { activeElement: null, listeners: new Map() };
  doc.createElement = (tag) => new FakeElement(tag, doc);
  doc.createElementNS = (_ns, tag) => new FakeElement(tag, doc);
  doc.createDocumentFragment = () => new FakeElement('#fragment', doc);
  doc.createTextNode = (s) => new FakeText(s);
  doc.documentElement = doc.createElement('html');
  doc.body = doc.createElement('body');
  doc.documentElement.append(doc.body);
  doc.activeElement = doc.body;
  doc.querySelector = (s) => doc.documentElement.querySelector(s);
  doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
  doc.getElementById = (id) => doc.documentElement.querySelector('#' + id);
  doc.addEventListener = FakeElement.prototype.addEventListener;
  doc.removeEventListener = FakeElement.prototype.removeEventListener;
  doc.importNode = (n) => n;
  doc.visibilityState = 'visible';
  const win = { getComputedStyle: () => ({ getPropertyValue: () => '', fontSize: '16px' }), addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }), document: doc };
  const set = { document: doc, window: win, getComputedStyle: win.getComputedStyle, Element: FakeElement, Node: FakeElement, HTMLElement: FakeElement };
  for (const [k, v] of Object.entries(set)) { keep[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); }
  return {
    document: doc, window: win, html: (el) => el.outerHTML,
    restore() { for (const [k, d] of Object.entries(keep)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } },
  };
}
