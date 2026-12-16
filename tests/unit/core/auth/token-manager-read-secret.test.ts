import { describe, it, expect } from 'vitest';
import { TokenManager, type SecretSource } from '@/core/auth/token-manager';
import { ExecutionContext } from '@/core/context/execution';
import { AuthenticationError, ValidationError } from '@/core/errors';
import type { Config } from '@/core/config/config';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';

const HOUR_MS = 60 * 60 * 1000;

const CONFIG: Config = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  orgName: TEST_CONSTANTS.ORGANIZATION_ID,
  tenantName: TEST_CONSTANTS.TENANT_ID,
  secret: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
};

function createSecretManager(readSecret: () => string | undefined): TokenManager {
  return managerWith({ current: readSecret, next: async () => readSecret() });
}

function managerWith(source: SecretSource): TokenManager {
  const manager = new TokenManager(new ExecutionContext(), CONFIG);
  manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'secret' }, source);
  return manager;
}

describe('TokenManager with a secret reader', () => {
  it('should send the secret the source gives for the next request, and report the current one', async () => {
    const manager = managerWith({
      current: () => TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      next: async () => TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN,
    });

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    expect(manager.getToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should reject with an AuthenticationError naming the reason, and keeping it as the cause, when the source fails', async () => {
    const reason = new Error('the host did not answer');
    const manager = managerWith({
      current: () => TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      next: async () => { throw reason; },
    });

    const rejection = manager.getValidToken();
    await expect(rejection).rejects.toBeInstanceOf(AuthenticationError);
    await expect(rejection).rejects.toThrow('Could not get an access token for this call: the host did not answer');
    await expect(rejection).rejects.toHaveProperty('cause', reason);
  });

  it('should pass an SDK error from the source through unchanged', async () => {
    const failure = new ValidationError({ message: 'not this invocation' });
    const manager = managerWith({ current: () => undefined, next: async () => { throw failure; } });

    await expect(manager.getValidToken()).rejects.toBe(failure);
  });

  it('should return the secret the reader gives at the time of each call', async () => {
    let current: string = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    const manager = createSecretManager(() => current);

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    current = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should require a token when the reader returns undefined', async () => {
    const manager = createSecretManager(() => undefined);

    await expect(manager.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should use the OAuth token after replacing a context token', async () => {
    const manager = createSecretManager(() => TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    manager.setToken({
      token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      type: 'oauth',
      expiresAt: new Date(Date.now() + HOUR_MS),
    });

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should reject with an AuthenticationError when no secret was stored', async () => {
    const manager = new TokenManager(new ExecutionContext(), CONFIG);

    await expect(manager.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should report the secret the reader gives from getToken()', () => {
    let current: string = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    const manager = createSecretManager(() => current);

    current = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    expect(manager.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should report a missing token when the reader returns undefined', () => {
    const manager = createSecretManager(() => undefined);

    expect(manager.getToken()).toBeUndefined();
  });
});
