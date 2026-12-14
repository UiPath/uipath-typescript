import { AuthenticationError } from '../errors/authentication';
import { ValidationError } from '../errors/validation';
import type { IUiPath } from '@/core/types';
import { UiPathEnvVars } from '@/core/config/environment';
import type { CodedFunctionContext } from '@/core/config/function-context';
import { currentInvocation, invocationAccessToken, invocationCompleted, type HostInvocation } from './invocation';

// A global symbol key so every separately bundled subpath shares one client per invocation.
const CLIENTS_KEY: unique symbol = Symbol.for('@uipath/sdk-invocation-clients');

interface InvocationClients {
  byInvocation: WeakMap<HostInvocation, IUiPath>;
  outsideInvocation?: IUiPath;
}

interface GlobalStores {
  [CLIENTS_KEY]?: InvocationClients;
}

const clients = (): InvocationClients =>
  ((globalThis as typeof globalThis & GlobalStores)[CLIENTS_KEY] ??= { byInvocation: new WeakMap() });

/**
 * The client for the current call: the invocation's own client in a coded function, otherwise one
 * client configured from the environment.
 *
 * @internal
 */
export async function invocationClient(): Promise<IUiPath> {
  const invocation = currentInvocation();
  // The build keeps this import out of the service bundles, which load the core bundle here instead.
  const { UiPath } = await import('@/core/index');
  const store = clients();
  if (!invocation) {
    if (invocationCompleted()) {
      throw new AuthenticationError({
        message: 'This call belongs to a function invocation that has already completed. Await SDK calls before the handler returns.',
      });
    }
    return (store.outsideInvocation ??= initialized(new UiPath()));
  }

  let client = store.byInvocation.get(invocation);
  if (!client) {
    client = new UiPath(contextOf(invocation));
    store.byInvocation.set(invocation, client);
  }
  return client;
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

function contextOf(invocation: HostInvocation): CodedFunctionContext {
  return {
    platform: invocation.platform,
    robot: {
      key: invocation.robot?.key ?? null,
      // Answered only within its own invocation, so a client kept past it never sends the token of
      // the invocation running now.
      get accessToken() {
        if (currentInvocation() !== invocation) {
          throw new AuthenticationError({ message: 'This client belongs to a different or completed function invocation.' });
        }
        return invocationAccessToken() ?? null;
      },
    },
  };
}
