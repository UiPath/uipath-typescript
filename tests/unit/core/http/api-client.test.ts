import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiClient } from '../../../../src/core/http/api-client';
import { DEBUG_CONTEXT_KEY, ExecutionContext } from '../../../../src/core/context/execution';
import { ServerError } from '../../../../src/core/errors/server';
import { NetworkError } from '../../../../src/core/errors/network';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { HTTP_TEST_CONSTANTS } from '../../../utils/constants/http';
import { JOB_TEST_CONSTANTS } from '../../../utils/constants/jobs';
import { JOB_KEY } from '../../../../src/utils/constants/headers';
import { TRACE_CONTEXT_KEY } from '@/core/context/trace';
import { SESSION_TRACER_KEY } from '@/core/tracing/constants';
import type { SessionTracer } from '@/core/tracing/types';
import { TRACE_CONTEXT_TEST_CONSTANTS, TRACE_TEST_CONSTANTS, TRACEPARENT_REGEX } from '@tests/utils/constants/tracing';
import { LICENSING_CONTEXT_TEST_CONSTANTS } from '@tests/utils/constants/licensing';
import { ValidationError } from '@/core/errors/validation';
import { NotFoundError } from '@/core/errors/not-found';
import { CONTENT_TYPES, RESPONSE_TYPES } from '@/utils/constants/headers';
import { IDENTITY_API_BASE, IDENTITY_BASE, ORCHESTRATOR_BASE } from '@/utils/constants/endpoints';

const mockTokenManager = {
  getValidToken: vi.fn().mockResolvedValue(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN),
};

const mockConfig = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  orgName: TEST_CONSTANTS.ORGANIZATION_ID,
  tenantName: TEST_CONSTANTS.TENANT_ID,
};

const mockExecutionContext = { get: vi.fn() };

let capturedHeaders: Record<string, string> = {};
let capturedUrl = '';

beforeEach(() => {
  capturedHeaders = {};
  capturedUrl = '';
  global.fetch = vi.fn().mockImplementation((url: string, options: any) => {
    capturedUrl = url;
    capturedHeaders = { ...options.headers };
    return Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify({ result: 'ok' })),
    });
  });
});

function createClient(
  clientConfig = {},
  context: Pick<ExecutionContext, 'get'> = mockExecutionContext,
  configOverrides: Record<string, string> = {},
) {
  return new ApiClient(
    { ...mockConfig, ...configOverrides } as any,
    context as any,
    mockTokenManager as any,
    clientConfig,
  );
}

describe('ApiClient licensing context', () => {
  const HOST_KEY = Symbol.for(TRACE_TEST_CONSTANTS.HOST_KEY);

  afterEach(() => {
    Reflect.deleteProperty(globalThis, HOST_KEY);
  });

  it('sends the licensing context the host reports, and a caller header overrides it', async () => {
    Reflect.set(globalThis, HOST_KEY, {
      capability: () => ({ current: () => LICENSING_CONTEXT_TEST_CONSTANTS.LICENSING_CONTEXT }),
    });
    const client = createClient();

    await client.get('/test');
    expect(capturedHeaders[LICENSING_CONTEXT_TEST_CONSTANTS.HEADER]).toBe(LICENSING_CONTEXT_TEST_CONSTANTS.LICENSING_CONTEXT);

    await client.get('/test', { headers: { [LICENSING_CONTEXT_TEST_CONSTANTS.HEADER]: LICENSING_CONTEXT_TEST_CONSTANTS.OTHER_LICENSING_CONTEXT } });
    expect(capturedHeaders[LICENSING_CONTEXT_TEST_CONSTANTS.HEADER]).toBe(LICENSING_CONTEXT_TEST_CONSTANTS.OTHER_LICENSING_CONTEXT);
  });

  it('sends no licensing context without a host', async () => {
    const client = createClient();
    await client.get('/test');

    expect(capturedHeaders).not.toHaveProperty(LICENSING_CONTEXT_TEST_CONSTANTS.HEADER);
  });
});

