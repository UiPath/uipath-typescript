import { afterEach, describe, expect, it, vi } from 'vitest';
import { licensingHeaders } from '@/core/context/licensing';
import { LICENSING_CONTEXT_TEST_CONSTANTS as C } from '@tests/utils/constants/licensing';
import { TRACE_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

const HOST_KEY = Symbol.for(TRACE_TEST_CONSTANTS.HOST_KEY);

function installHost(licensing: unknown): void {
  Reflect.set(globalThis, HOST_KEY, {
    capability: (name: string, major: number) => (name === C.CAPABILITY && major === C.CAPABILITY_MAJOR ? licensing : undefined),
  });
}

describe('licensingHeaders', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, HOST_KEY);
    vi.restoreAllMocks();
  });

  it('sends the licensing context the host reports for a call to the platform', () => {
    installHost({ current: () => C.LICENSING_CONTEXT });

    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({ [C.HEADER]: C.LICENSING_CONTEXT });
  });

  it('asks the host on every call, so each invocation gets its own licensing context', () => {
    const current = vi.fn().mockReturnValueOnce(C.LICENSING_CONTEXT).mockReturnValueOnce(undefined);
    installHost({ current });

    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({ [C.HEADER]: C.LICENSING_CONTEXT });
    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({});
  });

  it('sends nothing without a host, without the capability, or with a malformed one', () => {
    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({});
    installHost(undefined);
    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({});
    installHost({ current: C.LICENSING_CONTEXT });
    expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({});
  });

  it('sends nothing while the host reports no licensing context, a blank one or a non-string', () => {
    for (const value of C.UNUSABLE_VALUES) {
      installHost({ current: () => value });
      expect(licensingHeaders(C.API_URL, C.API_BASE_URL)).toEqual({});
    }
  });

  it('sends nothing to another origin', () => {
    installHost({ current: () => C.LICENSING_CONTEXT });

    expect(licensingHeaders(C.OTHER_ORIGIN_URL, C.API_BASE_URL)).toEqual({});
  });
});
