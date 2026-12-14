import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentInvocation, invocationAccessToken, invocationCompleted } from '@/core/host/invocation';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { testInvocation } from '@tests/utils/invocation-host';
import { TEST_PLATFORM } from '@tests/utils/function-context';

const HOST_KEY = Symbol.for(INVOCATION_TEST_CONSTANTS.HOST_KEY);

function serve(capabilities: Record<string, unknown>): void {
  Reflect.set(globalThis, HOST_KEY, { capability: (name: string) => capabilities[name] });
}

function failing(): never {
  throw new Error(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE);
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, HOST_KEY);
  vi.restoreAllMocks();
});

describe('currentInvocation', () => {
  it('returns undefined when no host is installed', () => {
    expect(currentInvocation()).toBeUndefined();
  });

  it('returns the running invocation', () => {
    const { scope } = testInvocation(
      { ...TEST_PLATFORM, folderKey: TEST_CONSTANTS.FOLDER_KEY },
      TEST_CONSTANTS.ROBOT_KEY,
      TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
    );
    serve({ invocation: { current: () => scope } });

    expect(currentInvocation()).toBe(scope);
  });

  it('returns an invocation that carries neither platform nor robot', () => {
    const { scope } = testInvocation(null, null, undefined);
    serve({ invocation: { current: () => scope } });

    expect(currentInvocation()).toBe(scope);
  });

  it('returns undefined when no invocation is running', () => {
    serve({ invocation: { current: () => undefined } });

    expect(currentInvocation()).toBeUndefined();
  });

  it('returns undefined for an answer that is not an invocation', () => {
    serve({
      invocation: {
        current: () => ({ platform: { ...TEST_PLATFORM, tenantId: INVOCATION_TEST_CONSTANTS.NOT_A_TENANT_ID }, robot: null }),
      },
    });

    expect(currentInvocation()).toBeUndefined();
  });

  it('returns undefined for a capability that has no current function', () => {
    serve({ invocation: {} });

    expect(currentInvocation()).toBeUndefined();
  });

  it('warns and returns undefined when the host throws answering', () => {
    serve({ invocation: { current: failing } });

    expect(currentInvocation()).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('current invocation'), expect.any(Error));
  });
});

describe('invocationCompleted', () => {
  it('returns false when no host is installed', () => {
    expect(invocationCompleted()).toBe(false);
  });

  it('returns true when the host says the call\'s invocation completed', () => {
    serve({ invocation: { completed: () => true } });

    expect(invocationCompleted()).toBe(true);
  });

  it('returns false for a capability that has no completed function', () => {
    serve({ invocation: { current: () => undefined } });

    expect(invocationCompleted()).toBe(false);
  });

  it('returns false for an answer that is not a boolean', () => {
    serve({ invocation: { completed: () => INVOCATION_TEST_CONSTANTS.NOT_A_BOOLEAN } });

    expect(invocationCompleted()).toBe(false);
  });

  it('warns and returns false when the host throws answering', () => {
    serve({ invocation: { completed: failing } });

    expect(invocationCompleted()).toBe(false);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('invocation completed'), expect.any(Error));
  });
});

describe('invocationAccessToken', () => {
  it('returns undefined when no host is installed', () => {
    expect(invocationAccessToken()).toBeUndefined();
  });

  it('returns the token the host gives at the time of each call', () => {
    let token = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    serve({ auth: { accessToken: () => token } });

    expect(invocationAccessToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    token = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    expect(invocationAccessToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('returns undefined for an answer that is not a string', () => {
    serve({ auth: { accessToken: () => INVOCATION_TEST_CONSTANTS.NOT_A_TENANT_ID } });

    expect(invocationAccessToken()).toBeUndefined();
  });

  it('warns and returns undefined when the host throws answering', () => {
    serve({ auth: { accessToken: failing } });

    expect(invocationAccessToken()).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('access token'), expect.any(Error));
  });
});
