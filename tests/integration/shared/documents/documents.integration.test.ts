import { describe, it, expect, beforeAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import { Documents } from '@/services/documents';
import { DocumentCapability, DocumentRunStatus } from '@/models/documents/documents.types';
import type { DocumentExtractedValue, DocumentRunGetResponse } from '@/models/documents/documents.types';
import { NotFoundError } from '@/core/errors';

const modes: InitMode[] = ['v1'];

const INVOICE_NUMBER = 'INV-1001';
const RUN_TIMEOUT_MS = 180_000;
const POLL_INTERVAL_MS = 3_000;
const UNKNOWN_RUN_ID = '00000000-0000-0000-0000-000000000001';

/** One-page PDF with a text layer, built in memory so the suite needs no fixture file. */
function createInvoicePdf(): Uint8Array {
  const content = `BT /F1 24 Tf 72 700 Td (Invoice number ${INVOICE_NUMBER}) Tj 0 -40 Td (Total amount 42.50 EUR) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

// The API needs the Documents.Run scope, which external applications cannot request yet.
describeIntegration('Documents - Integration Tests', 'user', modes, () => {
  let documents!: Documents;
  let folderKey!: string;
  let documentId!: string;

  async function waitForRun(runId: string): Promise<DocumentRunGetResponse> {
    const deadline = Date.now() + RUN_TIMEOUT_MS;
    for (;;) {
      const run = await documents.getRun(runId, { folderKey });
      if (run.status === DocumentRunStatus.Succeeded || run.status === DocumentRunStatus.Failed) {
        return run;
      }
      if (Date.now() > deadline) {
        throw new Error(`Run ${runId} still ${run.status} after ${RUN_TIMEOUT_MS} ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  }

  beforeAll(async () => {
    const service = getServices().documents;
    if (!service) {
      throw new Error('Documents service is not registered for this init mode');
    }
    const config = getTestConfig();
    if (!config.folderKey) {
      throw new Error('INTEGRATION_TEST_FOLDER_KEY must be configured to run Documents integration tests');
    }
    documents = service;
    folderKey = config.folderKey;

    const uploaded = await documents.upload(createInvoicePdf(), { folderKey });
    documentId = uploaded.documentId;
  });

  describe('discovery', () => {
    it('should list Digitize and Extract among the capabilities', async () => {
      const index = await documents.getCapabilities({ folderKey });

      const names = index.capabilities.map((capability) => capability.name);
      expect(names).toEqual(expect.arrayContaining([DocumentCapability.Digitize, DocumentCapability.Extract]));
      expect(index.upload.route).toContain('/upload');
      expect(index).not.toHaveProperty('Capabilities');
    });

    it('should list at least one OCR engine', async () => {
      const engines = await documents.getDigitizationEngines();

      expect(engines.ocr.length).toBeGreaterThan(0);
      expect(engines.ocr[0].engine).toEqual(expect.any(String));
    });
  });

  describe('upload', () => {
    it('should return SDK field names', async () => {
      const uploaded = await documents.upload(createInvoicePdf(), { folderKey });

      expect(uploaded.documentId).toEqual(expect.any(String));
      expect(uploaded.size).toBeGreaterThan(0);
      expect(uploaded.createdTime).toBeDefined();
      expect(uploaded.expiresTime).toBeDefined();
      expect(uploaded).not.toHaveProperty('createdAt');
      expect(uploaded).not.toHaveProperty('ExpiresAt');
    });
  });

  describe('digitize', () => {
    it('should digitize the document and read its text, markdown and DOM', async () => {
      const started = await documents.digitize(documentId, { folderKey });
      expect(started.capability).toBe(DocumentCapability.Digitize);

      const run = await waitForRun(started.runId);
      expect(run.error).toBeNull();
      expect(run.status).toBe(DocumentRunStatus.Succeeded);
      expect(run.completedTime).toBeDefined();
      expect(run).not.toHaveProperty('completedAt');

      const text = await documents.getText(run.runId, { folderKey });
      expect(text).toContain(INVOICE_NUMBER);

      const markdown = await documents.getMarkdown(run.runId, { folderKey, pageNumber: 1 });
      expect(markdown).toContain(INVOICE_NUMBER);

      const dom = await documents.getDom(run.runId, { folderKey, pageNumber: 1 });
      expect(dom.Pages?.length).toBe(1);
    }, RUN_TIMEOUT_MS + 30_000);
  });

  describe('extract', () => {
    it('should extract the fields of the schema under their schema names', async () => {
      const started = await documents.extract(
        documentId,
        { type: 'object', properties: { invoiceNumber: { type: 'string', description: 'The invoice number' } } },
        { folderKey },
      );
      expect(started.capability).toBe(DocumentCapability.Extract);

      const run = await waitForRun(started.runId);
      expect(run.error).toBeNull();
      if (run.capability !== DocumentCapability.Extract || !run.result) {
        throw new Error('Expected a succeeded extract run');
      }
      const invoiceNumber = run.result.output.invoiceNumber as DocumentExtractedValue;
      expect(invoiceNumber.value).toBe(INVOICE_NUMBER);
      expect(invoiceNumber.attribution[0]?.page).toBe(1);
    }, RUN_TIMEOUT_MS + 30_000);
  });

  describe('getRun', () => {
    it('should throw NotFoundError for an unknown run', async () => {
      await expect(documents.getRun(UNKNOWN_RUN_ID, { folderKey })).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
