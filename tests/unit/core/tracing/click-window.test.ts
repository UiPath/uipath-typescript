import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ClickWindow, describeTarget, watchClicks, type ClickWindowHooks } from '@/core/tracing/click-window';
import { TRACE_LIMITS } from '@/core/tracing/constants';
import { SESSION_TRACER_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

/** The owner's record of a click: a number, so tests can tell clicks apart. */
type Click = number;

interface Watcher extends ClickWindowHooks<Click> {
  onOpen: ReturnType<typeof vi.fn<(event: Event) => Click>>;
  onClose: ReturnType<typeof vi.fn<(click: Click, calls: number) => void>>;
  onActiveChange: ReturnType<typeof vi.fn<(click: Click | undefined) => void>>;
}

function hooks(): Watcher {
  let next = 1;
  return {
    onOpen: vi.fn(() => next++),
    onClose: vi.fn(),
    onActiveChange: vi.fn(),
  };
}

function eventFrom(target: unknown, type = 'click'): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

describe('ClickWindow', () => {
  let watcher: Watcher;
  let window: ClickWindow<Click>;
  /** The next task: handlers and their promise callbacks have run. */
  const nextTask = () => vi.advanceTimersByTime(0);

  beforeEach(() => {
    vi.useFakeTimers();
    watcher = hooks();
    window = new ClickWindow(watcher, { maxActiveMs: TRACE_LIMITS.CLICK_MAX_ACTIVE_MS });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('a click without SDK calls', () => {
    it('opens on the click and reports it active', () => {
      window.open(new Event('click'));

      expect(watcher.onOpen).toHaveBeenCalledTimes(1);
      expect(window.active()).toBe(1);
      expect(watcher.onActiveChange).toHaveBeenLastCalledWith(1);
    });

    it('stays open for promise callbacks that needed no wait', async () => {
      window.open(new Event('click'));
      await Promise.resolve();

      expect(window.active()).toBe(1);
      expect(watcher.onClose).not.toHaveBeenCalled();
    });

    it('closes on the next task', () => {
      window.open(new Event('click'));
      nextTask();

      expect(window.active()).toBeUndefined();
      expect(watcher.onClose).toHaveBeenCalledWith(1, 0);
      expect(watcher.onActiveChange).toHaveBeenLastCalledWith(undefined);
    });

    it('treats a submit raised inside a click as part of that click', () => {
      window.open(new Event('click'));
      window.open(new Event('submit'));

      expect(watcher.onOpen).toHaveBeenCalledTimes(1);
    });

    it('opens a new click once the previous one closed', () => {
      window.open(new Event('click'));
      nextTask();
      window.open(new Event('submit'));

      expect(watcher.onOpen).toHaveBeenCalledTimes(2);
      expect(window.active()).toBe(2);
    });
  });

  describe('a click with SDK calls', () => {
    it('stays alive while a call made inside it is in flight, and stops accepting meanwhile', () => {
      window.open(new Event('click'));
      const settle = window.beginCall();
      nextTask();

      expect(settle).toBeDefined();
      expect(watcher.onClose).not.toHaveBeenCalled();
      expect(window.active()).toBeUndefined();
    });

    it('opens again for the code that waited on the call, so a chained call joins the click', () => {
      window.open(new Event('click'));
      const first = window.beginCall();
      nextTask();

      first!();
      const second = window.beginCall();

      expect(window.active()).toBe(1);
      expect(second).toBeDefined();
      expect(watcher.onClose).not.toHaveBeenCalled();
    });

    it('closes once the last call settled and the next task came', () => {
      window.open(new Event('click'));
      const first = window.beginCall();
      nextTask();
      first!();
      const second = window.beginCall();
      nextTask();
      second!();
      nextTask();

      expect(watcher.onClose).toHaveBeenCalledTimes(1);
      expect(watcher.onClose).toHaveBeenCalledWith(1, expect.any(Number));
    });

    it('waits for every call of a parallel batch before it closes', () => {
      window.open(new Event('click'));
      const first = window.beginCall();
      const second = window.beginCall();
      nextTask();

      first!();
      nextTask();
      expect(watcher.onClose).not.toHaveBeenCalled();

      second!();
      const afterBoth = window.beginCall();
      nextTask();
      expect(afterBoth).toBeDefined();
      expect(watcher.onClose).not.toHaveBeenCalled();

      afterBoth!();
      nextTask();
      expect(watcher.onClose).toHaveBeenCalledTimes(1);
    });

    it('does not accept a call made after a wait the SDK did not make', () => {
      window.open(new Event('click'));
      const first = window.beginCall();
      nextTask();
      first!();
      // A timer or the app's own fetch: the code runs a task later.
      nextTask();

      expect(window.beginCall()).toBeUndefined();
      expect(window.active()).toBeUndefined();
      expect(watcher.onClose).toHaveBeenCalledWith(1, expect.any(Number));
    });

    it('returns no settle function between clicks', () => {
      expect(window.beginCall()).toBeUndefined();
    });

    it('counts a call settled once, however often it is settled', () => {
      window.open(new Event('click'));
      const first = window.beginCall();
      const second = window.beginCall();
      nextTask();
      first!();
      first!();
      nextTask();

      expect(watcher.onClose).not.toHaveBeenCalled();
      second!();
      nextTask();
      expect(watcher.onClose).toHaveBeenCalledTimes(1);
    });

    it('closes a click after the cap, and a call that settles later does not reopen it', () => {
      window.open(new Event('click'));
      const slow = window.beginCall();
      nextTask();

      vi.advanceTimersByTime(TRACE_LIMITS.CLICK_MAX_ACTIVE_MS);
      expect(watcher.onClose).toHaveBeenCalledWith(1, expect.any(Number));

      slow!();
      expect(window.active()).toBeUndefined();
      expect(window.beginCall()).toBeUndefined();
    });

    it('keeps two clicks apart when the first is still waiting on a call', () => {
      window.open(new Event('click'));
      const firstCall = window.beginCall();
      nextTask();

      window.open(new Event('click'));
      expect(window.active()).toBe(2);
      nextTask();
      expect(watcher.onClose).toHaveBeenCalledWith(2, expect.any(Number));

      firstCall!();
      expect(window.active()).toBe(1);
      nextTask();
      expect(watcher.onClose).toHaveBeenCalledWith(1, expect.any(Number));
    });
  });

  it('closes every click still alive when stopped', () => {
    window.open(new Event('click'));
    window.beginCall();
    nextTask();

    window.stop();

    expect(watcher.onClose).toHaveBeenCalledWith(1, expect.any(Number));
    expect(window.active()).toBeUndefined();
  });
});

describe('watchClicks', () => {
  let page: EventTarget;
  let watcher: Watcher;
  let window: ClickWindow<Click>;

  beforeEach(() => {
    vi.useFakeTimers();
    page = new EventTarget();
    watcher = hooks();
    window = new ClickWindow(watcher, { maxActiveMs: TRACE_LIMITS.CLICK_MAX_ACTIVE_MS });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens the window when a click or a submit reaches the page', () => {
    watchClicks(page, window);

    page.dispatchEvent(new Event('click'));
    vi.advanceTimersByTime(0);
    page.dispatchEvent(new Event('submit'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a select', { tagName: 'SELECT' }],
    ['a checkbox', { tagName: 'INPUT', type: 'checkbox' }],
    ['a radio button', { tagName: 'INPUT', type: 'radio' }],
    ['a file input', { tagName: 'INPUT', type: 'file' }],
  ])('opens the window when %s changes', (_label, control) => {
    watchClicks(page, window);

    page.dispatchEvent(eventFrom(control, 'change'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a text field', { tagName: 'INPUT', type: 'text' }],
    ['a text area', { tagName: 'TEXTAREA' }],
    ['something that is not an element', null],
  ])('ignores a change of %s', (_label, control) => {
    watchClicks(page, window);

    page.dispatchEvent(eventFrom(control, 'change'));

    expect(watcher.onOpen).not.toHaveBeenCalled();
  });

  it('treats the change raised by a click on a checkbox as part of that click', () => {
    watchClicks(page, window);
    const checkbox = { tagName: 'INPUT', type: 'checkbox' };

    page.dispatchEvent(eventFrom(checkbox));
    page.dispatchEvent(eventFrom(checkbox, 'change'));

    expect(watcher.onOpen).toHaveBeenCalledTimes(1);
  });

  it('keeps a failing hook away from the page', () => {
    watcher.onOpen.mockImplementation(() => {
      throw new Error('hook failed');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    watchClicks(page, window);

    expect(() => page.dispatchEvent(new Event('click'))).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not record a click'), expect.any(Error));
  });

  it('stops watching when asked', () => {
    const stop = watchClicks(page, window);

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

describe('ClickWindow call count', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells the owner how many SDK calls were made under the click', () => {
    const onClose = vi.fn();
    const window = new ClickWindow<number>({ onOpen: () => 1, onClose }, { maxActiveMs: 1000 });

    window.open(new Event('click'));
    const first = window.beginCall();
    const second = window.beginCall();
    first?.();
    second?.();
    vi.advanceTimersByTime(0);

    expect(onClose).toHaveBeenCalledWith(1, 2);
  });
});

/** An element inside `control`, the way an icon sits inside a button. */
const inside = (control: unknown, tagName = 'SVG') => ({
  tagName,
  id: '',
  getAttribute: () => null,
  closest: () => control,
});

describe('describeTarget', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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

  it('names the clicked element, and says once by error class only, when the control lookup fails', async () => {
    vi.resetModules();
    const fresh = await import('@/core/tracing/click-window');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failing = {
      tagName: 'SVG',
      id: SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID,
      getAttribute: () => null,
      closest: () => {
        throw new SyntaxError('selector quoted here');
      },
    };

    expect(fresh.describeTarget(eventFrom(failing))).toBe(`svg#${SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID}`);
    fresh.describeTarget(eventFrom(failing));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not find the control'), 'SyntaxError');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('selector quoted here');
  });

  it('names the button or link around the element that was clicked', () => {
    const button = element({}, SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID);

    expect(describeTarget(eventFrom(inside(button)))).toBe(`button#${SESSION_TRACER_TEST_CONSTANTS.BUTTON_ID}`);
  });

  it('names the clicked element itself when no control is around it', () => {
    expect(describeTarget(eventFrom(inside(null, 'DIV')))).toBe('div');
  });

  it('adds the control role', () => {
    const tab = { tagName: 'DIV', id: 'orders', getAttribute: (name: string) => (name === 'role' ? 'tab' : null) };

    expect(describeTarget(eventFrom(inside(tab, 'SPAN')))).toBe('div[role=tab]#orders');
  });

  it('leaves out a role that is not a control role', () => {
    expect(describeTarget(eventFrom(element({ role: 'presentation' })))).toBe('button');
  });

  it('falls back to a one-word aria-label when the control has no other identifier', () => {
    expect(describeTarget(eventFrom(element({ 'aria-label': 'Next' })))).toBe('button[aria-label=Next]');
    expect(describeTarget(eventFrom(element({ 'aria-label': 'Next', name: 'pager' })))).toBe('button[name=pager]');
  });

  it.each(['Delete Jane Doe', 'jane@example.com', '50%'])('leaves out an aria-label that may hold user data: %s', (label) => {
    expect(describeTarget(eventFrom(element({ 'aria-label': label })))).toBe('button');
  });

  it('names the clicked element when looking for the control fails', () => {
    const broken = { ...element({}, 'row'), tagName: 'TR', closest: () => { throw new Error('detached'); } };

    expect(describeTarget(eventFrom(broken))).toBe('tr#row');
  });

  it('returns unknown for a target that is not an element', () => {
    expect(describeTarget(eventFrom(null))).toBe('unknown');
  });
});
