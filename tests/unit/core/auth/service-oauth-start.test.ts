import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { memorySessionStorage } from '../../../utils/session-storage';
import { AuthService } from '../../../../src/core/auth/service';
import { ExecutionContext } from '../../../../src/core/context/execution';
import { AUTH_STORAGE_KEYS } from '../../../../src/core/auth/constants';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { JOB_TEST_CONSTANTS } from '../../../utils/constants/jobs';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

const platform = vi.hoisted(() => ({
  isBrowser: true,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
  isTemplatePage: false,
}));
vi.mock('../../../../src/utils/platform', () => platform);

describe('AuthService OAuth sign-in start (browser)', () => {
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };

  let windowStub: { location: { href: string; search: string; host: string; pathname: string }; document: object };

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

  function storeSignInState(returnTo?: string, key: string = AUTH_STORAGE_KEYS.OAUTH_CONTEXT): void {
    memorySessionStorage.entries.set(
      key,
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

  describe('on a hosted template page', () => {
    const { PROD_HOST, TEMPLATE_ID, TENANT_NAME, VERSION } = TEMPLATE_TEST_CONSTANTS;
    const templateRoot = `https://${PROD_HOST}/templates/${TEMPLATE_ID}/`;
    const templateConfig = { ...oauthConfig, redirectUri: templateRoot };
    const templateSignInKey = `${AUTH_STORAGE_KEYS.OAUTH_CONTEXT}-${TEMPLATE_ID}`;

    beforeEach(() => {
      platform.isTemplatePage = true;
    });

    afterEach(() => {
      platform.isTemplatePage = false;
    });

    function returnToTemplate(root = templateRoot) {
      const replaceState = vi.fn();
      const replace = vi.fn();
      const search = `?code=${AUTH_CODE}&state=${STATE}`;
      vi.stubGlobal('window', {
        location: { href: `${root}${search}`, host: PROD_HOST, pathname: new URL(root).pathname, search, replace },
        history: { replaceState },
        document: {},
      });
      return { replaceState, replace };
    }

    it('should reload the version-pinned address after the token exchange and not resolve', async () => {
      const returnTo = `${templateRoot}?tenant=${TENANT_NAME}&version=${VERSION}`;
      storeSignInState(returnTo, templateSignInKey);
      const { replaceState, replace } = returnToTemplate();
      mockTokenExchange();
      const service = new AuthService(templateConfig, new ExecutionContext());
      let settled = false;

      void service.authenticate(templateConfig).finally(() => { settled = true; });

      await vi.waitFor(() => expect(replace).toHaveBeenCalledWith(returnTo));
      expect(service.hasValidToken()).toBe(true);
      expect(replaceState).not.toHaveBeenCalled();
      expect(settled).toBe(false);
    });

    it('should restore the address without reloading when the link pins no version', async () => {
      const returnTo = `${templateRoot}?tenant=${TENANT_NAME}`;
      storeSignInState(returnTo, templateSignInKey);
      const { replaceState, replace } = returnToTemplate();
      mockTokenExchange();
      const service = new AuthService(templateConfig, new ExecutionContext());

      await expect(service.authenticate(templateConfig)).resolves.toBe(true);

      expect(replaceState).toHaveBeenCalledWith({}, '', returnTo);
      expect(replace).not.toHaveBeenCalled();
    });

    it('should not reload a deployed coded app on the template host whose address has ?version=', async () => {
      const appRoot = `https://${PROD_HOST}/${TEMPLATE_ID}/`;
      const returnTo = `${appRoot}?version=${VERSION}`;
      storeSignInState(returnTo);
      platform.isTemplatePage = false;
      const { replaceState, replace } = returnToTemplate(appRoot);
      mockTokenExchange();
      const appConfig = { ...oauthConfig, redirectUri: appRoot };
      const service = new AuthService(appConfig, new ExecutionContext());

      await expect(service.authenticate(appConfig)).resolves.toBe(true);

      expect(replaceState).toHaveBeenCalledWith({}, '', returnTo);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  describe('getCallbackReturnUrl', () => {
    it('should return the returnTo on its own callback page', () => {
      const returnTo = `${TEST_CONSTANTS.REDIRECT_URI}?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`;
      storeSignInState(returnTo);
      returnFromIdentity(`?code=${AUTH_CODE}`);

      expect(AuthService.getCallbackReturnUrl()?.href).toBe(returnTo);
    });

    it('should return undefined for a returnTo on another path', () => {
      storeSignInState(`${new URL(TEST_CONSTANTS.REDIRECT_URI).origin}/other?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`);
      returnFromIdentity(`?code=${AUTH_CODE}`);

      expect(AuthService.getCallbackReturnUrl()).toBeUndefined();
    });

    it('should return undefined outside a callback', () => {
      storeSignInState(`${TEST_CONSTANTS.REDIRECT_URI}?jobKey=${JOB_TEST_CONSTANTS.JOB_KEY}`);
      returnFromIdentity('');

      expect(AuthService.getCallbackReturnUrl()).toBeUndefined();
    });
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

  let windowStub: { location: { href: string; search: string; host: string; pathname: string }; document: object };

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

describe('AuthService on template pages (browser)', () => {
  const AUTH_CODE = 'auth-code';
  const CODE_VERIFIER = 'code-verifier';
  const { ORG_NAME, PROD_HOST, TEMPLATE_ID, OTHER_TEMPLATE_ID, CLIENT_ID } = TEMPLATE_TEST_CONSTANTS;
  const oauthConfig = {
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: ORG_NAME,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    clientId: CLIENT_ID,
    redirectUri: `https://${PROD_HOST}/templates/${TEMPLATE_ID}/`,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  };

  /** Same-tab navigation: the address changes, session storage stays. */
  function navigateToTemplate(templateId: string, search = ''): void {
    const pathname = `/templates/${templateId}/`;
    vi.stubGlobal('window', {
      location: { host: PROD_HOST, pathname, search, href: `https://${PROD_HOST}${pathname}${search}` },
      document: {},
    });
  }

  beforeEach(() => {
    memorySessionStorage.reset();
    platform.isTemplatePage = true;
  });

  afterEach(() => {
    platform.isTemplatePage = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should load a stored token only on the template that stored it', () => {
    memorySessionStorage.entries.set(
      `${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${CLIENT_ID}-${TEMPLATE_ID}`,
      JSON.stringify({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'oauth' })
    );

    navigateToTemplate(OTHER_TEMPLATE_ID);
    expect(new AuthService(oauthConfig, new ExecutionContext()).hasValidToken()).toBe(false);

    navigateToTemplate(TEMPLATE_ID);
    expect(new AuthService(oauthConfig, new ExecutionContext()).hasValidToken()).toBe(true);
  });

  it('should complete a sign-in only on the template that started it', () => {
    memorySessionStorage.entries.set(
      `${AUTH_STORAGE_KEYS.OAUTH_CONTEXT}-${TEMPLATE_ID}`,
      JSON.stringify({ ...oauthConfig, codeVerifier: CODE_VERIFIER })
    );

    navigateToTemplate(OTHER_TEMPLATE_ID, `?code=${AUTH_CODE}`);
    expect(AuthService.isInOAuthCallback()).toBe(false);

    navigateToTemplate(TEMPLATE_ID, `?code=${AUTH_CODE}`);
    expect(AuthService.isInOAuthCallback()).toBe(true);
  });
});
