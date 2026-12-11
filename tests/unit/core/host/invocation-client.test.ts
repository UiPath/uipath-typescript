import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationError } from '@/core/errors/authentication';
import { ValidationError } from '@/core/errors/validation';
import { invocationClient } from '@/core/host/invocation-client';
import { UiPathEnvVars } from '@/core/config/environment';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { clearContractEnv } from '@tests/utils/env-contract';
import { TEST_PLATFORM } from '@tests/utils/function-context';
import { OTHER_PLATFORM, installTestHost, testInvocation, uninstallTestHost } from '@tests/utils/invocation-host';

// The UiPath instances and their auth are real here; the network is never reached.

function configureEnvironment(): void {
  process.env[UiPathEnvVars.BASE_URL] = TEST_CONSTANTS.BASE_URL;
  process.env[UiPathEnvVars.ORG_NAME] = TEST_CONSTANTS.ORGANIZATION_ID;
  process.env[UiPathEnvVars.TENANT_NAME] = TEST_CONSTANTS.TENANT_ID;
  process.env[UiPathEnvVars.ACCESS_TOKEN] = INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN;
}

describe('invocationClient', () => {
  let restoreEnv: () => void;

  beforeEach(() => {
    restoreEnv = clearContractEnv();
  });

  afterEach(() => {
    uninstallTestHost();
    restoreEnv();
    vi.restoreAllMocks();
  });

  describe('inside an invocation', () => {
    it('should return one client per invocation', async () => {
      const host = installTestHost();
      const first = testInvocation(TEST_PLATFORM, TEST_CONSTANTS.ROBOT_KEY, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const second = testInvocation(OTHER_PLATFORM, INVOCATION_TEST_CONSTANTS.OTHER_ROBOT_KEY, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);

      const client = await host.run(first, invocationClient);

      await expect(host.run(first, invocationClient)).resolves.toBe(client);
      await expect(host.run(second, invocationClient)).resolves.not.toBe(client);
    });

    it('should authenticate with the invocation\'s token at each call', async () => {
      const host = installTestHost();
      const invocation = testInvocation(TEST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const client = await host.run(invocation, invocationClient);

      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

      invocation.accessToken = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
    });

    it('should reject a client used outside its invocation even with an environment token', async () => {
      configureEnvironment();
      const host = installTestHost();
      const first = testInvocation(TEST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const second = testInvocation(OTHER_PLATFORM, null, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);
      const client = await host.run(first, invocationClient);

      await expect(host.run(second, () => client.getValidToken())).rejects.toThrow(AuthenticationError);
      await expect(client.getValidToken()).rejects.toThrow(AuthenticationError);
    });
  });

  describe('outside an invocation', () => {
    it('should return one client configured from the environment', async () => {
      configureEnvironment();

      const client = await invocationClient();

      await expect(invocationClient()).resolves.toBe(client);
      await expect(client.getValidToken()).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);
    });

    it('should use the environment when no invocation is running', async () => {
      configureEnvironment();
      installTestHost();

      await expect((await invocationClient()).getValidToken()).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);
    });

    it('should name the environment variables when nothing configures the call, and retry on the next call', async () => {
      const missingConfig = invocationClient();
      await expect(missingConfig).rejects.toBeInstanceOf(ValidationError);
      for (const variable of Object.values(UiPathEnvVars)) {
        await expect(missingConfig).rejects.toThrow(variable);
      }

      configureEnvironment();

      expect((await invocationClient()).isInitialized()).toBe(true);
    });
  });
});
