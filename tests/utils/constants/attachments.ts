/**
 * Attachment service test constants
 * Attachment-specific constants only
 */

export const ATTACHMENT_TEST_CONSTANTS = {
  // Attachment IDs
  ATTACHMENT_ID: '12345678-1234-1234-1234-123456789abc',
  ATTACHMENT_NAME: 'test-attachment.pdf',

  // Job Key
  JOB_KEY: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  ATTACHMENT_CATEGORY: 'Output',

  // Timestamps
  CREATED_TIME: '2023-11-01T08:00:00Z',
  LAST_MODIFIED_TIME: '2023-11-01T09:00:00Z',

  // User IDs
  CREATOR_USER_ID: 101,
  LAST_MODIFIER_USER_ID: 102,

  // Blob file access
  BLOB_URI: 'https://storage.blob.core.windows.net/container/attachment.pdf',
  BLOB_HTTP_METHOD: 'GET',

  // Error Messages
  ERROR_ATTACHMENT_NOT_FOUND: 'Attachment not found',
  ERROR_ID_REQUIRED: 'id is required for getById',

  // OData Parameters
  ODATA_SELECT_FIELDS: 'id,name,blobFileAccess',

  // Create
  UPLOAD_CONTENT: 'file body',
  ERROR_NAME_REQUIRED: 'name is required for create',
  ERROR_CONTENT_REQUIRED: 'content is required for create',
  ERROR_UPLOAD_FAILED: 'Server failed to authenticate the request.',
  // Blob storage answers in XML, not JSON — the upload failure path must cope.
  XML_UPLOAD_ERROR_BODY:
    '<?xml version=\'1.0\' encoding=\'utf-8\'?><Error><Code>AuthenticationFailed</Code></Error>',

  // Download
  DOWNLOAD_CONTENT: 'downloaded body',
  DOWNLOAD_CONTENT_TYPE: 'text/plain',
  DOWNLOAD_URI: 'https://storage.blob.core.windows.net/container/attachment.pdf?sig=secret-token',
  ERROR_ID_REQUIRED_DOWNLOAD: 'id is required for downloadById',
  ERROR_MAX_BYTES: 'maxBytes must be a positive integer for downloadById',
  ERROR_DOWNLOAD_URI_MISSING: 'Attachment download URI missing from the response',
  ERROR_DOWNLOAD_FORBIDDEN: 'Server failed to authenticate the request.',
  STORAGE_REQUEST_ID: 'storage-request-id',
  DEFAULT_MAX_BYTES: 104857600,

  // Path and query of a storage address that Orchestrator serves itself, appended to a host
  ORCHESTRATOR_ADDRESS_PATH: '/org/tenant/orchestrator_/api/BlobFileAccess/Get?t=tenant&r=request&s=signature',
  // A path that starts with two slashes, which a URL parser can read as another host
  DOUBLE_SLASH_ADDRESS_PATH: '//storage.blob.core.windows.net/org/tenant/orchestrator_/api/BlobFileAccess/Get',
  // A non-HTTP address keeps these backslashes; on an HTTPS URL they become separators and climb out
  BACKSLASH_ADDRESS: 'custom://example.test/org/tenant/orchestrator_/..\\..\\..\\outside',
  STORAGE_ORIGIN: 'https://storage.blob.core.windows.net',
} as const;