describe('ApiClient traceparent', () => {
  it('injects a traceparent header with correct W3C format', async () => {
    const client = createClient();
    await client.get('/test');

    expect(capturedHeaders['traceparent']).toBeDefined();
    expect(capturedHeaders['traceparent']).toMatch(TRACEPARENT_REGEX);
  });

  it('injects x-uipath-traceparent-id with same value as traceparent', async () => {
    const client = createClient();
    await client.get('/test');

    expect(capturedHeaders['x-uipath-traceparent-id']).toBeDefined();
    expect(capturedHeaders['x-uipath-traceparent-id']).toBe(capturedHeaders['traceparent']);
  });

  it('generates different traceId and spanId values', async () => {
    const client = createClient();
    await client.get('/test');

    const parts = capturedHeaders['traceparent'].split('-');
    const traceId = parts[1];
    const spanId = parts[2];

    expect(traceId).not.toBe(spanId.padEnd(32, '0'));
    expect(traceId.slice(0, 16)).not.toBe(spanId);
  });

  it('generates unique traceparent per request', async () => {
    const client = createClient();

    await client.get('/test1');
    const first = capturedHeaders['traceparent'];

    await client.get('/test2');
    const second = capturedHeaders['traceparent'];

    expect(first).not.toBe(second);
  });

  it('allows caller to override traceparent via options.headers', async () => {
    const client = createClient();
    const custom = '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01';

    await client.get('/test', { headers: { traceparent: custom } });

    expect(capturedHeaders['traceparent']).toBe(custom);
  });
});

describe('ApiClient session trace context', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function tracedContext(spanId?: string): ExecutionContext {
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, () => ({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID, spanId }));
    return context;
  }

  it('carries the session trace id and active span id on the platform trace header only', async () => {
    await createClient({}, tracedContext(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID)).get('/test');

    const expected = `00-${TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID}-${TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID}-01`;
    expect(capturedHeaders['x-uipath-traceparent-id']).toBe(expected);
    expect(capturedHeaders['traceparent']).toBeUndefined();
    expect(capturedHeaders['x-uipath-tracebaggage']).toBeUndefined();
  });

  it('names the app on the baggage header once the trace context knows it', async () => {
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, () => ({
      traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      baggage: TRACE_CONTEXT_TEST_CONSTANTS.BAGGAGE,
    }));

    await createClient({}, context).get('/test');

    expect(capturedHeaders['x-uipath-tracebaggage']).toBe(TRACE_CONTEXT_TEST_CONSTANTS.BAGGAGE);
  });

  it('keeps the session trace id across requests when no span is active', async () => {
    const client = createClient({}, tracedContext());

    await client.get('/test1');
    const first = capturedHeaders['x-uipath-traceparent-id'];
    await client.get('/test2');
    const second = capturedHeaders['x-uipath-traceparent-id'];

    expect(first).toMatch(TRACEPARENT_REGEX);
    expect(first.split('-')[1]).toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
    expect(second.split('-')[1]).toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
  });

  it('falls back to a one-off trace id when the provider reports no trace', async () => {
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, () => undefined);

    await createClient({}, context).get('/test');

    expect(capturedHeaders['x-uipath-traceparent-id']).toMatch(TRACEPARENT_REGEX);
    expect(capturedHeaders['x-uipath-traceparent-id'].split('-')[1]).not.toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
  });

  it('still sends the request when the provider throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, () => {
      throw new Error(TRACE_CONTEXT_TEST_CONSTANTS.PROVIDER_ERROR_MESSAGE);
    });

    await createClient({}, context).get('/test');

    expect(capturedHeaders['x-uipath-traceparent-id']).toMatch(TRACEPARENT_REGEX);
  });
});

