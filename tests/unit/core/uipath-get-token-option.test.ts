import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UiPath } from '@/core/uipath';
import { AuthenticationError } from '@/core/errors';
import { EntityService } from '@/services/data-fabric/entities';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { clearContractEnv } from '@tests/utils/env-contract';

// The auth service and token manager are the real ones; only the network is replaced.
const ORG_GUID = '00000000-0000-4000-8000-000000000001';

const baseConfig = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  orgName: ORG_GUID,
  tenantName: TEST_CONSTANTS.TENANT_ID,
};

const stubEntityRequests = () => {
  const sent: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, init?: { headers?: Record<string, string> }) => {
      sent.push(String(init?.headers?.Authorization));
      return Response.json({ id: 'e', name: 'E', fields: [] });
    })
  );
  return sent;
};

describe('UiPath with a getToken function', () => {
  let restoreEnv: () => void;

  beforeEach(() => {
    // Keeps a UIPATH_* variable on the machine from configuring the instances built here.
    restoreEnv = clearContractEnv();
  });

  afterEach(() => {
    restoreEnv();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should ask getToken for each request and send the token it returns', async () => {
    const sent = stubEntityRequests();
    const getToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockResolvedValue('second');
    const entities = new EntityService(new UiPath({ ...baseConfig, getToken }));

    await entities.getById('entity');
    await entities.getById('entity');

    expect(sent).toEqual(['Bearer first', 'Bearer second']);
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('should ask getToken again for a service built before an earlier request', async () => {
    const sent = stubEntityRequests();
    const getToken = vi.fn<() => Promise<string>>().mockResolvedValue('later');
    const sdk = new UiPath({ ...baseConfig, getToken });
    const early = new EntityService(sdk);

    await new EntityService(sdk).getById('entity');
    await early.getById('entity');

    expect(sent).toEqual(['Bearer later', 'Bearer later']);
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('should return the token from getValidToken without keeping an older one', async () => {
    const getToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockResolvedValue('second');
    const sdk = new UiPath({ ...baseConfig, getToken });

    await expect(sdk.getValidToken()).resolves.toBe('first');
    await expect(sdk.getValidToken()).resolves.toBe('second');
  });

  it('should not keep a token it received from getToken', async () => {
    const sdk = new UiPath({ ...baseConfig, getToken: async () => 'latest' });

    await sdk.getValidToken();

    expect(sdk.getToken()).toBeFalsy();
  });

  it('should not need initialize() or sign-in', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sdk = new UiPath({ ...baseConfig, getToken: async () => 'token' });

    await sdk.initialize();

    expect(sdk.isInitialized()).toBe(true);
    expect(sdk.isAuthenticated()).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should reject with an AuthenticationError when getToken fails', async () => {
    const sdk = new UiPath({ ...baseConfig, getToken: async () => { throw new Error('no session'); } });

    const result = sdk.getValidToken();

    await expect(result).rejects.toBeInstanceOf(AuthenticationError);
    await expect(result).rejects.toThrow('getToken failed: no session');
  });

  it('should reject with an AuthenticationError when getToken returns no token', async () => {
    const sdk = new UiPath({ ...baseConfig, getToken: async () => '' });

    const result = sdk.getValidToken();

    await expect(result).rejects.toBeInstanceOf(AuthenticationError);
    await expect(result).rejects.toThrow('getToken returned no token');
  });

  it('should reject a request when getToken returns none after it returned a token', async () => {
    const getToken = vi.fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockResolvedValue('');
    const sdk = new UiPath({ ...baseConfig, getToken });
    await sdk.getValidToken();

    await expect(sdk.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should prefer getToken over a secret from the environment', async () => {
    process.env.UIPATH_ACCESS_TOKEN = 'env-secret';
    const sdk = new UiPath({ ...baseConfig, getToken: async () => 'from-function' });

    await expect(sdk.getValidToken()).resolves.toBe('from-function');
  });

  it('should reject a configuration with both secret and getToken', () => {
    expect(() => new UiPath({
      ...baseConfig,
      secret: TEST_CONSTANTS.CLIENT_SECRET,
      getToken: async () => 'token',
    })).toThrow('pass either secret or getToken, not both');
  });

  it('should reject a configuration with both getToken and OAuth fields', () => {
    expect(() => new UiPath({
      ...baseConfig,
      getToken: async () => 'token',
      clientId: TEST_CONSTANTS.CLIENT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
      scope: TEST_CONSTANTS.OAUTH_SCOPE,
    })).toThrow('carries both authentication methods');
  });
});
