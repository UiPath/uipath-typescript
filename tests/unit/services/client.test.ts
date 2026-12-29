/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UiPath as CoreUiPath, ValidationError } from '@/core';
import { UiPathEnvVars } from '@/core/config/environment';
import { SDKInternalsRegistry } from '@/core/internals';
import { BaseService } from '@/services/base';
import { UiPath } from '@/services/client';
import { Connections } from '@/services/integration-service';
import { CaseInstances } from '@/services/maestro/cases';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { ASSET_TEST_CONSTANTS } from '@tests/utils/constants/assets';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { NOTIFICATION_TEST_CONSTANTS } from '@tests/utils/constants/notification';
import { clearContractEnv } from '@tests/utils/env-contract';
import { functionContext, TEST_PLATFORM } from '@tests/utils/function-context';

// Check the public aliases, excluding internal services and legacy *Service exports.
const modules = import.meta.glob<Record<string, unknown>>([
  '@/services/**/index.ts',
  '!@/services/agenthub/index.ts',
  '!@/services/maestro/business-apps/index.ts',
  '!@/services/notification/index.ts',
  '!@/services/orchestrator/du-module/index.ts',
  '!@/services/platform/tenants/index.ts',
  '!@/services/orchestrator/triggers/index.ts',
], { eager: true });
const services = new Map(Object.values(modules).flatMap(module => Object.entries(module))
  .filter(([name, value]) => !name.endsWith('Service') && name !== 'UserSettings'
    && typeof value === 'function' && value.prototype instanceof BaseService));
const propertyNames: Record<string, string> = {
  Exchanges: 'conversationExchanges',
  Feedback: 'agentFeedback',
  Messages: 'conversationMessages',
  Settings: 'platformSettings',
};
const propertyOf = (name: string) => propertyNames[name] ?? name[0].toLowerCase() + name.slice(1);

describe('UiPath service properties', () => {
  let restoreEnv: () => void;

  beforeEach(() => {
    restoreEnv = clearContractEnv();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    restoreEnv();
  });

  it.each([...services])('provides one %s per client', (name, Service) => {
    const key = propertyOf(name);
    const first = new UiPath(functionContext());
    const second = new UiPath(functionContext());
    const service = Reflect.get(first, key);
    expect(service).toBeInstanceOf(Service);
    expect(Reflect.get(first, key)).toBe(service);
    expect(Reflect.get(second, key)).not.toBe(service);
  });

  it('exposes a property for the public services only', () => {
    const properties = Object.entries(Object.getOwnPropertyDescriptors(UiPath.prototype))
      .filter(([, descriptor]) => descriptor.get)
      .map(([property]) => property);
    expect(properties.sort()).toEqual([...services.keys()].map(propertyOf).sort());
  });

  it('creates services only on first access and leaves the modular client unchanged', () => {
    const sdk = new UiPath(functionContext());
    expect(sdk).toBeInstanceOf(CoreUiPath);
    expect(new CoreUiPath(functionContext())).not.toHaveProperty('connections');
    const lookup = vi.spyOn(SDKInternalsRegistry, 'get');
    const connections = sdk.connections;
    expect(connections).toBeInstanceOf(Connections);
    expect(sdk.connections).toBe(connections);
    expect(lookup).toHaveBeenCalledExactlyOnceWith(sdk);
    expect(Object.keys(sdk)).not.toContain('connections');
  });

  it('retries construction when configuration becomes available', async () => {
    const sdk = new UiPath();
    expect(() => sdk.connections).toThrow('never configured');
    vi.stubEnv(UiPathEnvVars.BASE_URL, TEST_CONSTANTS.BASE_URL);
    vi.stubEnv(UiPathEnvVars.ORG_NAME, TEST_CONSTANTS.ORGANIZATION_ID);
    vi.stubEnv(UiPathEnvVars.TENANT_NAME, TEST_CONSTANTS.TENANT_ID);
    vi.stubEnv(UiPathEnvVars.ACCESS_TOKEN, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    await sdk.initialize();
    expect(sdk.connections).toBeInstanceOf(Connections);
  });

  it('keeps a separately configured service independent of the default', async () => {
    const sdk = new UiPath(functionContext());
    const custom = new CaseInstances(sdk, { useCaseAppRoutes: true });
    expect(custom).not.toBe(sdk.caseInstances);
    await expect(custom.getAll()).rejects.toThrow(ValidationError);
  });

  it('uses the current token on a cached service and a separately constructed one', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json([]));
    vi.stubGlobal('fetch', fetch);
    const sdk = new UiPath(functionContext());
    const connections = sdk.connections;
    const separate = new Connections(sdk);
    sdk.updateToken({ token: TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN, type: 'secret' });

    await Promise.all([connections.getAll(), separate.getAll()]);

    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [, init] of fetch.mock.calls) {
      expect(new Headers(init?.headers).get(TEST_CONSTANTS.AUTHORIZATION_HEADER))
        .toBe(`Bearer ${TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN}`);
    }
  });

  it('keeps the tenant, folder and token of each client when callbacks run together', async () => {
    const requests: Request[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      return Response.json({ value: [{ Id: ASSET_TEST_CONSTANTS.ASSET_ID, Name: ASSET_TEST_CONSTANTS.ASSET_NAME }] });
    });
    const contexts = [
      { tenantId: TEST_CONSTANTS.TENANT_ID, folderKey: TEST_CONSTANTS.FOLDER_KEY, accessToken: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN },
      { tenantId: NOTIFICATION_TEST_CONSTANTS.TENANT_ID, folderKey: ASSET_TEST_CONSTANTS.FOLDER_KEY, accessToken: TEST_CONSTANTS.REFRESHED_ACCESS_TOKEN },
    ];
    const callbacks = contexts.map(({ tenantId, folderKey, accessToken }) => {
      const sdk = new UiPath(functionContext({ platform: { ...TEST_PLATFORM, tenantId, folderKey }, robot: { accessToken } }));
      return () => sdk.assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME);
    });

    await Promise.all(callbacks.map(call => call()));

    expect(requests).toHaveLength(2);
    for (const { tenantId, folderKey, accessToken } of contexts) {
      const request = requests.find(req => req.url.includes(`/${TEST_PLATFORM.orgId}/${tenantId}/`));
      expect(request?.headers.get(FOLDER_KEY)).toBe(folderKey);
      expect(request?.headers.get(TEST_CONSTANTS.AUTHORIZATION_HEADER)).toBe(`Bearer ${accessToken}`);
    }
  });
});
