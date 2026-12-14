import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invocationScoped } from '@/coded-functions';
import { Assets, AssetService } from '@/services/orchestrator/assets';
import { CaseInstances } from '@/services/maestro/cases';
import { UiPath } from '@/core/uipath';
import { AuthenticationError } from '@/core/errors/authentication';
import { ValidationError } from '@/core/errors/validation';
import { UiPathEnvVars } from '@/core/config/environment';
import type { CodedFunctionPlatform } from '@/core/config/function-context';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { ASSET_TEST_CONSTANTS } from '@tests/utils/constants/assets';
import { INVOCATION_TEST_CONSTANTS } from '@tests/utils/constants/invocation';
import { clearContractEnv, setContractEnv } from '@tests/utils/env-contract';
import { TEST_PLATFORM, functionContext } from '@tests/utils/function-context';
import { OTHER_PLATFORM, installTestHost, testInvocation, uninstallTestHost } from '@tests/utils/invocation-host';

// The UiPath client, its auth and the transport are real here; only the network is replaced.

interface SentRequest {
  url: string;
  authorization: string | null;
  folderKey: string | null;
}

const FIRST_PLATFORM: CodedFunctionPlatform = { ...TEST_PLATFORM, folderKey: TEST_CONSTANTS.FOLDER_KEY };

const sentTo = (platform: CodedFunctionPlatform, token: string): SentRequest => ({
  url: expect.stringContaining(`${platform.baseUrl}/${platform.orgId}/${platform.tenantId}/`),
  authorization: `Bearer ${token}`,
  folderKey: platform.folderKey ?? null,
});

const assets = invocationScoped(Assets);

