import { afterEach, describe, expect, it, vi } from 'vitest';
import { TelemetryClient } from '@uipath/core-telemetry';
import { invocationClient } from '@/core/host/invocation-client';
import { track, trackEvent } from '@/core/telemetry';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { TEST_PLATFORM } from '@tests/utils/function-context';
import { OTHER_PLATFORM, installTestHost, testInvocation, uninstallTestHost } from '@tests/utils/invocation-host';
import { createTestJwt, TEST_USER_ID } from '@tests/utils/jwt';

describe('invocation telemetry', () => {
  afterEach(() => {
    uninstallTestHost();
    vi.restoreAllMocks();
  });

  it('should send each event to the client initialized with its tenant and user', async () => {
    const host = installTestHost();
    const initialize = vi.spyOn(TelemetryClient.prototype, 'initialize').mockImplementation(() => {});
    const setUser = vi.spyOn(TelemetryClient.prototype, 'setUserId').mockImplementation(() => {});
    const emit = vi.spyOn(TelemetryClient.prototype, 'track').mockImplementation(() => {});
    const first = testInvocation(TEST_PLATFORM, null, createTestJwt({ sub: TEST_USER_ID }));
    const second = testInvocation(OTHER_PLATFORM, null, createTestJwt({ sub: INVOCATION_TEST_CONSTANTS.OTHER_USER_ID }));
    const tracked = track('Assets.GetByName')(() => {});

    await Promise.all([host.run(first, invocationClient), host.run(second, invocationClient)]);
    host.run(first, tracked);
    host.run(second, tracked);
    trackEvent('Outside');

    const [firstClient, secondClient, outsideClient] = emit.mock.contexts.slice(-3);
    expect(new Set([firstClient, secondClient, outsideClient]).size).toBe(3);
    for (const [client, platform, user] of [
      [firstClient, TEST_PLATFORM, TEST_USER_ID],
      [secondClient, OTHER_PLATFORM, INVOCATION_TEST_CONSTANTS.OTHER_USER_ID],
    ] as const) {
      expect(initialize.mock.calls[initialize.mock.contexts.indexOf(client)][0].context)
        .toMatchObject({ orgId: platform.orgId, tenantId: platform.tenantId });
      expect(setUser.mock.calls[setUser.mock.contexts.indexOf(client)]).toEqual([user]);
      expect(emit.mock.calls.filter((_, i) => emit.mock.contexts[i] === client).map(([name]) => name))
        .toEqual(['Sdk.Auth', 'Assets.GetByName']);
    }
  });
});
