import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationError } from '@/core/errors/authentication';
import { ValidationError } from '@/core/errors/validation';
import { invocationClient } from '@/core/host/invocation-client';
import { UiPathEnvVars } from '@/core/config/environment';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { clearContractEnv, setContractEnv } from '@tests/utils/env-contract';
import { TEST_PLATFORM } from '@tests/utils/function-context';
import type { CodedFunctionPlatform } from '@/core/config/function-context';
import {
  OTHER_PLATFORM,
  installHostWithoutInvocations,
  installTestHost,
  testInvocation,
  uninstallTestHost,
  type TestInvocation,
} from '@tests/utils/invocation-host';

// The UiPath instances and their auth are real here; the network is never reached.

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
      setContractEnv();
      const host = installTestHost();
      const first = testInvocation(TEST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
      const second = testInvocation(OTHER_PLATFORM, null, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);
      const client = await host.run(first, invocationClient);

      await expect(host.run(second, () => client.getValidToken())).rejects.toThrow(AuthenticationError);
      await expect(client.getValidToken()).rejects.toThrow(AuthenticationError);
    });

    it('should build a client once the host supplies a token that an earlier call lacked', async () => {
      setContractEnv();
      const host = installTestHost();
      const invocation = testInvocation(OTHER_PLATFORM, null, undefined);

      await expect(host.run(invocation, invocationClient)).rejects.toThrow(ValidationError);

      invocation.accessToken = INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN;
      const client = await host.run(invocation, invocationClient);

      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);
    });
  });

  describe('inside an invocation that names no platform', () => {
    it('should run on the environment and never send the invocation\'s own token there', async () => {
      setContractEnv();
      const host = installTestHost();
      const invocation = testInvocation(null, null, undefined);
      const client = await host.run(invocation, invocationClient);

      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);

      invocation.accessToken = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;

      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);
      await expect(host.run(invocation, invocationClient)).rejects.toThrow(ValidationError);
    });

    it('should refuse an invocation that has a token, even with a complete environment', async () => {
      setContractEnv();
      const host = installTestHost();

      const call = host.run(testInvocation(null, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN), invocationClient);

      await expect(call).rejects.toThrow(ValidationError);
      await expect(call).rejects.toThrow('null ctx.platform');
    });

    it('should keep the invocation\'s token off the environment\'s coordinates if the host names a platform later', async () => {
      setContractEnv();
      const host = installTestHost();
      const scope: { platform: CodedFunctionPlatform | null; robot: null } = { platform: null, robot: null };
      const invocation: TestInvocation = { scope, accessToken: undefined, completed: false };
      const client = await host.run(invocation, invocationClient);

      scope.platform = TEST_PLATFORM;
      invocation.accessToken = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;

      await expect(host.run(invocation, invocationClient)).resolves.toBe(client);
      await expect(host.run(invocation, () => client.getValidToken())).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);
    });
  });

  describe('inside an invocation whose platform has an unusable coordinate', () => {
    it.each([
      ['baseUrl', { baseUrl: TEST_CONSTANTS.BASE_URL_NON_HTTP }],
      ['orgId', { orgId: '' }],
      ['tenantId', { tenantId: ' ' }],
      ['orgId and tenantId', { orgId: '', tenantId: ' ' }],
    ])('should refuse a blank or invalid %s instead of taking it from the environment', async (field, override) => {
      setContractEnv();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const host = installTestHost();

      const call = host.run(testInvocation({ ...TEST_PLATFORM, ...override }, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN), invocationClient);

      await expect(call).rejects.toThrow(ValidationError);
      await expect(call).rejects.toThrow(`no usable ${field}`);
    });
  });

  describe('after its invocation completes', () => {
    it('should reject a call even with an environment token', async () => {
      setContractEnv();
      const host = installTestHost();
      const invocation = testInvocation(TEST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

      const lateCall = host.run(invocation, async () => {
        await Promise.resolve();
        return invocationClient();
      });
      invocation.completed = true;

      await expect(lateCall).rejects.toThrow(AuthenticationError);
      await expect(lateCall).rejects.toThrow('already completed');
    });
  });

  describe('under a host that names no running invocation', () => {
    it('should reject a call outside a handler even with an environment token', async () => {
      setContractEnv();
      installTestHost();

      const outside = invocationClient();

      await expect(outside).rejects.toThrow(AuthenticationError);
      await expect(outside).rejects.toThrow('outside a function handler');
    });

    it('should name the runtime release a host without invocations needs', async () => {
      setContractEnv();
      installHostWithoutInvocations();

      const unsupported = invocationClient();

      await expect(unsupported).rejects.toThrow(ValidationError);
      await expect(unsupported).rejects.toThrow(INVOCATION_TEST_CONSTANTS.INVOCATION_RUNTIME_VERSION);
    });

    it('should reject a call when the host cannot answer, even with an environment token', async () => {
      setContractEnv();
      const invocation = {
        current: (): never => {
          throw new Error(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE);
        },
      };
      Reflect.set(globalThis, Symbol.for(INVOCATION_TEST_CONSTANTS.HOST_KEY), {
        capability: (name: string): unknown => (name === 'invocation' ? invocation : undefined),
      });

      const unreadable = invocationClient();

      await expect(unreadable).rejects.toThrow(AuthenticationError);
      await expect(unreadable).rejects.toThrow(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE);
    });
  });

  describe('outside a coded function', () => {
    it('should return one client configured from the environment', async () => {
      setContractEnv();

      const client = await invocationClient();

      await expect(invocationClient()).resolves.toBe(client);
      await expect(client.getValidToken()).resolves.toBe(INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN);
    });

    it('should name the environment variables when nothing configures the call, and retry on the next call', async () => {
      const missingConfig = invocationClient();
      await expect(missingConfig).rejects.toBeInstanceOf(ValidationError);
      for (const variable of Object.values(UiPathEnvVars)) {
        await expect(missingConfig).rejects.toThrow(variable);
      }

      setContractEnv();

      expect((await invocationClient()).isInitialized()).toBe(true);
    });
  });
});
