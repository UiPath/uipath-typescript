import { TRACE_LIMITS } from './constants';
import { warnTracing } from './warn';

/** What the click window tells its owner. */
export interface ClickWindowHooks<T> {
  /** A click or form submit began: calls made from now on belong to it. Returns the owner's record of it. */
  onOpen(event: Event): T;
  /**
   * The click is over: its handlers, the SDK calls they made and the code that waited on those
   * calls have run. `calls` is how many SDK calls were made under it.
   */
  onClose(click: T, calls: number): void;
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
  /** SDK calls made under this click, settled or not. */
  calls: number;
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
      calls: 0,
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
    entry.calls++;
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
    this.hooks.onClose(entry.value, entry.calls);
  }
}

const WATCHED_EVENTS = ['click', 'submit', 'change'] as const;
/** Inputs whose `change` is one choice by the user. A text field changes on every edit and is left out. */
const CHOICE_INPUT_TYPES = ['checkbox', 'radio', 'file'];

/**
 * Feeds the clicks, form submits and choices (a select, a checkbox, a radio button, a file input)
 * that reach `target` to the window, before any handler of the app sees them. A choice made with a
 * click is part of that click. A failing hook never reaches the app's own handlers.
 *
 * @returns A function that stops watching.
 */
export function watchClicks<T>(target: EventTarget, window: ClickWindow<T>): () => void {
  const listener = (event: Event): void => {
    try {
      if (event.type === 'change' && !isChoice(event.target)) return;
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

/** Whether a `change` came from a control the user picks from. Reads the control's kind, never what was picked. */
function isChoice(target: EventTarget | null): boolean {
  const element = target as Partial<HTMLInputElement> | null;
  if (!element || typeof element.tagName !== 'string') return false;
  const tag = element.tagName.toLowerCase();
  if (tag === 'select') return true;
  return tag === 'input' && typeof element.type === 'string' && CHOICE_INPUT_TYPES.includes(element.type.toLowerCase());
}

/**
 * What a user means to press. A click usually lands on something inside it, an icon or a text
 * span, which says nothing about what was pressed.
 */
const CONTROL_SELECTOR =
  'button, a, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], input, select, label';
const CONTROL_ROLES = ['button', 'link', 'tab', 'menuitem', 'option'];
/** What an identifier written by a developer is made of. One with `@`, a space or `%` may hold a user's data and is left out. */
const PLAIN_IDENTIFIER = /^[\w:.-]+$/;

/**
 * Names the control an event came from: the nearest button, link, form control or element with a
 * control role around the event's target, or the target itself when there is none. The name is the
 * tag, the role, and the first identifier the app gave it: `id`, `data-testid`, `name`, then
 * `aria-label`. Never reads text or values, which can hold what the user typed, and skips an
 * identifier that does not look like one a developer wrote, so an `aria-label` of several words
 * is left out.
 */
export function describeTarget(event: Event): string {
  const target = event.target as Partial<Element> | null;
  if (!target || typeof target.tagName !== 'string') return 'unknown';
  const element = nearestControl(target);
  const plain = (value: string | null | undefined): string | undefined =>
    typeof value === 'string' && PLAIN_IDENTIFIER.test(value) ? value : undefined;
  const attribute = (name: string): string | undefined => plain(element.getAttribute?.(name));
  const tag = (element.tagName ?? target.tagName).toLowerCase();
  const id = plain(element.id);
  const testId = attribute('data-testid');
  const name = attribute('name');
  const role = attribute('role');
  const label = attribute('aria-label');
  let description = tag;
  if (role && CONTROL_ROLES.includes(role)) description += `[role=${role}]`;
  if (id) description += `#${id}`;
  else if (testId) description += `[data-testid=${testId}]`;
  else if (name) description += `[name=${name}]`;
  else if (label) description += `[aria-label=${label}]`;
  return description.slice(0, TRACE_LIMITS.MAX_EVENT_TARGET_LENGTH);
}

/** Whether a failed control lookup was reported: it runs on every click, so the console gets it once per page. */
let controlLookupReported = false;

function nearestControl(target: Partial<Element>): Partial<Element> {
  try {
    const control = target.closest?.(CONTROL_SELECTOR);
    return control && typeof control.tagName === 'string' ? control : target;
  } catch (error) {
    if (!controlLookupReported) {
      controlLookupReported = true;
      // Only the error's class: the element's text and attributes stay out of the console.
      warnTracing('could not find the control a click came from, so the clicked element is named instead', error instanceof Error ? error.name : typeof error);
    }
    return target;
  }
}
