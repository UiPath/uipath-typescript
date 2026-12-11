import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DocumentService } from '@/services/documents/documents';
import {
  ApplyOcrOnPdf,
  DocumentCapability,
  DocumentCapabilityStatus,
  DocumentRetryHint,
  DocumentRunStatus,
} from '@/models/documents/documents.types';
import type { DocumentExtractedValue, DocumentExtractedFields } from '@/models/documents/documents.types';
import { ApiClient } from '@/core/http/api-client';
import { ValidationError } from '@/core/errors';
import { DOCUMENTS_ENDPOINTS } from '@/utils/constants/endpoints';
import { FOLDER_KEY, RESPONSE_TYPES } from '@/utils/constants/headers';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';
import {
  createMockDom,
  createMockRawCapabilities,
  createMockRawDigitizeRun,
  createMockRawEngines,
  createMockRawExtractRun,
  createMockRawRunError,
  createMockRawUpload,
} from '@tests/utils/mocks/documents';
import { createMockError } from '@tests/utils/mocks/core';
import { DOCUMENTS_TEST_CONSTANTS as C } from '@tests/utils/constants/documents';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';

vi.mock('@/core/http/api-client');

const API_VERSION_PARAMS = { 'api-version': C.API_VERSION };

describe('DocumentService Unit Tests', () => {
  let service: DocumentService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    service = new DocumentService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getCapabilities', () => {
    it('should return the capabilities with camelCase keys and sunsetTime', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawCapabilities());

      const result = await service.getCapabilities();

      expect(result.version).toBe(C.API_VERSION);
      expect(result.upload.description).toBe('Send a document once.');
      expect(result.capabilities[0]).toEqual({
        name: DocumentCapability.Digitize,
        route: `POST ${C.RUN_URL}`,
        status: DocumentCapabilityStatus.Available,
        catalog: C.RUN_URL,
      });
      expect(result.capabilities[1].sunsetTime).toBe(C.SUNSET_AT);
      expect(result.capabilities[1].inputs).toEqual(['OutputSchema']);
      expect(result.capabilities[1]).not.toHaveProperty('sunset');
      expect(result).not.toHaveProperty('Capabilities');
      expect(result).not.toHaveProperty('Upload');
    });

    it('should send the api-version and the folder key', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawCapabilities());

      await service.getCapabilities({ folderKey: C.FOLDER_KEY });

      expect(mockApiClient.get).toHaveBeenCalledWith(DOCUMENTS_ENDPOINTS.CAPABILITIES, {
        params: API_VERSION_PARAMS,
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
      });
    });

    it('should omit the folder header without a folder key', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawCapabilities());

      await service.getCapabilities();

      expect(mockApiClient.get).toHaveBeenCalledWith(DOCUMENTS_ENDPOINTS.CAPABILITIES, {
        params: API_VERSION_PARAMS,
        headers: {},
      });
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getCapabilities()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getDigitizationEngines', () => {
    it('should return the OCR and layout engines', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawEngines());

      const result = await service.getDigitizationEngines();

      expect(result).toEqual({
        ocr: [{ engine: 'auto', description: 'Picks an engine' }, { engine: C.OCR_ENGINE }],
        layout: [{ engine: C.LAYOUT_ENGINE, description: null }],
      });
      expect(mockApiClient.get).toHaveBeenCalledWith(DOCUMENTS_ENDPOINTS.DIGITIZATION_ENGINES, {
        params: API_VERSION_PARAMS,
        headers: {},
      });
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getDigitizationEngines()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('upload', () => {
    it('should send the file as multipart form data and map the timestamps', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUpload());
      const file = new Blob(['%PDF-1.4'], { type: 'application/pdf' });

      const result = await service.upload(file, { folderKey: C.FOLDER_KEY });

      expect(result).toEqual({
        documentId: C.DOCUMENT_ID,
        size: C.SIZE,
        createdTime: C.CREATED_AT,
        expiresTime: C.EXPIRES_AT,
      });
      expect(result).not.toHaveProperty('createdAt');
      expect(result).not.toHaveProperty('expiresAt');
      expect(result).not.toHaveProperty('DocumentId');

      const [path, body, spec] = mockApiClient.post.mock.calls[0];
      expect(path).toBe(DOCUMENTS_ENDPOINTS.UPLOAD);
      expect(body).toBeInstanceOf(FormData);
      expect(await ((body as FormData).get('file') as Blob).text()).toBe('%PDF-1.4');
      expect(spec).toEqual({ params: API_VERSION_PARAMS, headers: { [FOLDER_KEY]: C.FOLDER_KEY } });
    });

    it('should wrap only the viewed bytes of a Uint8Array', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUpload());
      const bytes = new TextEncoder().encode('xx%PDFyy').subarray(2, 6);

      await service.upload(bytes);

      const body = mockApiClient.post.mock.calls[0][1] as FormData;
      expect(await (body.get('file') as Blob).text()).toBe('%PDF');
    });

    it('should keep the name of a File', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUpload());

      await service.upload(new File(['%PDF'], 'invoice.pdf', { type: 'application/pdf' }));

      const body = mockApiClient.post.mock.calls[0][1] as FormData;
      expect((body.get('file') as File).name).toBe('invoice.pdf');
    });

    it('should reject a missing file', async () => {
      await expect(service.upload(undefined as unknown as Blob)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.upload(new Blob(['x']))).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('digitize', () => {
    it('should start a run and return the camelCase envelope', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawDigitizeRun({ Status: DocumentRunStatus.Queued, Result: null, CompletedAt: null }),
      );

      const run = await service.digitize(C.DOCUMENT_ID);

      expect(run).toEqual({
        runId: C.RUN_ID,
        capability: DocumentCapability.Digitize,
        status: DocumentRunStatus.Queued,
        engine: { ocr: { engine: 'auto', applyOcrOnPdf: ApplyOcrOnPdf.Auto }, layout: { engine: null } },
        result: null,
        digitization: { runId: C.RUN_ID },
        runUrl: C.RUN_URL,
        error: null,
        createdTime: C.CREATED_AT,
        completedTime: null,
      });
      expect(run).not.toHaveProperty('createdAt');
      expect(run).not.toHaveProperty('RunId');
    });

    it('should send only the document when no options are given', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawDigitizeRun());

      await service.digitize(C.DOCUMENT_ID);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DOCUMENTS_ENDPOINTS.DIGITIZE,
        { Document: { DocumentId: C.DOCUMENT_ID, PageRange: undefined }, Config: undefined },
        { params: API_VERSION_PARAMS, headers: {} },
      );
    });

    it('should send the page range, OCR and layout settings in PascalCase', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawDigitizeRun());

      await service.digitize(C.DOCUMENT_ID, {
        folderKey: C.FOLDER_KEY,
        pageRange: C.PAGE_RANGE,
        ocr: { engine: C.OCR_ENGINE, applyOcrOnPdf: ApplyOcrOnPdf.Always },
        layout: { engine: C.LAYOUT_ENGINE },
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DOCUMENTS_ENDPOINTS.DIGITIZE,
        {
          Document: { DocumentId: C.DOCUMENT_ID, PageRange: C.PAGE_RANGE },
          Config: {
            Ocr: { Engine: C.OCR_ENGINE, ApplyOcrOnPdf: ApplyOcrOnPdf.Always },
            Layout: { Engine: C.LAYOUT_ENGINE },
          },
        },
        { params: API_VERSION_PARAMS, headers: { [FOLDER_KEY]: C.FOLDER_KEY } },
      );
    });

    it('should reject a missing documentId', async () => {
      await expect(service.digitize('')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.digitize(C.DOCUMENT_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('extract', () => {
    const schema = {
      type: 'object',
      properties: { InvoiceNumber: { type: 'string' }, total: { type: 'number' } },
    };

    it('should send the schema verbatim with the page range and prompt', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawExtractRun({ Status: DocumentRunStatus.Queued, Result: null }));

      await service.extract(C.DOCUMENT_ID, schema, {
        folderKey: C.FOLDER_KEY,
        pageRange: C.PAGE_RANGE,
        prompt: C.PROMPT,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DOCUMENTS_ENDPOINTS.EXTRACT,
        {
          Document: { DocumentId: C.DOCUMENT_ID, PageRange: C.PAGE_RANGE },
          Config: { OutputSchema: schema, Prompt: C.PROMPT },
        },
        { params: API_VERSION_PARAMS, headers: { [FOLDER_KEY]: C.FOLDER_KEY } },
      );
    });

    it('should return the queued run', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawExtractRun({ Status: DocumentRunStatus.Queued, Result: null, CompletedAt: null }),
      );

      const run = await service.extract(C.DOCUMENT_ID, schema);

      expect(run.capability).toBe(DocumentCapability.Extract);
      expect(run.status).toBe(DocumentRunStatus.Queued);
      expect(run.engine).toBeNull();
      expect(run.digitization).toBeNull();
      expect(run.result).toBeNull();
    });

    it('should reject a missing documentId', async () => {
      await expect(service.extract('', schema)).rejects.toBeInstanceOf(ValidationError);
    });

    it('should reject a missing outputSchema', async () => {
      await expect(
        service.extract(C.DOCUMENT_ID, undefined as unknown as Record<string, unknown>),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.extract(C.DOCUMENT_ID, schema)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getRun', () => {
    it('should return a digitize result with camelCase keys', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawDigitizeRun());

      const run = await service.getRun(C.RUN_ID, { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.get).toHaveBeenCalledWith(DOCUMENTS_ENDPOINTS.RUN.GET_BY_ID(C.RUN_ID), {
        params: API_VERSION_PARAMS,
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
      });
      expect(run.capability).toBe(DocumentCapability.Digitize);
      expect(run.status).toBe(DocumentRunStatus.Succeeded);
      expect(run.completedTime).toBe(C.COMPLETED_AT);
      expect(run).not.toHaveProperty('completedAt');
      expect(run.result).toEqual({
        pageCount: 1,
        markdown: C.MARKDOWN,
        pages: [{ number: 1, width: 2550, height: 3300, text: C.TEXT, markdown: C.MARKDOWN, dom: `${C.RUN_URL}/pages/1/dom` }],
      });
    });

    it('should keep the schema field names of an extract result and convert the value metadata', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawExtractRun());

      const run = await service.getRun(C.RUN_ID);

      if (run.capability !== DocumentCapability.Extract || !run.result) {
        throw new Error('expected a succeeded extract run');
      }
      const output = run.result.output;
      expect(Object.keys(output)).toEqual(['InvoiceNumber', 'total', 'Lines']);
      expect(output.InvoiceNumber).toEqual({
        value: C.INVOICE_NUMBER,
        confidence: 0.98,
        ocrConfidence: 1,
        attribution: [
          { page: 1, box: { x: 242.74, y: 70.28, width: 101.38, height: 26.78 }, text: null, textOffset: null, textLength: null },
        ],
      });
      expect((output.total as DocumentExtractedValue).value).toBe(C.TOTAL);
      const lines = output.Lines as DocumentExtractedFields[];
      expect(Object.keys(lines[0])).toEqual(['Label']);
      expect((lines[0].Label as DocumentExtractedValue).value).toBe(C.LINE_LABEL);
      expect(output.InvoiceNumber).not.toHaveProperty('Value');
      expect(run.result).not.toHaveProperty('Output');
    });

    it('should return the error of a failed run', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockRawDigitizeRun({ Status: DocumentRunStatus.Failed, Result: null, Error: createMockRawRunError() }),
      );

      const run = await service.getRun(C.RUN_ID);

      expect(run.status).toBe(DocumentRunStatus.Failed);
      expect(run.result).toBeNull();
      expect(run.error?.code).toBe(C.ERROR_CODE);
      expect(run.error?.title).toBe(C.ERROR_TITLE);
      expect(run.error?.retry).toBe(DocumentRetryHint.Never);
      expect(run.error).not.toHaveProperty('Code');
    });

    it('should encode the run id in the path', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawDigitizeRun());

      await service.getRun(C.RUN_ID_WITH_SLASH);

      expect(mockApiClient.get.mock.calls[0][0]).toBe('documents_/runs/run%2F1');
    });

    it('should reject a missing runId', async () => {
      await expect(service.getRun('')).rejects.toBeInstanceOf(ValidationError);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getRun(C.RUN_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe.each([
    { method: 'getText' as const, content: C.TEXT, endpoint: DOCUMENTS_ENDPOINTS.RUN.TEXT },
    { method: 'getMarkdown' as const, content: C.MARKDOWN, endpoint: DOCUMENTS_ENDPOINTS.RUN.MARKDOWN },
  ])('$method', ({ method, content, endpoint }) => {
    it('should return the content of the whole document as a string', async () => {
      mockApiClient.get.mockResolvedValue(new Blob([content]));

      const result = await service[method](C.RUN_ID, { folderKey: C.FOLDER_KEY });

      expect(result).toBe(content);
      expect(mockApiClient.get).toHaveBeenCalledWith(endpoint(C.RUN_ID), {
        params: API_VERSION_PARAMS,
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
        responseType: RESPONSE_TYPES.BLOB,
      });
      expect(endpoint(C.RUN_ID)).toBe(`documents_/runs/${C.RUN_ID}/${method === 'getText' ? 'text' : 'markdown'}`);
    });

    it('should read one page with pageNumber', async () => {
      mockApiClient.get.mockResolvedValue(new Blob([content]));

      await service[method](C.RUN_ID, { pageNumber: 2 });

      expect(mockApiClient.get.mock.calls[0][0]).toBe(endpoint(C.RUN_ID, 2));
      expect(endpoint(C.RUN_ID, 2)).toContain(`/runs/${C.RUN_ID}/pages/2/`);
    });

    it.each([0, -1, 1.5])('should reject pageNumber %s', async (pageNumber) => {
      await expect(service[method](C.RUN_ID, { pageNumber })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject a missing runId', async () => {
      await expect(service[method]('')).rejects.toBeInstanceOf(ValidationError);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service[method](C.RUN_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getDom', () => {
    it('should return the DOM verbatim', async () => {
      const dom = createMockDom();
      mockApiClient.get.mockResolvedValue(dom);

      const result = await service.getDom(C.RUN_ID, { pageNumber: 1, folderKey: C.FOLDER_KEY });

      expect(result).toEqual(dom);
      expect(result.Pages?.[0]?.Sections?.[0]?.WordGroups?.[0]?.Words?.[0]?.Text).toBe('Invoice');
      expect(result).not.toHaveProperty('pages');
      expect(mockApiClient.get).toHaveBeenCalledWith(`documents_/runs/${C.RUN_ID}/pages/1/dom`, {
        params: API_VERSION_PARAMS,
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
      });
    });

    it('should read the whole document without pageNumber', async () => {
      mockApiClient.get.mockResolvedValue(createMockDom());

      await service.getDom(C.RUN_ID);

      expect(mockApiClient.get.mock.calls[0][0]).toBe(`documents_/runs/${C.RUN_ID}/dom`);
    });

    it('should reject an invalid pageNumber', async () => {
      await expect(service.getDom(C.RUN_ID, { pageNumber: 0 })).rejects.toBeInstanceOf(ValidationError);
    });

    it('should reject a missing runId', async () => {
      await expect(service.getDom('')).rejects.toBeInstanceOf(ValidationError);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getDom(C.RUN_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });
});
