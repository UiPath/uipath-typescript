import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@tests/utils/document';
import { memorySessionStorage } from '@tests/utils/session-storage';
import { TokenManager } from '@/core/auth/token-manager';
import { ExecutionContext } from '@/core/context/execution';
import { AUTH_STORAGE_KEYS, TOKEN_EXPIRY_BUFFER_MS } from '@/core/auth/constants';
import { AuthenticationError } from '@/core/errors';
import type { Config } from '@/core/config/config';
import type { TokenInfo } from '@/core/auth/types';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';

// Plain browser environment (non-embedded, non-Action-Center) so the OAuth
// session-storage paths (loadFromStorage/setToken) are exercised too.
vi.mock('@/utils/platform', () => ({
  isBrowser: true,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
}));

const NOW = new Date('2026-01-01T00:00:00.000Z');
const WITHIN_BUFFER = new Date(NOW.getTime() + TOKEN_EXPIRY_BUFFER_MS / 2);
const BEYOND_BUFFER = new Date(NOW.getTime() + TOKEN_EXPIRY_BUFFER_MS * 2);
const PAST_EXPIRY = new Date(NOW.getTime() - 1000);

function makeOAuthManager() {
  const context = new ExecutionContext();
  const config: Config = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };
  return new TokenManager(context, config, true);
}

function makeSecretManager() {
  const context = new ExecutionContext();
  const config: Config = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    secret: TEST_CONSTANTS.CLIENT_SECRET,
  };
  return new TokenManager(context, config, false);
}

function mockRefreshResponse(accessToken: string) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({
      access_token: accessToken, token_type: 'Bearer', expires_in: 3600, refresh_token: 'refresh-2'
    }))
  );
}

