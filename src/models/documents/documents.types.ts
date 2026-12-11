import type { DocumentEntity } from '@/models/document-understanding/framework/dom.types';

/**
 * Status of a digitize or extract run.
 */
export enum DocumentRunStatus {
  Queued = 'Queued',
  Running = 'Running',
  Succeeded = 'Succeeded',
  Failed = 'Failed',
}

/**
 * Capability a run belongs to.
 */
export enum DocumentCapability {
  Digitize = 'Digitize',
  Extract = 'Extract',
  Classify = 'Classify',
}

/**
 * Availability of a capability in the tenant.
 */
export enum DocumentCapabilityStatus {
  Available = 'Available',
  Preview = 'Preview',
  Deprecated = 'Deprecated',
  NotAvailable = 'NotAvailable',
  Planned = 'Planned',
}

/**
 * What the caller should do about a failed run.
 */
export enum DocumentRetryHint {
  /** Change the request before sending it again. */
  FixInput = 'FixInput',
  /** Send the same request again later. */
  Later = 'Later',
  /** Sending it again will not help. */
  Never = 'Never',
}

/**
 * When OCR runs on a PDF that already has a text layer.
 */
export enum ApplyOcrOnPdf {
  Auto = 'Auto',
  Always = 'Always',
  Never = 'Never',
}

/**
 * Document content accepted by `upload()`.
 */
export type DocumentFileInput = Blob | File | Uint8Array;

/**
 * Folder the call runs in. Without `folderKey`, the API uses the caller's personal workspace.
 */
export interface DocumentFolderOptions {
  /** Key (GUID) of the Orchestrator folder. */
  folderKey?: string;
}

export interface DocumentUploadOptions extends DocumentFolderOptions {}

export interface DocumentCapabilitiesGetOptions extends DocumentFolderOptions {}

export interface DocumentRunGetOptions extends DocumentFolderOptions {}

export interface DocumentRunContentGetOptions extends DocumentFolderOptions {
  /** 1-based page number. Omit for the whole document. */
  pageNumber?: number;
}

export interface DocumentOcrConfig {
  /** OCR engine name, from `getDigitizationEngines()`. */
  engine?: string;
  applyOcrOnPdf?: ApplyOcrOnPdf;
}

export interface DocumentLayoutConfig {
  /** Layout engine name, from `getDigitizationEngines()`. `null` turns layout off. */
  engine?: string | null;
}

export interface DocumentDigitizeOptions extends DocumentFolderOptions {
  /** Pages to process, e.g. `'1-3,5'`. Omit for every page. */
  pageRange?: string;
  ocr?: DocumentOcrConfig;
  layout?: DocumentLayoutConfig;
}

export interface DocumentExtractOptions extends DocumentFolderOptions {
  /** Pages to process, e.g. `'1-3,5'`. Omit for every page. */
  pageRange?: string;
  /** Extra instructions for the extraction model. */
  prompt?: string;
}

/**
 * JSON Schema of the fields to extract. Each property is a field of type `string`, `number`,
 * `integer` or `boolean`, or a group of type `array` whose `items` is an object of fields.
 */
export type DocumentOutputSchema = Record<string, unknown>;

export interface DocumentUploadResponse {
  /** ID to pass to `digitize()` and `extract()`. */
  documentId: string;
  /** Size in bytes. */
  size: number;
  createdTime: string;
  /** When the uploaded document is deleted. */
  expiresTime: string;
}

/**
 * Problem the API reports for a failed run.
 */
export interface DocumentRunError {
  type: string;
  title: string;
  status: number | null;
  detail: string | null;
  /** Stable error code, e.g. `'settings-invalid'`. */
  code: string;
  retry: DocumentRetryHint;
  /** JSON Pointer to the request field at fault. */
  pointer?: string | null;
  /** Values the field at `pointer` accepts. */
  allowed?: string[] | null;
}

export interface DocumentRunEngine {
  ocr: DocumentOcrConfig;
  layout: DocumentLayoutConfig;
}

export interface DocumentDigitizedPage {
  /** 1-based page number. */
  number: number;
  width: number;
  height: number;
  text: string;
  markdown: string;
  /** URL of the page's DOM. Read it with `getDom(runId, { pageNumber })`. */
  dom: string;
}

export interface DocumentDigitizeResult {
  pageCount: number;
  markdown: string;
  pages: DocumentDigitizedPage[];
}

export interface DocumentAttributionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a value was read from.
 */
export interface DocumentAttribution {
  /** Page number in the uploaded document. */
  page: number;
  box: DocumentAttributionBox | null;
  text: string | null;
  textOffset: number | null;
  textLength: number | null;
}

export interface DocumentExtractedValue {
  value: string | number | boolean | null;
  confidence: number | null;
  ocrConfidence: number | null;
  attribution: DocumentAttribution[];
}

/**
 * Extracted fields keyed by the property names of the output schema, exactly as sent.
 * A field holds a value; a group holds one entry per row.
 */
export interface DocumentExtractedFields {
  [fieldName: string]: DocumentExtractedValue | DocumentExtractedFields[];
}

export interface DocumentExtractResult {
  output: DocumentExtractedFields;
}

interface DocumentRunBase {
  runId: string;
  status: DocumentRunStatus;
  /** URL of the run, for `getRun()`. */
  runUrl: string;
  /** Set when `status` is `Failed`. */
  error: DocumentRunError | null;
  createdTime: string;
  completedTime: string | null;
}

export interface DocumentDigitizeResponse extends DocumentRunBase {
  capability: DocumentCapability.Digitize;
  engine: DocumentRunEngine;
  /** Set when `status` is `Succeeded`. */
  result: DocumentDigitizeResult | null;
  digitization: { runId: string };
}

export interface DocumentExtractResponse extends DocumentRunBase {
  capability: DocumentCapability.Extract;
  engine: null;
  /** Set when `status` is `Succeeded`. */
  result: DocumentExtractResult | null;
  digitization: null;
}

/**
 * A run of any capability. Narrow it on `capability`.
 */
export type DocumentRunGetResponse = DocumentDigitizeResponse | DocumentExtractResponse;

export interface DocumentUploadEntry {
  /** HTTP method and URL. */
  route: string;
  description: string;
}

export interface DocumentCapabilityEntry {
  name: string;
  /** HTTP method and URL. */
  route: string;
  status: DocumentCapabilityStatus;
  description?: string | null;
  /** URL of the engine catalog, for capabilities that have one. */
  catalog?: string | null;
  /** Inputs the capability needs besides the document. */
  inputs?: string[] | null;
  /** Why the capability is not available. */
  reason?: string | null;
  /** When a deprecated capability is removed. */
  sunsetTime?: string | null;
}

export interface DocumentCapabilitiesGetResponse {
  upload: DocumentUploadEntry;
  capabilities: DocumentCapabilityEntry[];
  /** URL of the OpenAPI document. */
  openapi: string;
  version: string;
}

export interface DocumentEngine {
  engine: string;
  description?: string | null;
}

export interface DocumentDigitizationEnginesGetResponse {
  ocr: DocumentEngine[];
  layout: DocumentEngine[];
}

/**
 * Document Object Model of a digitized document or page, in the Document Understanding DOM contract.
 */
export interface DocumentDomGetResponse extends DocumentEntity {
  DataContractVersion?: string | null;
}