describe('ApiClient session tracer', () => {
  const callTrace = { traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID, spanId: TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID };
  let end: ReturnType<typeof vi.fn>;
  let tracer: SessionTracer & { startHttpCall: ReturnType<typeof vi.fn> };

  function recordedContext(): ExecutionContext {
    const context = new ExecutionContext();
    context.set(TRACE_CONTEXT_KEY, () => ({
      traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
    }));
    context.set(SESSION_TRACER_KEY, tracer);
    return context;
  }

  beforeEach(() => {
    end = vi.fn();
    tracer = { startHttpCall: vi.fn().mockReturnValue({ trace: callTrace, end }), startJobStart: vi.fn() };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('records the request by its method and path', async () => {
    await createClient({}, recordedContext()).get('/test');

    expect(tracer.startHttpCall).toHaveBeenCalledWith('GET', 'test');
  });

  it('sends the trace context of the request record, so server records sit under it', async () => {
    await createClient({}, recordedContext()).get('/test');

    const expected = `00-${callTrace.traceId}-${callTrace.spanId}-01`;
    expect(capturedHeaders['x-uipath-traceparent-id']).toBe(expected);
    expect(capturedHeaders['traceparent']).toBeUndefined();
  });

  it('ends the record with the response status', async () => {
    await createClient({}, recordedContext()).get('/test');

    expect(end).toHaveBeenCalledWith({ statusCode: 200 });
  });

  it('ends the record only once the body is read, so the code awaiting the call runs inside its click', async () => {
    let bodyReadBeforeEnd = false;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      get bodyUsed() {
        return bodyReadBeforeEnd;
      },
      text: () => {
        bodyReadBeforeEnd = true;
        return Promise.resolve(JSON.stringify({ result: 'ok' }));
      },
    }));
    let endedAfterBody: boolean | undefined;
    end.mockImplementation(() => {
      endedAfterBody = bodyReadBeforeEnd;
    });

    await createClient({}, recordedContext()).get('/test');

    expect(endedAfterBody).toBe(true);
  });

  it('ends the record with the status and the error of a refused request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'nope' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    ));

    await expect(createClient({}, recordedContext()).get('/test')).rejects.toBeInstanceOf(NotFoundError);

    expect(end).toHaveBeenCalledWith({ statusCode: 404, error: expect.objectContaining({ type: 'NotFoundError' }) });
  });

  it('ends the record with the error when the request never got an answer', async () => {
    const failure = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(failure));

    await expect(createClient({}, recordedContext()).get('/test')).rejects.toBeInstanceOf(NetworkError);

    expect(end).toHaveBeenCalledWith({ error: failure });
  });

  it('falls back to the session trace context when the request cannot be recorded', async () => {
    tracer.startHttpCall.mockReturnValue(undefined);

    await createClient({}, recordedContext()).get('/test');

    expect(capturedHeaders['x-uipath-traceparent-id']).toBe(
      `00-${TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID}-${TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID}-01`
    );
  });

  it('ignores a stored value that is not a tracer', async () => {
    const context = new ExecutionContext();
    context.set(SESSION_TRACER_KEY, { startHttpCall: 'not a function' });

    await createClient({}, context).get('/test');

    expect(capturedHeaders['traceparent']).toMatch(TRACEPARENT_REGEX);
  });
});

describe('ApiClient debug context', () => {
  it('leaves X-UIPATH-JobKey to the services that start jobs, even while a debug context is set', async () => {
    const context = new ExecutionContext();
    context.set(DEBUG_CONTEXT_KEY, { jobKey: JOB_TEST_CONSTANTS.JOB_KEY });

    await createClient({}, context).get('/test');

    expect(capturedHeaders[JOB_KEY]).toBeUndefined();
  });
});

describe('ApiClient query param serialization', () => {
  it('serializes an array param as repeated keys, not a comma-joined value', async () => {
    const client = createClient();
    await client.get('/test', { params: { Publishers: ['Apps', 'Orchestrator'] } });

    const query = capturedUrl.split('?')[1] ?? '';
    const publishers = new URLSearchParams(query).getAll('Publishers');
    expect(publishers).toEqual(['Apps', 'Orchestrator']);
    expect(capturedUrl).not.toContain('Apps%2COrchestrator');
  });

  it('serializes a single-element array param as one key', async () => {
    const client = createClient();
    await client.get('/test', { params: { Publishers: ['Apps'] } });

    const query = capturedUrl.split('?')[1] ?? '';
    expect(new URLSearchParams(query).getAll('Publishers')).toEqual(['Apps']);
  });

  it('serializes a scalar param as a single key', async () => {
    const client = createClient();
    await client.get('/test', { params: { PublisherName: 'Apps' } });

    const query = capturedUrl.split('?')[1] ?? '';
    expect(new URLSearchParams(query).getAll('PublisherName')).toEqual(['Apps']);
  });
});

