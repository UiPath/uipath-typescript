import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TelemetryClient } from '../src/client';
import { TELEMETRY_CONNECTION_STRING_META } from '../src/opt-out';
import type { TelemetryClientInitOptions } from '../src/types';
import type { LogRecordExporter, ReadableLogRecord } from '@opentelemetry/sdk-logs';

// Hoisted mocks so the `vi.mock` factory below can reference them.
const mocks = vi.hoisted(() => {
    const emit = vi.fn();
    const logger = { emit };
    const getLogger = vi.fn(() => logger);
    const provider = { getLogger };
    const LoggerProvider = vi.fn(function () { return provider; });
    const BatchLogRecordProcessor = vi.fn();
    return { emit, logger, getLogger, provider, LoggerProvider, BatchLogRecordProcessor };
});

vi.mock('@opentelemetry/sdk-logs', () => ({
    LoggerProvider: mocks.LoggerProvider,
    BatchLogRecordProcessor: mocks.BatchLogRecordProcessor,
}));

const VALID_OPTIONS: TelemetryClientInitOptions = {
    sdkVersion: '1.2.3',
    serviceName: 'TestService',
    cloudRoleName: 'test-role',
    loggerName: 'test-logger',
    defaultEventName: 'Test.Run',
};

const VALID_CONNECTION_STRING =
    'InstrumentationKey=abc;IngestionEndpoint=https://example.com';

const TEST_USER_ID = 'user-guid-1234';

/**
 * `TelemetryClient.initialize` reads `CONNECTION_STRING` from `./constants`
 * at call time. Each test that needs to drive a specific value re-mocks
 * `../src/constants`, resets the module cache, and re-imports
 * `TelemetryClient` so the constant is read fresh.
 */
async function clientWithConnectionString(connectionString: string) {
    vi.resetModules();
    vi.doMock('../src/constants', async () => {
        const actual = await vi.importActual<typeof import('../src/constants')>(
            '../src/constants'
        );
        return { ...actual, CONNECTION_STRING: connectionString };
    });
    const mod = await import('../src/client');
    return new mod.TelemetryClient();
}

beforeEach(() => {
    mocks.emit.mockClear();
    mocks.getLogger.mockClear();
    mocks.LoggerProvider.mockClear();
    mocks.BatchLogRecordProcessor.mockClear();
});

afterEach(() => {
    vi.doUnmock('../src/constants');
});

