export const  FOLDER_KEY = 'X-UIPATH-FolderKey';
export const  FOLDER_PATH_ENCODED = 'X-UIPATH-FolderPath-Encoded';
export const  USER_AGENT = 'X-UIPATH-UserAgent';
export const  TENANT_ID = 'X-UIPATH-Internal-TenantId';
export const  ACCOUNT_ID = 'X-UIPATH-Internal-AccountId';
export const  CORRELATION_ID = 'X-UIPATH-Correlation-Id';
export const  JOB_KEY = 'X-UIPATH-JobKey';
export const  FOLDER_ID = 'X-UIPATH-OrganizationUnitId';
export const  INSTANCE_ID = 'X-UIPATH-InstanceId';
export const  TRACEPARENT = 'traceparent';
export const  UIPATH_TRACEPARENT_ID = 'x-uipath-traceparent-id';
export const  UIPATH_TRACEBAGGAGE = 'x-uipath-tracebaggage';
/** Carries the signed trace session on every span write. A header, so it stays out of access logs. */
export const  UIPATH_TRACE_SESSION = 'X-UiPath-Trace-Session';
/** Continuation token of a span listing: the response carries it, and sending it back asks for the next page. */
export const  UIPATH_TRACE_TOKENS = 'X-UiPath-Trace-Tokens';
export const  LICENSING_CONTEXT = 'X-UiPath-Licensing-Context';

/**
 * Content type constants for HTTP requests/responses
 */
export const CONTENT_TYPES = {
  JSON: 'application/json',
  XML: 'application/xml',
  OCTET_STREAM: 'application/octet-stream'
} as const;

/**
 * Response type constants for HTTP requests
 */
export const RESPONSE_TYPES = {
  JSON: 'json',
  TEXT: 'text',
  BLOB: 'blob',
  ARRAYBUFFER: 'arraybuffer',
  STREAM: 'stream'
} as const;

/**
 * Header key for external user ID (used in both HTTP and WebSocket for external app auth
 * in Conversational Agents Service)
 */
export const EXTERNAL_USER_ID = 'x-uipath-external-user-id';

/**
 * Header carrying the normalized model name for AgentHub LLM gateway chat
 * completions. Sent alongside the OpenAI-compatible request body.
 */
export const LLM_GATEWAY_MODEL_NAME = 'X-UiPath-LlmGateway-NormalizedApi-ModelName';

/**
 * Optional identifier used in UiPath logs to identify the implementing service
 * of requests. External consumers do not need to set it; the server logs
 * missing values as "unknown".
 *
 * @internal
 */
export const CONVERSATIONAL_SURFACE_NAME = 'x-uipath-conversational-surfacename';
/**
 * Optional version of the implementing service of requests. Paired with
 * `surfaceName` for internal telemetry.
 *
 * @internal
 */
export const CONVERSATIONAL_SURFACE_VERSION = 'x-uipath-conversational-surfaceversion';

/**
 * Query parameter keys sent during WebSocket connection
 */
export const WEBSOCKET_QUERY_PARAMS = {
  ORGANIZATION_ID: 'x-uipath-internal-accountid',
  TENANT_ID: 'x-uipath-internal-tenantid',
  EXTERNAL_USER_ID,
  CONVERSATIONAL_SURFACE_NAME,
  CONVERSATIONAL_SURFACE_VERSION,
} as const;
