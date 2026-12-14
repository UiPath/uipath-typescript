import { AppErrorKind, AppErrorReport } from './types.internal';

const MAX_REPORTS_PER_PAGE = 200;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_STACK_LENGTH = 8000;
const MAX_ARGUMENT_LENGTH = 1000;
// One set of listeners per page, however many services the app creates.
const INSTALLED = Symbol.for('uipath.codedActionApp.appErrorReporting');

type ErrorLike = { name?: unknown; message?: unknown; stack?: unknown };

const truncate = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}…` : text);

const isErrorLike = (value: unknown): value is ErrorLike =>
  value instanceof Error || (typeof value === 'object' && value !== null && 'message' in value && 'stack' in value);

const describeError = (error: ErrorLike): string =>
  error.name ? `${String(error.name)}: ${String(error.message)}` : String(error.message);

const describeValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }
  if (isErrorLike(value)) {
    return describeError(value);
  }
  try {
    return truncate(JSON.stringify(value) ?? String(value), MAX_ARGUMENT_LENGTH);
  } catch {
    return String(value);
  }
};

const stackOf = (value: unknown): string | undefined =>
  isErrorLike(value) && typeof value.stack === 'string' ? truncate(value.stack, MAX_STACK_LENGTH) : undefined;

/**
 * Reports the app's uncaught errors, unhandled promise rejections and `console.error` calls to Action Center,
 * which lists them in its diagnostic log, so a crashing app does not just go blank.
 * The app's own console output is left as it was.
 */
export function installAppErrorReporting(send: (report: AppErrorReport) => void): void {
  const page = window as unknown as Record<symbol, boolean>;
  if (page[INSTALLED]) {
    return;
  }
  page[INSTALLED] = true;

  let reported = 0;
  let isReporting = false;
  const report = (kind: AppErrorKind, message: string, extra: Partial<AppErrorReport> = {}): void => {
    // A failing report must never feed back into another one, nor flood Action Center.
    if (isReporting || reported >= MAX_REPORTS_PER_PAGE) {
      return;
    }
    isReporting = true;
    reported++;
    try {
      send({ kind, message: truncate(message, MAX_MESSAGE_LENGTH), time: new Date().toISOString(), ...extra });
    } catch {
      // Reporting is best effort.
    } finally {
      isReporting = false;
    }
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    report(AppErrorKind.UncaughtError, event.error !== undefined ? describeValue(event.error) : String(event.message), {
      stack: stackOf(event.error),
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    report(AppErrorKind.UnhandledRejection, describeValue(event.reason), { stack: stackOf(event.reason) });
  });

  const consoleError = console.error;
  console.error = (...args: unknown[]): void => {
    consoleError.apply(console, args);
    report(AppErrorKind.ConsoleError, args.map(describeValue).join(' '), { stack: stackOf(args.find(isErrorLike)) });
  };
}