describe('TelemetryClient.initialize', () => {
    it('sets up the LoggerProvider and getLogger when the connection string is valid', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize(VALID_OPTIONS);

        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(1);
        expect(mocks.BatchLogRecordProcessor).toHaveBeenCalledTimes(1);
        expect(mocks.BatchLogRecordProcessor).toHaveBeenCalledWith({ exporter: expect.any(Object) });
        expect(mocks.getLogger).toHaveBeenCalledWith('test-logger');
    });

    it('no-ops when the package-level connection string is empty', async () => {
        const client = await clientWithConnectionString('');

        client.initialize(VALID_OPTIONS);

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.getLogger).not.toHaveBeenCalled();
    });

    it('no-ops when the package-level connection string is the unsubstituted build placeholder', async () => {
        const client = await clientWithConnectionString('$CONNECTION_STRING');

        client.initialize(VALID_OPTIONS);

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.getLogger).not.toHaveBeenCalled();
    });

    it('prefers a connection string supplied by the consumer over the shared one', async () => {
        // The point of the option: a consumer reports to its own Application
        // Insights resource without this package being republished for it.
        const client = await clientWithConnectionString('');

        client.initialize({
            ...VALID_OPTIONS,
            connectionString: VALID_CONNECTION_STRING,
        });

        // The shared string is empty here, so reaching the provider at all
        // proves the supplied one was the value used.
        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(1);
        expect(mocks.getLogger).toHaveBeenCalledWith('test-logger');
    });

    it('falls back to the shared connection string when the consumer omits one', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize(VALID_OPTIONS);

        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(1);
    });

    it('no-ops on an empty supplied string rather than falling back to the shared one', async () => {
        // A consumer whose own value is unset must emit nothing, not report to
        // the shared resource by accident.
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize({ ...VALID_OPTIONS, connectionString: '' });

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.getLogger).not.toHaveBeenCalled();
    });

    it('no-ops on a supplied string that is still an unsubstituted placeholder', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize({
            ...VALID_OPTIONS,
            connectionString: '$MY_CONNECTION_STRING',
        });

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.getLogger).not.toHaveBeenCalled();
    });

    it('ignores subsequent initialize calls on the same instance — first init wins', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize(VALID_OPTIONS);
        client.initialize({ ...VALID_OPTIONS, loggerName: 'second-logger' });

        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(1);
        expect(mocks.getLogger).toHaveBeenCalledTimes(1);
        expect(mocks.getLogger).toHaveBeenCalledWith('test-logger');
        expect(mocks.getLogger).not.toHaveBeenCalledWith('second-logger');
    });

    it('treats the second init as a no-op even after a failed first init', async () => {
        // First init no-ops because the placeholder was never substituted,
        // but `isInitialized` still flips to true — the second init must
        // not retry, even if a valid connection string somehow appears.
        const client = await clientWithConnectionString('');

        client.initialize(VALID_OPTIONS);
        client.initialize(VALID_OPTIONS);

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
    });

    it('keeps two independent client instances isolated from each other', async () => {
        // Each consumer (SDK, CAA, …) instantiates its own client. Their
        // identities, init state, and Logger pipelines are independent.
        // Load the class through the same constants-mocking helper so the
        // module-level CONNECTION_STRING is the valid value for both
        // instances.
        vi.resetModules();
        vi.doMock('../src/constants', async () => {
            const actual = await vi.importActual<typeof import('../src/constants')>(
                '../src/constants'
            );
            return { ...actual, CONNECTION_STRING: VALID_CONNECTION_STRING };
        });
        const { TelemetryClient: FreshClient } = await import('../src/client');

        const a = new FreshClient();
        const b = new FreshClient();

        a.initialize(VALID_OPTIONS);
        b.initialize({ ...VALID_OPTIONS, loggerName: 'logger-b' });

        // Both clients should have triggered their own LoggerProvider +
        // getLogger calls — proves they don't share state.
        expect(mocks.LoggerProvider).toHaveBeenCalledTimes(2);
        expect(mocks.getLogger).toHaveBeenCalledWith('test-logger');
        expect(mocks.getLogger).toHaveBeenCalledWith('logger-b');
    });
});

describe('TelemetryClient.track', () => {
    it('does not throw when called before initialize', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        expect(() => client.track('Some.Event')).not.toThrow();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('does not throw when called after a failed initialize', async () => {
        const client = await clientWithConnectionString('');
        client.initialize(VALID_OPTIONS);

        expect(() => client.track('Some.Event')).not.toThrow();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('emits a log record enriched with producer and tenant attributes', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize({
            ...VALID_OPTIONS,
            context: {
                baseUrl: 'https://example.com',
                orgName: 'org',
                tenantName: 'tenant',
                orgId: 'org-guid',
                tenantId: 'tenant-guid',
                clientId: 'client-1',
                redirectUri: 'https://example.com/cb',
            },
        });

        client.track('Service.Method', 'Test.Run', { custom: 'value' });

        expect(mocks.emit).toHaveBeenCalledTimes(1);
        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.body).toBe('Test.Run');
        expect(logRecord.attributes).toMatchObject({
            ApplicationName: 'TestService',
            Version: '1.2.3',
            Service: 'Service.Method',
            CloudUrl: 'https://example.com/org-guid/tenant-guid',
            CloudOrganizationName: 'org',
            CloudTenantName: 'tenant',
            CloudOrganizationId: 'org-guid',
            CloudTenantId: 'tenant-guid',
            CloudClientId: 'client-1',
            CloudRedirectUri: 'https://example.com/cb',
            custom: 'value',
        });
        expect(typeof logRecord.timestamp).toBe('number');
    });

    it('builds CloudUrl from org/tenant names when the ids are absent', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);

        client.initialize({
            ...VALID_OPTIONS,
            context: {
                baseUrl: 'https://example.com',
                orgName: 'org',
                tenantName: 'tenant',
            },
        });

        client.track('Some.Event');

        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.attributes.CloudUrl).toBe('https://example.com/org/tenant');
    });

    it('falls back to the eventName as the body when no display name is given', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.track('Some.Event');

        expect(mocks.emit).toHaveBeenCalledWith(
            expect.objectContaining({ body: 'Some.Event' })
        );
    });

    it('uses the empty UNKNOWN sentinel for context fields when no context was supplied', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.track('Some.Event');

        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.attributes.CloudOrganizationName).toBe('');
        expect(logRecord.attributes.CloudTenantName).toBe('');
        expect(logRecord.attributes.CloudOrganizationId).toBe('');
        expect(logRecord.attributes.CloudTenantId).toBe('');
        expect(logRecord.attributes.CloudUrl).toBe('');
        expect(logRecord.attributes.CloudClientId).toBe('');
        expect(logRecord.attributes.CloudRedirectUri).toBe('');
        expect(logRecord.attributes.CloudUserId).toBe('');
    });

    it('reports the event name as the Service attribute and respects the explicit display name', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.track('Tasks.Create', 'Sdk.Run');

        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.body).toBe('Sdk.Run');
        expect(logRecord.attributes.Service).toBe('Tasks.Create');
    });
});

