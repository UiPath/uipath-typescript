/**
 * Conversational Agent Service Constants
 */

/**
 * WebSocket event names for conversational agent
 */
export const WEBSOCKET_EVENTS = {
  /** Main event for conversation messages */
  CONVERSATION_EVENT: 'ConversationEvent',
  /** Sends a refreshed token so the server rebinds a live socket's session */
  REAUTHORIZE: 'reauthorize'
} as const;

/**
 * Logger prefix for WebSocket session
 */
export const WEBSOCKET_LOGGER_PREFIX = 'ConversationalAgentSession';
