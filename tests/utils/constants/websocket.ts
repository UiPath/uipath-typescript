/**
 * Test constants for the shared WebSocket base class and its logger.
 */

/** WebSocket logger prefix used by the logger tests. */
export const WEBSOCKET_LOGGER_TEST_CONSTANTS = {
  PREFIX: 'TestSocket',
  MESSAGE: 'socket event',
  DETAILS: { socketId: 'socket-1' },
} as const;

/** Values shared by the BaseWebSocket tests. */
export const WEBSOCKET_TEST_CONSTANTS = {
  SOCKET_ID: 'socket-123',
  TOKEN: 'test-token',
  REFRESHED_TOKEN: 'refreshed-token',
  TOKEN_REFRESH_FAILED: 'token refresh failed',
  SYNC_HANDLER_FAILURE: 'sync failure',
  ASYNC_HANDLER_FAILURE: 'async failure',
  STATUS_HANDLER_FAILURE: 'handler failure',
  DISCONNECT_REASON: 'transport close',
} as const;