describe('TelemetryClient.setUserId', () => {
    it('populates CloudUserId on subsequent events', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.setUserId(TEST_USER_ID);
        client.track('Some.Event');

        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.attributes.CloudUserId).toBe(TEST_USER_ID);
    });

    it('reports CloudUserId as UNKNOWN on events emitted before a user id is set', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.track('Before.UserId');
        client.setUserId(TEST_USER_ID);
        client.track('After.UserId');

        const [beforeRecord] = mocks.emit.mock.calls[0];
        const [afterRecord] = mocks.emit.mock.calls[1];
        expect(beforeRecord.attributes.CloudUserId).toBe('');
        expect(afterRecord.attributes.CloudUserId).toBe(TEST_USER_ID);
    });

    it('keeps the previously set user id when called with an empty value', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);

        client.setUserId(TEST_USER_ID);
        client.setUserId('');
        client.track('Some.Event');

        const [logRecord] = mocks.emit.mock.calls[0];
        expect(logRecord.attributes.CloudUserId).toBe(TEST_USER_ID);
    });
});

describe('TelemetryClient.getDefaultEventName', () => {
    it('returns undefined before initialize', () => {
        const client = new TelemetryClient();
        expect(client.getDefaultEventName()).toBeUndefined();
    });

    it('returns the configured default event name after initialize', async () => {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);
        expect(client.getDefaultEventName()).toBe('Test.Run');
    });
});

/** Serves the platform's telemetry meta tag with the given content. */
function assign(connectionString: string): void {
    const querySelector = vi.fn((selector: string) =>
        selector === `meta[name="${TELEMETRY_CONNECTION_STRING_META}"]`
            ? { getAttribute: () => connectionString }
            : null
    );
    vi.stubGlobal('document', { head: { querySelector } });
}

/** The exporter `initialize` built: the processor gets it as `{ exporter }`. */
function createdExporter(): LogRecordExporter | undefined {
    const options = mocks.BatchLogRecordProcessor.mock.calls[0]?.[0] as
        | { exporter?: LogRecordExporter }
        | undefined;
    return options?.exporter;
}

