import { AuthenticationError } from '../errors/authentication';
import { ValidationError } from '../errors/validation';
import type { UiPathError } from '../errors/base';
import type { IUiPath } from '@/core/types';
import { UiPathEnvVars } from '@/core/config/environment';
import { joinNames, missingConfigMessage } from '@/core/config/config-utils';
import { SDKInternalsRegistry } from '@/core/internals/registry';
import { configFromFunctionContext, type CodedFunctionContext, type CodedFunctionPlatform } from '@/core/config/function-context';
import { SDK_VERSION } from '@/core/telemetry/constants';
import { callPlacement, currentInvocation, invocationAccessToken, type CallPlacement, type HostInvocation } from './invocation';

/**
 * A global symbol key, so every separately bundled subpath of one SDK version shares one client per
 * invocation. The version keeps another installed SDK version from handing out clients of its own.
 *
 * @internal
 */
export const INVOCATION_CLIENTS_KEY: unique symbol = Symbol.for(`@uipath/sdk-invocation-clients@${SDK_VERSION}`);

/** The runtime release that first tells the SDK which invocation a call belongs to, and the CLI that runs it. */
const INVOCATION_RUNTIME_VERSION = '0.13.0';
const INVOCATION_CLI_VERSION = '0.3.6';

interface InvocationClients {
  byInvocation: WeakMap<HostInvocation, IUiPath>;
  outsideInvocation?: IUiPath;
}

interface GlobalStores {
  [INVOCATION_CLIENTS_KEY]?: InvocationClients;
}

const clients = (): InvocationClients =>
  ((globalThis as typeof globalThis & GlobalStores)[INVOCATION_CLIENTS_KEY] ??= { byInvocation: new WeakMap() });

/**
 * The client for the current call: the invocation's own client in a coded function, otherwise one
 * client configured from the environment. In a coded function, a call that the host cannot place in
 * a running invocation fails instead of acting for anyone.
 *
 * @internal
 */
export async function invocationClient(): Promise<IUiPath> {
  const placement = callPlacement();
  if (placement.kind !== 'invocation' && placement.kind !== 'unhosted') {
    throw placementError(placement);
  }

  // The build keeps this import out of the service bundles, which load the core bundle here instead.
  const { UiPath } = await import('@/core/index');
  const store = clients();
  if (placement.kind === 'unhosted') {
    return (store.outsideInvocation ??= initialized(new UiPath()));
  }

  const { invocation } = placement;
  const { platform } = invocation;
  if (platform === null && invocationToken() !== undefined) {
    throw new ValidationError({
      message: 'This invocation has an access token but a null ctx.platform, and the SDK never sends an invocation\'s ' +
        'token to coordinates that only the environment names, so the call was not sent. Give the invocation its platform ' +
        `coordinates, or leave out its token to run on ${UiPathEnvVars.BASE_URL}, ${UiPathEnvVars.ORG_NAME}, ` +
        `${UiPathEnvVars.TENANT_NAME} and ${UiPathEnvVars.ACCESS_TOKEN}.`,
    });
  }
  let client = store.byInvocation.get(invocation);
  if (!client) {
    const unusable = platform === null ? [] : unusableCoordinates(platform);
    if (unusable.length > 0) {
      throw new ValidationError({
        message: `This invocation's ctx.platform has no usable ${joinNames(unusable)}, and the SDK does not take an ` +
          'invocation\'s coordinates from the environment, so the call was not sent.',
      });
    }
    client = new UiPath(contextOf(invocation, platform));
    // Kept only once configured, so a token the host supplies later gets a client built with it.
    if (!client.isInitialized()) {
      throw new ValidationError({ message: SDKInternalsRegistry.unconfiguredReason(client) ?? missingConfigMessage() });
    }
    store.byInvocation.set(invocation, client);
  }
  return client;
}

function placementError(placement: Exclude<CallPlacement, { kind: 'invocation' | 'unhosted' }>): UiPathError {
  switch (placement.kind) {
    case 'completed':
      return new AuthenticationError({
        message: 'This call belongs to a function invocation that has already completed. Await SDK calls before the handler returns.',
      });
    case 'outside':
      return new AuthenticationError({
        message: 'This call ran outside a function handler, so it belongs to no invocation. Make the call from the handler, ' +
          'or pass the service an initialized UiPath instance.',
      });
    case 'unsupported':
      return new ValidationError({
        message: `A service without a client needs @uipath/coded-functions-js-runtime ${INVOCATION_RUNTIME_VERSION} or later ` +
          `to act for the invocation that calls it. Run the function with @uipath/coded-functions-js-cli ${INVOCATION_CLI_VERSION} ` +
          'or later, or pass the service an initialized UiPath instance.',
      });
    case 'unreadable':
      return new AuthenticationError({
        message: `Could not tell which function invocation this call belongs to, so it was not sent: ${placement.reason}.`,
      });
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function initialized(client: IUiPath): IUiPath {
  if (!client.isInitialized()) {
    throw new ValidationError({
      message: `UiPath SDK configuration not found for this call. Set ${UiPathEnvVars.BASE_URL}, ${UiPathEnvVars.ORG_NAME}, ` +
        `${UiPathEnvVars.TENANT_NAME} and ${UiPathEnvVars.ACCESS_TOKEN}, or create the service with an initialized ` +
        'UiPath instance.',
    });
  }
  return client;
}

function unusableCoordinates(platform: CodedFunctionPlatform): string[] {
  const usable = configFromFunctionContext({ platform, robot: null });
  return [
    usable?.baseUrl ? undefined : 'baseUrl',
    usable?.orgName ? undefined : 'orgId',
    usable?.tenantName ? undefined : 'tenantId',
  ].filter((field): field is string => field !== undefined);
}

function invocationToken(): string | undefined {
  try {
    return invocationAccessToken();
  } catch (error) {
    throw new AuthenticationError({
      message: `Could not read this invocation's access token, so the call was not sent: ${reasonOf(error)}.`,
    });
  }
}

// Without a platform the client runs on the environment as a whole, with no robot key or token of the invocation.
function contextOf(invocation: HostInvocation, platform: HostInvocation['platform']): CodedFunctionContext {
  return {
    platform,
    robot: {
      key: platform === null ? null : invocation.robot?.key ?? null,
      // Answered only within its own invocation, so a client kept past it never sends the token of
      // the invocation running now.
      get accessToken() {
        if (currentInvocation() !== invocation) {
          throw new AuthenticationError({ message: 'This client belongs to a different or completed function invocation.' });
        }
        return platform === null ? null : invocationToken() ?? null;
      },
    },
  };
}
