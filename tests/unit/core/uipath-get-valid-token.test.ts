import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UiPath } from '@/core/uipath';
import { Connections } from '@/services/integration-service';
import { AuthenticationError } from '@/core/errors';
import { TOKEN_EXPIRY_BUFFER_MS } from '@/core/auth/constants';
import { IDENTITY_ENDPOINTS } from '@/utils/constants/endpoints';
import { UiPathEnvVars } from '@/core/config/environment';
import type { CodedFunctionRobot } from '@/core/config/function-context';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { clearContractEnv } from '@tests/utils/env-contract';
import { functionContext } from '@tests/utils/function-context';
import { createTestJwt } from '@tests/utils/jwt';

// The auth service and token manager are the real ones here, so these tests cover the whole path
// behind the public method. Only the network is replaced.
const REFRESH_TOKEN = 'refresh-1';
const ROTATED_REFRESH_TOKEN = 'refresh-2';
const HOUR_MS = 60 * 60 * 1000;

const baseConfig = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  orgName: TEST_CONSTANTS.ORGANIZATION_ID,
  tenantName: TEST_CONSTANTS.TENANT_ID,
};

function createOAuthSdk(): UiPath {
  return new UiPath({
    ...baseConfig,
    clientId: TEST_CONSTANTS.CLIENT_ID,
    redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    scope: TEST_CONSTANTS.OAUTH_SCOPE,
  });
}

function mockRefreshResponse() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    new Response(JSON.stringify({
      access_token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: ROTATED_REFRESH_TOKEN,
    }))
  );
}

