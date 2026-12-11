/**
 * Documents Module
 *
 * Upload a PDF or image, digitize it into text, markdown and DOM, and extract the fields of a
 * JSON schema, through the document capabilities API.
 *
 * @example
 * ```typescript
 * import { UiPath } from '@uipath/uipath-typescript/core';
 * import { Documents, DocumentRunStatus } from '@uipath/uipath-typescript/documents';
 *
 * const sdk = new UiPath(config);
 * await sdk.initialize();
 *
 * const documents = new Documents(sdk);
 * const { documentId } = await documents.upload(file, { folderKey: '<folderKey>' });
 * const { runId } = await documents.digitize(documentId, { folderKey: '<folderKey>' });
 * const run = await documents.getRun(runId, { folderKey: '<folderKey>' });
 * if (run.status === DocumentRunStatus.Succeeded) {
 *   const markdown = await documents.getMarkdown(runId, { folderKey: '<folderKey>' });
 * }
 * ```
 *
 * @module
 * @experimental
 */

export { DocumentService as Documents } from './documents';

export * from '@/models/documents/documents.types';
export * from '@/models/documents/documents.models';
