/**
 * Reports a tracing failure on the console. Tracing never throws into the app, but a failure
 * still has to be visible while the app is being built and debugged.
 */
export function warnTracing(what: string, error: unknown): void {
  console.warn(`[UiPath SDK] Session tracing: ${what} (the app is unaffected):`, error);
}
