import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AUTHENTICATION_TIMEOUT,
  SIGN_IN_PENDING_DEFAULT_TIMEOUT,
  SIGN_IN_PENDING_MAX_TIMEOUT,
} from '@/core/auth/host-token-request';
import { ActionCenterTokenManager } from '@/core/auth/action-center-token-manager';
import { ActionCenterEventNames } from '@/models/action-center/tasks.internal-types';
import { AuthenticationError } from '@/core/errors';
import type { TokenInfo } from '@/core/auth/types';
import type { Config } from '@/core/config/config';
import { JOB_TEST_CONSTANTS } from '@tests/utils/constants/jobs';

// ---------------------------------------------------------------------------
// Window mock helpers
// ---------------------------------------------------------------------------

type MessageHandler = (e: MessageEvent) => void;

function makeWindowMock(basedomain: string | null = 'https://cloud.uipath.com') {
  const listeners: Record<string, MessageHandler[]> = {};
  const parentPostMessage = vi.fn();
  const search = basedomain ? `?basedomain=${encodeURIComponent(basedomain)}` : '';

  return {
    location: { search },
    addEventListener: vi.fn((type: string, handler: MessageHandler) => {
      (listeners[type] ??= []).push(handler);
    }),
    removeEventListener: vi.fn((type: string, handler: MessageHandler) => {
      listeners[type] = (listeners[type] ?? []).filter(h => h !== handler);
    }),
    parent: { postMessage: parentPostMessage },
    dispatch(event: Partial<MessageEvent>) {
      (listeners['message'] ?? []).forEach(h => h(event as MessageEvent));
    },
    get parentPostMessage() {
      return parentPostMessage;
    },
  };
}

type WindowMock = ReturnType<typeof makeWindowMock>;

function makeRefreshedEvent(origin: string, accessToken = 'tok-refreshed'): Partial<MessageEvent> {
  return {
    origin,
    data: {
      eventType: ActionCenterEventNames.TOKENREFRESHED,
      content: { token: { accessToken, expiresAt: new Date(Date.now() + 3600_000) } },
    },
  };
}