describe('ApiClient Content-Type header', () => {
  it('omits Content-Type on GET (bodyless request)', async () => {
    const client = createClient();
    await client.get('/test');

    expect(capturedHeaders['Content-Type']).toBeUndefined();
  });

  it('sends application/json Content-Type on POST with a JSON body', async () => {
    const client = createClient();
    await client.post('/test', { foo: 'bar' });

    expect(capturedHeaders['Content-Type']).toBe('application/json');
  });

  it('omits Content-Type on POST with a FormData body (browser sets boundary)', async () => {
    const client = createClient();
    const form = new FormData();
    form.append('field', 'value');
    await client.post('/test', form);

    expect(capturedHeaders['Content-Type']).toBeUndefined();
  });

  it('lets per-request options.headers override the omitted Content-Type on GET', async () => {
    const client = createClient();
    await client.get('/test', { headers: { 'Content-Type': 'application/xml' } });

    expect(capturedHeaders['Content-Type']).toBe('application/xml');
  });

  it('preserves Content-Type coming from clientConfig.headers on GET', async () => {
    const client = createClient({ headers: { 'Content-Type': 'application/xml' } });
    await client.get('/test');

    expect(capturedHeaders['Content-Type']).toBe('application/xml');
  });

  it('respects clientConfig.headers Content-Type override on POST', async () => {
    const client = createClient({ headers: { 'Content-Type': 'application/xml' } });
    await client.post('/test', { foo: 'bar' });

    expect(capturedHeaders['Content-Type']).toBe('application/xml');
  });
});

describe('ApiClient raw text bodies and responses', () => {
  it('sends a string body verbatim when bodyOptions.stringify is false', async () => {
    let capturedBody: unknown;
    global.fetch = vi.fn().mockImplementation((_url: string, options: any) => {
      capturedBody = options.body;
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') });
    });

    const client = createClient();
    await client.put('/test', HTTP_TEST_CONSTANTS.TEXT_BODY, { bodyOptions: { stringify: false } });

    expect(capturedBody).toBe(HTTP_TEST_CONSTANTS.TEXT_BODY);
  });

  it('JSON-stringifies a string body by default', async () => {
    let capturedBody: unknown;
    global.fetch = vi.fn().mockImplementation((_url: string, options: any) => {
      capturedBody = options.body;
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') });
    });

    const client = createClient();
    await client.put('/test', HTTP_TEST_CONSTANTS.TEXT_BODY);

    expect(capturedBody).toBe(JSON.stringify(HTTP_TEST_CONSTANTS.TEXT_BODY));
  });
});

describe('ApiClient error handling', () => {
  it('throws ServerError when server returns a non-JSON body on a successful response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://example.com/api/test',
      text: () => Promise.resolve('<html>Redirect</html>'),
    });

    const client = createClient();
    await expect(client.get('/test')).rejects.toBeInstanceOf(ServerError);
  });

  it('includes the HTTP status and URL in the ServerError message and preserves statusCode', async () => {
    const testUrl = 'https://example.com/api/test';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: testUrl,
      text: () => Promise.resolve('<html>Error</html>'),
    });

    const client = createClient();
    await expect(client.get('/test')).rejects.toMatchObject({
      message: expect.stringContaining(`200 ${testUrl}`),
      statusCode: 200,
    });
  });
});

