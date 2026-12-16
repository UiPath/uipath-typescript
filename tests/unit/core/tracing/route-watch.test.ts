import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { watchRoutes } from '@/core/tracing/route-watch';
import { SESSION_TRACER_TEST_CONSTANTS as C } from '@tests/utils/constants/tracing';

/** A window to watch: an event target with the two history methods a router calls. */
function fakeWindow(): { target: Window; pushState: ReturnType<typeof vi.fn>; replaceState: ReturnType<typeof vi.fn> } {
  const pushState = vi.fn();
  const replaceState = vi.fn();
  // @ts-expect-error -- the watcher only uses events and the two history methods, not the rest of Window
  const target: Window = Object.assign(new EventTarget(), { history: { pushState, replaceState } });
  return { target, pushState, replaceState };
}

describe('watchRoutes', () => {
  let page: ReturnType<typeof fakeWindow>;
  let onNavigate: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    page = fakeWindow();
    onNavigate = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['pushState', 'replaceState'] as const)('tells the owner after the app calls history.%s, which still runs', (method) => {
    watchRoutes(page.target, onNavigate);

    page.target.history[method]({ order: 1 }, '', C.OTHER_PAGE_PATH);

    expect(page[method]).toHaveBeenCalledWith({ order: 1 }, '', C.OTHER_PAGE_PATH);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it.each(['popstate', 'hashchange'])('tells the owner on %s', (type) => {
    watchRoutes(page.target, onNavigate);

    page.target.dispatchEvent(new Event(type));

    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('keeps a failing owner away from the app and its router', () => {
    onNavigate.mockImplementation(() => {
      throw new Error('owner failed');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    watchRoutes(page.target, onNavigate);

    expect(() => page.target.history.pushState(null, '', C.OTHER_PAGE_PATH)).not.toThrow();
    expect(page.pushState).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not record a page change'), expect.any(Error));
  });

  it('puts the history methods back and stops telling the owner when asked', () => {
    const { pushState, replaceState } = page.target.history;
    const stop = watchRoutes(page.target, onNavigate);

    stop();
    page.target.history.pushState(null, '', C.OTHER_PAGE_PATH);
    page.target.dispatchEvent(new Event('popstate'));

    expect(page.target.history.pushState).toBe(pushState);
    expect(page.target.history.replaceState).toBe(replaceState);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('leaves a method another library wrapped later in place, and goes quiet', () => {
    const stop = watchRoutes(page.target, onNavigate);
    const ours = page.target.history.pushState;
    const theirs = vi.fn((...args: Parameters<History['pushState']>) => ours.apply(page.target.history, args));
    page.target.history.pushState = theirs;

    stop();
    page.target.history.pushState(null, '', C.OTHER_PAGE_PATH);

    expect(page.target.history.pushState).toBe(theirs);
    expect(page.pushState).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('watches a window that has no history', () => {
    // @ts-expect-error -- a bare event target stands in for a window without history
    const bare: Window = new EventTarget();

    watchRoutes(bare, onNavigate);
    bare.dispatchEvent(new Event('popstate'));

    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
