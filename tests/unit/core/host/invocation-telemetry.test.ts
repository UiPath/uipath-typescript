import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrCreateClient, TelemetryClient } from '@uipath/core-telemetry';
import type { TelemetryAttributes } from '@uipath/core-telemetry';
import { ValidationError } from '@/core/errors/validation';
import { invocationClient } from '@/core/host/invocation-client';
import { track, trackEvent } from '@/core/telemetry';
import { CLOUD_ROLE_NAME, TENANT_ATTRIBUTES, UNKNOWN_ATTRIBUTE } from '@/core/telemetry/constants';
import { UiPath } from '@/core/uipath';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { clearContractEnv, setContractEnv } from '@tests/utils/env-contract';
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

function otherTenantClient(): UiPath {
  return new UiPath({
    baseUrl: OTHER_PLATFORM.baseUrl,
    orgName: OTHER_PLATFORM.orgId,
    tenantName: OTHER_PLATFORM.tenantId,
    secret: createTestJwt({ sub: INVOCATION_TEST_CONSTANTS.OTHER_USER_ID }),
  });
}

const OTHER_TENANT_CLIENTS: Record<string, () => UiPath> = {
  'configured for another tenant': otherTenantClient,
  'built from another tenant\'s context': () => new UiPath(functionContext({
    platform: OTHER_PLATFORM,
    robot: { accessToken: createTestJwt({ sub: INVOCATION_TEST_CONSTANTS.OTHER_USER_ID }) },
  })),
};

// Any trace of the other tenant's client in what the events sent: its host, org, tenant or user.
function mentionsOtherTenant(emit: ReturnType<typeof spyOnTelemetry>['emit']): boolean {
  const sent = JSON.stringify(emit.mock.calls);
  return [OTHER_PLATFORM.baseUrl, OTHER_PLATFORM.orgId, OTHER_PLATFORM.tenantId, INVOCATION_TEST_CONSTANTS.OTHER_USER_ID]
    .some((value) => sent.includes(value));
}

function labelsOf(emit: ReturnType<typeof spyOnTelemetry>['emit']) {
  return emit.mock.calls.map(([name, , extra]) => ({
    name,
    organization: extra?.[TENANT_ATTRIBUTES.ORGANIZATION_ID],
    tenant: extra?.[TENANT_ATTRIBUTES.TENANT_ID],
    user: extra?.[TENANT_ATTRIBUTES.USER_ID],
  }));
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

  it.each(Object.keys(OTHER_TENANT_CLIENTS).flatMap((kind) => [[kind, 'before'], [kind, 'after']]))(
    'should label every event of an invocation with the tenant and user its host names when the handler builds a client %s %s its first scoped call',
    async (kind, order) => {
      const host = installTestHost();
      const { emit } = spyOnTelemetry();
      const invocation = testInvocation(TEST_PLATFORM, null, createTestJwt({ sub: TEST_USER_ID }));

      await host.run(invocation, async () => {
        trackEvent('First');
        if (order === 'before') OTHER_TENANT_CLIENTS[kind]();
        await invocationClient();
        if (order === 'after') OTHER_TENANT_CLIENTS[kind]();
        trackEvent('Inside');
      });

      const events = labelsOf(emit);
      expect(events.map(({ name }) => name)).toEqual(expect.arrayContaining(['First', 'Sdk.Auth', 'Inside']));
      for (const event of events) {
        expect(event).toMatchObject({ organization: TEST_PLATFORM.orgId, tenant: TEST_PLATFORM.tenantId, user: TEST_USER_ID });
      }
      expect(mentionsOtherTenant(emit)).toBe(false);
    },
  );

  it('should label no user on the events of an invocation whose token names none', async () => {
    const host = installTestHost();
    const { emit } = spyOnTelemetry();

    await host.run(testInvocation(TEST_PLATFORM, null, createTestJwt({})), async () => {
      await invocationClient();
      otherTenantClient();
      trackEvent('Inside');
    });

    expect(new Set(labelsOf(emit).map(({ user }) => user))).toEqual(new Set([UNKNOWN_ATTRIBUTE]));
    expect(mentionsOtherTenant(emit)).toBe(false);
  });

  it.each(Object.keys(OTHER_TENANT_CLIENTS))(
    'should label no tenant on the events of an invocation whose host names none, though the handler first builds a client %s',
    async (kind) => {
      const restoreEnv = clearContractEnv();
      try {
        setContractEnv();
        const host = installTestHost();
        const { emit } = spyOnTelemetry();

        await host.run(testInvocation(null, null, createTestJwt({})), async () => {
          OTHER_TENANT_CLIENTS[kind]();
          trackEvent('Before');
          await expect(invocationClient()).rejects.toThrow(ValidationError);
          trackEvent('Inside');
        });

        const events = labelsOf(emit);
        expect(events.map(({ name }) => name)).toEqual(expect.arrayContaining(['Before', 'Inside']));
        for (const event of events) {
          expect(event).toMatchObject({ organization: UNKNOWN_ATTRIBUTE, tenant: UNKNOWN_ATTRIBUTE, user: UNKNOWN_ATTRIBUTE });
        }
        expect(mentionsOtherTenant(emit)).toBe(false);
      } finally {
        restoreEnv();
      }
    },
  );

  it('should send an invocation\'s event without a user when its host cannot answer for the token', () => {
    const host = installTestHost({ auth: { accessToken: () => { throw new Error('auth@1 failed'); } } });
    const { emit } = spyOnTelemetry();

    host.run(testInvocation(TEST_PLATFORM, null, createTestJwt({ sub: TEST_USER_ID })), () => trackEvent('Inside'));

    expect(labelsOf(emit)).toEqual([
      { name: 'Inside', organization: TEST_PLATFORM.orgId, tenant: TEST_PLATFORM.tenantId, user: UNKNOWN_ATTRIBUTE },
    ]);
  });

  it('should label an invocation\'s events with no cloud URL, and no warning, when its host names a base URL that is not http(s)', () => {
    const host = installTestHost();
    const { emit } = spyOnTelemetry();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    host.run(testInvocation({ ...TEST_PLATFORM, baseUrl: 'ftp://cloud.uipath.com' }, null, undefined), () => trackEvent('Inside'));

    expect(emit.mock.calls[0][2]?.[TENANT_ATTRIBUTES.CLOUD_URL]).toBe(UNKNOWN_ATTRIBUTE);
    expect(emit.mock.calls[0][2]?.[TENANT_ATTRIBUTES.TENANT_ID]).toBe(TEST_PLATFORM.tenantId);
    expect(warn).not.toHaveBeenCalled();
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

  it('should report nothing when the host cannot say which invocation is running', () => {
    Reflect.set(globalThis, Symbol.for(INVOCATION_TEST_CONSTANTS.HOST_KEY), {
      capability: (name: string): unknown => (name === 'invocation'
        ? { current: (): never => { throw new Error(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE); } }
        : undefined),
    });
    const { emit } = spyOnTelemetry();

    trackEvent('Unplaced');

    expect(emit).not.toHaveBeenCalled();
  });
});
