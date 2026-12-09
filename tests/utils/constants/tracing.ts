/**
 * Test constants for trace markers (`trace()` and `@trace`)
 */

export const TRACE_TEST_CONSTANTS = {
  HOST_KEY: 'uipath.host.v1',
  CAPABILITY: 'tracing',
  CAPABILITY_MAJOR: 1,
  PARENT_SPAN_ID: '0f9e8d7c-6b5a-4c3d-9e2f-1a0b9c8d7e6f',

  LABEL: 'after-total',
  ORDER_ID: 'order-42',
  LOCAL_NAME: 'cartId',
  LOCAL_VALUE: 'cart-7',

  METHOD_NAME: 'approve',
  FIELD_NAME: 'retries',
  TOTAL: 250,
  LIMIT: 1000,
  ASYNC_DELAY_MS: 25,
  TIMER_TOLERANCE_MS: 5,

  HOST_ERROR_MESSAGE: 'host down',
  CALL_ERROR_MESSAGE: 'card declined',
} as const;

/**
 * Test constants for the session trace context that SDK calls and job starts join
 */
export const TRACE_CONTEXT_TEST_CONSTANTS = {
  TRACE_ID: '4bf92f3577b34da6a3ce929d0e0e4736',
  SPAN_ID: '00f067aa0ba902b7',
  OTHER_SPAN_ID: 'b7ad6b7169203331',
  ZERO_TRACE_ID: '00000000000000000000000000000000',
  ZERO_SPAN_ID: '0000000000000000',
  UPPERCASE_TRACE_ID: '4BF92F3577B34DA6A3CE929D0E0E4736',
  SHORT_SPAN_ID: '00f067aa',
  UPPERCASE_SPAN_ID: '00F067AA0BA902B7',
  CALLER_TRACE_ID: '0af7651916cd43dd8448eb211c80319c',
  CALLER_PARENT_OPERATION_ID: 'caller-operation-id',
  PROVIDER_ERROR_MESSAGE: 'tracer not ready',
  APP_ID: '9b2f6c1e-4d3a-4f7b-8a1c-2e5d7f9b0c3a',
  APP_VERSION: '1.2.0',
  BAGGAGE: 'ref.id=9b2f6c1e-4d3a-4f7b-8a1c-2e5d7f9b0c3a;ref.type=apps;ref.v=1.2.0',
  API_BASE_URL: 'https://cloud.example.com',
  API_URL: 'https://cloud.example.com/test-org/test-tenant/orchestrator_/odata/Jobs',
  OTHER_ORIGIN_URL: 'https://other.example.net/odata/Jobs',
} as const;

/** W3C traceparent the SDK sends: version 00, trace id, span id, sampled flag */
export const TRACEPARENT_REGEX = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/;

/** W3C trace id: 32 lowercase hex characters */
export const TRACE_ID_REGEX = /^[0-9a-f]{32}$/;

/**
 * Test constants for the session tracer and the trace routes it sends to
 */
export const SESSION_TRACER_TEST_CONSTANTS = {
  APPS_BASE_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default',
  SESSIONS_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default/coded-apps/traces/sessions',
  SPANS_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default/coded-apps/traces/spans',
  USER_TOKEN: 'user-token',
  SESSION_TOKEN: 'payload.signature',
  SERVER_TRACE_ID: '7d3c1a9e5b2f4c6e8a0b1c2d3e4f5a6b',
  OTHER_SERVER_TRACE_ID: '1f2e3d4c5b6a79880123456789abcdef',
  FOLDER_KEY: '5b9c7a1e-2f4d-4c8b-9a6e-3d1f0b2c4e6a',
  SDK_VERSION: '9.9.9',
  PROCESS_NAME: 'Invoice approval',
  JOB_KEY: 'c2f1e8a4-7b3d-4e9a-8c5f-6d0b1a2e3f4c',
  REQUEST_PATH: 'orchestrator_/odata/Jobs(12345)',
  REQUEST_ROUTE: 'orchestrator_/odata/Jobs({id})',
  PAGE_PATH: '/test-org/apps_/orders/48213',
  PAGE_ROUTE: '/test-org/apps_/orders/{id}',
  /** Another page of the same app, and the same page of another order. */
  OTHER_PAGE_PATH: '/test-org/apps_/orders/48213/lines',
  OTHER_PAGE_ROUTE: '/test-org/apps_/orders/{id}/lines',
  SAME_ROUTE_PAGE_PATH: '/test-org/apps_/orders/51007',
  /** A route an app keeps in the hash. */
  HASH_PATH: '#/orders/48213',
  HASH_ROUTE: '#/orders/{id}',
  OTHER_HASH_PATH: '#/customers',
  /** A query parameter the app listed, one it did not, and values a user may have typed. */
  KEPT_QUERY_PARAM: 'tab',
  KEPT_QUERY_VALUE: 'details',
  UNLISTED_QUERY_PARAM: 'search',
  PRIVATE_QUERY_VALUE: 'jane@example.com',
  NUMERIC_QUERY_VALUE: '48213',
  BUTTON_ID: 'approve',
  SELECT_ID: 'status',
  RETRY_AFTER_SECONDS: 120,
  RECORD_TIME: '2026-12-01T10:00:00.000Z',
  /** An error message that quotes what a user sent; it must never reach a record. */
  PRIVATE_ERROR_MESSAGE: 'token for jane@example.com expired',
} as const;

/** W3C span id: 16 lowercase hex characters */
export const SPAN_ID_REGEX = /^[0-9a-f]{16}$/;