describe('TokenManager — expiry buffer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    memorySessionStorage.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('isTokenExpired', () => {
    it('returns false when tokenInfo is undefined', () => {
      const manager = makeOAuthManager();
      expect(manager.isTokenExpired(undefined)).toBe(false);
    });

    it('returns false when the token has no expiresAt', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth' };
      expect(manager.isTokenExpired(token)).toBe(false);
    });

    it('returns false for a token expiring beyond the buffer, with the buffer applied', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: BEYOND_BUFFER };
      expect(manager.isTokenExpired(token, TOKEN_EXPIRY_BUFFER_MS)).toBe(false);
    });

    it('returns true for a token expiring within the buffer, with the buffer applied', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: WITHIN_BUFFER };
      expect(manager.isTokenExpired(token, TOKEN_EXPIRY_BUFFER_MS)).toBe(true);
    });

    it('applies no buffer by default: a token expiring within the buffer is still valid', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: WITHIN_BUFFER };
      expect(manager.isTokenExpired(token)).toBe(false);
    });

    it('returns true at the exact expiry instant', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: NOW };
      expect(manager.isTokenExpired(token)).toBe(true);
    });

    it('returns true at the exact buffered-expiry instant', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = {
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
        type: 'oauth',
        expiresAt: new Date(NOW.getTime() + TOKEN_EXPIRY_BUFFER_MS),
      };
      expect(manager.isTokenExpired(token, TOKEN_EXPIRY_BUFFER_MS)).toBe(true);
    });

    it('returns true for a token past its expiry', () => {
      const manager = makeOAuthManager();
      const token: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: PAST_EXPIRY };
      expect(manager.isTokenExpired(token)).toBe(true);
    });
  });

  describe('getValidToken', () => {
    it('returns the token unchanged when expiry is beyond the buffer', async () => {
      const manager = makeOAuthManager();
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      manager.setToken({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: BEYOND_BUFFER
      });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('refreshes ahead of expiry when the token enters the buffer and a refresh token exists', async () => {
      const manager = makeOAuthManager();
      const fetchSpy = mockRefreshResponse(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
      manager.setToken({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: WITHIN_BUFFER
      });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('uses the full remaining lifetime when no refresh token is available', async () => {
      const manager = makeOAuthManager();
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      manager.setToken({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', expiresAt: WITHIN_BUFFER
      });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('uses the full remaining lifetime when the SDK config cannot refresh (no OAuth config)', async () => {
      const manager = makeSecretManager();
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      // A caller-supplied token (updateToken path): oauth-typed with a refresh
      // token, but the SDK holds no OAuth config to redeem it with.
      manager.setToken({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: WITHIN_BUFFER
      });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('refreshes a token that is past its actual expiry', async () => {
      const manager = makeOAuthManager();
      const fetchSpy = mockRefreshResponse(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
      manager.setToken({
        token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: PAST_EXPIRY
      });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
      expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('rejects with AuthenticationError when an expired token has no refresh token', async () => {
      const manager = makeOAuthManager();
      manager.setToken({
        token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN, type: 'oauth', expiresAt: PAST_EXPIRY
      });

      await expect(manager.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
    });

    it('returns secret tokens unchanged regardless of expiresAt', async () => {
      const manager = makeSecretManager();
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'secret', expiresAt: PAST_EXPIRY });

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects with AuthenticationError when no token is set', async () => {
      const manager = makeOAuthManager();
      await expect(manager.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
    });
  });

  describe('hasValidToken — validity is not narrowed by the buffer', () => {
    it('reports a token expiring within the buffer as still valid', () => {
      const manager = makeOAuthManager();
      manager.setToken({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: WITHIN_BUFFER
      });

      expect(manager.hasValidToken()).toBe(true);
      expect(manager.getToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    });
  });

  describe('loadFromStorage — stored tokens are not discarded by the buffer', () => {
    const storageKey = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

    it('loads a stored token expiring within the buffer, keeping its refresh token usable', () => {
      memorySessionStorage.setItem(storageKey, JSON.stringify({
        token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: WITHIN_BUFFER
      }));

      const manager = makeOAuthManager();

      expect(manager.loadFromStorage()).toBe(true);
      expect(manager.hasValidToken()).toBe(true);
      expect(manager.getTokenInfo()?.refreshToken).toBe('refresh-1');
    });

    it('discards a stored token that is past its actual expiry and has no refresh token', () => {
      memorySessionStorage.setItem(storageKey, JSON.stringify({
        token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN, type: 'oauth', expiresAt: PAST_EXPIRY
      }));

      const manager = makeOAuthManager();

      expect(manager.loadFromStorage()).toBe(false);
      expect(manager.hasValidToken()).toBe(false);
      expect(manager.getTokenInfo()).toBeUndefined();
      expect(memorySessionStorage.removeItem).toHaveBeenCalledWith(storageKey);
    });

    it('keeps an expired stored token that has a refresh token, without reporting it as valid', () => {
      memorySessionStorage.setItem(storageKey, JSON.stringify({
        token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: PAST_EXPIRY
      }));

      const manager = makeOAuthManager();

      expect(manager.loadFromStorage()).toBe(false);
      expect(manager.hasValidToken()).toBe(false);
      expect(manager.getTokenInfo()?.refreshToken).toBe('refresh-1');
      expect(memorySessionStorage.removeItem).not.toHaveBeenCalledWith(storageKey);
    });

    it('refreshes an expired stored token on the first request after a reload', async () => {
      memorySessionStorage.setItem(storageKey, JSON.stringify({
        token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN, type: 'oauth', refreshToken: 'refresh-1', expiresAt: PAST_EXPIRY
      }));
      const fetchSpy = mockRefreshResponse(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const manager = makeOAuthManager();
      manager.loadFromStorage();

      await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

      expect(String(fetchSpy.mock.calls[0][1]?.body)).toContain('refresh_token=refresh-1');
      expect(manager.hasValidToken()).toBe(true);
    });
  });
  describe('loadFromStorage — invalid stored tokens', () => {
    const storageKey = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

    it.each([
      ['a non-object value', JSON.stringify(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)],
      ['a null value', 'null'],
      ['a missing token', JSON.stringify({ type: TEST_CONSTANTS.OAUTH_TOKEN_TYPE })],
      ['an empty token', JSON.stringify({ token: '', type: TEST_CONSTANTS.OAUTH_TOKEN_TYPE })],
      ['an unknown token type', JSON.stringify({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: TEST_CONSTANTS.UNKNOWN_TOKEN_TYPE })],
      [
        'an unparseable expiry',
        JSON.stringify({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: TEST_CONSTANTS.OAUTH_TOKEN_TYPE, expiresAt: TEST_CONSTANTS.INVALID_DATE_STRING }),
      ],
    ])('discards and removes a stored token with %s', (_case, stored) => {
      memorySessionStorage.setItem(storageKey, stored);
      const manager = makeOAuthManager();

      expect(manager.loadFromStorage()).toBe(false);

      expect(manager.getTokenInfo()).toBeUndefined();
      expect(memorySessionStorage.removeItem).toHaveBeenCalledWith(storageKey);
    });
  });

  describe('refreshAccessToken — failures', () => {
    const storageKey = `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${TEST_CONSTANTS.CLIENT_ID}`;

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('rejects when the SDK has no OAuth config', async () => {
      const manager = makeSecretManager();

      await expect(manager.refreshAccessToken()).rejects.toThrow('only available in OAuth flow');
    });

    it('rejects when the current token has no refresh token', async () => {
      const manager = makeOAuthManager();
      manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth' });

      await expect(manager.refreshAccessToken()).rejects.toThrow('No refresh token available');
    });

    it('clears the token and rejects with the error body when the identity server refuses the refresh', async () => {
      const manager = makeOAuthManager();
      manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: TEST_CONSTANTS.REFRESH_TOKEN });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ error: TEST_CONSTANTS.ERROR_MESSAGE }), { status: 400, headers: { 'content-type': 'application/json' } })
      );

      await expect(manager.refreshAccessToken()).rejects.toThrow(`Failed to refresh access token: {"error":"${TEST_CONSTANTS.ERROR_MESSAGE}"}`);

      expect(manager.getTokenInfo()).toBeUndefined();
      expect(memorySessionStorage.entries.has(storageKey)).toBe(false);
    });

    it('falls back to the status text when the refused refresh has a non-JSON body', async () => {
      const manager = makeOAuthManager();
      manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth', refreshToken: TEST_CONSTANTS.REFRESH_TOKEN });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html></html>', { status: 502, statusText: TEST_CONSTANTS.ERROR_MESSAGE })
      );

      await expect(manager.refreshAccessToken()).rejects.toThrow(`{"message":"${TEST_CONSTANTS.ERROR_MESSAGE}"}`);
    });
  });
});
