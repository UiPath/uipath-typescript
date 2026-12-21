import { TokenInfo } from './types';
import { AuthenticationError, HttpStatus } from '../errors';
import { embeddingOrigin, isHostEmbedded } from '../../utils/platform';

export const AUTHENTICATION_TIMEOUT = 8000;
/** Wait after a "sign-in pending" message that names no timeout of its own. */
export const SIGN_IN_PENDING_DEFAULT_TIMEOUT = 5 * 60 * 1000;
/** Upper bound on what a host's "sign-in pending" message can extend the wait to. */
export const SIGN_IN_PENDING_MAX_TIMEOUT = 10 * 60 * 1000;

export function isTokenExpired(tokenInfo: TokenInfo): boolean {
  if (!tokenInfo?.expiresAt) return true;
  return new Date() >= tokenInfo.expiresAt;
}

/**
 * The host origin when the app is running as a generic host-embedded app
 * (`?host=embed&basedomain=<origin>`); otherwise null. Host origins are
 * customer-configurable and follow no fixed pattern, so the origin is taken as
 * given and only pinned — every request is sent to it and only messages whose
 * `event.origin` matches it are accepted. Shared by TokenManager (to create the
 * EmbeddedTokenManager) and UiPath init (to seed an empty token so getValidToken
 * can bootstrap the postMessage token flow), which previously duplicated this
 * condition inline.
 */
export const hostEmbeddingOrigin: string | null =
  isHostEmbedded && embeddingOrigin ? embeddingOrigin : null;

export interface HostTokenResponse {
  accessToken: string;
  expiresAt: Date;
  /** Present when the host runs the app for a debug task. */
  debugJobKey?: string;
}

export interface HostTokenRequestOptions {
  /** Origin the request is sent to and responses accepted from. */
  pinnedOrigin: string;
  /** Sends the refresh request to the parent frame. */
  sendRequest: () => void;
  /** Event type string the host sends back with the refreshed token. */
  responseEventType: string;
  /** Extracts the token from the host response message. Returns undefined if the payload is malformed. */
  extractToken: (data: unknown) => HostTokenResponse | undefined;
  /** Called with the refreshed TokenInfo before the promise resolves. */
  onTokenRefreshed: (tokenInfo: TokenInfo) => void;
  /** Called with the debug job key when the host's response carries one. */
  onDebugJobKey?: (jobKey: string) => void;
  /**
   * Event type the host sends when it cannot answer at once because the user has to sign in first. Each such message
   * restarts the wait with its `content.timeoutMs` (capped at {@link SIGN_IN_PENDING_MAX_TIMEOUT}), so a person has
   * time to finish signing in. Hosts that never send it keep the {@link AUTHENTICATION_TIMEOUT}.
   */
  pendingEventType?: string;
}

export interface HostTokenRequest {
  readonly promise: Promise<string>;
  /** Immediately rejects the promise and removes the response listener. */
  readonly cancel: () => void;
}

/**
 * Waits for the next window message that satisfies `filter`.
 * Rejects if the AbortSignal fires before a matching message arrives.
 */
function waitForMessage(
  filter: (event: MessageEvent) => boolean,
  signal: AbortSignal
): Promise<MessageEvent> {
  return new Promise((resolve, reject) => {
    const handler = (event: MessageEvent): void => {
      if (!filter(event)) return;
      window.removeEventListener('message', handler);
      resolve(event);
    };

    signal.addEventListener('abort', () => {
      window.removeEventListener('message', handler);
      reject(signal.reason);
    }, { once: true });

    window.addEventListener('message', handler);
  });
}

/**
 * Sends a token-refresh request to a parent host frame and waits for the
 * response. Handles timeout, origin filtering, and listener cleanup.
 *
 * Both ActionCenterTokenManager and EmbeddedTokenManager delegate to this
 * function; they differ only in the event names and message shape they use.
 */
export function requestHostToken(options: HostTokenRequestOptions): HostTokenRequest {
  const { pinnedOrigin, sendRequest, responseEventType, extractToken, onTokenRefreshed, onDebugJobKey, pendingEventType } = options;

  const controller = new AbortController();

  const cancel = (): void =>
    controller.abort(
      new AuthenticationError({
        message: 'Token refresh cancelled',
        statusCode: HttpStatus.UNAUTHORIZED,
      })
    );

  const promise = (async (): Promise<string> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startTimer = (timeoutMs: number): void => {
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          controller.abort(
            new AuthenticationError({
              message: `Token refresh timed out after ${timeoutMs}ms waiting for host response`,
              statusCode: HttpStatus.UNAUTHORIZED,
            })
          ),
        timeoutMs
      );
    };
    startTimer(AUTHENTICATION_TIMEOUT);

    const onPending = (event: MessageEvent): void => {
      if (event.origin !== pinnedOrigin || event.data?.eventType !== pendingEventType) return;
      const requested = Number(event.data?.content?.timeoutMs);
      startTimer(Number.isFinite(requested) && requested > 0
        ? Math.min(requested, SIGN_IN_PENDING_MAX_TIMEOUT)
        : SIGN_IN_PENDING_DEFAULT_TIMEOUT);
    };
    if (pendingEventType) {
      window.addEventListener('message', onPending);
    }

    try {
      // Register listener before sending — avoids any race between send and response
      const responsePromise = waitForMessage(
        event => event.origin === pinnedOrigin && event.data?.eventType === responseEventType,
        controller.signal
      );

      sendRequest();

      const event = await responsePromise;

      const token = extractToken(event.data);
      if (!token) {
        throw new AuthenticationError({
          message: 'Host responded but did not include a valid access token',
          statusCode: HttpStatus.UNAUTHORIZED,
        });
      }

      // type: 'secret' intentionally prevents the SDK's internal OAuth refresh path
      // from running — the host manager owns the refresh cycle via requestHostToken.
      // This mirrors the same pattern used by ActionCenterTokenManager.
      onTokenRefreshed({ token: token.accessToken, type: 'secret', expiresAt: token.expiresAt });
      if (token.debugJobKey) {
        onDebugJobKey?.(token.debugJobKey);
      }
      return token.accessToken;
    } finally {
      clearTimeout(timer);
      window.removeEventListener('message', onPending);
    }
  })();

  return { promise, cancel };
}