describe('TelemetryClient connection string', () => {
    const COMMERCIAL = 'InstrumentationKey=commercial;IngestionEndpoint=https://commercial.example.com';
    const ASSIGNED = 'InstrumentationKey=assigned;IngestionEndpoint=https://usgovvirginia-1.in.applicationinsights.azure.us/';
    const ASSIGNED_COMMERCIAL = 'InstrumentationKey=c;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/';
    const GOV_CONTEXT = { baseUrl: 'https://govcloud.uipath.us' };
    const COMMERCIAL_CONTEXT = { baseUrl: 'https://cloud.uipath.com' };

    function exportedConnectionString(): string | undefined {
        return (createdExporter() as { connectionString?: string } | undefined)?.connectionString;
    }

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('ignores an empty tag', async () => {
        assign('');
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: GOV_CONTEXT });

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
    });

    it.each([
        ['a commercial endpoint', 'InstrumentationKey=c;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/'],
        ['a non-Application Insights host', 'InstrumentationKey=x;IngestionEndpoint=https://collector.example.us/'],
        ['plain http', 'InstrumentationKey=x;IngestionEndpoint=http://usgovvirginia-1.in.applicationinsights.azure.us/'],
        ['no endpoint', 'InstrumentationKey=x'],
        [
            'a lowercase key ahead of the endpoint the exporter uses',
            'ingestionendpoint=https://usgovvirginia-1.in.applicationinsights.azure.us/;IngestionEndpoint=https://collector.example.com/',
        ],
    ])('ignores an assigned string with %s in a government cloud', async (_label, assigned) => {
        assign(assigned);
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: GOV_CONTEXT });

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
    });

    it('uses the string the platform assigned in a government cloud', async () => {
        assign(ASSIGNED);
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: GOV_CONTEXT });

        expect(exportedConnectionString()).toBe(ASSIGNED);
    });

    it('sends nothing in a government cloud without an assigned string', async () => {
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: GOV_CONTEXT });
        client.track('Queue.GetAll');

        expect(mocks.LoggerProvider).not.toHaveBeenCalled();
        expect(mocks.emit).not.toHaveBeenCalled();
    });

    it('prefers a string the consumer supplies', async () => {
        assign(ASSIGNED);
        const client = await clientWithConnectionString(COMMERCIAL);
        const own = 'InstrumentationKey=own;IngestionEndpoint=https://own.example.us';

        client.initialize({ ...VALID_OPTIONS, connectionString: own, context: GOV_CONTEXT });

        expect(exportedConnectionString()).toBe(own);
    });

    it('uses an assigned string outside government clouds too', async () => {
        assign(ASSIGNED_COMMERCIAL);
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: COMMERCIAL_CONTEXT });

        expect(exportedConnectionString()).toBe(ASSIGNED_COMMERCIAL);
    });

    it('falls back to the shared string outside government clouds', async () => {
        const client = await clientWithConnectionString(COMMERCIAL);

        client.initialize({ ...VALID_OPTIONS, context: COMMERCIAL_CONTEXT });

        expect(exportedConnectionString()).toBe(COMMERCIAL);
    });
});

describe('ApplicationInsightsEventExporter', () => {
    // 2023-11-14T22:13:20.123Z, with sub-millisecond digits that must be dropped
    const TRACKED_AT: ReadableLogRecord['hrTime'] = [1_700_000_000, 123_456_789];
    const TRACKED_AT_ISO = '2023-11-14T22:13:20.123Z';

    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    async function exportOne(record: Pick<ReadableLogRecord, 'body' | 'attributes' | 'hrTime'>) {
        const client = await clientWithConnectionString(VALID_CONNECTION_STRING);
        client.initialize(VALID_OPTIONS);
        const exporter = createdExporter();
        if (!exporter) {
            throw new Error('initialize did not build an exporter');
        }
        const resultCallback = vi.fn();
        // @ts-expect-error -- deliberately partial: the exporter reads only body, attributes and hrTime
        exporter.export([record], resultCallback);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        return { url, envelope: JSON.parse(String(init.body)), resultCallback };
    }

    it('stamps the envelope with the time the event was tracked, not the export time', async () => {
        vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00.000Z'), toFake: ['Date'] });
        try {
            const { envelope } = await exportOne({ body: 'Test.Run', attributes: {}, hrTime: TRACKED_AT });

            expect(envelope.time).toBe(TRACKED_AT_ISO);
        } finally {
            vi.useRealTimers();
        }
    });

    it('posts the event to the ingestion endpoint of the connection string', async () => {
        const { url, envelope, resultCallback } = await exportOne({
            body: 'Test.Run',
            attributes: { Service: 'Queue.GetAll' },
            hrTime: TRACKED_AT,
        });

        expect(url).toBe('https://example.com/v2/track');
        expect(envelope.data.baseData.name).toBe('Test.Run');
        expect(envelope.data.baseData.properties).toEqual({ Service: 'Queue.GetAll' });
        expect(resultCallback).toHaveBeenCalledWith({ code: 0 });
    });
});

