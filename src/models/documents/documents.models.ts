import type {
  DocumentCapabilitiesGetOptions,
  DocumentCapabilitiesGetResponse,
  DocumentDigitizationEnginesGetResponse,
  DocumentDigitizeOptions,
  DocumentDigitizeResponse,
  DocumentDomGetResponse,
  DocumentExtractOptions,
  DocumentExtractResponse,
  DocumentFileInput,
  DocumentOutputSchema,
  DocumentRunContentGetOptions,
  DocumentRunGetOptions,
  DocumentRunGetResponse,
  DocumentUploadOptions,
  DocumentUploadResponse,
} from './documents.types';

/**
 *
 * @experimental
 *
 * /// warning
 * Preview: This service is experimental and may change or be removed in future releases.
 * ///
 *
 * Document capabilities: upload a PDF or image, digitize it into text, markdown and DOM,
 * and extract the fields of a JSON schema, each value with its confidence and page box.
 *
 * `digitize()` and `extract()` start a run and return at once; read it with `getRun()`
 * until its `status` is `Succeeded` or `Failed`.
 */
export interface DocumentServiceModel {
  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Lists the capabilities the tenant can call, with their status and routes.
   *
   * @param options - Optional folder
   * @returns Promise resolving to the {@link DocumentCapabilitiesGetResponse}
   *
   * @example
   * ```typescript
   * import { Documents } from '@uipath/uipath-typescript/documents';
   *
   * const documents = new Documents(sdk);
   * const { capabilities } = await documents.getCapabilities();
   * ```
   */
  getCapabilities(options?: DocumentCapabilitiesGetOptions): Promise<DocumentCapabilitiesGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Lists the OCR and layout engines `digitize()` accepts.
   *
   * @returns Promise resolving to the {@link DocumentDigitizationEnginesGetResponse}
   *
   * @example
   * ```typescript
   * const { ocr, layout } = await documents.getDigitizationEngines();
   * ```
   */
  getDigitizationEngines(): Promise<DocumentDigitizationEnginesGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Uploads a PDF or image and returns the `documentId` that `digitize()` and `extract()` take.
   * The uploaded document is deleted at `expiresTime`.
   *
   * @param file - Document content
   * @param options - Optional folder
   * @returns Promise resolving to the {@link DocumentUploadResponse}
   *
   * @example
   * ```typescript
   * // Browser
   * const { documentId } = await documents.upload(input.files[0], { folderKey: '<folderKey>' });
   *
   * // Node.js
   * import { readFile } from 'node:fs/promises';
   * const uploaded = await documents.upload(await readFile('invoice.pdf'));
   * ```
   */
  upload(file: DocumentFileInput, options?: DocumentUploadOptions): Promise<DocumentUploadResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Starts digitizing an uploaded document. Returns the queued run; read it with `getRun()`,
   * then the content with `getText()`, `getMarkdown()` or `getDom()`.
   *
   * @param documentId - ID returned by `upload()`
   * @param options - Optional folder, page range and OCR and layout settings
   * @returns Promise resolving to the queued {@link DocumentDigitizeResponse}
   *
   * @example
   * ```typescript
   * import { ApplyOcrOnPdf } from '@uipath/uipath-typescript/documents';
   *
   * const run = await documents.digitize(documentId);
   *
   * // Pages 1 to 3, OCR even on PDFs with a text layer
   * const firstPages = await documents.digitize(documentId, {
   *   pageRange: '1-3',
   *   ocr: { applyOcrOnPdf: ApplyOcrOnPdf.Always },
   * });
   * ```
   */
  digitize(documentId: string, options?: DocumentDigitizeOptions): Promise<DocumentDigitizeResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Starts extracting the fields of `outputSchema` from an uploaded document. Returns the queued
   * run; read it with `getRun()`. The extracted fields keep the property names of the schema.
   *
   * @param documentId - ID returned by `upload()`
   * @param outputSchema - JSON Schema of the fields to extract
   * @param options - Optional folder, page range and prompt
   * @returns Promise resolving to the queued {@link DocumentExtractResponse}
   *
   * @example
   * ```typescript
   * const run = await documents.extract(documentId, {
   *   type: 'object',
   *   properties: {
   *     invoiceNumber: { type: 'string', description: 'The invoice number' },
   *     total: { type: 'number' },
   *     lines: {
   *       type: 'array',
   *       items: { type: 'object', properties: { description: { type: 'string' }, amount: { type: 'number' } } },
   *     },
   *   },
   * });
   * ```
   */
  extract(documentId: string, outputSchema: DocumentOutputSchema, options?: DocumentExtractOptions): Promise<DocumentExtractResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a digitize or extract run. Pass the same folder the run was started in.
   *
   * @param runId - ID of the run
   * @param options - Optional folder
   * @returns Promise resolving to the {@link DocumentRunGetResponse}
   *
   * @example
   * ```typescript
   * import { DocumentCapability, DocumentRunStatus } from '@uipath/uipath-typescript/documents';
   *
   * const run = await documents.getRun(runId);
   * if (run.status === DocumentRunStatus.Succeeded && run.capability === DocumentCapability.Extract) {
   *   console.log(run.result?.output);
   * }
   * ```
   */
  getRun(runId: string, options?: DocumentRunGetOptions): Promise<DocumentRunGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets the plain text of a succeeded digitize run, for the whole document or one page.
   *
   * @param runId - ID of a digitize run
   * @param options - Optional folder and page number
   * @returns Promise resolving to the text
   *
   * @example
   * ```typescript
   * const text = await documents.getText(runId);
   * const firstPage = await documents.getText(runId, { pageNumber: 1 });
   * ```
   */
  getText(runId: string, options?: DocumentRunContentGetOptions): Promise<string>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets the markdown of a succeeded digitize run, for the whole document or one page.
   *
   * @param runId - ID of a digitize run
   * @param options - Optional folder and page number
   * @returns Promise resolving to the markdown
   *
   * @example
   * ```typescript
   * const markdown = await documents.getMarkdown(runId);
   * ```
   */
  getMarkdown(runId: string, options?: DocumentRunContentGetOptions): Promise<string>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets the Document Object Model of a succeeded digitize run, for the whole document or one page:
   * sections, word groups and words with their boxes. It keeps the PascalCase keys of the
   * Document Understanding DOM contract.
   *
   * @param runId - ID of a digitize run
   * @param options - Optional folder and page number
   * @returns Promise resolving to the {@link DocumentDomGetResponse}
   *
   * @example
   * ```typescript
   * const dom = await documents.getDom(runId, { pageNumber: 1 });
   * const words = dom.Pages?.[0]?.Sections?.flatMap((s) => s.WordGroups ?? []).flatMap((g) => g.Words ?? []);
   * ```
   */
  getDom(runId: string, options?: DocumentRunContentGetOptions): Promise<DocumentDomGetResponse>;
}
