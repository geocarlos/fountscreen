/** Tiny element builder. Text is always set with `textContent`; there is no HTML path. */

/**
 * @param {string} tag
 * @param {{cls?:string, text?:string, attrs?:Record<string,string>}|null} [opts]
 * @param {...(Node|string|null|undefined)} children strings become text nodes
 * @returns {HTMLElement}
 */
export function h(tag, opts, ...children) {
  const node = document.createElement(tag);
  const o = opts || {};
  if (o.cls) node.className = o.cls;
  if (o.text !== undefined) node.textContent = o.text;
  for (const [k, v] of Object.entries(o.attrs || {})) node.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== undefined) node.append(c);
  return node;
}

/**
 * A button with a text label.
 * @param {string} text
 * @param {() => void} onClick
 * @param {string} [cls='btn']
 * @returns {HTMLButtonElement}
 */
export function button(text, onClick, cls = 'btn') {
  const b = /** @type {HTMLButtonElement} */ (h('button', { cls, text, attrs: { type: 'button' } }));
  b.addEventListener('click', onClick);
  return b;
}
