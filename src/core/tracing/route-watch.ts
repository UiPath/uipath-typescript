import { warnTracing } from './warn';

const HISTORY_METHODS = ['pushState', 'replaceState'] as const;
const NAVIGATION_EVENTS = ['popstate', 'hashchange'] as const;

/**
 * Tells `onNavigate` whenever the page's address may have changed without a page load: the app or
 * its router called `history.pushState` or `history.replaceState`, the user went back or forward,
 * or the hash changed. The caller decides whether the page really changed. A failing `onNavigate`
 * never reaches the app or its router.
 *
 * @returns A function that stops watching and puts the history methods back.
 */
export function watchRoutes(target: Window, onNavigate: () => void): () => void {
  let watching = true;
  const notify = (): void => {
    if (!watching) return;
    try {
      onNavigate();
    } catch (error) {
      warnTracing('could not record a page change', error);
    }
  };

  const history = target.history;
  const restore: Array<() => void> = [];
  for (const method of HISTORY_METHODS) {
    const original = history?.[method];
    if (typeof original !== 'function') continue;
    const patched = function (this: History, ...args: Parameters<History['pushState']>): void {
      original.apply(this, args);
      notify();
    };
    history[method] = patched;
    // Another library may have wrapped the method since; taking it back would cut that library out.
    restore.push(() => {
      if (history[method] === patched) history[method] = original;
    });
  }

  for (const type of NAVIGATION_EVENTS) target.addEventListener(type, notify);
  return () => {
    watching = false;
    for (const type of NAVIGATION_EVENTS) target.removeEventListener(type, notify);
    for (const undo of restore) undo();
  };
}
