/** A modal dialog on the native `<dialog>` element: the page behind is inert, focus stays inside, Escape cancels.
 * Focus starts on the first input, else on the button marked `initial`, and returns to the control that opened it.
 * All text is set with `textContent`. `shell/confirm.js` (the yes/no question) is built on this. */
import { h, button } from '../core/dom.js';

let counter = 0;
const openOnes = new Set(); // the cancel function of every dialog on screen

/**
 * Register a modal that `cancelDialogs` must be able to close.
 * @param {() => void} cancel closes it, as Escape would
 * @returns {() => void} call when it has closed
 */
export function trackDialog(cancel) {
  openOnes.add(cancel);
  return () => openOnes.delete(cancel);
}

/** Close every open dialog as cancelled (the page under them is about to change). */
export function cancelDialogs() {
  for (const cancel of [...openOnes]) cancel();
}

/**
 * @typedef {object} DialogButton
 * @property {string} label
 * @property {string} value what the promise resolves with when this button is pressed
 * @property {string} [cls='btn']
 * @property {boolean} [initial] receives focus first (use the safe choice)
 * @property {boolean} [submit] pressing Enter inside the text field presses this button
 */

/**
 * @param {{title:string, body?:string, input?:{label:string, value?:string, maxLength?:number}, buttons:DialogButton[],
 *   cancelValue?:string, cls?:string}} opts `cancelValue` is the result of Escape and of `cancelDialogs`; without it
 *   that result is `null`, never a button's value
 * @returns {Promise<{value:string|null, text:string}>} `text` is the field's content ('' without a field)
 */
export function openDialog({ title, body, input, buttons, cancelValue, cls = 'confirm' }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    counter += 1;
    const titleId = `dialog-title-${counter}`;
    const bodyId = `dialog-body-${counter}`;
    let finished = false;
    let field = null;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      untrack();
      const text = field ? field.value : '';
      if (dialog.open) dialog.close();
      dialog.remove();
      if (opener && typeof opener.focus === 'function' && opener.isConnected) opener.focus();
      resolve({ value, text });
    };
    const made = buttons.map((b) => ({ spec: b, el: button(b.label, () => finish(b.value), b.cls || 'btn') }));
    const parts = [h('h2', { text: title, attrs: { id: titleId } })];
    if (body) parts.push(h('p', { text: body, attrs: { id: bodyId } }));
    if (input) {
      const inputId = `dialog-input-${counter}`;
      field = h('input', { attrs: { id: inputId, type: 'text', value: input.value || '', maxlength: String(input.maxLength || 80), autocomplete: 'off' } });
      parts.push(h('div', { cls: 'field' }, h('label', { text: input.label, attrs: { for: inputId } }), field));
      const submit = made.find((m) => m.spec.submit);
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && submit) { e.preventDefault(); submit.el.click(); }
      });
    }
    parts.push(h('div', { cls: 'confirm-actions' }, ...made.map((m) => m.el)));
    const attrs = { role: input ? 'dialog' : 'alertdialog', 'aria-labelledby': titleId };
    if (body) attrs['aria-describedby'] = bodyId;
    const dialog = h('dialog', { cls, attrs }, ...parts);
    const escape = cancelValue !== undefined ? cancelValue : null;
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(escape); }); // Escape
    const untrack = trackDialog(() => finish(escape));
    document.body.append(dialog);
    dialog.showModal();
    if (field) { field.focus(); field.select(); }
    else (made.find((m) => m.spec.initial) || made[0]).el.focus();
  });
}
