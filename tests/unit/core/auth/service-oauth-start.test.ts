import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@tests/utils/document';
import { memorySessionStorage } from '../../../utils/session-storage';
import { AuthService } from '../../../../src/core/auth/service';
import { ExecutionContext } from '../../../../src/core/context/execution';
import { AUTH_STORAGE_KEYS } from '../../../../src/core/auth/constants';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { JOB_TEST_CONSTANTS } from '../../../utils/constants/jobs';

vi.mock('../../../../src/utils/platform', () => ({
  isBrowser: true,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
}));

describe('AuthService OAuth sign-in start (browser)', () => {
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };

  let windowStub: { location: { href: string; search: string }; document: object };

  beforeEach(() => {
    memorySessionStorage.reset();
    windowStub = { location: { href: '', search: '' }, document: {} };
    vi.stubGlobal('window', windowStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should store the sign-in state and redirect to the authorization URL', async () => {
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    const context = JSON.parse(memorySessionStorage.entries.get(AUTH_STORAGE_KEYS.OAUTH_CONTEXT));
    expect(context.codeVerifier).toBeTruthy();
    expect(context.clientId).toBe(TEST_CONSTANTS.CLIENT_ID);
    expect(windowStub.location.href).toContain(TEST_CONSTANTS.CLIENT_ID);
  });

  it('should store the page URL as returnTo so the callback can restore its query string', async () => {
    const pageUrl = `${TEST_CONSTANTS.REDIRECT_URI}?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`;
    windowStub.location.href = pageUrl;
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    const context = JSON.parse(memorySessionStorage.entries.get(AUTH_STORAGE_KEYS.OAUTH_CONTEXT));
    expect(context.returnTo).toBe(pageUrl);
  });

  it('should not redirect when the sign-in state cannot be stored', async () => {
    memorySessionStorage.setItem.mockImplementationOnce(() => {
      throw new Error(TEST_CONSTANTS.ERROR_MESSAGE);
    });
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await expect(service.authenticate(oauthConfig)).rejects.toThrow('Could not store the OAuth sign-in state');

    expect(windowStub.location.href).toBe('');
  });
});

describe('AuthService OAuth callback (browser)', () => {
  const AUTH_CODE = 'auth-code';
  const STATE = 'state';
  const CODE_VERIFIER = 'code-verifier';
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };

  function storeSignInState(returnTo?: string): void {
    memorySessionStorage.entries.set(
      AUTH_STORAGE_KEYS.OAUTH_CONTEXT,
      JSON.stringify({ ...oauthConfig, codeVerifier: CODE_VERIFIER, returnTo })
    );
  }

  function returnFromIdentity(search: string) {
    const replaceState = vi.fn();
    vi.stubGlobal('window', {
      location: { href: `${TEST_CONSTANTS.REDIRECT_URI}${search}`, search },
      history: { replaceState },
      document: {},
    });
    return replaceState;
  }

  function mockTokenExchange() {
    return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ access_token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, token_type: 'Bearer', expires_in: 360 }))
    );
  }

  beforeEach(() => {
    memorySessionStorage.reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should detect a callback only when the sign-in state holds a code verifier', () => {
    returnFromIdentity(`?code=${AUTH_CODE}`);
    expect(AuthService.isInOAuthCallback()).toBe(false);

    storeSignInState();
    expect(AuthService.isInOAuthCallback()).toBe(true);
  });

  it('should exchange the code with the stored code verifier and clear the sign-in state', async () => {
    storeSignInState();
    returnFromIdentity(`?code=${AUTH_CODE}`);
    const fetchSpy = mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await expect(service.authenticate(oauthConfig)).resolves.toBe(true);

    const body = new URLSearchParams(fetchSpy.mock.calls[0][1]?.body as string);
    expect(body.get('code_verifier')).toBe(CODE_VERIFIER);
    expect(memorySessionStorage.entries.has(AUTH_STORAGE_KEYS.OAUTH_CONTEXT)).toBe(false);
  });

  it('should restore a returnTo on the callback page after the token exchange', async () => {
    const returnTo = `${TEST_CONSTANTS.REDIRECT_URI}?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`;
    storeSignInState(returnTo);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', returnTo);
  });

  it('should restore a returnTo that differs from the callback page only by a trailing slash', async () => {
    const returnTo = `${TEST_CONSTANTS.REDIRECT_URI}/?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`;
    storeSignInState(returnTo);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', returnTo);
  });

  it('should drop stale code and state from a restored returnTo', async () => {
    storeSignInState(`${TEST_CONSTANTS.REDIRECT_URI}?code=${AUTH_CODE}&state=${STATE}&jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', `${TEST_CONSTANTS.REDIRECT_URI}?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`);
  });

  it('should ignore a same-origin returnTo on another path and only strip the callback parameters', async () => {
    storeSignInState(`${new URL(TEST_CONSTANTS.REDIRECT_URI).origin}/other?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', TEST_CONSTANTS.REDIRECT_URI);
  });

  it('should ignore a cross-origin returnTo and only strip the callback parameters', async () => {
    storeSignInState(`${TEST_CONSTANTS.BASE_URL}/callback`);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}&state=${STATE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', TEST_CONSTANTS.REDIRECT_URI);
  });

  it('should warn and strip the callback parameters when returnTo is not a URL', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    storeSignInState(TEST_CONSTANTS.BASE_URL_NOT_A_URL);
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(warn).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith({}, '', TEST_CONSTANTS.REDIRECT_URI);
  });

  it('should strip the callback parameters when the sign-in state predates returnTo', async () => {
    storeSignInState();
    const replaceState = returnFromIdentity(`?code=${AUTH_CODE}`);
    mockTokenExchange();
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await service.authenticate(oauthConfig);

    expect(replaceState).toHaveBeenCalledWith({}, '', TEST_CONSTANTS.REDIRECT_URI);
  });

});

