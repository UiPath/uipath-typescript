import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callPlacement, currentInvocation, invocationAccessToken } from '@/core/host/invocation';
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

describe('callPlacement', () => {
  it('reports no host when none is installed', () => {
    expect(callPlacement()).toEqual({ kind: 'unhosted' });
  });

  it('returns the running invocation', () => {
    const { scope } = testInvocation(
      { ...TEST_PLATFORM, folderKey: TEST_CONSTANTS.FOLDER_KEY },
      TEST_CONSTANTS.ROBOT_KEY,
      TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
    );
    serve({ invocation: { current: () => scope } });

    expect(callPlacement()).toEqual({ kind: 'invocation', invocation: scope });
    expect(currentInvocation()).toBe(scope);
  });

  it('returns an invocation that carries neither platform nor robot', () => {
    const { scope } = testInvocation(null, null, undefined);
    serve({ invocation: { current: () => scope } });

    expect(currentInvocation()).toBe(scope);
  });

  it.each([undefined, null])('places a call outside any invocation when the host answers %s', (answer) => {
    serve({ invocation: { current: () => answer, completed: () => false } });

    expect(callPlacement()).toEqual({ kind: 'outside' });
    expect(currentInvocation()).toBeUndefined();
  });

  it('places a call started by an invocation that has completed', () => {
    serve({ invocation: { current: () => undefined, completed: () => true } });

    expect(callPlacement()).toEqual({ kind: 'completed' });
  });

  it('places a call outside any invocation when the host cannot say whether one completed', () => {
    for (const completed of [undefined, () => INVOCATION_TEST_CONSTANTS.NOT_A_BOOLEAN, failing]) {
      serve({ invocation: { current: () => undefined, completed } });

      expect(callPlacement()).toEqual({ kind: 'outside' });
    }
  });

  it('reports a host without the invocation capability as unsupported', () => {
    for (const invocation of [undefined, {}]) {
      serve({ invocation });

      expect(callPlacement()).toEqual({ kind: 'unsupported' });
    }
  });

  it('reports an answer that is not an invocation as unreadable', () => {
    serve({
      invocation: {
        current: () => ({ platform: { ...TEST_PLATFORM, tenantId: INVOCATION_TEST_CONSTANTS.NOT_A_TENANT_ID }, robot: null }),
      },
    });

    expect(callPlacement()).toEqual({ kind: 'unreadable', reason: expect.stringContaining('shape') });
    expect(currentInvocation()).toBeUndefined();
  });

  it('reports a host that throws answering as unreadable', () => {
    serve({ invocation: { current: failing } });

    expect(callPlacement()).toEqual({ kind: 'unreadable', reason: INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE });
  });

  it('reports a value in the host slot that is not a host as unreadable', () => {
    Reflect.set(globalThis, HOST_KEY, INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE);

    expect(callPlacement()).toEqual({ kind: 'unreadable', reason: expect.stringContaining('not a UiPath host') });
  });
});

describe('invocationAccessToken', () => {
  it('throws when no host is installed', () => {
    expect(() => invocationAccessToken()).toThrow('not a UiPath host');
  });

  it('returns the token the host gives at the time of each call', () => {
    let token: string = TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
    serve({ auth: { accessToken: () => token } });

    expect(invocationAccessToken()).toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    token = TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN;

    expect(invocationAccessToken()).toBe(TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN);
  });

  it('returns undefined when the invocation has no token', () => {
    serve({ auth: { accessToken: () => undefined } });

    expect(invocationAccessToken()).toBeUndefined();
  });

  it('throws when the host has no auth@1', () => {
    serve({});

    expect(() => invocationAccessToken()).toThrow('no auth@1');
  });

  it('throws for an answer that is not a string', () => {
    serve({ auth: { accessToken: () => INVOCATION_TEST_CONSTANTS.NOT_A_TENANT_ID } });

    expect(() => invocationAccessToken()).toThrow('shape');
  });

  it.each(['', '   '])('throws for a blank answer %j', (blank) => {
    serve({ auth: { accessToken: () => blank } });

    expect(() => invocationAccessToken()).toThrow('blank');
  });

  it('throws when the host throws answering', () => {
    serve({ auth: { accessToken: failing } });

    expect(() => invocationAccessToken()).toThrow(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE);
  });
});
