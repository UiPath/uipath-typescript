/**
 * Error parser test constants
 * Error-parsing-specific constants only
 */

export const ERROR_PARSER_TEST_CONSTANTS = {
  // Shape Orchestrator actually returns: message + numeric errorCode + traceId.
  ORCHESTRATOR_ERROR_MESSAGE: 'A folder is required for this action.',
  ORCHESTRATOR_ERROR_CODE: 1101,
  ORCHESTRATOR_TRACE_ID: '00-d0c08db7f3eeac1477da0882ffc7-35f88125b7e01d82-01',

  // Entity (Data Fabric) error shape: { error, traceId }.
  ENTITY_ERROR_MESSAGE: 'Entity record could not be saved.',
  ENTITY_TRACE_ID: 'entity-trace-0001',

  // PIMS/Maestro error shape: { type, title, status, errors?, traceId? }.
  PIMS_ERROR_TYPE: 'PIMS-150001',
  PIMS_ERROR_TITLE: 'One or more validation errors occurred.',
  PIMS_ERROR_STATUS: 400,
  PIMS_TRACE_ID: 'pims-trace-0001',
  PIMS_FIELD_ERRORS: { name: ['is required', 'is too short'], version: ['is invalid'] },
  PIMS_FIELD_ERRORS_MESSAGE: 'name: is required, is too short; version: is invalid',
  PROBLEM_TYPE: '/problems/script-failed',
  PROBLEM_TITLE: 'Unprocessable Content',
  PROBLEM_STATUS: 422,
  PROBLEM_CODE: 'SCRIPT_FAILED',
  PROBLEM_DETAIL:
    'The script failed: Claim CLM-26-0101 is closed, so no reserve can be set on it. Reopen the claim first if more is expected to be paid. (at script.js:70:42)',
  PROBLEM_TRACE_ID: 'd7b971d5-b768-42d7-bd58-e4229a5b79a2',

  // Unrecognised JSON error body (no known format) and the generic fallback message.
  GENERIC_FALLBACK_MESSAGE: 'An error occurred',
  GENERIC_UNKNOWN_BODY: { unexpected: 'shape' },
  BAD_GATEWAY_STATUS_TEXT: 'Bad Gateway',
  INTERNAL_ERROR_STATUS_TEXT: 'Internal Server Error',

  // Request id header value used when a non-JSON error carries X-Request-Id.
  REQUEST_ID_HEADER: 'x-request-id',
  REQUEST_ID: 'req-0001',

  // Body stream that fails mid-read.
  STREAM_FAILURE_MESSAGE: 'stream failed',

  // Factory / server error fixtures.
  FACTORY_MESSAGE: 'Something went wrong',
  FACTORY_REQUEST_ID: 'factory-req-0001',
  UNKNOWN_CLIENT_STATUS: 418,

  // A representative non-JSON error body — Azure Storage answers in XML, which
  // is what a failed attachment or bucket upload surfaces.
  XML_ERROR_BODY:
    '<?xml version="1.0" encoding="utf-8"?><Error><Code>AuthenticationFailed</Code>' +
    '<Message>Signature not valid in the specified time frame</Message></Error>',
  XML_ERROR_STATUS_TEXT: 'Server failed to authenticate the request.',
} as const;
