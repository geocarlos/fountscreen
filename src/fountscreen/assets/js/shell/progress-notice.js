/** The notice bar under the top bar: preview and mock banners, the progress recovery notice (dismissable) and the
 * read-only warnings. These are facts the learner must not miss, so none of them is a transient toast. */
import { t } from '../core/i18n.js';
import { h, button } from '../core/dom.js';

/**
 * @param {HTMLElement} host
 * @param {{store: {get:Function, subscribe:Function}, onDismiss: () => void}} deps
 * @returns {() => void} unsubscribe
 */
export function mountProgressNotice(host, { store, onDismiss }) {
  let shown = '';
  function render() {
    const p = store.get('progress') || {};
    const flags = [store.get('preview'), store.get('version') === 'mock', !!p.read_only, store.get('settingsReadOnly')];
    const key = JSON.stringify([p.notice || '', ...flags]);
    if (key === shown) return; // keep focus on a button that is still there
    shown = key;
    const [preview, mock, readOnly, settingsReadOnly] = flags;
    const line = (text) => h('div', { cls: 'notice', attrs: { role: 'status' } }, h('p', { text }));
    const items = [];
    if (preview) items.push(line(t('notice.preview')));
    if (mock) items.push(line(t('notice.mock')));
    if (p.notice) {
      items.push(h('div', { cls: 'notice', attrs: { role: 'alert' } }, h('p', { text: String(p.notice) }),
        button(t('notice.dismiss'), onDismiss)));
    }
    // The app's own notice already says so until it is dismissed.
    if (readOnly && !p.notice) items.push(line(t('notice.progressReadOnly')));
    if (settingsReadOnly) items.push(line(t('notice.settingsReadOnly')));
    host.replaceChildren(...items);
    host.hidden = items.length === 0;
  }
  render();
  return store.subscribe('progress', render);
}