describe('invocationScoped', () => {
  const requests: SentRequest[] = [];
  let restoreEnv: () => void;

  beforeEach(() => {
    restoreEnv = clearContractEnv();
    requests.length = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push({
        url: request.url,
        authorization: request.headers.get(TEST_CONSTANTS.AUTHORIZATION_HEADER),
        folderKey: request.headers.get(FOLDER_KEY),
      });
      const asset = { Id: ASSET_TEST_CONSTANTS.ASSET_ID, Name: ASSET_TEST_CONSTANTS.ASSET_NAME };
      return new Response(JSON.stringify({ value: [asset] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
  });

  afterEach(() => {
    uninstallTestHost();
    restoreEnv();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('should send each call with the coordinates, folder and token of the invocation that makes it', async () => {
    const host = installTestHost();
    const first = testInvocation(FIRST_PLATFORM, TEST_CONSTANTS.ROBOT_KEY, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
    const second = testInvocation(OTHER_PLATFORM, INVOCATION_TEST_CONSTANTS.OTHER_ROBOT_KEY, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);

    const found = await Promise.all([
      host.run(first, () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME)),
      host.run(second, () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME)),
    ]);

    expect(found.map((asset) => asset.name)).toEqual([ASSET_TEST_CONSTANTS.ASSET_NAME, ASSET_TEST_CONSTANTS.ASSET_NAME]);
    expect(requests).toHaveLength(2);
    expect(requests).toContainEqual(sentTo(FIRST_PLATFORM, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN));
    expect(requests).toContainEqual(sentTo(OTHER_PLATFORM, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN));
  });

  it('should leave a service built with a client acting for that client in any invocation', async () => {
    const explicit = new Assets(new UiPath(functionContext({ platform: FIRST_PLATFORM })));
    const host = installTestHost();
    const other = testInvocation(OTHER_PLATFORM, null, INVOCATION_TEST_CONSTANTS.OTHER_ACCESS_TOKEN);

    await host.run(other, () => explicit.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    expect(requests).toEqual([sentTo(FIRST_PLATFORM, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)]);
  });

  it('should pass the constructor options to the service of each invocation', async () => {
    const cases = invocationScoped(CaseInstances, { useCaseAppRoutes: true });
    const host = installTestHost();
    const invocation = testInvocation(FIRST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    await expect(host.run(invocation, () => cases.getAll())).rejects.toThrow(ValidationError);
    expect(requests).toEqual([]);
  });

  it('should run a subclass\'s own and inherited methods on the invocation\'s service', async () => {
    class ConfigAssets extends Assets {
      getConfig() {
        return super.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME);
      }
    }
    const configAssets = invocationScoped(ConfigAssets);
    const host = installTestHost();
    const invocation = testInvocation(FIRST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    await host.run(invocation, () => configAssets.getConfig());
    await host.run(invocation, () => configAssets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    expect(requests).toEqual([
      sentTo(FIRST_PLATFORM, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
      sentTo(FIRST_PLATFORM, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
    ]);
  });

  it('should be an instance of its service class', () => {
    expect(assets).toBeInstanceOf(AssetService);
  });

  it('should refuse a service with an accessor, which cannot wait for the invocation\'s client', () => {
    class FolderAssets extends Assets {
      get folder(): string {
        return TEST_CONSTANTS.FOLDER_KEY;
      }
    }

    // @ts-expect-error the accessor is the point of this test
    expect(() => invocationScoped(FolderAssets)).toThrow(TypeError);
  });

  it('should let a test replace a method and restore it', async () => {
    const replaced = vi.spyOn(assets, 'getByName').mockRejectedValue(new Error(INVOCATION_TEST_CONSTANTS.REPLACED_CALL_MESSAGE));

    await expect(assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME)).rejects.toThrow(INVOCATION_TEST_CONSTANTS.REPLACED_CALL_MESSAGE);
    expect(requests).toEqual([]);

    replaced.mockRestore();
    const host = installTestHost();
    await host.run(testInvocation(FIRST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN), () =>
      assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    expect(requests).toEqual([sentTo(FIRST_PLATFORM, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN)]);
  });

  it('should use the environment outside a coded function', async () => {
    setContractEnv();

    await assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY });

    expect(requests).toEqual([sentTo(FIRST_PLATFORM, INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN)]);
  });

  it('should reject a call outside a handler without sending the environment token', async () => {
    setContractEnv();
    installTestHost();

    await expect(assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY }))
      .rejects.toThrow(AuthenticationError);
    expect(requests).toEqual([]);
  });

  it('should reject a call that outlives its invocation without sending the environment token', async () => {
    setContractEnv();
    const host = installTestHost();
    const invocation = testInvocation(FIRST_PLATFORM, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    const lateCall = host.run(invocation, async () => {
      await Promise.resolve();
      return assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY });
    });
    invocation.completed = true;

    await expect(lateCall).rejects.toThrow(AuthenticationError);
    expect(requests).toEqual([]);
  });

  const throwingAuth = { accessToken: (): never => { throw new Error(INVOCATION_TEST_CONSTANTS.HOST_ERROR_MESSAGE); } };

  it.each([
    ['has no auth@1', undefined, FIRST_PLATFORM],
    ['throws while it answers', throwingAuth, FIRST_PLATFORM],
    ['answers in a shape the SDK does not know', { accessToken: () => INVOCATION_TEST_CONSTANTS.NOT_A_TENANT_ID }, FIRST_PLATFORM],
    ['answers a blank token', { accessToken: () => '' }, FIRST_PLATFORM],
    ['throws while it answers for an invocation that names no platform', throwingAuth, null],
  ])('should reject a call whose token the host %s, without sending the environment token', async (_case, auth, platform) => {
    setContractEnv();
    const host = installTestHost({ auth });
    const invocation = testInvocation(platform, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);

    await expect(host.run(invocation, () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY })))
      .rejects.toThrow(AuthenticationError);
    expect(requests).toEqual([]);
  });

  it('should not send the invocation\'s robot key to the environment\'s Orchestrator when the invocation names no platform', async () => {
    setContractEnv();
    const host = installTestHost();

    const call = host.run(
      testInvocation(null, TEST_CONSTANTS.ROBOT_KEY, undefined),
      () => assets.getSecretValue(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY }),
    );

    await expect(call).rejects.toThrow('needs the robot identity of a running job');
    expect(requests).toEqual([]);
  });

  it('should send the environment token for the invocation\'s own host when the invocation has none', async () => {
    setContractEnv();
    const host = installTestHost();

    await host.run(testInvocation(FIRST_PLATFORM, null, undefined), () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    expect(requests).toEqual([sentTo(FIRST_PLATFORM, INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN)]);
  });

  it('should send a call in an invocation without platform or token to the environment\'s coordinates and token', async () => {
    setContractEnv();
    const host = installTestHost();

    await host.run(testInvocation(null, null, undefined),
      () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY }));

    expect(requests).toEqual([sentTo(FIRST_PLATFORM, INVOCATION_TEST_CONSTANTS.ENVIRONMENT_ACCESS_TOKEN)]);
  });

  it('should not send an invocation\'s token to the environment\'s coordinates when the invocation names no platform', async () => {
    setContractEnv();
    const host = installTestHost();

    const call = host.run(testInvocation(null, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
      () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME, { folderKey: TEST_CONSTANTS.FOLDER_KEY }));

    await expect(call).rejects.toThrow(ValidationError);
    await expect(call).rejects.toThrow('null ctx.platform');
    expect(requests).toEqual([]);
  });

  it('should not fill a blank coordinate of the invocation\'s platform from the environment', async () => {
    setContractEnv();
    const host = installTestHost();

    const call = host.run(testInvocation({ ...FIRST_PLATFORM, tenantId: '' }, null, TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
      () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    await expect(call).rejects.toThrow(ValidationError);
    await expect(call).rejects.toThrow('no usable tenantId');
    expect(requests).toEqual([]);
  });

  it('should reject a call that nothing configures', async () => {
    const call = assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME);

    await expect(call).rejects.toThrow(ValidationError);
    await expect(call).rejects.toThrow(UiPathEnvVars.ACCESS_TOKEN);
    expect(requests).toEqual([]);
  });

  it('should reject a call in an invocation without coordinates, naming the variables that could supply them', async () => {
    const host = installTestHost();

    const call = host.run(testInvocation(null, null, undefined), () => assets.getByName(ASSET_TEST_CONSTANTS.ASSET_NAME));

    await expect(call).rejects.toThrow(ValidationError);
    await expect(call).rejects.toThrow(`ctx.platform is null (or set ${UiPathEnvVars.BASE_URL}`);
    expect(requests).toEqual([]);
  });
});
