/** The keyboard shortcuts list (`?`, or the top-bar button): a modal dialog with a table of keys and what they do.
 * Escape or Close ends it and focus returns to where it was. Built with DOM calls only; strings come from `en.json`. */
import { t } from '../core/i18n.js';
import { h, button } from '../core/dom.js';
import { SHORTCUT_ROWS } from './shortcuts-model.js';
import { trackDialog } from '../components/dialog.js';

let panel = null;

/** Open the list, or close it when it is open already. */
export function toggleShortcutsPanel() {
  if (panel) { panel.close(); return; }
  const opener = document.activeElement;
  const titleId = 'shortcuts-panel-title';
  const rows = SHORTCUT_ROWS.map((r) => h('tr', null,
    h('th', { text: r.keys, attrs: { scope: 'row' } }), h('td', { text: t(`shortcuts.row.${r.id}`) })));
  const table = h('table', { cls: 'shortcuts-table' },
    h('caption', { text: t('shortcuts.caption'), cls: 'sr-only' }),
    h('thead', null, h('tr', null, h('th', { text: t('shortcuts.keys'), attrs: { scope: 'col' } }), h('th', { text: t('shortcuts.action'), attrs: { scope: 'col' } }))),
    h('tbody', null, ...rows));
  const closeBtn = button(t('shortcuts.close'), () => close());
  const dialog = h('dialog', { cls: 'confirm shortcuts-panel', attrs: { 'aria-labelledby': titleId } },
    h('h2', { text: t('shortcuts.title'), attrs: { id: titleId } }), table,
    h('div', { cls: 'confirm-actions' }, closeBtn));
  function close() {
    if (!panel) return;
    panel = null;
    untrack();
    if (dialog.open) dialog.close();
    dialog.remove();
    if (opener && typeof opener.focus === 'function' && opener.isConnected) opener.focus();
  }
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Escape
  panel = { close };
  const untrack = trackDialog(close);
  document.body.append(dialog);
  dialog.showModal();
  closeBtn.focus();
}
