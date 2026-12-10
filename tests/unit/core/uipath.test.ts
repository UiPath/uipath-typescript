// ===== IMPORTS =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { TelemetryContext } from '@uipath/core-telemetry';
import { UiPath } from '../../../src/core/uipath';
import { UiPathConfig } from '../../../src/core/config/config';
import { DEBUG_CONTEXT_KEY, ExecutionContext } from '../../../src/core/context/execution';
import { TRACE_CONTEXT_KEY, currentTraceContext } from '@/core/context/trace';
import { telemetryClient } from '../../../src/core/telemetry';
import { SessionLicense } from '../../../src/core/licensing/session-license';
import { AuthService } from '../../../src/core/auth/service';
import { ApiClient } from '../../../src/core/http/api-client';
import { MemoryStore } from '../../../src/utils/storage/memory-store';
import type { TokenInfo } from '../../../src/core/auth/types';
import { AuthenticationError, ValidationError } from '@/core/errors';
import { getConfig, getContext, getTokenManager, getPrivateSDK } from '../../utils/setup';
import { TEST_CONSTANTS } from '../../utils/constants/common';
import { JOB_TEST_CONSTANTS } from '../../utils/constants/jobs';
import { DEBUG_JOB_KEY_QUERY_PARAM } from '../../../src/utils/runtime/constants';
import { functionContext } from '../../utils/function-context';
import { UiPathEnvVars } from '@/core/config/environment';
import { PUBLIC_APP_UNSUPPORTED_CALL } from '@/core/http/api-client';
import { TEST_OPAQUE_TOKEN, TEST_USER_CLAIMS, TEST_USER_ID, createTestJwt } from '@tests/utils/jwt';

// ===== MOCKING =====
const mockTokenManagerDestroy = vi.fn();
const mockGetValidToken = vi.fn();
const mockTokenManager = {
  getToken: () => 'mock-access-token',
  getValidToken: mockGetValidToken,
  hasValidToken: () => true,
  destroy: mockTokenManagerDestroy,
  onTokenChange: vi.fn(),
  onDebugJobKey: vi.fn(),
};

const mockLogout = vi.fn();
const mockAuthenticate = vi.fn().mockResolvedValue(true);
const mockAnnounceRestoredUrl = vi.fn();

vi.mock('../../../src/core/auth/service', () => {
  const AuthService: any = vi.fn().mockImplementation(function () { return ({
    getTokenManager: () => mockTokenManager,
    hasValidToken: () => true,
    getToken: () => 'mock-access-token',
    authenticateWithSecret: vi.fn(),
    authenticate: mockAuthenticate,
    announceRestoredUrl: mockAnnounceRestoredUrl,
    logout: mockLogout
  }); });

  AuthService.isInOAuthCallback = vi.fn(() => false);
  AuthService.getStoredOAuthContext = vi.fn(() => null);
  AuthService._mergeConfigWithContext = vi.fn((config: any) => config);
  AuthService._clearStoredOAuthContext = vi.fn();

  return { AuthService };
});

vi.mock('../../../src/core/http/api-client');
vi.mock('../../../src/core/licensing/session-license');

// Mock meta-tag loading so the telemetry tests can drive the org/tenant ids
// the deployment injects. Defaults to no meta tags (matching server-side use).
const { mockLoadFromMetaTags } = vi.hoisted(() => ({ mockLoadFromMetaTags: vi.fn() }));
vi.mock('../../../src/core/config/runtime', () => ({
  loadFromMetaTags: mockLoadFromMetaTags,
}));

// Mock platform utilities so we can simulate host-embedded scenarios.
// Defaults to non-embedded (matching normal browser / server-side use).
const { mockPlatform } = vi.hoisted(() => ({
  mockPlatform: {
    isBrowser: false,
    isInActionCenter: false,
    isHostEmbedded: false,
    embeddingOrigin: null as string | null,
  },
}));
vi.mock('../../../src/utils/platform', () => mockPlatform);

// Mock host-token-request. hostEmbeddingOrigin is computed from the mocked
// platform flags so tests keep driving the scenario via mockPlatform.
vi.mock('../../../src/core/auth/host-token-request', () => ({
  get hostEmbeddingOrigin() {
    return mockPlatform.isHostEmbedded && mockPlatform.embeddingOrigin ? mockPlatform.embeddingOrigin : null;
  },
}));