const VALID_ORIGIN = 'https://cloud.uipath.com';
const MOCK_CONFIG: Config = {
  baseUrl: 'https://cloud.uipath.com',
  orgName: 'test-org',
  tenantName: 'test-tenant',
  clientId: 'ac-client',
  scope: 'openid',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ActionCenterTokenManager', () => {
  let mock: WindowMock;
  let onTokenRefreshed: ReturnType<typeof vi.fn>;
  let manager: ActionCenterTokenManager;

  beforeEach(() => {
    vi.useFakeTimers();
    mock = makeWindowMock(VALID_ORIGIN);
    global.window = mock as unknown as Window & typeof globalThis;
    onTokenRefreshed = vi.fn();
    manager = new ActionCenterTokenManager(MOCK_CONFIG, onTokenRefreshed);
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (global as unknown as Record<string, unknown>).window;
  });

  // ---- non-expired token ----

  it('returns token immediately when not expired', async () => {
    const tokenInfo: TokenInfo = { token: 'tok-valid', type: 'secret', expiresAt: new Date(Date.now() + 3600_000) };
    const result = await manager.refreshAccessToken(tokenInfo);
    expect(result).toBe('tok-valid');
    expect(mock.parentPostMessage).not.toHaveBeenCalled();
  });

  // ---- missing basedomain ----

  it('rejects when basedomain query param is absent', async () => {
    mock = makeWindowMock(null);
    global.window = mock as unknown as Window & typeof globalThis;
    manager = new ActionCenterTokenManager(MOCK_CONFIG, onTokenRefreshed);

    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };
    await expect(manager.refreshAccessToken(expired)).rejects.toBeInstanceOf(AuthenticationError);
    expect(mock.parentPostMessage).not.toHaveBeenCalled();
  });

  // Host origins are customer-configurable and follow no fixed pattern, so the
  // basedomain is used as given — pinned as both the postMessage target and the
  // only accepted event.origin.
  it('pins the refresh to a non-uipath.com basedomain', async () => {
    const customerOrigin = 'https://automation.customer-sf.internal';
    mock = makeWindowMock(customerOrigin);
    global.window = mock as unknown as Window & typeof globalThis;
    manager = new ActionCenterTokenManager(MOCK_CONFIG, onTokenRefreshed);

    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };
    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent(customerOrigin, 'tok-new'));

    expect(await refreshPromise).toBe('tok-new');
    expect(mock.parentPostMessage).toHaveBeenCalledWith(expect.any(Object), customerOrigin);
  });

  // ---- debug job key ----

  it('reports the debug job key the host sends with the token of a debug task', async () => {
    const onDebugJobKey = vi.fn();
    manager = new ActionCenterTokenManager(MOCK_CONFIG, onTokenRefreshed, onDebugJobKey);
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch({
      origin: VALID_ORIGIN,
      data: {
        eventType: ActionCenterEventNames.TOKENREFRESHED,
        content: { token: { accessToken: 'tok-new', expiresAt: new Date(Date.now() + 3600_000) }, debugJobKey: JOB_TEST_CONSTANTS.JOB_KEY },
      },
    });

    expect(await refreshPromise).toBe('tok-new');
    expect(onDebugJobKey).toHaveBeenCalledWith(JOB_TEST_CONSTANTS.JOB_KEY);
  });

  it('reports no debug job key for a normal task, nor one that is not a GUID', async () => {
    const onDebugJobKey = vi.fn();
    manager = new ActionCenterTokenManager(MOCK_CONFIG, onTokenRefreshed, onDebugJobKey);
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const first = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-1'));
    await first;
    const second = manager.refreshAccessToken(expired);
    mock.dispatch({
      origin: VALID_ORIGIN,
      data: {
        eventType: ActionCenterEventNames.TOKENREFRESHED,
        content: { token: { accessToken: 'tok-2', expiresAt: new Date(Date.now() + 3600_000) }, debugJobKey: 'not-a-guid' },
      },
    });
    await second;

    expect(onDebugJobKey).not.toHaveBeenCalled();
  });

  // ---- refresh flow ----

  it('sends AC.refreshToken with clientId and scope when token is expired', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-new'));
    await refreshPromise;

    expect(mock.parentPostMessage).toHaveBeenCalledWith(
      {
        eventType: ActionCenterEventNames.REFRESHTOKEN,
        content: { clientId: MOCK_CONFIG.clientId, scope: MOCK_CONFIG.scope, supportsSignInPending: true },
      },
      VALID_ORIGIN
    );
  });

  it('resolves with new access token from AC.tokenRefreshed', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-new'));

    expect(await refreshPromise).toBe('tok-new');
  });

  it('calls onTokenRefreshed after successful refresh', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-new'));
    await refreshPromise;

    expect(onTokenRefreshed).toHaveBeenCalledOnce();
    expect(onTokenRefreshed.mock.calls[0][0].token).toBe('tok-new');
  });

  it('ignores tokenRefreshed from a different origin', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch(makeRefreshedEvent('https://staging.uipath.com', 'tok-hijack'));
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-good'));

    expect(await refreshPromise).toBe('tok-good');
  });

  it('rejects when host responds with no accessToken', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch({
      origin: VALID_ORIGIN,
      data: { eventType: ActionCenterEventNames.TOKENREFRESHED, content: { token: { accessToken: '' } } },
    });

    await expect(refreshPromise).rejects.toBeInstanceOf(AuthenticationError);
  });

  // ---- timeout ----

  it('rejects with AuthenticationError after timeout', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    vi.advanceTimersByTime(AUTHENTICATION_TIMEOUT + 1);

    await expect(refreshPromise).rejects.toBeInstanceOf(AuthenticationError);
  });

  // ---- sign-in pending ----

  it('keeps waiting past the normal timeout after AC.tokenRefreshPending', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch({ origin: VALID_ORIGIN, data: { eventType: ActionCenterEventNames.TOKENREFRESHPENDING, content: { timeoutMs: 60_000 } } });
    vi.advanceTimersByTime(AUTHENTICATION_TIMEOUT + 1);
    mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-after-sign-in'));

    await expect(refreshPromise).resolves.toBe('tok-after-sign-in');
  });

  it('times out after the timeout AC.tokenRefreshPending names', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch({ origin: VALID_ORIGIN, data: { eventType: ActionCenterEventNames.TOKENREFRESHPENDING, content: { timeoutMs: 60_000 } } });
    vi.advanceTimersByTime(60_001);

    await expect(refreshPromise).rejects.toThrow('timed out after 60000ms');
  });

  it('caps the pending timeout and defaults it when none is named', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const capped = manager.refreshAccessToken(expired);
    mock.dispatch({ origin: VALID_ORIGIN, data: { eventType: ActionCenterEventNames.TOKENREFRESHPENDING, content: { timeoutMs: 24 * 60 * 60 * 1000 } } });
    vi.advanceTimersByTime(SIGN_IN_PENDING_MAX_TIMEOUT + 1);
    await expect(capped).rejects.toThrow(`timed out after ${SIGN_IN_PENDING_MAX_TIMEOUT}ms`);

    const defaulted = manager.refreshAccessToken(expired);
    mock.dispatch({ origin: VALID_ORIGIN, data: { eventType: ActionCenterEventNames.TOKENREFRESHPENDING } });
    vi.advanceTimersByTime(SIGN_IN_PENDING_DEFAULT_TIMEOUT + 1);
    await expect(defaulted).rejects.toThrow(`timed out after ${SIGN_IN_PENDING_DEFAULT_TIMEOUT}ms`);
  });

  it('ignores AC.tokenRefreshPending from another origin', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const refreshPromise = manager.refreshAccessToken(expired);
    mock.dispatch({ origin: 'https://evil.example.com', data: { eventType: ActionCenterEventNames.TOKENREFRESHPENDING, content: { timeoutMs: 60_000 } } });
    vi.advanceTimersByTime(AUTHENTICATION_TIMEOUT + 1);

    await expect(refreshPromise).rejects.toThrow(`timed out after ${AUTHENTICATION_TIMEOUT}ms`);
  });

  // ---- deduplication ----

  it('deduplicates concurrent refresh calls into a single postMessage', async () => {
    const expired: TokenInfo = { token: 'tok-old', type: 'secret', expiresAt: new Date(0) };

    const [r1, r2] = await Promise.all([
      manager.refreshAccessToken(expired),
      manager.refreshAccessToken(expired),
      mock.dispatch(makeRefreshedEvent(VALID_ORIGIN, 'tok-new')),
    ]);

    expect(r1).toBe('tok-new');
    expect(r2).toBe('tok-new');
    expect(mock.parentPostMessage).toHaveBeenCalledOnce();
  });

});
