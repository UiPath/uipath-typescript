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

  // Appended to the configured base URL to build an address on the SDK's own origin
  SAME_ORIGIN_PATH: '/orchestrator_/api/BlobFileAccess/Get?t=tenant&r=request&s=signature',
  // That address with an upper-case host and the default port, which the URL parser removes
  SAME_ORIGIN_ADDRESS_UNNORMALIZED:
    'https://TEST.UIPATH.COM:443/orchestrator_/api/BlobFileAccess/Get?t=tenant&r=request&s=signature',

  // Storage addresses on the platform host of the gateway base URL's environment and of another environment
  GATEWAY_PLATFORM_ADDRESS:
    'https://cloud.uipath.com/org/tenant/orchestrator_/api/BlobFileAccess/Get?t=tenant&r=request&s=signature',
  OTHER_PLATFORM_ADDRESS:
    'https://alpha.uipath.com/org/tenant/orchestrator_/api/BlobFileAccess/Get?t=tenant&r=request&s=signature',
} as const;