describe('AuthService reload with an expired stored token (browser)', () => {
  const REFRESH_TOKEN = 'refresh-1';
  const ROTATED_REFRESH_TOKEN = 'refresh-2';
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };
  const tokenKey = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

  let windowStub: { location: { href: string; search: string }; document: object };

  function storeExpiredToken(refreshToken?: string): void {
    memorySessionStorage.entries.set(tokenKey, JSON.stringify({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken,
      expiresAt: new Date(Date.now() - 1000),
    }));
  }

  beforeEach(() => {
    memorySessionStorage.reset();
    windowStub = { location: { href: '', search: '' }, document: {} };
    vi.stubGlobal('window', windowStub);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should refresh the token instead of redirecting to sign-in', async () => {
    storeExpiredToken(REFRESH_TOKEN);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        access_token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, token_type: 'Bearer', expires_in: 3600, refresh_token: ROTATED_REFRESH_TOKEN
      }))
    );
    const service = new AuthService(oauthConfig, new ExecutionContext());

    expect(service.hasValidToken()).toBe(false);
    await expect(service.authenticate(oauthConfig)).resolves.toBe(true);

    expect(String(fetchSpy.mock.calls[0][1]?.body)).toContain(`refresh_token=${REFRESH_TOKEN}`);
    expect(service.getToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    expect(JSON.parse(memorySessionStorage.entries.get(tokenKey) ?? '{}').refreshToken).toBe(ROTATED_REFRESH_TOKEN);
    expect(windowStub.location.href).toBe('');
  });

  it('should redirect to sign-in when the refresh token is rejected', async () => {
    storeExpiredToken(REFRESH_TOKEN);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'content-type': 'application/json' } })
    );
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await expect(service.authenticate(oauthConfig)).resolves.toBe(false);

    expect(memorySessionStorage.entries.has(tokenKey)).toBe(false);
    expect(windowStub.location.href).toContain(TEST_CONSTANTS.CLIENT_ID);
  });

  it('should redirect to sign-in when the refresh request fails', async () => {
    storeExpiredToken(REFRESH_TOKEN);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await expect(service.authenticate(oauthConfig)).resolves.toBe(false);

    expect(windowStub.location.href).toContain(TEST_CONSTANTS.CLIENT_ID);
  });

  it('should redirect to sign-in without a refresh request when there is no refresh token', async () => {
    storeExpiredToken();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const service = new AuthService(oauthConfig, new ExecutionContext());

    await expect(service.authenticate(oauthConfig)).resolves.toBe(false);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(memorySessionStorage.entries.has(tokenKey)).toBe(false);
    expect(windowStub.location.href).toContain(TEST_CONSTANTS.CLIENT_ID);
  });
});

