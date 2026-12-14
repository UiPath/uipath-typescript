import {
    createTrack,
    createTrackEvent,
    getOrCreateClient,
    TelemetryClient,
} from '@uipath/core-telemetry';
import type { TelemetryAttributes, TelemetryContext } from '@uipath/core-telemetry';

import { currentInvocation, invocationCompleted, type HostInvocation } from '../host/invocation';
import {
    CLOUD_ROLE_NAME,
    SDK_LOGGER_NAME,
    SDK_RUN_EVENT,
    SDK_SERVICE_NAME,
    SDK_VERSION,
} from './constants';

const sdkClient = getOrCreateClient(CLOUD_ROLE_NAME);

class DiscardingClient extends TelemetryClient {
    override initialize(): void {}

    override setUserId(): void {}
}

const discardingClient = new DiscardingClient();

// Independently bundled service subpaths must see the client initialized by core.
// A completed invocation can be collected once its pending events have flushed.
const CLIENTS_KEY: unique symbol = Symbol.for('@uipath/sdk-invocation-telemetry');
type TelemetryStore = { [CLIENTS_KEY]?: WeakMap<HostInvocation, TelemetryClient> };

function clientForCall(): TelemetryClient {
    const invocation = currentInvocation();
    if (!invocation) return invocationCompleted() ? discardingClient : sdkClient;

    const store = globalThis as typeof globalThis & TelemetryStore;
    const clients = store[CLIENTS_KEY] ??= new WeakMap();
    let client = clients.get(invocation);
    if (!client) {
        client = new TelemetryClient();
        clients.set(invocation, client);
    }
    return client;
}

// Decorators are created at module load. Resolve their destination when the
// method runs, while the host can identify the invocation making the call.
class InvocationAwareClient extends TelemetryClient {
    override track(eventName: string, name?: string, attributes?: TelemetryAttributes): void {
        clientForCall().track(eventName, name, attributes);
    }

    override getDefaultEventName(): string | undefined {
        return clientForCall().getDefaultEventName();
    }
}

const eventClient = new InvocationAwareClient();

/** @internal */
export const track = createTrack(eventClient);
/** @internal */
export const trackEvent = createTrackEvent(eventClient);

/** @internal */
export const telemetryClient = {
    initialize(context?: TelemetryContext): void {
        clientForCall().initialize({
            sdkVersion: SDK_VERSION,
            serviceName: SDK_SERVICE_NAME,
            cloudRoleName: CLOUD_ROLE_NAME,
            loggerName: SDK_LOGGER_NAME,
            defaultEventName: SDK_RUN_EVENT,
            context,
        });
    },

    setUserId(userId: string): void {
        clientForCall().setUserId(userId);
    },
};
