/**
 * Types for Conversation Service
 */

import type { SortOrder, ConversationJobStartOverrides, RawConversationGetResponse } from './types/core.types';
import type { AgentInput } from './types/common.types';
import type { ConversationGetResponse } from './conversations.models';
import type { SessionCapabilities } from './types/events/protocol.types';
import type { PaginationOptions } from '@/utils/pagination/types';
import type { LogLevel } from '@/core/websocket';

// ==================== Session Options ====================

/**
 * Options for starting a session on a conversation object.
 * Unlike SessionStartEventOptions, conversationId is not needed since it's implicit from the conversation.
 */
export interface ConversationSessionOptions {
  /**
   * When set, causes events emitted to also be dispatched to event handlers.
   * This option is useful when the event helper objects are bound to UI components
   * as it allows a single code path for rendering both user and assistant messages.
   */
  echo?: boolean;

  /**
   * Sets the log level for WebSocket session debugging.
   * When set, enables logging at the specified level for the underlying WebSocket connection.
   *
   * @example
   * ```typescript
   * import { LogLevel } from '@uipath/uipath-typescript/conversational-agent';
   *
   * const session = conversation.startSession({ logLevel: LogLevel.Debug });
   * ```
   */
  logLevel?: LogLevel;

  /**
   * Runs the agent's process tools on the user's local robot (UiPath Assistant) in this browser. Pass the agent's
   * `hasLocalRobotTools` flag from `conversationalAgent.getById()`. When it isn't `true`, or outside a browser, it
   * does nothing.
   *
   * The session checks whether Assistant is running when it starts, and again after each exchange and when the
   * window regains focus. Exchanges started while Assistant runs carry `localRobotAvailable: true`, and the session
   * runs their local robot tool calls through Robot.js, ending each with the result. When a process can't start
   * locally, the agent runs it on the server instead. Ending an exchange with `sendExchangeEnd()`, or the session,
   * cancels its open local robot tool calls first. `onToolCallEnd` handlers receive the ends the session sends, even
   * without `echo: true`. Your own client-side tool handlers should skip tool calls that have `localExecution`.
   *
   * @example
   * ```typescript
   * const agent = await conversationalAgent.getById(<agentId>, <folderId>);
   * const conversation = await agent.conversations.create();
   * const session = conversation.startSession({ localRobot: agent.hasLocalRobotTools });
   * ```
   */
  localRobot?: boolean;

  /**
   * Optional capabilities of this client to advertise to the service when starting the session.
   * Generally not needed unless the client is accessing more advanced features.
   */
  capabilities?: SessionCapabilities;
}

// ==================== Conversation Response Types ====================

/** Response for creating a conversation (includes methods) */
export interface ConversationCreateResponse extends ConversationGetResponse {}

/** Response for updating a conversation (includes methods) */
export interface ConversationUpdateResponse extends ConversationGetResponse {}

/** Response for deleting a conversation (raw data, no methods needed) */
export interface ConversationDeleteResponse extends RawConversationGetResponse {}

// ==================== Conversation Request Types ====================

export interface ConversationCreateOptions {
  /** Human-readable label for the conversation (max 100 chars) */
  label?: string;
  /** Whether the label should be auto-generated and updated after exchanges */
  autogenerateLabel?: boolean;
  /** Trace identifier for distributed tracing */
  traceId?: string;
  /** Optional configuration for job start behavior */
  jobStartOverrides?: ConversationJobStartOverrides;
  /** Input arguments for the agent */
  agentInput?: AgentInput;
}

export interface ConversationUpdateOptions {
  /** Human-readable label for the conversation */
  label?: string;
  /** Whether the label should be auto-generated and updated after exchanges */
  autogenerateLabel?: boolean;
  /** The key of the current/latest job serving the conversation */
  jobKey?: string;
  /** Whether the conversation's job is running locally */
  isLocalJobExecution?: boolean;
  /** Input arguments for the agent */
  agentInput?: AgentInput;
}

export type ConversationGetAllOptions = PaginationOptions & {
  /** Sort order for conversations (by the last activity timestamp) */
  sort?: SortOrder;
  /** GUID key of the agent to filter conversations by. */
  agentKey?: string;
  /** Numeric ID of the agent to filter conversations by. */
  agentId?: number;
  /**
   * Case-insensitive substring filter applied to conversation labels (1–100 chars).
   */
  label?: string;
}

// ==================== Attachment Types ====================

/**
 * File upload access details for uploading file content to blob storage
 */
export interface FileUploadAccess {
  /** URL to upload the file to */
  url: string;
  /** HTTP verb to use (e.g., 'PUT') */
  verb: string;
  /** Headers to include in the upload request */
  headers: { keys: string[]; values: string[] };
  /** Whether authentication is required for the upload */
  requiresAuth?: boolean;
}

/**
 * Response for creating a file attachment entry
 *
 * Contains the attachment URI and upload access details for uploading
 * the file content to blob storage.
 */
export interface ConversationAttachmentCreateResponse {
  /** URI to reference this attachment in messages */
  uri: string;
  /** File name */
  name: string;
  /** Details for uploading the file content */
  fileUploadAccess: FileUploadAccess;
}

/**
 * Response for uploading an attachment (after file content is uploaded)
 */
export interface ConversationAttachmentUploadResponse {
  /** URI to reference this attachment in messages */
  uri: string;
  /** File name */
  name: string;
  /** MIME type of the uploaded file */
  mimeType: string;
}
