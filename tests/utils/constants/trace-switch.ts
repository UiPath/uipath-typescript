/**
 * Test constants for a session that moves from one server trace to the next
 */
export const TRACE_SWITCH_TEST_CONSTANTS = {
  APPS_BASE_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default',
  SESSIONS_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default/coded-apps/traces/sessions',
  SPANS_URL: 'https://cloud.example.com/test-org/apps_/default/api/v1/default/coded-apps/traces/spans',
  USER_TOKEN: 'user-token',
  /** The session's traces in the order the server issues them, each with its own trace session token. */
  FIRST_TRACE_ID: '7d3c1a9e5b2f4c6e8a0b1c2d3e4f5a6b',
  FIRST_SESSION_TOKEN: 'first.signature',
  SECOND_TRACE_ID: '1f2e3d4c5b6a79880123456789abcdef',
  SECOND_SESSION_TOKEN: 'second.signature',
  THIRD_TRACE_ID: '9a8b7c6d5e4f40312233445566778899',
  THIRD_SESSION_TOKEN: 'third.signature',
  ROOT_SPAN_ID: '00f067aa0ba902b7',
  CLOSED_ROOT_NAME: 'closed root',
  SDK_VERSION: '9.9.9',
  PAGE_PATH: '/test-org/apps_/orders/48213',
  REQUEST_PATH: 'orchestrator_/odata/Jobs(12345)',
  PROCESS_NAME: 'Invoice approval',
  BUTTON_ID: 'approve',
  RECORD_TIME: '2026-12-01T10:00:00.000Z',
} as const;
