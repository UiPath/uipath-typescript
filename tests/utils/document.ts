/**
 * A `document` with no meta tags, installed when this module is imported.
 *
 * Node has no `document`. A suite that mocks `isBrowser` as true needs one,
 * because the SDK reads meta tags from it in a browser.
 */
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { querySelector: () => null },
});