describe('UiPath.getValidToken()', () => {
  let restoreEnv: () => void;

  beforeEach(() => {
    // Keeps a UIPATH_* variable on the machine from configuring the instances built here.
    restoreEnv = clearContractEnv();
  });

  afterEach(() => {
    restoreEnv();
    vi.restoreAllMocks();
  });

  it('should return the secret as it is for secret-based authentication', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sdk = new UiPath({ ...baseConfig, secret: TEST_CONSTANTS.CLIENT_SECRET });

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.CLIENT_SECRET);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should return the token a function context holds at the time of each call', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const robot: CodedFunctionRobot = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    const sdk = new UiPath(functionContext({ robot }));

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    robot.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    expect(sdk.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(['accessToken', 'getAccessToken'])('sends the renewed %s on the next service request', async (source) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json([]));
    const robot: CodedFunctionRobot = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    if (source === 'getAccessToken') {
      robot.getAccessToken = vi.fn<() => Promise<string>>()
        .mockResolvedValueOnce(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)
        .mockResolvedValueOnce(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    }
    const connections = new Connections(new UiPath(functionContext({ robot })));

    await connections.getAll();
    if (source === 'accessToken') robot.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;
    await connections.getAll();

    expect(fetchSpy.mock.calls.map(([, init]) => new Headers(init?.headers).get(TEST_CONSTANTS.AUTHORIZATION_HEADER)))
      .toEqual([`Bearer ${TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN}`, `Bearer ${TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN}`]);
  });

  it('should honor an explicit token update on a client created from context', async () => {
    const robot: { accessToken: string } = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    const sdk = new UiPath(functionContext({ robot }));
    sdk.updateToken({ type: 'secret', token: TEST_CONSTANTS.CLIENT_SECRET });
    robot.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    expect(sdk.getToken()).toBe(TEST_CONSTANTS.CLIENT_SECRET);
    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.CLIENT_SECRET);
  });

  it.each([undefined, TEST_CONSTANTS.CLIENT_SECRET])('should use the configured fallback when a renewed token clears (%s)', async (fallback) => {
    if (fallback) {
      process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL;
      process.env[UiPathEnvVars.ACCESS_TOKEN] = fallback;
    }
    const robot: CodedFunctionRobot = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    const sdk = new UiPath(functionContext({ robot }));
    robot.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;
    expect(sdk.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    robot.accessToken = null;

    expect(sdk.getToken()).toBe(fallback);
    expect(sdk.isAuthenticated()).toBe(Boolean(fallback));
    if (fallback) {
      await expect(sdk.getValidToken()).resolves.toBe(fallback);
    } else {
      await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
      await expect(sdk.getValidToken()).rejects.toThrow(
        `ctx.robot.accessToken is null (or set ${UiPathEnvVars.ACCESS_TOKEN}, with ${UiPathEnvVars.BASE_URL} naming the origin of ctx.platform.baseUrl)`,
      );
    }
  });

  it('should not fall back to an environment token set for another host when a renewed token clears', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL_WITH_PORT;
    process.env[UiPathEnvVars.ACCESS_TOKEN] = TEST_CONSTANTS.CLIENT_SECRET;
    const robot: CodedFunctionRobot = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    const sdk = new UiPath(functionContext({ robot }));
    robot.accessToken = null;

    expect(sdk.getToken()).toBeUndefined();
    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
    await expect(sdk.getValidToken()).rejects.toThrow(
      `${UiPathEnvVars.ACCESS_TOKEN} is used only when ${UiPathEnvVars.BASE_URL} names the origin of ctx.platform.baseUrl`,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should ask a function context that can renew its token before each request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const getAccessToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)
      .mockResolvedValueOnce(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    const sdk = new UiPath(functionContext({ robot: { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, getAccessToken } }));

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);

    expect(getAccessToken).toHaveBeenCalledTimes(2);
    expect(getAccessToken).toHaveBeenCalledWith();
    expect(sdk.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should report a failed renewal as an AuthenticationError and not fall back to the environment token', async () => {
    process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL;
    process.env[UiPathEnvVars.ACCESS_TOKEN] = TEST_CONSTANTS.CLIENT_SECRET;
    const expiry = new Error('The job\'s access token expired and the host did not issue a new one.');
    const getAccessToken = vi.fn(async (): Promise<string> => {
      throw expiry;
    });
    const sdk = new UiPath(functionContext({ robot: { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, getAccessToken } }));

    const rejection = sdk.getValidToken();
    await expect(rejection).rejects.toBeInstanceOf(AuthenticationError);
    await expect(rejection).rejects.toThrow(
      'Could not get an access token for this call: The job\'s access token expired and the host did not issue a new one.',
    );
    await expect(rejection).rejects.toHaveProperty('cause', expiry);
  });

  it('should send the getter\'s last token while it is unexpired when later requests for one fail, warning once per failure streak', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const renewed = createTestJwt({ exp: Math.floor((Date.now() + HOUR_MS) / 1000) });
    const failure = new Error('A recent access token request failed; calls without scopes reject for up to 30 s.');
    const getAccessToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce(renewed)
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(renewed)
      .mockRejectedValueOnce(failure);
    const sdk = new UiPath(functionContext({ robot: { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, getAccessToken } }));

    for (let call = 0; call < 5; call += 1) {
      await expect(sdk.getValidToken()).resolves.toBe(renewed);
    }

    expect(getAccessToken).toHaveBeenCalledTimes(5);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ctx.robot.getAccessToken() failed'), failure);
  });

  it('should send the context\'s unexpired token when the getter fails before it ever answers', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const started = createTestJwt({ exp: Math.floor((Date.now() + HOUR_MS) / 1000) });
    const getAccessToken = vi.fn(async (): Promise<string> => {
      throw new Error('The host did not answer the access token request.');
    });
    const sdk = new UiPath(functionContext({ robot: { accessToken: started, getAccessToken } }));

    await expect(sdk.getValidToken()).resolves.toBe(started);
  });

  it('should fail a call when the getter fails and its last token has expired', async () => {
    const failure = new Error('The host did not answer the access token request.');
    const getAccessToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce(createTestJwt({ exp: Math.floor((Date.now() - HOUR_MS) / 1000) }))
      .mockRejectedValueOnce(failure);
    const started = createTestJwt({ exp: Math.floor((Date.now() + HOUR_MS) / 1000) });
    const sdk = new UiPath(functionContext({ robot: { accessToken: started, getAccessToken } }));
    await sdk.getValidToken();

    const rejection = sdk.getValidToken();
    await expect(rejection).rejects.toBeInstanceOf(AuthenticationError);
    await expect(rejection).rejects.toHaveProperty('cause', failure);
  });

  it.each([
    ['an empty string', ''],
    ['a value that is not a string', 42],
  ])('should fail a call when the function context\'s getter answers with %s', async (_answer, value) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const getAccessToken = vi.fn().mockResolvedValue(value);
    const sdk = new UiPath(functionContext({ robot: { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, getAccessToken } }));

    const rejection = sdk.getValidToken();
    await expect(rejection).rejects.toBeInstanceOf(AuthenticationError);
    await expect(rejection).rejects.toThrow(
      'Could not get an access token for this call: ctx.robot.getAccessToken() answered with no token.',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should use the environment token without asking a function context that holds no token', async () => {
    process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL;
    process.env[UiPathEnvVars.ACCESS_TOKEN] = TEST_CONSTANTS.CLIENT_SECRET;
    const getAccessToken = vi.fn(async (): Promise<string> => {
      throw new Error('No access token: this invocation has none and no host to ask for one.');
    });
    const sdk = new UiPath(functionContext({ robot: { accessToken: null, getAccessToken } }));

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.CLIENT_SECRET);
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it('should follow a token the runtime renews in place through a getter that reads it', async () => {
    const robot: CodedFunctionRobot = { accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN };
    robot.getAccessToken = async () => robot.accessToken ?? '';
    const sdk = new UiPath(functionContext({ robot }));
    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    robot.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    expect(sdk.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should keep sending the getter\'s token, and report it, when code assigns ctx.robot.accessToken', async () => {
    const robot: CodedFunctionRobot = {
      accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      getAccessToken: async () => TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN,
    };
    const sdk = new UiPath(functionContext({ robot }));
    await sdk.getValidToken();

    robot.accessToken = TEST_CONSTANTS.CLIENT_SECRET;

    expect(sdk.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should return the environment token when the function context holds none', async () => {
    process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL;
    process.env[UiPathEnvVars.ACCESS_TOKEN] = TEST_CONSTANTS.CLIENT_SECRET;
    const sdk = new UiPath(functionContext({ robot: { accessToken: null } }));

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.CLIENT_SECRET);
  });

  it('should return the current token without a request while no renewal is due', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken: REFRESH_TOKEN,
      expiresAt: new Date(Date.now() + HOUR_MS),
    });

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should renew a token that is about to expire and return the new one', async () => {
    const fetchSpy = mockRefreshResponse();
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken: REFRESH_TOKEN,
      expiresAt: new Date(Date.now() + TOKEN_EXPIRY_BUFFER_MS / 2),
    });

    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    const [url, init] = fetchSpy.mock.calls[0];
    const body = new URLSearchParams(String(init?.body));
    expect(String(url)).toContain(IDENTITY_ENDPOINTS.TOKEN);
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe(REFRESH_TOKEN);
    // getToken() reads the renewed token afterwards: both getters share one session.
    expect(sdk.getToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should renew an expired token and return the new one', async () => {
    mockRefreshResponse();
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken: REFRESH_TOKEN,
      expiresAt: new Date(Date.now() - 1000),
    });

    expect(sdk.getToken()).toBeUndefined();
    await expect(sdk.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should share one renewal between calls made at the same time', async () => {
    const fetchSpy = mockRefreshResponse();
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken: REFRESH_TOKEN,
      expiresAt: new Date(Date.now() - 1000),
    });

    const tokens = await Promise.all([sdk.getValidToken(), sdk.getValidToken(), sdk.getValidToken()]);

    expect(tokens).toEqual(Array(3).fill(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should reject with an AuthenticationError when the instance has no configuration', async () => {
    const sdk = new UiPath();

    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should reject with an AuthenticationError before sign-in', async () => {
    const sdk = createOAuthSdk();

    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should reject with an AuthenticationError when an expired token has no refresh token', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should reject with an AuthenticationError when the renewal is rejected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'content-type': 'application/json' } })
    );
    const sdk = createOAuthSdk();
    sdk.updateToken({
      token: TEST_CONSTANTS.EXPIRED_ACCESS_TOKEN,
      type: 'oauth',
      refreshToken: REFRESH_TOKEN,
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });
});
