import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    APPS_ENV_GLOBAL,
    APPS_TELEMETRY_DISABLED_ENV,
    TELEMETRY_DISABLED_ENV,
    isGovernmentCloud,
    isTelemetryDisabled,
} from '../src/opt-out';
import type { TelemetryClientInitOptions } from '../src/types';

const mocks = vi.hoisted(() => {
    const emit = vi.fn();
    const getLogger = vi.fn(() => ({ emit }));
    const LoggerProvider = vi.fn(function () { return { getLogger }; });
    const BatchLogRecordProcessor = vi.fn();
    return { emit, getLogger, LoggerProvider, BatchLogRecordProcessor };
});

vi.mock('@opentelemetry/sdk-logs', () => ({
    LoggerProvider: mocks.LoggerProvider,
    BatchLogRecordProcessor: mocks.BatchLogRecordProcessor,
}));

const holder = globalThis as Record<string, unknown>;

const OPTIONS: TelemetryClientInitOptions = {
    sdkVersion: '1.2.3',
    serviceName: 'TestService',
    cloudRoleName: 'test-role',
    loggerName: 'test-logger',
    defaultEventName: 'Test.Run',
    connectionString: 'InstrumentationKey=abc;IngestionEndpoint=https://example.com',
};

async function freshClient() {
    const { TelemetryClient } = await import('../src/client');
    return new TelemetryClient();
}

function setDeno(state: string, get: (name: string) => string | undefined) {
    const querySync = vi.fn(() => ({ state }));
    const envGet = vi.fn(get);
    holder.Deno = { env: { get: envGet }, permissions: { querySync } };
    return { querySync, envGet };
}

function setAppsEnv(table: unknown): void {
    holder[APPS_ENV_GLOBAL] = table;
}

beforeEach(() => {
    mocks.emit.mockClear();
    mocks.LoggerProvider.mockClear();
});

