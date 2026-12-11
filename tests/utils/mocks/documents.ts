import { ApplyOcrOnPdf, DocumentCapability, DocumentCapabilityStatus, DocumentRetryHint, DocumentRunStatus } from '@/models/documents/documents.types';
import type { DocumentDomGetResponse } from '@/models/documents/documents.types';
import type {
  RawDocumentCapabilitiesGetResponse,
  RawDocumentDigitizationEnginesGetResponse,
  RawDocumentRun,
  RawDocumentUploadResponse,
} from '@/models/documents/documents.internal-types';
import { DOCUMENTS_TEST_CONSTANTS as C } from '@tests/utils/constants/documents';

export const createMockRawUpload = (overrides: Partial<RawDocumentUploadResponse> = {}): RawDocumentUploadResponse => ({
  DocumentId: C.DOCUMENT_ID,
  Size: C.SIZE,
  CreatedAt: C.CREATED_AT,
  ExpiresAt: C.EXPIRES_AT,
  ...overrides,
});

export const createMockRawDigitizeRun = (overrides: Partial<RawDocumentRun> = {}): RawDocumentRun => ({
  RunId: C.RUN_ID,
  Capability: DocumentCapability.Digitize,
  Status: DocumentRunStatus.Succeeded,
  Engine: { Ocr: { Engine: 'auto', ApplyOcrOnPdf: ApplyOcrOnPdf.Auto }, Layout: { Engine: null } },
  Result: {
    PageCount: 1,
    Markdown: C.MARKDOWN,
    Pages: [{ Number: 1, Width: 2550, Height: 3300, Text: C.TEXT, Markdown: C.MARKDOWN, Dom: `${C.RUN_URL}/pages/1/dom` }],
  },
  Digitization: { RunId: C.RUN_ID },
  RunUrl: C.RUN_URL,
  Error: null,
  CreatedAt: C.CREATED_AT,
  CompletedAt: C.COMPLETED_AT,
  ...overrides,
});

export const createMockRawExtractRun = (overrides: Partial<RawDocumentRun> = {}): RawDocumentRun => ({
  RunId: C.RUN_ID,
  Capability: DocumentCapability.Extract,
  Status: DocumentRunStatus.Succeeded,
  Engine: null,
  Result: {
    Output: {
      InvoiceNumber: {
        Value: C.INVOICE_NUMBER,
        Confidence: 0.98,
        OcrConfidence: 1,
        Attribution: [
          { Page: 1, Box: { X: 242.74, Y: 70.28, Width: 101.38, Height: 26.78 }, Text: null, TextOffset: null, TextLength: null },
        ],
      },
      total: { Value: C.TOTAL, Confidence: 1, OcrConfidence: 1, Attribution: [] },
      Lines: [{ Label: { Value: C.LINE_LABEL, Confidence: 0.9, OcrConfidence: null, Attribution: [] } }],
    },
  },
  Digitization: null,
  RunUrl: C.RUN_URL,
  Error: null,
  CreatedAt: C.CREATED_AT,
  CompletedAt: C.COMPLETED_AT,
  ...overrides,
});

export const createMockRawRunError = (): Record<string, unknown> => ({
  Type: `https://docs.uipath.com/documents/errors/${C.ERROR_CODE}`,
  Title: C.ERROR_TITLE,
  Status: 422,
  Detail: 'The document could not be digitized.',
  Code: C.ERROR_CODE,
  Retry: DocumentRetryHint.Never,
});

export const createMockRawCapabilities = (): RawDocumentCapabilitiesGetResponse => ({
  Upload: { Route: `POST ${C.RUN_URL}`, Description: 'Send a document once.' },
  Capabilities: [
    { Name: DocumentCapability.Digitize, Route: `POST ${C.RUN_URL}`, Status: DocumentCapabilityStatus.Available, Catalog: C.RUN_URL },
    { Name: DocumentCapability.Extract, Route: `POST ${C.RUN_URL}`, Status: DocumentCapabilityStatus.Deprecated, Inputs: ['OutputSchema'], Sunset: C.SUNSET_AT },
  ],
  Openapi: C.RUN_URL,
  Version: C.API_VERSION,
});

export const createMockRawEngines = (): RawDocumentDigitizationEnginesGetResponse => ({
  Ocr: [{ Engine: 'auto', Description: 'Picks an engine' }, { Engine: C.OCR_ENGINE }],
  Layout: [{ Engine: C.LAYOUT_ENGINE, Description: null }],
});

export const createMockDom = (): DocumentDomGetResponse => ({
  DataContractVersion: '2.0',
  DocumentId: C.DOCUMENT_ID,
  ContentType: 'application/pdf',
  Length: 46,
  Pages: [{ PageIndex: 0, Size: [0, 0, 612, 792], Sections: [{ IndexInText: 0, WordGroups: [{ Words: [{ Text: 'Invoice', Box: [72, 70, 80, 24] }] }] }] }],
});