describe('AuthService authenticate branches (browser)', () => {
  const AUTH_CODE = 'auth-code';
  const CODE_VERIFIER = 'code-verifier';
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };
  const nonOAuthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
  };
  const tokenKey = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

  let windowStub: { location: { href: string; search: string }; history: { replaceState: ReturnType<typeof vi.fn> }; document: object };

  function storeSignInState(overrides: Record<string, unknown> = {}): void {
    memorySessionStorage.entries.set(
      AUTH_STORAGE_KEYS.OAUTH_CONTEXT,
      JSON.stringify({ ...oauthConfig, codeVerifier: CODE_VERIFIER, ...overrides })
    );
  }

  function storeValidToken(): void {
    memorySessionStorage.entries.set(tokenKey, JSON.stringify({
      token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      type: TEST_CONSTANTS.OAUTH_TOKEN_TYPE,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    }));
  }

  function returnFromIdentity(code: string): void {
    windowStub.location.search = `?code=${code}`;
    windowStub.location.href = `${TEST_CONSTANTS.REDIRECT_URI}?code=${code}`;
  }

  beforeEach(() => {
    memorySessionStorage.reset();
    windowStub = { location: { href: '', search: '' }, history: { replaceState: vi.fn() }, document: {} };
    vi.stubGlobal('window', windowStub);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('getStoredOAuthContext', () => {
    it('should return the stored sign-in state when it is complete', () => {
      storeSignInState();

      expect(AuthService.getStoredOAuthContext()).toMatchObject({ codeVerifier: CODE_VERIFIER, clientId: TEST_CONSTANTS.CLIENT_ID });
    });

    it('should discard and clear sign-in state that is missing a required field', () => {
      storeSignInState({ clientId: undefined });

      expect(AuthService.getStoredOAuthContext()).toBeNull();
      expect(memorySessionStorage.entries.has(AUTH_STORAGE_KEYS.OAUTH_CONTEXT)).toBe(false);
    });
  });

  describe('without a callback', () => {
    it('should return true when a valid token is already stored', async () => {
      storeValidToken();
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(oauthConfig)).resolves.toBe(true);

      expect(windowStub.location.href).toBe('');
    });

    it('should return false when there is no token and the config has no OAuth fields', async () => {
      const service = new AuthService(nonOAuthConfig, new ExecutionContext());

      await expect(service.authenticate(nonOAuthConfig)).resolves.toBe(false);

      expect(windowStub.location.href).toBe('');
    });

    it('should reject and clear the sign-in state when a sign-in is under way but the URL has no code', async () => {
      const service = new AuthService(oauthConfig, new ExecutionContext());
      storeSignInState();

      await expect(service.authenticate(oauthConfig)).rejects.toThrow('Authorization code missing in OAuth callback');

      expect(memorySessionStorage.entries.has(AUTH_STORAGE_KEYS.OAUTH_CONTEXT)).toBe(false);
    });
  });

  describe('callback', () => {
    it('should return true without a second token exchange when a valid token is already stored', async () => {
      storeSignInState();
      storeValidToken();
      returnFromIdentity(AUTH_CODE);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(oauthConfig)).resolves.toBe(true);

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should reject a callback when the config has no OAuth fields', async () => {
      storeSignInState();
      returnFromIdentity(AUTH_CODE);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(nonOAuthConfig)).rejects.toThrow('OAuth configuration incomplete');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should reject an authorization code with an invalid format and clear the sign-in state', async () => {
      storeSignInState();
      returnFromIdentity(TEST_CONSTANTS.INVALID_AUTH_CODE);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(oauthConfig)).rejects.toThrow('Invalid authorization code format');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(memorySessionStorage.entries.has(AUTH_STORAGE_KEYS.OAUTH_CONTEXT)).toBe(false);
    });

    it('should reject when the sign-in state was lost before the code could be exchanged', async () => {
      const service = new AuthService(oauthConfig, new ExecutionContext());
      // A verifier alone is enough to detect the callback, but not to complete it.
      memorySessionStorage.entries.set(AUTH_STORAGE_KEYS.OAUTH_CONTEXT, JSON.stringify({ codeVerifier: CODE_VERIFIER }));
      returnFromIdentity(AUTH_CODE);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      await expect(service.authenticate(oauthConfig)).rejects.toThrow('Code verifier not found in session storage');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should reject with the identity error body when the token exchange is refused', async () => {
      storeSignInState();
      returnFromIdentity(AUTH_CODE);
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'content-type': 'application/json' } })
      );
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(oauthConfig)).rejects.toThrow('Failed to get access token: {"error":"invalid_grant"}');

      expect(service.hasValidToken()).toBe(false);
    });

    it('should fall back to the status text when the refused token exchange has a non-JSON body', async () => {
      storeSignInState();
      returnFromIdentity(AUTH_CODE);
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html></html>', { status: 502, statusText: TEST_CONSTANTS.ERROR_MESSAGE })
      );
      const service = new AuthService(oauthConfig, new ExecutionContext());

      await expect(service.authenticate(oauthConfig)).rejects.toThrow(`{"message":"${TEST_CONSTANTS.ERROR_MESSAGE}"}`);
    });
  });
});
