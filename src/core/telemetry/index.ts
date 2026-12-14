import {
    createTrack,
    createTrackEvent,
    getOrCreateClient,
    TelemetryClient,
} from '@uipath/core-telemetry';
import type { TelemetryAttributes, TelemetryClientInitOptions, TelemetryContext } from '@uipath/core-telemetry';

import { extractUserIdFromToken } from '../../utils/encoding/jwt';
import { httpOriginOf, nonBlank } from '../config/config-utils';
import { callPlacement, invocationAccessToken, type HostInvocation } from '../host/invocation';
import {
    CLOUD_ROLE_NAME,
    SDK_LOGGER_NAME,
    SDK_RUN_EVENT,
    SDK_SERVICE_NAME,
    SDK_VERSION,
    TENANT_ATTRIBUTES,
    UNKNOWN_ATTRIBUTE,
} from './constants';

const sdkClient = getOrCreateClient(CLOUD_ROLE_NAME);

const SDK_IDENTITY: TelemetryClientInitOptions = {
    sdkVersion: SDK_VERSION,
    serviceName: SDK_SERVICE_NAME,
    cloudRoleName: CLOUD_ROLE_NAME,
    loggerName: SDK_LOGGER_NAME,
    defaultEventName: SDK_RUN_EVENT,
};

/** The tenant and user an invocation's events report. */
interface InvocationTelemetry {
    context: TelemetryContext;
    userId: string;
}

// Independently bundled service subpaths must see the same records. A completed invocation's record
// is collected with it.
const RECORDS_KEY: unique symbol = Symbol.for(`@uipath/sdk-invocation-telemetry@${SDK_VERSION}`);
type TelemetryStore = { [RECORDS_KEY]?: WeakMap<HostInvocation, InvocationTelemetry> };

function recordOf(invocation: HostInvocation): InvocationTelemetry {
    const store = globalThis as typeof globalThis & TelemetryStore;
    const records = store[RECORDS_KEY] ??= new WeakMap();
    let record = records.get(invocation);
    if (!record) {
        record = hostReport(invocation);
        records.set(invocation, record);
    }
    return record;
}

// An invocation's events carry only what its host names, so a client the handler builds, such as one
// for another tenant, never relabels them. Ids go where names go, as in the invocation's own client.
function hostReport({ platform }: HostInvocation): InvocationTelemetry {
    const orgId = nonBlank(platform?.orgId);
    const tenantId = nonBlank(platform?.tenantId);
    const baseUrl = httpOriginOf(nonBlank(platform?.baseUrl));
    return { context: { baseUrl, orgId, tenantId, orgName: orgId, tenantName: tenantId }, userId: invocationUserId() };
}

function invocationUserId(): string {
    try {
        const token = invocationAccessToken();
        return token === undefined ? '' : extractUserIdFromToken(token);
    } catch {
        // A token the host cannot answer for names no user.
        return '';
    }
}

/**
 * Where the current call's telemetry goes. Every event reaches the one process-wide client; an
 * invocation's events carry its own tenant and user as attributes. A call the host cannot place in
 * a running invocation reports nothing, so it is never counted for someone else.
 */
function recordForCall(): InvocationTelemetry | 'shared' | 'discard' {
    const placement = callPlacement();
    switch (placement.kind) {
        case 'invocation':
            return recordOf(placement.invocation);
        case 'completed':
        case 'unreadable':
            return 'discard';
        default:
            return 'shared';
    }
}

function attributesOf({ context, userId }: InvocationTelemetry): TelemetryAttributes {
    const organization = context.orgId || context.orgName;
    const tenant = context.tenantId || context.tenantName;
    return {
        [TENANT_ATTRIBUTES.CLOUD_URL]: context.baseUrl && organization && tenant
            ? `${context.baseUrl}/${organization}/${tenant}`
            : UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.ORGANIZATION_NAME]: context.orgName ?? UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.TENANT_NAME]: context.tenantName ?? UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.ORGANIZATION_ID]: context.orgId ?? UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.TENANT_ID]: context.tenantId ?? UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.USER_ID]: userId || UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.REDIRECT_URI]: context.redirectUri ?? UNKNOWN_ATTRIBUTE,
        [TENANT_ATTRIBUTES.CLIENT_ID]: context.clientId ?? UNKNOWN_ATTRIBUTE,
    };
}

// Decorators are created at module load. Resolve the event's tenant when the method runs, while
// the host can identify the invocation making the call.
class InvocationAwareClient extends TelemetryClient {
    override track(eventName: string, name?: string, attributes?: TelemetryAttributes): void {
        const record = recordForCall();
        if (record === 'discard') return;
        sdkClient.track(eventName, name, record === 'shared' ? attributes : { ...attributesOf(record), ...attributes });
    }

    override getDefaultEventName(): string | undefined {
        return sdkClient.getDefaultEventName();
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
        const record = recordForCall();
        if (record === 'discard') return;
        if (record === 'shared') {
            sdkClient.initialize({ ...SDK_IDENTITY, context });
            return;
        }

        // The shared client never holds an invocation's tenant: each event carries it instead.
        if (sdkClient.getDefaultEventName() === undefined) {
            sdkClient.initialize(SDK_IDENTITY);
        }
    },

    setUserId(userId: string): void {
        // An invocation's events carry the user its host names instead.
        if (recordForCall() === 'shared') sdkClient.setUserId(userId);
    },
};