describe('ApiClient retry', () => {
  function retryableResponse() {
    return new Response(null, { status: HTTP_TEST_CONSTANTS.STATUS_SERVICE_UNAVAILABLE });
  }

  function successResponse() {
    return new Response(JSON.stringify(HTTP_TEST_CONSTANTS.JSON_BODY), {
      status: HTTP_TEST_CONSTANTS.STATUS_OK,
    });
  }

  it('makes a single attempt on a retryable status when no retry options are supplied', async () => {
    const fetchMock = vi.fn().mockResolvedValue(retryableResponse());
    global.fetch = fetchMock;

    const client = createClient();
    await expect(client.get('/test')).rejects.toBeInstanceOf(ServerError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a GET when the request supplies retry options', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(retryableResponse())
      .mockResolvedValueOnce(successResponse());
    global.fetch = fetchMock;

    const client = createClient();
    const result = await client.get('/test', { retry: { maxRetries: 1, initialDelayMs: 0 } });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result).toEqual(HTTP_TEST_CONSTANTS.JSON_BODY);
  });

  it('does not retry a POST even when retry options are supplied', async () => {
    const fetchMock = vi.fn().mockResolvedValue(retryableResponse());
    global.fetch = fetchMock;

    const client = createClient();
    await expect(
      client.post('/test', { foo: 'bar' }, { retry: { maxRetries: 2, initialDelayMs: 0 } })
    ).rejects.toBeInstanceOf(ServerError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('applies a per-request timeout, independently of retry options', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
    );
    global.fetch = fetchMock;

    const client = createClient();
    await expect(client.get('/test', { timeoutMs: 1 })).rejects.toBeInstanceOf(NetworkError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('honours the deprecated retryOptions field when retry is absent', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(retryableResponse())
      .mockResolvedValueOnce(successResponse());
    global.fetch = fetchMock;

    const client = createClient();
    await client.get('/test', { retryOptions: { maxRetries: 1, retryDelay: 0 } });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lets retry win over the deprecated retryOptions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(retryableResponse());
    global.fetch = fetchMock;

    const client = createClient();
    await expect(
      client.get('/test', {
        retry: { maxRetries: 0 },
        retryOptions: { maxRetries: 5, retryDelay: 0 },
      })
    ).rejects.toBeInstanceOf(ServerError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('honours the deprecated timeoutOptions.timeout when timeoutMs is absent', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
    );
    global.fetch = fetchMock;

    const client = createClient();
    await expect(
      client.get('/test', { timeoutOptions: { timeout: 1 } })
    ).rejects.toBeInstanceOf(NetworkError);
  });

  it('throws the mapped error once the retries are exhausted', async () => {
    const fetchMock = vi.fn().mockResolvedValue(retryableResponse());
    global.fetch = fetchMock;

    const client = createClient();
    await expect(
      client.get('/test', { retry: { maxRetries: 2, initialDelayMs: 0 } })
    ).rejects.toBeInstanceOf(ServerError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('ApiClient request path', () => {
  function createOrgLevelClient() {
    return new ApiClient(
      { baseUrl: TEST_CONSTANTS.BASE_URL, orgName: TEST_CONSTANTS.ORGANIZATION_ID } as any,
      mockExecutionContext as any,
      mockTokenManager as any,
    );
  }

  it('sends an organization-level request to the organization path without a tenant', async () => {
    await createOrgLevelClient().get(`/${IDENTITY_API_BASE}/api/Setting`);

    expect(capturedUrl).toBe(`${TEST_CONSTANTS.BASE_URL}/${TEST_CONSTANTS.ORGANIZATION_ID}/${IDENTITY_BASE}/api/Setting`);
  });

  it('rejects a tenant-scoped request without a tenant before reaching the network', async () => {
    await expect(createOrgLevelClient().get(`/${ORCHESTRATOR_BASE}/odata/Jobs`)).rejects.toBeInstanceOf(ValidationError);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('keeps the tenant segment when a tenant is set', async () => {
    await createClient().get(`/${ORCHESTRATOR_BASE}/odata/Jobs`);

    expect(capturedUrl).toBe(
      `${TEST_CONSTANTS.BASE_URL}/${TEST_CONSTANTS.ORGANIZATION_ID}/${TEST_CONSTANTS.TENANT_ID}/${ORCHESTRATOR_BASE}/odata/Jobs`,
    );
  });
});

describe('ApiClient response body', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function stubResponse(response: Response) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  }

  it('returns undefined for a 204 No Content response', async () => {
    stubResponse(new Response(null, { status: HTTP_TEST_CONSTANTS.STATUS_NO_CONTENT }));

    const result = await createClient().delete('/test');

    expect(result).toBeUndefined();
  });

  it('returns the response body as a Blob when the blob response type is requested', async () => {
    stubResponse(new Response(HTTP_TEST_CONSTANTS.BLOB_BODY, { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = await createClient().get<Blob>('/test', { responseType: RESPONSE_TYPES.BLOB });

    expect(result).toBeInstanceOf(Blob);
    expect(await result.text()).toBe(HTTP_TEST_CONSTANTS.BLOB_BODY);
  });

  it('returns the raw text when the request asks for XML', async () => {
    stubResponse(new Response(HTTP_TEST_CONSTANTS.XML_BODY, { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = await createClient().get<string>('/test', { headers: { Accept: CONTENT_TYPES.XML } });

    expect(result).toBe(HTTP_TEST_CONSTANTS.XML_BODY);
  });

  it('returns the raw text when the XML accept header is lower-case', async () => {
    stubResponse(new Response(HTTP_TEST_CONSTANTS.XML_BODY, { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = await createClient().get<string>('/test', { headers: { accept: CONTENT_TYPES.XML } });

    expect(result).toBe(HTTP_TEST_CONSTANTS.XML_BODY);
  });

  it('returns undefined for a successful response with an empty body', async () => {
    stubResponse(new Response('', { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = await createClient().get('/test');

    expect(result).toBeUndefined();
  });

  it('parses a JSON body', async () => {
    stubResponse(new Response(JSON.stringify(HTTP_TEST_CONSTANTS.JSON_BODY), { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = await createClient().get('/test');

    expect(result).toEqual(HTTP_TEST_CONSTANTS.JSON_BODY);
  });

  it('throws a ServerError carrying the status when a successful response is not valid JSON', async () => {
    stubResponse(new Response(HTTP_TEST_CONSTANTS.MALFORMED_JSON_BODY, { status: HTTP_TEST_CONSTANTS.STATUS_OK }));

    const result = createClient().get('/test');

    await expect(result).rejects.toBeInstanceOf(ServerError);
    await expect(result).rejects.toMatchObject({
      statusCode: HTTP_TEST_CONSTANTS.STATUS_OK,
      message: expect.stringContaining('Server returned non-JSON response'),
    });
  });
});

describe('ApiClient request methods', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(['put', 'patch'] as const)('sends the %s method with the JSON body', async (method) => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify(HTTP_TEST_CONSTANTS.JSON_BODY), { status: HTTP_TEST_CONSTANTS.STATUS_OK }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await createClient()[method]('/test', HTTP_TEST_CONSTANTS.JSON_BODY);

    expect(result).toEqual(HTTP_TEST_CONSTANTS.JSON_BODY);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe(method.toUpperCase());
    expect(JSON.parse(init.body as string)).toEqual(HTTP_TEST_CONSTANTS.JSON_BODY);
  });
});

describe('ApiClient getValidToken', () => {
  it('returns the token from the token manager', async () => {
    await expect(createClient().getValidToken()).resolves.toBe(TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN);
  });

  it('rejects with a ValidationError for a public app, which has no user token', async () => {
    const client = createClient({}, mockExecutionContext, { appKey: HTTP_TEST_CONSTANTS.PUBLIC_APP_KEY });

    await expect(client.getValidToken()).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('ApiClient response headers', () => {
  const HEADER = 'X-Test-Token';
  const VALUE = 'next';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hands the headers of a successful response to the caller that asks for them', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { [HEADER]: VALUE } })));
    let received: string | null = null;

    await createClient().get('/test', { onResponseHeaders: headers => { received = headers.get(HEADER); } });

    expect(received).toBe(VALUE);
  });

  it('does not hand over the headers of a failed response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404, headers: { [HEADER]: VALUE } })));
    const onResponseHeaders = vi.fn();

    await expect(createClient().get('/test', { onResponseHeaders })).rejects.toBeInstanceOf(NotFoundError);
    expect(onResponseHeaders).not.toHaveBeenCalled();
  });
});