// ===== TEST SUITE =====
describe('UiPath Core', () => {
  describe('Constructor', () => {
    it('should create instance with secret-based auth config', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      expect(sdk).toBeInstanceOf(UiPath);
      expect(sdk.isInitialized()).toBe(true); // Secret auth auto-initializes
    });

    it('should create instance with OAuth config', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: 'http://localhost:3000/callback',
        scope: 'offline_access'
      });

      expect(sdk).toBeInstanceOf(UiPath);
      expect(sdk.isInitialized()).toBe(false); // OAuth requires initialize()
    });

    it('should validate required config fields', async () => {
      const sdk = new UiPath({
        baseUrl: '',
        orgName: '',
        secret: ''
      } as any);
      await expect(sdk.initialize()).rejects.toThrow();
    });

    it('should normalize baseUrl', () => {
      const sdk = new UiPath({
        baseUrl: 'https://cloud.uipath.com/',
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const config = getConfig(sdk);
      expect(config.baseUrl).toBe('https://cloud.uipath.com');
    });
  });

  describe('Public mode', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const publicPage = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: 'http://localhost:3000/callback',
      scope: 'OR.Jobs',
      appKey: 'uapp_key',
    };

    it('drops the OAuth credentials when an app key is present', () => {
      const config = getConfig(new UiPath(publicPage));

      expect(config.appKey).toBe('uapp_key');
      expect(config.clientId).toBeUndefined();
      expect(config.scope).toBeUndefined();
    });

    it('initializes without starting a sign-in', async () => {
      mockAuthenticate.mockClear();
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchMock);

      const sdk = new UiPath(publicPage);
      await sdk.initialize();

      expect(mockAuthenticate).not.toHaveBeenCalled();
      expect(sdk.isInitialized()).toBe(true);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock.mock.calls[0][0]).toMatch(/\/integrations\/codedapp\/session$/);
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    });

    it('still initializes when opening the session fails, leaving it to the first call', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

      const sdk = new UiPath(publicPage);
      await expect(sdk.initialize()).resolves.toBeUndefined();

      expect(sdk.isInitialized()).toBe(true);
    });
  });

  describe('Secret-based Authentication', () => {
    let sdk: UiPath;

    beforeEach(() => {
      sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });
    });

    it('should auto-initialize with secret auth', () => {
      expect(sdk.isInitialized()).toBe(true);
    });

    it('should return authenticated status', () => {
      expect(sdk.isAuthenticated()).toBe(true);
    });

    it('should return immediately on initialize() call', async () => {
      await expect(sdk.initialize()).resolves.toBeUndefined();
    });

    it('should provide access token', () => {
      const token = sdk.getToken();
      expect(token).toBe('mock-access-token');
    });

    it('should store and clear the debug context on the execution context', () => {
      const context = getContext(sdk);

      sdk.setDebugContext({ jobKey: 'debug-job-key-1' });
      expect(context.get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: 'debug-job-key-1' });

      sdk.setDebugContext(null);
      expect(context.get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });
  });

  describe('Session tracing', () => {
    const oauthConfig = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      scope: 'offline_access',
    };

    function openPage(): void {
      mockPlatform.isBrowser = true;
      vi.stubGlobal('window', { location: { search: '' } });
    }

    afterEach(() => {
      mockPlatform.isBrowser = false;
      vi.unstubAllGlobals();
    });

    it('sets no trace context unless the app turns session tracing on', () => {
      openPage();
      const sdk = new UiPath(oauthConfig);

      expect(getContext(sdk).get(TRACE_CONTEXT_KEY)).toBeUndefined();
      expect(getPrivateSDK(sdk).sessionTrace).toBeUndefined();
    });

    it('sets no trace context outside a browser', () => {
      const sdk = new UiPath({ ...oauthConfig, sessionTracing: true });

      expect(getContext(sdk).get(TRACE_CONTEXT_KEY)).toBeUndefined();
      expect(getPrivateSDK(sdk).sessionTrace).toBeUndefined();
    });

    it('gives every call the session trace id when turned on', () => {
      openPage();
      const sdk = new UiPath({ ...oauthConfig, sessionTracing: true });

      const session = getPrivateSDK(sdk).sessionTrace;
      expect(session).toBeDefined();
      expect(currentTraceContext(getContext(sdk))).toEqual({ traceId: session?.traceId });
    });

    it('keeps the same session when the SDK initializes again', async () => {
      openPage();
      const sdk = new UiPath({ ...oauthConfig, sessionTracing: true });
      const before = getPrivateSDK(sdk).sessionTrace?.traceId;

      await sdk.initialize();

      expect(getPrivateSDK(sdk).sessionTrace?.traceId).toBe(before);
      expect(currentTraceContext(getContext(sdk))?.traceId).toBe(before);
    });

    it('gives each SDK instance its own session', () => {
      openPage();
      const first = new UiPath({ ...oauthConfig, sessionTracing: true });
      const second = new UiPath({ ...oauthConfig, sessionTracing: true });

      expect(getPrivateSDK(second).sessionTrace?.traceId).not.toBe(getPrivateSDK(first).sessionTrace?.traceId);
    });
  });

  describe('OAuth Authentication', () => {
    let sdk: UiPath;

    beforeEach(() => {
      sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: 'http://localhost:3000/callback',
        scope: 'offline_access'
      });
    });

    it('should not be initialized before initialize() is called', () => {
      expect(sdk.isInitialized()).toBe(false);
    });

    it('should check if in OAuth callback', () => {
      const isInCallback = sdk.isInOAuthCallback();
      expect(typeof isInCallback).toBe('boolean');
    });
  });

  describe('Configuration Access', () => {
    it('should expose config via symbol pattern', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const config = getConfig(sdk);

      expect(config).toBeDefined();
      expect(config.baseUrl).toBe(TEST_CONSTANTS.BASE_URL);
      expect(config.orgName).toBe(TEST_CONSTANTS.ORGANIZATION_ID);
      expect(config.tenantName).toBe(TEST_CONSTANTS.TENANT_ID);
    });

    it('should return UiPathConfig instance from symbol pattern', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const config = getConfig(sdk);

      expect(config).toBeInstanceOf(UiPathConfig);
    });
  });

  describe('Context Access', () => {
    it('should expose context via symbol pattern', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const context = getContext(sdk);

      expect(context).toBeDefined();
      expect(context).toBeInstanceOf(ExecutionContext);
    });

    it('should provide consistent context across accesses', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const context1 = getContext(sdk);
      const context2 = getContext(sdk);

      expect(context1).toBe(context2);
    });
  });

  describe('Token Manager Access', () => {
    it('should expose tokenManager via symbol pattern', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const tokenManager = getTokenManager(sdk);

      expect(tokenManager).toBeDefined();
      expect(tokenManager.getToken).toBeDefined();
      expect(tokenManager.hasValidToken).toBeDefined();
    });

    it('should provide consistent token manager across accesses', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const tokenManager1 = getTokenManager(sdk);
      const tokenManager2 = getTokenManager(sdk);

      expect(tokenManager1).toEqual(tokenManager2);
    });

    it('should use token manager for authentication', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const tokenManager = getTokenManager(sdk);
      const token = sdk.getToken();

      expect(tokenManager.getToken()).toBe(token);
    });
  });

  describe('Dependency Injection Pattern', () => {
    it('should provide all necessary components via symbol pattern for service injection', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      // Services access these via the __PRIVATE__ symbol
      const privateSDK = getPrivateSDK(sdk);
      expect(privateSDK).toBeDefined();
      expect(privateSDK.config).toBeDefined();
      expect(privateSDK.context).toBeDefined();
      expect(privateSDK.tokenManager).toBeDefined();
    });

    it('should allow services to access configuration via symbol pattern', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const config = getConfig(sdk);

      // Verify services can access organization details
      expect(config.orgName).toBe(TEST_CONSTANTS.ORGANIZATION_ID);
      expect(config.tenantName).toBe(TEST_CONSTANTS.TENANT_ID);
      expect(config.baseUrl).toBe(TEST_CONSTANTS.BASE_URL);
    });
  });

  describe('Authentication State', () => {
    it('should track authentication state', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      expect(sdk.isAuthenticated()).toBe(true);
    });

    it('should track initialization state', () => {
      const secretSdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      const oauthSdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: 'http://localhost:3000/callback',
        scope: 'offline_access'
      });

      expect(secretSdk.isInitialized()).toBe(true);
      expect(oauthSdk.isInitialized()).toBe(false);
    });
  });

  describe('getValidToken()', () => {
    beforeEach(() => {
      mockGetValidToken.mockReset();
    });

    it('should resolve with the token the token manager returns', async () => {
      mockGetValidToken.mockResolvedValue(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: TEST_CONSTANTS.REDIRECT_URI,
        scope: TEST_CONSTANTS.OAUTH_SCOPE
      });

      await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      expect(mockGetValidToken).toHaveBeenCalledTimes(1);
    });

    it('should reject with the error the token manager raises', async () => {
      const refreshRejected = new AuthenticationError({ message: TEST_CONSTANTS.ERROR_MESSAGE });
      mockGetValidToken.mockRejectedValue(refreshRejected);
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: TEST_CONSTANTS.REDIRECT_URI,
        scope: TEST_CONSTANTS.OAUTH_SCOPE
      });

      await expect(sdk.getValidToken()).rejects.toBe(refreshRejected);
    });
  });

  describe('getAuthenticatedUser', () => {
    const createSdk = () => new UiPath({
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      secret: TEST_CONSTANTS.CLIENT_SECRET
    });

    beforeEach(() => {
      mockGetValidToken.mockReset();
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('should return the user read from the token getValidToken resolves', async () => {
      mockGetValidToken.mockResolvedValue(createTestJwt(TEST_USER_CLAIMS));

      const user = await createSdk().getAuthenticatedUser();

      // getValidToken is what fetches the token from a UiPath host and refreshes an expired one
      expect(mockGetValidToken).toHaveBeenCalledTimes(1);
      expect(user).toEqual({
        id: TEST_USER_ID,
        name: TEST_USER_CLAIMS.name,
        email: TEST_USER_CLAIMS.email,
        preferredUsername: TEST_USER_CLAIMS.preferred_username,
        firstName: TEST_USER_CLAIMS.first_name,
        lastName: TEST_USER_CLAIMS.last_name
      });
    });

    it('should reject with ValidationError for a personal access token', async () => {
      mockGetValidToken.mockResolvedValue(TEST_OPAQUE_TOKEN);

      await expect(createSdk().getAuthenticatedUser()).rejects.toBeInstanceOf(ValidationError);
    });

    it('should reject with the public-app ValidationError in a public app', async () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        appKey: TEST_CONSTANTS.APP_KEY
      });

      const result = sdk.getAuthenticatedUser();

      await expect(result).rejects.toBeInstanceOf(ValidationError);
      await expect(result).rejects.toThrow(PUBLIC_APP_UNSUPPORTED_CALL);
      expect(mockGetValidToken).not.toHaveBeenCalled();
    });

    it('should propagate the error when no valid token can be obtained', async () => {
      const error = new AuthenticationError({ message: TEST_CONSTANTS.ERROR_MESSAGE });
      mockGetValidToken.mockRejectedValue(error);

      await expect(createSdk().getAuthenticatedUser()).rejects.toBe(error);
    });

    it('should reject with the configuration error initialize() gives when the SDK is not configured', async () => {
      vi.stubEnv(UiPathEnvVars.ACCESS_TOKEN, '');
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID
      });
      let initializeMessage = '';
      await sdk.initialize().catch((error: Error) => { initializeMessage = error.message; });

      expect(initializeMessage).not.toBe('');
      await expect(sdk.getAuthenticatedUser()).rejects.toThrow(initializeMessage);
      expect(mockGetValidToken).not.toHaveBeenCalled();
    });
  });

  describe('Logout', () => {
    beforeEach(() => {
      mockLogout.mockClear();
    });

    it('should skip silently for secret-based auth', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET
      });

      expect(sdk.isInitialized()).toBe(true);

      sdk.logout();

      expect(mockLogout).not.toHaveBeenCalled();
      expect(sdk.isInitialized()).toBe(true);
    });

    it('should work for OAuth-configured instances', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: 'http://localhost:3000/callback',
        scope: 'offline_access'
      });

      sdk.logout();

      expect(mockLogout).toHaveBeenCalledOnce();
      expect(sdk.isInitialized()).toBe(false);
    });

    it('should forward end-session options to the auth service', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        clientId: TEST_CONSTANTS.CLIENT_ID,
        redirectUri: 'http://localhost:3000/callback',
        scope: 'offline_access'
      });

      const options = { endSession: true };
      sdk.logout(options);

      expect(mockLogout).toHaveBeenCalledWith(options);
    });
  });

  describe('destroy()', () => {
    beforeEach(() => {
      mockTokenManagerDestroy.mockClear();
    });

    it('should delegate to TokenManager.destroy()', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET,
      });

      sdk.destroy();

      expect(mockTokenManagerDestroy).toHaveBeenCalledOnce();
    });
  });

  describe('Multiple Instance Support', () => {
    it('should support creating multiple independent instances', () => {
      const sdk1 = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: 'org1',
        tenantName: 'tenant1',
        secret: 'secret1'
      });

      const sdk2 = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: 'org2',
        tenantName: 'tenant2',
        secret: 'secret2'
      });

      expect(getConfig(sdk1).orgName).toBe('org1');
      expect(getConfig(sdk2).orgName).toBe('org2');
      expect(getContext(sdk1)).not.toBe(getContext(sdk2));
    });
  });

  describe('Host-Embedded Seeding', () => {
    // Mirror the isInActionCenter seeding pattern: when the app is embedded in a
    // UiPath host frame via the UIP protocol, the SDK must seed an empty token so
    // that getValidToken() can bootstrap via postMessage without attempting an
    // OAuth redirect.

    const PARENT_ORIGIN = 'https://cloud.uipath.com';

    const oauthConfig = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      scope: 'offline_access',
    };

    afterEach(() => {
      // Reset platform to non-embedded state after each test so this block's
      // state never leaks into the next describe (per agent_docs/rules.md).
      mockPlatform.isBrowser = false;
      mockPlatform.isInActionCenter = false;
      mockPlatform.isHostEmbedded = false;
      mockPlatform.embeddingOrigin = null;
    });

    it('seeds a token and sets isInitialized() when host-embedded with an embeddingOrigin', () => {
      mockPlatform.isHostEmbedded = true;
      mockPlatform.embeddingOrigin = PARENT_ORIGIN;

      const sdk = new UiPath(oauthConfig);

      // Token seeded → isAuthenticated() and isInitialized() are both true
      expect(sdk.isAuthenticated()).toBe(true);
      expect(sdk.isInitialized()).toBe(true);
    });

    it('does NOT redirect on initialize() when host-embedded — returns early because already initialized', async () => {
      mockPlatform.isHostEmbedded = true;
      mockPlatform.embeddingOrigin = PARENT_ORIGIN;

      const sdk = new UiPath(oauthConfig);
      // initialize() must resolve without throwing (no OAuth redirect attempted)
      await expect(sdk.initialize()).resolves.toBeUndefined();
      expect(sdk.isInitialized()).toBe(true);
    });

    // Host origins are customer-configurable and follow no fixed pattern, so any
    // embeddingOrigin the host supplies seeds the token.
    it('seeds when host-embedded with a non-uipath.com embeddingOrigin', () => {
      mockPlatform.isHostEmbedded = true;
      mockPlatform.embeddingOrigin = 'https://automation.customer-sf.internal';

      const sdk = new UiPath(oauthConfig);

      expect(sdk.isInitialized()).toBe(true);
    });

    it('does NOT seed when host-embedded but embeddingOrigin is null', () => {
      mockPlatform.isHostEmbedded = true;
      mockPlatform.embeddingOrigin = null;

      const sdk = new UiPath(oauthConfig);

      expect(sdk.isInitialized()).toBe(false);
    });

    it('does NOT seed a normal OAuth app that is not host-embedded (regression guard)', () => {
      // Neither isHostEmbedded nor isInActionCenter — default state
      mockPlatform.isHostEmbedded = false;
      mockPlatform.embeddingOrigin = null;

      const sdk = new UiPath(oauthConfig);

      expect(sdk.isInitialized()).toBe(false);
    });
  });

  describe('Debug context from the Action Center host', () => {
    const secretConfig = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      secret: TEST_CONSTANTS.CLIENT_SECRET,
    };
    const hostSendsJobKey = (jobKey: string) => {
      const [listener] = mockTokenManager.onDebugJobKey.mock.calls.at(-1) as [(jobKey: string) => void];
      listener(jobKey);
    };

    it('adopts the job key the host sends with the token', () => {
      const sdk = new UiPath(secretConfig);

      hostSendsJobKey(JOB_TEST_CONSTANTS.JOB_KEY);

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
    });

    it('keeps a context the app set itself over the host key', () => {
      const sdk = new UiPath(secretConfig);
      sdk.setDebugContext({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY_2 });

      hostSendsJobKey(JOB_TEST_CONSTANTS.JOB_KEY);

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY_2 });
    });

    it('keeps a context the app cleared from being filled by the host key', () => {
      const sdk = new UiPath(secretConfig);
      sdk.setDebugContext(null);

      hostSendsJobKey(JOB_TEST_CONSTANTS.JOB_KEY);

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });
  });

  describe('Debug context from the page', () => {
    const DEBUG_SOURCE = 'studioweb';
    const AUTH_CODE = 'auth-code';
    const STATE = 'state';
    const debugSearch = `?${DEBUG_JOB_KEY_QUERY_PARAM}=${JOB_TEST_CONSTANTS.JOB_KEY}`;
    const callbackSearch = `?code=${AUTH_CODE}&state=${STATE}`;
    const oauthConfig = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      scope: 'offline_access',
    };

    function openPage(search: string, debugSource?: string) {
      const page = { location: { search } };
      mockPlatform.isBrowser = true;
      vi.stubGlobal('window', page);
      mockLoadFromMetaTags.mockReturnValue(debugSource ? { debugSource } : null);
      return page;
    }

    afterEach(() => {
      mockPlatform.isBrowser = false;
      mockLoadFromMetaTags.mockReset();
      vi.unstubAllGlobals();
    });

    it('applies the jobKey from the URL on initialize() when the page carries the debug-source tag', async () => {
      openPage(debugSearch, DEBUG_SOURCE);
      const sdk = new UiPath(oauthConfig);

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
    });

    it('keeps the URL jobKey off a page whose app cleared the debug context with null before initialize()', async () => {
      openPage(debugSearch, DEBUG_SOURCE);
      const sdk = new UiPath(oauthConfig);
      sdk.setDebugContext(null);

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });

    it('applies the jobKey that the sign-in restores to the URL before completeOAuth() returns', async () => {
      const page = openPage(callbackSearch, DEBUG_SOURCE);
      vi.mocked(AuthService.isInOAuthCallback).mockReturnValueOnce(true);
      mockAuthenticate.mockImplementationOnce(async () => {
        page.location.search = debugSearch;
        return true;
      });
      const sdk = new UiPath(oauthConfig);

      await expect(sdk.completeOAuth()).resolves.toBe(true);

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
    });

    it('announces the restored URL to routers only once the SDK is initialized and the jobKey applied', async () => {
      const page = openPage(callbackSearch, DEBUG_SOURCE);
      vi.mocked(AuthService.isInOAuthCallback).mockReturnValueOnce(true);
      mockAuthenticate.mockImplementationOnce(async () => {
        page.location.search = debugSearch;
        return true;
      });
      const sdk = new UiPath(oauthConfig);
      // What a router's guard or loader would see when it runs in response to the announcement.
      let seenByRouter: { initialized: boolean; debugContext: unknown } | undefined;
      mockAnnounceRestoredUrl.mockImplementationOnce(() => {
        seenByRouter = { initialized: sdk.isInitialized(), debugContext: getContext(sdk).get(DEBUG_CONTEXT_KEY) };
      });

      await sdk.completeOAuth();

      expect(seenByRouter).toEqual({ initialized: true, debugContext: { jobKey: JOB_TEST_CONSTANTS.JOB_KEY } });
    });

    it('leaves the debug context unset when the sign-in restores no jobKey to the URL', async () => {
      openPage(callbackSearch, DEBUG_SOURCE);
      vi.mocked(AuthService.isInOAuthCallback).mockReturnValueOnce(true);
      const sdk = new UiPath(oauthConfig);

      await expect(sdk.completeOAuth()).resolves.toBe(true);

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });

    it('applies the jobKey for secret auth, which initializes in the constructor', () => {
      openPage(debugSearch, DEBUG_SOURCE);

      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.CLIENT_SECRET,
      });

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
    });

    it('ignores the jobKey when the page carries no debug-source tag', async () => {
      openPage(debugSearch);
      const sdk = new UiPath(oauthConfig);

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });

    it('ignores a jobKey that is not a GUID', async () => {
      openPage(`?${DEBUG_JOB_KEY_QUERY_PARAM}=${TEST_CONSTANTS.INVALID_GUID_ORG_ID}`, DEBUG_SOURCE);
      const sdk = new UiPath(oauthConfig);

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });

    it('keeps a debug context the app set before initialize() ahead of the jobKey on the page', async () => {
      openPage(debugSearch, DEBUG_SOURCE);
      const sdk = new UiPath(oauthConfig);
      sdk.setDebugContext({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY_2 });

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY_2 });
    });

    it('applies a debug context set before the configuration is complete', async () => {
      // The base fields arrive through meta tags that initialize() re-reads, not the constructor.
      mockLoadFromMetaTags.mockReturnValueOnce(null).mockReturnValue({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
      });
      const sdk = new UiPath({ clientId: TEST_CONSTANTS.CLIENT_ID, redirectUri: TEST_CONSTANTS.REDIRECT_URI, scope: 'offline_access' });
      expect(() => getContext(sdk)).toThrow();

      sdk.setDebugContext({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toEqual({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
    });

    it('drops a pending debug context cleared with null before initialize()', async () => {
      mockLoadFromMetaTags.mockReturnValueOnce(null).mockReturnValue({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
      });
      const sdk = new UiPath({ clientId: TEST_CONSTANTS.CLIENT_ID, redirectUri: TEST_CONSTANTS.REDIRECT_URI, scope: 'offline_access' });
      sdk.setDebugContext({ jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
      sdk.setDebugContext(null);

      await sdk.initialize();

      expect(getContext(sdk).get(DEBUG_CONTEXT_KEY)).toBeUndefined();
    });
  });

  describe('Session license', () => {
    const oauthConfig = {
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      scope: TEST_CONSTANTS.OAUTH_SCOPE,
    };

    beforeEach(() => {
      vi.mocked(SessionLicense).mockClear();
      mockTokenManager.onTokenChange.mockClear();
    });

    afterEach(() => {
      mockPlatform.isInActionCenter = false;
    });

    it('should feed token changes to a session license for a coded app that signs its user in', () => {
      const sdk = new UiPath(oauthConfig);

      expect(SessionLicense).toHaveBeenCalledExactlyOnceWith(getConfig(sdk), expect.any(ApiClient), expect.any(MemoryStore));
      expect(mockTokenManager.onTokenChange).toHaveBeenCalledTimes(1);

      const [listener] = mockTokenManager.onTokenChange.mock.calls[0];
      const tokenInfo: TokenInfo = { token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth' };
      listener(tokenInfo);

      expect(vi.mocked(SessionLicense).mock.instances[0].onTokenChange).toHaveBeenCalledWith(tokenInfo);
    });

    it('should feed token changes to a session license for a coded app whose host supplies the user token', () => {
      mockPlatform.isInActionCenter = true;

      void new UiPath(oauthConfig);

      expect(SessionLicense).toHaveBeenCalledTimes(1);
      expect(mockTokenManager.onTokenChange).toHaveBeenCalledTimes(1);
    });

    it('should hand the session license to services through the SDK internals', () => {
      const sdk = new UiPath(oauthConfig);

      expect(getPrivateSDK(sdk).sessionLicense).toBe(vi.mocked(SessionLicense).mock.instances[0]);
    });

    it('should complete the OAuth sign-in without requiring a personal robot', async () => {
      vi.mocked(AuthService.isInOAuthCallback).mockReturnValueOnce(true);
      const sdk = new UiPath(oauthConfig);
      const license = vi.mocked(SessionLicense).mock.instances[0];

      await expect(sdk.completeOAuth()).resolves.toBe(true);

      expect(sdk.isInitialized()).toBe(true);
      expect(license.ensure).not.toHaveBeenCalled();
    });

    it('should not subscribe a session license when the SDK holds its own credential', () => {
      const sdk = new UiPath({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: TEST_CONSTANTS.ORGANIZATION_ID,
        tenantName: TEST_CONSTANTS.TENANT_ID,
        secret: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      });

      expect(SessionLicense).not.toHaveBeenCalled();
      expect(mockTokenManager.onTokenChange).not.toHaveBeenCalled();
      expect(getPrivateSDK(sdk).sessionLicense).toBeUndefined();
    });

    it('should not subscribe a session license for a public app', () => {
      const sdk = new UiPath({ ...oauthConfig, appKey: 'uapp_key' });

      expect(SessionLicense).not.toHaveBeenCalled();
      expect(mockTokenManager.onTokenChange).not.toHaveBeenCalled();
      expect(getPrivateSDK(sdk).sessionLicense).toBeUndefined();
    });

    it('should not subscribe a session license inside a coded function', () => {
      void new UiPath(functionContext());

      expect(SessionLicense).not.toHaveBeenCalled();
      expect(mockTokenManager.onTokenChange).not.toHaveBeenCalled();
    });
  });
  describe('Telemetry', () => {
    let initializeSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      initializeSpy = vi.spyOn(telemetryClient, 'initialize').mockImplementation(() => {});
    });

    afterEach(() => {
      initializeSpy.mockRestore();
      mockLoadFromMetaTags.mockReset();
    });

    it('reports the dedicated org-id meta tag as orgId when the deployment injects one', () => {
      mockLoadFromMetaTags.mockReturnValue({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: 'meta-org-name',
        organizationId: 'meta-org-guid',
        tenantName: 'meta-tenant-id',
      });

      const sdk = new UiPath({ secret: TEST_CONSTANTS.CLIENT_SECRET });
      expect(sdk).toBeInstanceOf(UiPath);

      const context = initializeSpy.mock.calls[0][0] as TelemetryContext;
      expect(context.orgId).toBe('meta-org-guid');
      expect(context.orgName).toBe('meta-org-name');
    });

    it('reports the meta-tag org/tenant values as orgId/tenantId and the merged config as orgName/tenantName', () => {
      mockLoadFromMetaTags.mockReturnValue({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: 'meta-org-id',
        tenantName: 'meta-tenant-id',
      });

      const sdk = new UiPath({ secret: TEST_CONSTANTS.CLIENT_SECRET });
      expect(sdk).toBeInstanceOf(UiPath);

      const context = initializeSpy.mock.calls[0][0] as TelemetryContext;
      expect(context.orgId).toBe('meta-org-id');
      expect(context.tenantId).toBe('meta-tenant-id');
      // No constructor override, so the merged config values match the meta tags.
      expect(context.orgName).toBe('meta-org-id');
      expect(context.tenantName).toBe('meta-tenant-id');
    });

    it('uses the meta-tag ids for orgId/tenantId and the constructor override for orgName/tenantName', () => {
      mockLoadFromMetaTags.mockReturnValue({
        baseUrl: TEST_CONSTANTS.BASE_URL,
        orgName: 'meta-org-id',
        tenantName: 'meta-tenant-id',
      });

      const sdk = new UiPath({
        orgName: 'constructor-org-name',
        tenantName: 'constructor-tenant-name',
        secret: TEST_CONSTANTS.CLIENT_SECRET,
      });
      expect(sdk).toBeInstanceOf(UiPath);

      const context = initializeSpy.mock.calls[0][0] as TelemetryContext;
      expect(context.orgId).toBe('meta-org-id');
      expect(context.tenantId).toBe('meta-tenant-id');
      expect(context.orgName).toBe('constructor-org-name');
      expect(context.tenantName).toBe('constructor-tenant-name');
    });
  });
});
