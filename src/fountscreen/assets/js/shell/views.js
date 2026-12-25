/** Route to view. Home and the appearance settings work; the other views are skeletons for later tasks.
 * Every view has exactly one primary action. All text is set with `textContent`. */
import { t } from '../core/i18n.js';
import { h } from '../core/dom.js';
import { renderHome } from './home.js';

const heading = (title) => h('h1', { text: title, attrs: { tabindex: '-1' } });
const back = () => h('p', null, h('a', { cls: 'btn primary', text: t('view.back'), attrs: { href: '#/home' } }));

/** A labelled select bound to one setting. */
function choice(ctx, key, values) {
  const id = `setting-${key}`;
  const select = h('select', { attrs: { id } }, ...values.map((v) => h('option', { text: t(`settings.${key}.${v}`), attrs: { value: v } })));
  select.value = ctx.store.get('settings')[key];
  select.addEventListener('change', () => { ctx.updateSettings({ [key]: select.value }); });
  return { select, row: h('div', { cls: 'field' }, h('label', { text: t(`settings.${key}.label`), attrs: { for: id } }), select) };
}

function renderSettings(main, ctx) {
  const title = t('view.settings.title');
  const h1 = heading(title);
  const fields = { theme: choice(ctx, 'theme', ['auto', 'light', 'dark']), reduced_motion: choice(ctx, 'reduced_motion', ['auto', 'on', 'off']) };
  main.append(h('div', { cls: 'view' }, h1, fields.theme.row, fields.reduced_motion.row, back()));
  // A refused or clamped change comes back through the store.
  const off = ctx.store.subscribe('settings', (s) => { for (const [key, f] of Object.entries(fields)) f.select.value = s[key]; });
  return { title, layout: 'single', heading: h1, dispose: off };
}

function renderLesson(route, ctx) {
  const title = t('view.lesson.title', { id: route.id });
  const h1 = heading(title);
  const built = !!ctx.store.get('contentHash');
  ctx.lessonPane.append(h1, h('p', { cls: built ? 'muted' : 'notice', text: t(built ? 'view.comingLater' : 'view.courseNotBuilt') }), back());
  ctx.main.append(h('p', { cls: 'muted', text: t('view.lesson.body') }));
  return { title, layout: 'split', heading: h1, dispose() {} };
}

/**
 * Render a route into the two panes.
 * @param {import('./router.js').Route} route
 * @param {{lessonPane: HTMLElement, main: HTMLElement, store: object, updateSettings: Function}} ctx
 * @returns {{title: string, layout: 'single'|'split', heading: HTMLElement, dispose: () => void}} what was shown;
 *   call `dispose` before rendering the next route
 */
export function renderView(route, ctx) {
  ctx.lessonPane.replaceChildren();
  ctx.main.replaceChildren();
  if (route.name === 'home') return renderHome(ctx.main, ctx);
  if (route.name === 'lesson') return renderLesson(route, ctx);
  if (route.name === 'settings') return renderSettings(ctx.main, ctx);
  const title = route.name === 'project' ? t('view.project.title', { name: route.project }) : t(`view.${route.name}.title`);
  const h1 = heading(title);
  ctx.main.append(h('div', { cls: 'view' }, h1, h('p', { text: t(`view.${route.name}.body`) }),
    h('p', { cls: 'muted', text: t('view.comingLater') }), back()));
  return { title, layout: 'single', heading: h1, dispose() {} };
}
