import { describe, it, expect } from 'vitest';
import { TokenManager } from '@/core/auth/token-manager';
import { ExecutionContext } from '@/core/context/execution';
import { AuthenticationError } from '@/core/errors';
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
  const manager = new TokenManager(new ExecutionContext(), CONFIG, false, readSecret);
  manager.setToken({ token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN, type: 'secret' });
  return manager;
}

describe('TokenManager with a secret reader', () => {
  it('should return the secret the reader gives at the time of each call', async () => {
    let current: string = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    const manager = createSecretManager(() => current);

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    current = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should return the stored secret while the reader returns undefined', async () => {
    const manager = createSecretManager(() => undefined);

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should return the stored token of an OAuth session, whatever the reader gives', async () => {
    const manager = new TokenManager(new ExecutionContext(), CONFIG, false, () => TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    manager.setToken({
      token: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
      type: 'oauth',
      expiresAt: new Date(Date.now() + HOUR_MS),
    });

    await expect(manager.getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('should reject with an AuthenticationError when no secret was stored', async () => {
    const manager = new TokenManager(new ExecutionContext(), CONFIG, false, () => TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);

    await expect(manager.getValidToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('should report the secret the reader gives from getToken()', () => {
    let current: string = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    const manager = createSecretManager(() => current);

    current = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    expect(manager.getToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('should report the stored secret from getToken() while the reader returns undefined', () => {
    const manager = createSecretManager(() => undefined);

    expect(manager.getToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });
});
