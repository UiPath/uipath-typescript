/**
 * Run envelope as the API returns it, before key conversion.
 */
export interface RawDocumentRun {
  RunId: string;
  Capability: string;
  Status: string;
  Engine: Record<string, unknown> | null;
  Result: RawDocumentDigitizeResult | RawDocumentExtractResult | null;
  Digitization: { RunId: string } | null;
  RunUrl: string;
  Error: Record<string, unknown> | null;
  CreatedAt: string;
  CompletedAt: string | null;
}

export interface RawDocumentDigitizeResult {
  PageCount: number;
  Markdown: string;
  Pages: Record<string, unknown>[];
}

export interface RawDocumentExtractResult {
  Output: RawDocumentExtractedFields;
}

export interface RawDocumentExtractedValue {
  Value: string | number | boolean | null;
  Confidence: number | null;
  OcrConfidence: number | null;
  Attribution: Record<string, unknown>[];
}

export interface RawDocumentExtractedFields {
  [fieldName: string]: RawDocumentExtractedValue | RawDocumentExtractedFields[];
}

export interface RawDocumentUploadResponse {
  DocumentId: string;
  Size: number;
  CreatedAt: string;
  ExpiresAt: string;
}

export interface RawDocumentCapabilitiesGetResponse {
  Upload: Record<string, unknown>;
  Capabilities: Record<string, unknown>[];
  Openapi: string;
  Version: string;
}

export interface RawDocumentDigitizationEnginesGetResponse {
  Ocr: Record<string, unknown>[];
  Layout: Record<string, unknown>[];
}
