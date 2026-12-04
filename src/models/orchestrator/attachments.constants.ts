/**
 * Maps fields for Attachment entities to ensure consistent naming
 */
export const AttachmentsMap: { [key: string]: string } = {
  creationTime: 'createdTime',
  lastModificationTime: 'lastModifiedTime'
};

/**
 * Largest attachment content `downloadById` returns when `maxBytes` is omitted
 */
export const ATTACHMENT_DEFAULT_MAX_BYTES = 100 * 1024 * 1024;
