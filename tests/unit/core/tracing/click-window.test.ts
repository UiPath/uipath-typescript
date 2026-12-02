import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { describeTarget, watchClicks, type ClickWindowHooks } from '@/core/tracing/click-window';
import { SESSION_TRACER_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

function hooks(): ClickWindowHooks & { onOpen: ReturnType<typeof vi.fn>; onClose: ReturnType<typeof vi.fn> } {
  return { onOpen: vi.fn(), onClose: vi.fn() };
}

function eventFrom(target: unknown, type = 'click'): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('watchClicks', () => {
  let page: EventTarget;

  beforeEach(() => {
    vi.useFakeTimers();
    page = new EventTarget();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens the window when a click reaches the page', () => {
    const watcher = hooks();
    watchClicks(page, watcher);

    page.dispatchEvent(new Event('click'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(1);
    expect(watcher.onClose).not.toHaveBeenCalled();
  });

  it('keeps the window open for promise callbacks that needed no wait', async () => {
    const watcher = hooks();
    watchClicks(page, watcher);

    page.dispatchEvent(new Event('click'));
    await Promise.resolve();

    expect(watcher.onClose).not.toHaveBeenCalled();
  });

  it('closes the window on the next task', () => {
    const watcher = hooks();
    watchClicks(page, watcher);

    page.dispatchEvent(new Event('click'));
    vi.advanceTimersByTime(0);

    expect(watcher.onClose).toHaveBeenCalledTimes(1);
  });

  it('treats a submit raised inside a click as part of that click', () => {
    const watcher = hooks();
    watchClicks(page, watcher);

    page.dispatchEvent(new Event('click'));
    page.dispatchEvent(new Event('submit'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(1);
  });

  it('opens a new window for the next click', () => {
    const watcher = hooks();
    watchClicks(page, watcher);

    page.dispatchEvent(new Event('click'));
    vi.advanceTimersByTime(0);
    page.dispatchEvent(new Event('submit'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(2);
  });

  it('keeps a failing hook away from the page', () => {
    const watcher = hooks();
    watcher.onOpen.mockImplementation(() => {
      throw new Error('hook failed');
    });
    watcher.onClose.mockImplementation(() => {
      throw new Error('hook failed');
    });
    watchClicks(page, watcher);

    expect(() => {
      page.dispatchEvent(new Event('click'));
      vi.advanceTimersByTime(0);
    }).not.toThrow();
  });

  it('stops watching when asked', () => {
    const watcher = hooks();
    const stop = watchClicks(page, watcher);

    stop();
    page.dispatchEvent(new Event('click'));

    expect(watcher.onOpen).not.toHaveBeenCalled();
  });
});

const element = (attributes: Record<string, string>, id = '') => ({
  tagName: 'BUTTON',
  id,
  getAttribute: (name: string) => attributes[name] ?? null,
});

describe('describeTarget', () => {
  it('names the element by its tag and id', () => {
    const event = eventFrom(element({}, SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID));

    expect(describeTarget(event)).toBe(`button#${SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID}`);
  });

  it('falls back to the test id, then the name', () => {
    expect(describeTarget(eventFrom(element({ 'data-testid': 'save', name: 'ignored' })))).toBe('button[data-testid=save]');
    expect(describeTarget(eventFrom(element({ name: 'email' })))).toBe('button[name=email]');
  });

  it('uses the tag alone when the element has no identifier', () => {
    expect(describeTarget(eventFrom(element({})))).toBe('button');
  });

  it('returns unknown for a target that is not an element', () => {
    expect(describeTarget(eventFrom(null))).toBe('unknown');
  });
});
