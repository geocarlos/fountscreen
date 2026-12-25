/** The home screen, still a skeleton: the course map and progress arrive with their own task. */
import { t } from '../core/i18n.js';
import { h } from '../core/dom.js';

/**
 * @param {HTMLElement} main
 * @param {{store: {get: Function}}} ctx
 * @returns {{title:string, layout:'single', heading:HTMLElement, dispose:()=>void}}
 */
export function renderHome(main, ctx) {
  const title = t('view.home.title');
  const heading = h('h1', { text: title, attrs: { tabindex: '-1' } });
  // A null hash means there is no compiled course to read (content not built).
  const state = ctx.store.get('contentHash')
    ? h('p', { text: t('view.home.body') })
    : h('p', { cls: 'notice', text: t('view.courseNotBuilt') });
  main.append(h('div', { cls: 'view' }, heading, state,
    h('p', null, h('a', { cls: 'btn primary', text: t('view.home.action'), attrs: { href: '#/sandbox' } }))));
  return { title, layout: 'single', heading, dispose() {} };
}
