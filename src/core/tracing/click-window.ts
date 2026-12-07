import { warnTracing } from './warn';

/** What the click window tells its owner. */
export interface ClickWindowHooks<T> {
  /** A click or form submit began: calls made from now on belong to it. Returns the owner's record of it. */
  onOpen(event: Event): T;
  /** The click is over: its handlers, the SDK calls they made and the code that waited on those calls have run. */
  onClose(click: T): void;
  /** The click that calls made now belong to changed; undefined between clicks. */
  onActiveChange?(click: T | undefined): void;
}

export interface ClickWindowOptions {
  /** How long a click may stay active, however long its calls take. */
  maxActiveMs: number;
}

interface Entry<T> {
  value: T;
  /** SDK calls made under this click that have not settled. */
  inFlight: number;
  closed: boolean;
  capTimer: ReturnType<typeof setTimeout>;
}

/**
 * Tracks which click is running, without zone.js. The window opens when a click or submit reaches
 * the document, before any handler of the app, and closes on the next task. An SDK call made inside
 * it belongs to that click, and keeps the click alive while it is in flight: when the call settles
 * the window opens again for the code that waited on it, so a handler that awaits one SDK call
 * after another keeps every call under its click. A click closes once no call of its own is in
 * flight and the next task has come, or after {@link ClickWindowOptions.maxActiveMs}.
 *
 * Limit: the window follows SDK calls only. Code that runs after a wait the SDK did not make (a
 * timer, a fetch of the app's own, a dialog) falls outside it, and its calls belong to the session,
 * never to a later click.
 */
export class ClickWindow<T> {
  private readonly hooks: ClickWindowHooks<T>;
  private readonly options: ClickWindowOptions;
  private readonly alive = new Set<Entry<T>>();
  /** The click that calls made now belong to. */
  private accepting?: Entry<T>;

  constructor(hooks: ClickWindowHooks<T>, options: ClickWindowOptions) {
    this.hooks = hooks;
    this.options = options;
  }

  /** A click or submit reached the page. A submit raised by the click on a submit button is part of that click. */
  open(event: Event): void {
    if (this.accepting) return;
    const entry: Entry<T> = {
      value: this.hooks.onOpen(event),
      inFlight: 0,
      closed: false,
      capTimer: setTimeout(() => this.finish(entry), this.options.maxActiveMs),
    };
    this.alive.add(entry);
    this.accept(entry);
    this.scheduleCheck(entry);
  }

  /** The click a call made now belongs to, or undefined between clicks. */
  active(): T | undefined {
    return this.accepting?.value;
  }

  /**
   * Registers an SDK call made now. Returns what to call once it settles, which opens the window
   * again for the code that waited on the call; undefined when no click is running.
   */
  beginCall(): (() => void) | undefined {
    const entry = this.accepting;
    if (!entry) return undefined;
    entry.inFlight++;
    let settled = false;
    return () => {
      if (settled) return;
      settled = true;
      entry.inFlight--;
      if (entry.closed) return;
      this.accept(entry);
      this.scheduleCheck(entry);
    };
  }

  /** Closes every click still alive. */
  stop(): void {
    // Copied first: finishing an entry removes it from the set.
    const entries = Array.from(this.alive);
    for (const entry of entries) this.finish(entry);
  }

  private accept(entry: Entry<T> | undefined): void {
    if (this.accepting === entry) return;
    this.accepting = entry;
    this.hooks.onActiveChange?.(entry?.value);
  }

  /** On the next task the handlers and their promise callbacks have run: stop accepting, and close the click if nothing is in flight. */
  private scheduleCheck(entry: Entry<T>): void {
    setTimeout(() => {
      if (this.accepting === entry) this.accept(undefined);
      if (entry.inFlight === 0) this.finish(entry);
    }, 0);
  }

  private finish(entry: Entry<T>): void {
    if (entry.closed) return;
    entry.closed = true;
    clearTimeout(entry.capTimer);
    this.alive.delete(entry);
    if (this.accepting === entry) this.accept(undefined);
    this.hooks.onClose(entry.value);
  }
}

const WATCHED_EVENTS = ['click', 'submit'] as const;

/**
 * Feeds the clicks and form submits that reach `target` to the window, before any handler of the
 * app sees them. A failing hook never reaches the app's own handlers.
 *
 * @returns A function that stops watching.
 */
export function watchClicks<T>(target: EventTarget, window: ClickWindow<T>): () => void {
  const listener = (event: Event): void => {
    try {
      window.open(event);
    } catch (error) {
      warnTracing('could not record a click', error);
    }
  };

  for (const type of WATCHED_EVENTS) target.addEventListener(type, listener, { capture: true });
  return () => {
    for (const type of WATCHED_EVENTS) target.removeEventListener(type, listener, { capture: true });
  };
}

const TARGET_MAX_LENGTH = 120;
/** What an identifier written by a developer is made of. One with `@`, a space or `%` may hold a user's data and is left out. */
const PLAIN_IDENTIFIER = /^[\w:.-]+$/;

/**
 * Names the element an event came from by its tag and the identifiers the app gave it. Never
 * reads text or values, which can hold what the user typed, and skips an identifier that does not
 * look like one a developer wrote.
 */
export function describeTarget(event: Event): string {
  const element = event.target as Partial<Element> | null;
  if (!element || typeof element.tagName !== 'string') return 'unknown';
  const plain = (value: string | null | undefined): string | undefined =>
    typeof value === 'string' && PLAIN_IDENTIFIER.test(value) ? value : undefined;
  const attribute = (name: string): string | undefined => plain(element.getAttribute?.(name));
  const tag = element.tagName.toLowerCase();
  const id = plain(element.id);
  const testId = attribute('data-testid');
  const name = attribute('name');
  let description = tag;
  if (id) description += `#${id}`;
  else if (testId) description += `[data-testid=${testId}]`;
  else if (name) description += `[name=${name}]`;
  return description.slice(0, TARGET_MAX_LENGTH);
}