afterEach(() => {
    vi.unstubAllEnvs();
    delete holder[APPS_ENV_GLOBAL];
    delete holder.Deno;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('isTelemetryDisabled', () => {
    it('leaves telemetry on when no switch is set', () => {
        expect(isTelemetryDisabled()).toBe(false);
    });

    it.each(['1', 'true'])(
        'opts out on %j in the process environment',
        (value) => {
            vi.stubEnv(TELEMETRY_DISABLED_ENV, value);

            expect(isTelemetryDisabled()).toBe(true);
        }
    );

    it.each(['', '0', 'false', 'yes', 'TRUE', 'True', ' true '])(
        'leaves telemetry on for %j in the process environment',
        (value) => {
            vi.stubEnv(TELEMETRY_DISABLED_ENV, value);

            expect(isTelemetryDisabled()).toBe(false);
        }
    );

    it.each(['1', 'true'])(
        'opts out on %j among the coded app environment variables',
        (value) => {
            setAppsEnv({ [APPS_TELEMETRY_DISABLED_ENV]: value });

            expect(isTelemetryDisabled()).toBe(true);
        }
    );

    it('leaves telemetry on when the coded app variable is false', () => {
        setAppsEnv({ [APPS_TELEMETRY_DISABLED_ENV]: 'false' });

        expect(isTelemetryDisabled()).toBe(false);
    });

    it('ignores a coded app value that is not a string', () => {
        setAppsEnv({ [APPS_TELEMETRY_DISABLED_ENV]: true });

        expect(isTelemetryDisabled()).toBe(false);
    });

    it('ignores a coded app environment global that is not an object', () => {
        setAppsEnv('UIPATH_APPS_TELEMETRY_DISABLED=true');

        expect(isTelemetryDisabled()).toBe(false);
    });

    it('does not read the switch off Object.prototype', () => {
        setAppsEnv(Object.create({ [APPS_TELEMETRY_DISABLED_ENV]: 'true' }));

        expect(isTelemetryDisabled()).toBe(false);
    });

    it('does not take the unprefixed name from the coded app variables', () => {
        setAppsEnv({ [TELEMETRY_DISABLED_ENV]: 'true' });

        expect(isTelemetryDisabled()).toBe(false);
    });

    // The SDK's env tests pin `UIPATH_ENV_GLOBAL` to the same name.
    it('reads coded app variables from the `__UIPATH_ENV__` global', () => {
        expect(APPS_ENV_GLOBAL).toBe('__UIPATH_ENV__');
    });

    it('warns once and treats an environment that throws on read as not opted out', () => {
        const denied = new Error('no env access');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const original = Object.getOwnPropertyDescriptor(globalThis, 'process');
        Object.defineProperty(globalThis, 'process', {
            configurable: true,
            get() {
                throw denied;
            },
        });

        try {
            expect(isTelemetryDisabled()).toBe(false);
        } finally {
            Object.defineProperty(globalThis, 'process', original!);
        }
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(denied);
    });

    it('opts out under Deno when the variable is granted', () => {
        const { querySync, envGet } = setDeno('granted', () => '1');

        expect(isTelemetryDisabled()).toBe(true);
        expect(querySync).toHaveBeenCalledWith({ name: 'env', variable: TELEMETRY_DISABLED_ENV });
        expect(envGet).toHaveBeenCalledWith(TELEMETRY_DISABLED_ENV);
    });

    it.each(['prompt', 'denied'])(
        'does not read the Deno environment when the permission is %j',
        (state) => {
            vi.stubEnv(TELEMETRY_DISABLED_ENV, '1');
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { envGet } = setDeno(state, () => '1');

            expect(isTelemetryDisabled()).toBe(false);
            expect(envGet).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        }
    );

    it('does not read the Deno environment when permissions cannot be queried', () => {
        const envGet = vi.fn(() => '1');
        holder.Deno = { env: { get: envGet } };

        expect(isTelemetryDisabled()).toBe(false);
        expect(envGet).not.toHaveBeenCalled();
    });

    it('warns once when the Deno read throws', () => {
        const denied = new Error('Requires env access');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        setDeno('granted', () => {
            throw denied;
        });

        expect(isTelemetryDisabled()).toBe(false);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(denied);
    });
});

describe('TelemetryClient with telemetry disabled', () => {
    it('builds no exporter and emits nothing when the process environment opts out', async () => {
        vi.stubEnv(TELEMETRY_DISABLED_ENV, '1');
        const client = await freshClient();

        client.initialize(OPTIONS);
        client.track('Queue.GetAll');

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('builds no exporter and emits nothing when the coded app opts out', async () => {
        setAppsEnv({ [APPS_TELEMETRY_DISABLED_ENV]: 'true' });
        const client = await freshClient();

        client.initialize(OPTIONS);
        client.track('Queue.GetAll');

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('stays off once initialized disabled, even if the switch is later cleared', async () => {
        vi.stubEnv(TELEMETRY_DISABLED_ENV, '1');
        const client = await freshClient();
        client.initialize(OPTIONS);

        vi.unstubAllEnvs();
        client.initialize(OPTIONS);
        client.track('Queue.GetAll');

        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('emits as before when no switch is set', async () => {
        const client = await freshClient();

        client.initialize(OPTIONS);
        client.track('Queue.GetAll');

        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(1);
        expect(mocks.emit).toHaveBeenCalledTimes(1);
    });
});

describe('isGovernmentCloud', () => {
    it.each([
        'https://govcloud.uipath.us',
        'https://alpha.gov.uipath-dev.com',
        'https://staging.gov.uipath-dev.com/',
        'https://e2etest.uipathgov.host/my-app',
        'https://GOVCLOUD.UIPATH.US',
        'https://govcloud.uipath.us./',
        'govcloud.uipath.us',
    ])('matches the government base URL %s', baseUrl => {
        expect(isGovernmentCloud(baseUrl)).toBe(true);
    });

    it.each([
        'https://cloud.uipath.com',
        'https://alpha.uipath.com',
        'https://notgovcloud.uipath.us',
        'https://uipathgov.host.example.com',
        'not a url',
    ])('does not match %s', baseUrl => {
        expect(isGovernmentCloud(baseUrl)).toBe(false);
    });

    it('does not match when there is no base URL or page', () => {
        expect(isGovernmentCloud()).toBe(false);
    });

    it('matches a page served from a government host when the base URL is missing', () => {
        vi.stubGlobal('location', { hostname: 'e2etest.uipathgov.host' });

        expect(isGovernmentCloud()).toBe(true);
    });
});

describe('TelemetryClient in a government cloud', () => {
    const SHARED_OPTIONS = { ...OPTIONS, connectionString: undefined };

    async function clientWithSharedString() {
        vi.resetModules();
        vi.doMock('../src/constants', async () => ({
            ...(await vi.importActual<typeof import('../src/constants')>('../src/constants')),
            CONNECTION_STRING: 'InstrumentationKey=abc;IngestionEndpoint=https://example.com',
        }));
        return freshClient();
    }

    afterEach(() => {
        vi.doUnmock('../src/constants');
    });

    it('does not send through the shared connection string', async () => {
        const client = await clientWithSharedString();

        client.initialize({ ...SHARED_OPTIONS, context: { baseUrl: 'https://govcloud.uipath.us' } });
        client.track('Queue.GetAll');

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('sends through a connection string the consumer supplies', async () => {
        const client = await clientWithSharedString();

        client.initialize({ ...OPTIONS, context: { baseUrl: 'https://govcloud.uipath.us' } });
        client.track('Queue.GetAll');

        expect(mocks.emit).toHaveBeenCalledTimes(1);
    });

    it('sends through the shared connection string outside government clouds', async () => {
        const client = await clientWithSharedString();

        client.initialize({ ...SHARED_OPTIONS, context: { baseUrl: 'https://cloud.uipath.com' } });
        client.track('Queue.GetAll');

        expect(mocks.emit).toHaveBeenCalledTimes(1);
    });
});
