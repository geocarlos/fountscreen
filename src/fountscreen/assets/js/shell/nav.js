/** Top bar: links to the routes and the keyboard shortcuts button. Built with DOM calls only. */
import { t } from '../core/i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Items in display order. `route` items are links. Projects are opened from My Scripts, so they have no item. */
const ITEMS = [
  { id: 'home', route: 'home', label: 'nav.home' },
  { id: 'sandbox', route: 'sandbox', label: 'nav.sandbox' },
  { id: 'library', route: 'library', label: 'nav.library' },
  { id: 'prompts', route: 'prompts', label: 'nav.prompts' },
  { id: 'cheatsheet', route: 'cheatsheet', label: 'nav.cheatsheet' },
  { id: 'shortcuts', label: 'nav.shortcuts' },
  { id: 'settings', route: 'settings', label: 'nav.settings', end: true },
];
/** Routes that belong to another item's page. */
const PARENT = { lesson: 'home', project: 'library' };

function icon(id) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', '#i-' + id);
  svg.appendChild(use);
  return svg;
}

/**
 * Build the top bar inside `root` (the `<nav>` element).
 * @param {HTMLElement} root
 * @param {{onShortcuts: () => void}} handlers
 * @returns {{setActive(routeName: string): void}} `setActive` marks the current page with `aria-current`
 */
export function createNav(root, { onShortcuts }) {
  const links = new Map();
  for (const item of ITEMS) {
    if (item.end) {
      const spacer = document.createElement('span');
      spacer.className = 'spacer';
      root.appendChild(spacer);
    }
    const el = document.createElement(item.route ? 'a' : 'button');
    el.className = 'nav-item';
    if (item.route) el.setAttribute('href', '#/' + item.route);
    else {
      el.setAttribute('type', 'button');
      el.addEventListener('click', onShortcuts);
    }
    const label = document.createElement('span');
    label.className = 'nav-label';
    label.textContent = t(item.label);
    el.setAttribute('title', t(item.label));
    el.append(icon(item.id), label);
    root.appendChild(el);
    if (item.route) links.set(item.route, el);
  }
  return {
    setActive(routeName) {
      const key = PARENT[routeName] || routeName;
      for (const [name, el] of links) {
        if (name === key) el.setAttribute('aria-current', 'page');
        else el.removeAttribute('aria-current');
      }
    },
  };
}
