import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrCreateClient, TelemetryClient } from '@uipath/core-telemetry';
import type { TelemetryAttributes } from '@uipath/core-telemetry';
import { invocationClient } from '@/core/host/invocation-client';
import { track, trackEvent } from '@/core/telemetry';
import { CLOUD_ROLE_NAME, TENANT_ATTRIBUTES } from '@/core/telemetry/constants';
import { UiPath } from '@/core/uipath';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { TEST_PLATFORM, functionContext } from '@tests/utils/function-context';
import { OTHER_PLATFORM, installTestHost, testInvocation, uninstallTestHost } from '@tests/utils/invocation-host';
import { createTestJwt, TEST_USER_ID } from '@tests/utils/jwt';

const sharedClient = getOrCreateClient(CLOUD_ROLE_NAME);

function spyOnTelemetry() {
  return {
    initialize: vi.spyOn(TelemetryClient.prototype, 'initialize').mockImplementation(() => {}),
    setUserId: vi.spyOn(TelemetryClient.prototype, 'setUserId').mockImplementation(() => {}),
    emit: vi.spyOn(TelemetryClient.prototype, 'track').mockImplementation(() => {}),
  };
}

describe('invocation telemetry', () => {
  afterEach(() => {
    uninstallTestHost();
    vi.restoreAllMocks();
  });

  it('should send every event to the process-wide client, each invocation\'s with its own tenant and user', async () => {
    const host = installTestHost();
    const { initialize, setUserId, emit } = spyOnTelemetry();
    const first = testInvocation(TEST_PLATFORM, null, createTestJwt({ sub: TEST_USER_ID }));
    const second = testInvocation(OTHER_PLATFORM, null, createTestJwt({ sub: INVOCATION_TEST_CONSTANTS.OTHER_USER_ID }));
    const tracked = track('Assets.GetByName')(() => {});

    await Promise.all([host.run(first, invocationClient), host.run(second, invocationClient)]);
    host.run(first, tracked);
    host.run(second, tracked);

    expect(new Set(emit.mock.contexts)).toEqual(new Set([sharedClient]));
    for (const [platform, user] of [
      [TEST_PLATFORM, TEST_USER_ID],
      [OTHER_PLATFORM, INVOCATION_TEST_CONSTANTS.OTHER_USER_ID],
    ] as const) {
      const events = emit.mock.calls
        .filter(([, , extra]) => extra?.[TENANT_ATTRIBUTES.TENANT_ID] === platform.tenantId)
        .map(([name, , extra]) => [name, extra?.[TENANT_ATTRIBUTES.ORGANIZATION_ID], extra?.[TENANT_ATTRIBUTES.USER_ID]]);
      expect(events).toEqual([
        ['Sdk.Auth', platform.orgId, user],
        ['Assets.GetByName', platform.orgId, user],
      ]);
    }
    expect(initialize.mock.calls.map(([options]) => options.context)).not.toContainEqual(expect.anything());
    expect(setUserId).not.toHaveBeenCalled();
  });

  it('should send an event made outside any invocation without tenant attributes of its own', () => {
    installTestHost();
    const { emit } = spyOnTelemetry();

    trackEvent('Outside');

    expect(emit.mock.contexts).toEqual([sharedClient]);
    expect(emit.mock.calls[0][2]?.[TENANT_ATTRIBUTES.TENANT_ID]).toBeUndefined();
  });

  it('should report an invocation\'s tenant over the one the shared client was initialized with', () => {
    const host = installTestHost();
    const emitted: TelemetryAttributes[] = [];
    const logger = { emit: ({ attributes }: { attributes: TelemetryAttributes }) => emitted.push(attributes) };
    vi.spyOn(TelemetryClient.prototype, 'initialize').mockImplementation(() => {});
    const restore = Object.fromEntries(['logger', 'telemetryContext'].map(key => [key, Reflect.get(sharedClient, key)]));
    Reflect.set(sharedClient, 'logger', logger);
    Reflect.set(sharedClient, 'telemetryContext', { orgId: OTHER_PLATFORM.orgId, tenantId: OTHER_PLATFORM.tenantId });

    try {
      host.run(testInvocation(TEST_PLATFORM, null, undefined), () => {
        expect(new UiPath(functionContext()).isInitialized()).toBe(true);
        trackEvent('Inside');
      });
    } finally {
      for (const [key, value] of Object.entries(restore)) Reflect.set(sharedClient, key, value);
    }

    expect(emitted.at(-1)).toMatchObject({
      [TENANT_ATTRIBUTES.ORGANIZATION_ID]: TEST_PLATFORM.orgId,
      [TENANT_ATTRIBUTES.TENANT_ID]: TEST_PLATFORM.tenantId,
      [TENANT_ATTRIBUTES.CLOUD_URL]: `${TEST_PLATFORM.baseUrl}/${TEST_PLATFORM.orgId}/${TEST_PLATFORM.tenantId}`,
    });
  });

  it('should report nothing for a call that outlives its invocation', async () => {
    const host = installTestHost();
    const { initialize, setUserId, emit } = spyOnTelemetry();
    const userToken = createTestJwt({ sub: TEST_USER_ID });
    const invocation = testInvocation(TEST_PLATFORM, null, userToken);

    const lateCall = host.run(invocation, async () => {
      await Promise.resolve();
      const sdk = new UiPath(functionContext({ robot: { accessToken: userToken } }));
      trackEvent('Late');
      return sdk.isInitialized();
    });
    invocation.completed = true;

    await expect(lateCall).resolves.toBe(true);
    expect(initialize).not.toHaveBeenCalled();
    expect(setUserId).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});
