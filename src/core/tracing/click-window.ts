/** What the click window tells its owner. */
export interface ClickWindowHooks {
  /** A click or form submit began: calls made from now on belong to it. */
  onOpen(event: Event): void;
  /** The handlers of that event, and the promise callbacks they queued, have run. */
  onClose(): void;
}

const WATCHED_EVENTS = ['click', 'submit'] as const;

/**
 * Tracks which click is running. The window opens when a click or submit reaches the document,
 * before any handler of the app, and closes on the next task. A call made inside it is made by
 * that click's handlers or by promise callbacks that needed no wait; a call made after a timer or
 * a network wait falls outside it and belongs to the session, never to a later click.
 *
 * @returns A function that stops watching.
 */
export function watchClicks(target: EventTarget, hooks: ClickWindowHooks): () => void {
  let open = false;

  const listener = (event: Event): void => {
    // A submit raised by the click on a submit button is part of that click.
    if (open) return;
    open = true;
    try {
      hooks.onOpen(event);
    } catch {
      // A failing hook must not reach the app's own handlers.
    }
    setTimeout(() => {
      open = false;
      try {
        hooks.onClose();
      } catch {
        // Same as above.
      }
    }, 0);
  };

  for (const type of WATCHED_EVENTS) target.addEventListener(type, listener, { capture: true });
  return () => {
    for (const type of WATCHED_EVENTS) target.removeEventListener(type, listener, { capture: true });
  };
}

const TARGET_MAX_LENGTH = 120;

/**
 * Names the element an event came from by its tag and the identifiers the app gave it. Never
 * reads text or values, which can hold what the user typed.
 */
export function describeTarget(event: Event): string {
  const element = event.target as Partial<Element> | null;
  if (!element || typeof element.tagName !== 'string') return 'unknown';
  const attribute = (name: string): string | null | undefined => element.getAttribute?.(name);
  const tag = element.tagName.toLowerCase();
  const testId = attribute('data-testid');
  const name = attribute('name');
  let description = tag;
  if (element.id) description += `#${element.id}`;
  else if (testId) description += `[data-testid=${testId}]`;
  else if (name) description += `[name=${name}]`;
  return description.slice(0, TARGET_MAX_LENGTH);
}
