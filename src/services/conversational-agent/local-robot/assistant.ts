/**
 * Checks whether UiPath Assistant is running, without Robot.js. Robot.js opens Assistant's consent prompt on its
 * first call when this site isn't approved yet, so this sends the same first request Robot.js sends and only reads
 * the answer.
 */

// These match Robot.js 1.3.3 (Constants.DEFAULT_PORT, GET_PORT and UIPATH_TOKEN).
export const DEFAULT_ASSISTANT_PORT = 2323;
export const ASSISTANT_TOKEN_KEY = 'uipathToken';
export const ASSISTANT_CHECK_TIMEOUT_MS = 3_000;

/**
 * - `NotRunning`: nothing answers on the port (Assistant closed or not installed), or the request was blocked.
 * - `NotApproved`: Assistant answers 401: it runs, but this site isn't approved yet. The first Robot.js call shows
 *   the consent prompt.
 * - `Approved`: Assistant answers and this site's token is valid, so Robot.js runs without prompting.
 */
export enum AssistantStatus {
  NotRunning = 'not-running',
  NotApproved = 'not-approved',
  Approved = 'approved'
}

/** The Assistant answer plus what the caller may want to log. */
export interface AssistantCheckResult {
  status: AssistantStatus;
  details: Record<string, unknown>;
}

export async function checkAssistant(port: number = DEFAULT_ASSISTANT_PORT): Promise<AssistantCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASSISTANT_CHECK_TIMEOUT_MS);
  const startedAt = Date.now();
  const token = readToken();
  const result = (status: AssistantStatus, detail: Record<string, unknown>): AssistantCheckResult => ({
    status,
    details: { port, hasToken: !!token, durationMs: Date.now() - startedAt, ...detail }
  });
  try {
    // Localhost, not a UiPath service endpoint, so no tracing headers.
    const response = await fetch(`http://localhost:${port}/GetPort`, {
      credentials: 'include',
      headers: token ? { [ASSISTANT_TOKEN_KEY]: token } : undefined,
      signal: controller.signal
    });
    if (response.status === 401) return result(AssistantStatus.NotApproved, { httpStatus: 401 });
    if (!response.ok) return result(AssistantStatus.NotRunning, { httpStatus: response.status });
    // Keep a refreshed token, as Robot.js does, so its own calls stay approved.
    const refreshed = response.headers.get(ASSISTANT_TOKEN_KEY);
    if (refreshed) writeToken(refreshed);
    return result(AssistantStatus.Approved, { httpStatus: response.status, tokenRefreshed: !!refreshed });
  } catch (error) {
    // Connection refused, blocked (CORS, Content Security Policy or the browser's local network permission) or timed out.
    return result(AssistantStatus.NotRunning, {
      error: controller.signal.aborted ? `timed out after ${ASSISTANT_CHECK_TIMEOUT_MS} ms` : String(error)
    });
  } finally {
    clearTimeout(timer);
  }
}

function readToken(): string | null {
  try {
    return globalThis.localStorage?.getItem(ASSISTANT_TOKEN_KEY) ?? null;
  } catch (error) {
    // Storage can be unavailable (privacy mode, sandboxed iframe); Assistant then answers 401.
    console.warn(error);
    return null;
  }
}

function writeToken(token: string): void {
  try {
    globalThis.localStorage?.setItem(ASSISTANT_TOKEN_KEY, token);
  } catch (error) {
    console.warn(error);
  }
}
