import { AsyncLocalStorage } from 'node:async_hooks';
import { expect, type vi } from 'vitest';
import type { CodedFunctionPlatform } from '@/core/config/function-context';
import type { HostInvocation } from '@/core/host/invocation';
import { INVOCATION_CLIENTS_KEY } from '@/core/host/invocation-client';
import { INVOCATION_TEST_CONSTANTS } from './constants/invocation';

const HOST_KEY = Symbol.for(INVOCATION_TEST_CONSTANTS.HOST_KEY);

/** A platform other than the default test platform, for a second invocation. */
export const OTHER_PLATFORM: CodedFunctionPlatform = {
  baseUrl: INVOCATION_TEST_CONSTANTS.OTHER_BASE_URL,
  orgId: INVOCATION_TEST_CONSTANTS.OTHER_ORG_ID,
  tenantId: INVOCATION_TEST_CONSTANTS.OTHER_TENANT_ID,
  folderKey: INVOCATION_TEST_CONSTANTS.OTHER_FOLDER_KEY,
};

/** One invocation of the test host, with a token a test may renew and an end a test may reach. */
export interface TestInvocation {
  readonly scope: HostInvocation;
  accessToken: string | undefined;
  completed: boolean;
}

export function testInvocation(
  platform: CodedFunctionPlatform | null,
  robotKey: string | null,
  accessToken: string | undefined,
): TestInvocation {
  return {
    scope: Object.freeze({
      platform: platform && Object.freeze({ ...platform }),
      robot: robotKey === null ? null : Object.freeze({ key: robotKey }),
    }),
    accessToken,
    completed: false,
  };
}

export interface TestHost {
  run<T>(invocation: TestInvocation, fn: () => T): T;
}

/**
 * Installs a test host that answers for the invocation each `run` call starts, until it completes.
 * An `auth` option, even an undefined one, replaces the host's auth@1 capability.
 */
export function installTestHost(options: { auth?: unknown } = {}): TestHost {
  const invocations = new AsyncLocalStorage<TestInvocation>();
  const running = (): TestInvocation | undefined => {
    const invocation = invocations.getStore();
    return invocation?.completed ? undefined : invocation;
  };
  const capabilities = new Map<string, unknown>([
    ['invocation', { current: () => running()?.scope, completed: () => invocations.getStore()?.completed === true }],
    ['auth', 'auth' in options ? options.auth : { accessToken: () => running()?.accessToken }],
  ]);
  Reflect.set(globalThis, HOST_KEY, {
    capability: (name: string, major: number): unknown => (major === 1 ? capabilities.get(name) : undefined),
  });
  return { run: (invocation, fn) => invocations.run(invocation, fn) };
}

/** Installs a host that answers for no capability, as a coded functions runtime older than invocations does. */
export function installHostWithoutInvocations(): void {
  Reflect.set(globalThis, HOST_KEY, { capability: (): unknown => undefined });
}

/** Removes the test host and drops the clients the SDK built, so each test starts with none. */
export function uninstallTestHost(): void {
  Reflect.deleteProperty(globalThis, HOST_KEY);
  Reflect.deleteProperty(globalThis, INVOCATION_CLIENTS_KEY);
}

/** Where a request went and the token it carried. */
export interface SentRequest {
  url: string;
  authorization: string | null;
}

/** The requests a stubbed `fetch` received, in the order it received them. */
export function sentRequests(fetchSpy: ReturnType<typeof vi.fn>): SentRequest[] {
  return fetchSpy.mock.calls.map(([input, init]) => {
    const request = new Request(input, init);
    return { url: request.url, authorization: request.headers.get('Authorization') };
  });
}

/** A request sent to `path` on the platform's tenant with `token`. */
export function sentFor(platform: CodedFunctionPlatform, token: string, path: string): SentRequest {
  return {
    url: expect.stringContaining(`${platform.baseUrl}/${platform.orgId}/${platform.tenantId}${path}`),
    authorization: `Bearer ${token}`,
  };
}
