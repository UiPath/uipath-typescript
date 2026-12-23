/**
 * Conversational Agent test constants used across agent and conversation tests
 */

import { PackageType } from '../../../src/models/conversational-agent/agents/agents.types';

export const CONVERSATIONAL_AGENT_TEST_CONSTANTS = {
  // Agent identifiers
  AGENT_ID: 456,
  AGENT_NAME: 'Test Agent',
  AGENT_DESCRIPTION: 'A test conversational agent',
  AGENT_PROCESS_VERSION: '1.0.0',
  AGENT_PROCESS_KEY: 'test-process-key',
  AGENT_FEED_ID: 'test-feed-id',
  AGENT_PROCESS_TYPE: PackageType.Agent,
  FLOW_PROCESS_TYPE: PackageType.Flow,

  // Agent appearance
  WELCOME_TITLE: 'Welcome!',
  WELCOME_DESCRIPTION: 'How can I help you today?',
  STARTING_PROMPT_ID: 'prompt-1',
  STARTING_PROMPT_DISPLAY: 'Tell me about UiPath',
  STARTING_PROMPT_ACTUAL: 'What is UiPath and what does it do?',

  // Filters for conversation list endpoint (SDK-side names mapped to backend internally)
  AGENT_KEY: '11111111-2222-3333-4444-555555555555',
  FILTER_AGENT_ID: 42,
  LABEL_QUERY: 'budget',

  // Conversation identifiers
  CONVERSATION_ID: '4cc1935e-bb8a-40fd-b00c-63a4d85112b2',
  /** A conversation with no active session, for lookups that must miss. */
  UNKNOWN_CONVERSATION_ID: 'unknown-conversation-id',
  CONVERSATION_LABEL: 'Test Conversation',
  CONVERSATION_USER_ID: 'user-123',
  CONVERSATION_ORG_ID: 'org-456',
  CONVERSATION_TENANT_ID: 'tenant-789',
  CONVERSATION_TRACE_ID: 'trace-abc',
  CONVERSATION_SPAN_ID: 'span-def',

  // Exchange identifiers
  EXCHANGE_ID: 'exchange-abc-123',
  EXCHANGE_ID_2: 'exchange-def-456',

  // Message identifiers
  MESSAGE_ID: 'msg-001',
  ASSISTANT_MESSAGE_ID: 'msg-assistant-001',
  MESSAGE_SPAN_ID: 'span-msg-1',
  ASSISTANT_MESSAGE_SPAN_ID: 'span-msg-2',

  // Content part identifiers
  CONTENT_PART_ID: 'cp-001',
  ASSISTANT_CONTENT_PART_ID: 'cp-assistant-001',

  // Tool call / Interrupt / Citation identifiers
  TOOL_CALL_ID: 'tc-001',
  INTERRUPT_ID: 'int-001',
  CITATION_ID: 'cite-001',

  // Timestamps (raw API format)
  CREATED_AT: '2024-01-01T00:00:00Z',
  UPDATED_AT: '2024-01-01T12:00:00Z',
  LAST_ACTIVITY_AT: '2024-01-01T11:00:00Z',
  ENDED_AT: '2000-01-01T00:00:00.000Z',

  // Attachment
  ATTACHMENT_URI: 'urn:uipath:cas:file:orchestrator:123',
  ATTACHMENT_NAME: 'document.pdf',
  ATTACHMENT_MIME_TYPE: 'application/pdf',
  ATTACHMENT_UPLOAD_URL: 'https://storage.example.com/blob/upload-url',
  ATTACHMENT_UPLOAD_VERB: 'PUT',

  // Feature flags
  FEATURE_FLAG_KEY: 'test-feature',
  FEATURE_FLAG_VALUE: true,

  // Agent input
  AGENT_INPUT: { inline: { userId: 'user-test-123', language: 'en' } },

  // Error messages
  ERROR_AGENT_NOT_FOUND: 'Agent not found',
  ERROR_CONVERSATION_NOT_FOUND: 'Conversation not found',
  ERROR_UPLOAD_FAILED: 'Failed to upload to file storage: 403 Forbidden',
} as const;

/**
 * Local robot (UiPath Assistant) test constants
 */
export const LOCAL_ROBOT_TEST_CONSTANTS = {
  CONVERSATION_ID: 'local-robot-conversation',
  EXCHANGE_ID: 'local-robot-exchange',
  OTHER_EXCHANGE_ID: 'local-robot-other-exchange',
  MESSAGE_ID: 'local-robot-message',
  TOOL_CALL_ID: 'local-robot-tool-call',
  OTHER_TOOL_CALL_ID: 'local-robot-other-tool-call',
  TOOL_NAME: 'create_invoice',
  RELEASE_KEY: 'AAAAAAAA-1111-2222-3333-444444444444',
  OTHER_RELEASE_KEY: 'BBBBBBBB-1111-2222-3333-444444444444',
  PROCESS_NAME: 'Create Invoice',
  FOLDER_PATH: 'Shared/Finance',
  ASSISTANT_TOKEN: 'assistant-token',
  REFRESHED_ASSISTANT_TOKEN: 'refreshed-assistant-token',
  TOOL_INPUT: { customer: 'ACME' },
  JOB_OUTPUT: { invoiceId: 'INV-001' },
  JOB_ERROR: 'The process faulted on the robot',
  /** What Robot.js rejects a failed job with: Assistant's error object, not an Error */
  ASSISTANT_JOB_ERROR: { Message: 'The process faulted on the robot', state: 'Faulted' },
  JOB_STATUS: 'Running',
  CONNECTION_LOST: 'connection lost',
  JOB_REFUSED: 'refused',
  JOB_STOPPED: 'stopped',
  FETCH_FAILED: 'Failed to fetch',
  OTHER_MESSAGE_ID: 'local-robot-other-message',
  CLIENT_SIDE_TOOL_NAME: 'get_location',
  EXCHANGE_END_REASON: 'stop',
  CONSENT_DECLINED: 'consent declined',
  APP_CALLBACK_ERROR: 'app error',
  LOGGER_ERROR: 'logger broke',
  STORAGE_ERROR: 'storage unavailable',
} as const;
