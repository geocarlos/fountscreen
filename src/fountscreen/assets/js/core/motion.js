/** Reduced motion. The `reduced_motion` setting is `auto` (follow the system's `prefers-reduced-motion`), `on` (always reduce)
 * or `off` (never reduce). The shell mirrors the setting on `<html data-motion>`; CSS switches animations and transitions off
 * from it, and script that scrolls or animates asks here. Importing this module is safe in Node. */

/**
 * Resolve the setting against the system preference.
 * @param {string} setting `auto`, `on` or `off` (anything else counts as `auto`)
 * @param {boolean} systemPrefersReduced
 * @returns {boolean} true when motion must be reduced
 */
export function resolveReducedMotion(setting, systemPrefersReduced) {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return !!systemPrefersReduced;
}

/**
 * Whether the page should avoid animation now.
 * @returns {boolean}
 */
export function motionReduced() {
  if (typeof document === 'undefined') return false;
  const system = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return resolveReducedMotion(document.documentElement.dataset.motion, system);
}

/** @returns {'auto'|'smooth'} the `behavior` for `scrollTo`: never animated when motion is reduced */
export function scrollBehavior() {
  return motionReduced() ? 'auto' : 'smooth';
}
