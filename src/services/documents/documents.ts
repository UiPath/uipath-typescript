import { track } from '@/core/telemetry';
import { ValidationError } from '@/core/errors';
import type { RequestSpec } from '@/models/common/request-spec';
import type { DocumentServiceModel } from '@/models/documents/documents.models';
import { DOCUMENTS_API_VERSION, DocumentCapabilityEntryMap, DocumentMap } from '@/models/documents/documents.constants';
import type {
  DocumentCapabilitiesGetOptions,
  DocumentCapabilitiesGetResponse,
  DocumentCapabilityEntry,
  DocumentDigitizationEnginesGetResponse,
  DocumentDigitizeOptions,
  DocumentDigitizeResponse,
  DocumentDomGetResponse,
  DocumentExtractedFields,
  DocumentExtractOptions,
  DocumentExtractResponse,
  DocumentFileInput,
  DocumentFolderOptions,
  DocumentOutputSchema,
  DocumentRunContentGetOptions,
  DocumentRunGetOptions,
  DocumentRunGetResponse,
  DocumentUploadOptions,
  DocumentUploadResponse,
} from '@/models/documents/documents.types';
import type {
  RawDocumentCapabilitiesGetResponse,
  RawDocumentDigitizationEnginesGetResponse,
  RawDocumentExtractedFields,
  RawDocumentRun,
  RawDocumentUploadResponse,
} from '@/models/documents/documents.internal-types';
import { DOCUMENTS_ENDPOINTS } from '@/utils/constants/endpoints';
import { FOLDER_KEY, RESPONSE_TYPES } from '@/utils/constants/headers';
import { createHeaders } from '@/utils/http/headers';
import { camelToPascalCaseKeys, pascalToCamelCaseKeys, transformData } from '@/utils/transform';
import { BaseService } from '@/services/base';

/** Field names come from the caller's schema, so only the value metadata is converted. */
function toExtractedFields(fields: RawDocumentExtractedFields): DocumentExtractedFields {
  const converted: DocumentExtractedFields = {};
  for (const [name, node] of Object.entries(fields)) {
    converted[name] = Array.isArray(node) ? node.map(toExtractedFields) : pascalToCamelCaseKeys(node);
  }
  return converted;
}

function toRun(raw: RawDocumentRun): DocumentRunGetResponse {
  const { Result, ...envelope } = raw;
  const run = transformData(pascalToCamelCaseKeys(envelope), DocumentMap);
  if (!Result) {
    return { ...run, result: null };
  }
  const result = 'Output' in Result ? { output: toExtractedFields(Result.Output) } : pascalToCamelCaseKeys(Result);
  return { ...run, result };
}

/**
 * Service for the document capabilities: upload, digitize and extract.
 *
 * @experimental
 *
 * Method documentation lives on {@link DocumentServiceModel}, which this class implements.
 */
export class DocumentService extends BaseService implements DocumentServiceModel {
  @track('Documents.GetCapabilities')
  async getCapabilities(options?: DocumentCapabilitiesGetOptions): Promise<DocumentCapabilitiesGetResponse> {
    const response = await this.get<RawDocumentCapabilitiesGetResponse>(
      DOCUMENTS_ENDPOINTS.CAPABILITIES,
      this.requestSpec(options),
    );
    const index = pascalToCamelCaseKeys(response.data);
    const capabilities: DocumentCapabilityEntry[] = index.capabilities.map((entry: object) =>
      transformData(entry, DocumentCapabilityEntryMap),
    );
    return { ...index, capabilities };
  }

  @track('Documents.GetDigitizationEngines')
  async getDigitizationEngines(): Promise<DocumentDigitizationEnginesGetResponse> {
    const response = await this.get<RawDocumentDigitizationEnginesGetResponse>(
      DOCUMENTS_ENDPOINTS.DIGITIZATION_ENGINES,
      this.requestSpec(),
    );
    return pascalToCamelCaseKeys(response.data);
  }

  @track('Documents.Upload')
  async upload(file: DocumentFileInput, options?: DocumentUploadOptions): Promise<DocumentUploadResponse> {
    if (!file) {
      throw new ValidationError({ message: 'file is required for upload' });
    }
    const formData = new FormData();
    formData.append('file', file instanceof Uint8Array ? new Blob([new Uint8Array(file)]) : file);

    const response = await this.post<RawDocumentUploadResponse>(
      DOCUMENTS_ENDPOINTS.UPLOAD,
      formData,
      this.requestSpec(options),
    );
    return transformData(pascalToCamelCaseKeys(response.data), DocumentMap);
  }

  @track('Documents.Digitize')
  async digitize(documentId: string, options?: DocumentDigitizeOptions): Promise<DocumentDigitizeResponse> {
    if (!documentId) {
      throw new ValidationError({ message: 'documentId is required for digitize' });
    }
    const hasConfig = options?.ocr !== undefined || options?.layout !== undefined;
    const body = {
      Document: { DocumentId: documentId, PageRange: options?.pageRange },
      Config: hasConfig ? camelToPascalCaseKeys({ ocr: options?.ocr, layout: options?.layout }) : undefined,
    };

    const response = await this.post<RawDocumentRun>(DOCUMENTS_ENDPOINTS.DIGITIZE, body, this.requestSpec(options));
    return toRun(response.data) as DocumentDigitizeResponse;
  }

  @track('Documents.Extract')
  async extract(
    documentId: string,
    outputSchema: DocumentOutputSchema,
    options?: DocumentExtractOptions,
  ): Promise<DocumentExtractResponse> {
    if (!documentId) {
      throw new ValidationError({ message: 'documentId is required for extract' });
    }
    if (!outputSchema) {
      throw new ValidationError({ message: 'outputSchema is required for extract' });
    }
    const body = {
      Document: { DocumentId: documentId, PageRange: options?.pageRange },
      Config: { OutputSchema: outputSchema, Prompt: options?.prompt },
    };

    const response = await this.post<RawDocumentRun>(DOCUMENTS_ENDPOINTS.EXTRACT, body, this.requestSpec(options));
    return toRun(response.data) as DocumentExtractResponse;
  }

  @track('Documents.GetRun')
  async getRun(runId: string, options?: DocumentRunGetOptions): Promise<DocumentRunGetResponse> {
    if (!runId) {
      throw new ValidationError({ message: 'runId is required for getRun' });
    }
    const response = await this.get<RawDocumentRun>(DOCUMENTS_ENDPOINTS.RUN.GET_BY_ID(runId), this.requestSpec(options));
    return toRun(response.data);
  }

  @track('Documents.GetText')
  async getText(runId: string, options?: DocumentRunContentGetOptions): Promise<string> {
    this.validateContentArgs(runId, options, 'getText');
    return this.getPlainContent(DOCUMENTS_ENDPOINTS.RUN.TEXT(runId, options?.pageNumber), options);
  }

  @track('Documents.GetMarkdown')
  async getMarkdown(runId: string, options?: DocumentRunContentGetOptions): Promise<string> {
    this.validateContentArgs(runId, options, 'getMarkdown');
    return this.getPlainContent(DOCUMENTS_ENDPOINTS.RUN.MARKDOWN(runId, options?.pageNumber), options);
  }

  @track('Documents.GetDom')
  async getDom(runId: string, options?: DocumentRunContentGetOptions): Promise<DocumentDomGetResponse> {
    this.validateContentArgs(runId, options, 'getDom');
    const response = await this.get<DocumentDomGetResponse>(
      DOCUMENTS_ENDPOINTS.RUN.DOM(runId, options?.pageNumber),
      this.requestSpec(options),
    );
    return response.data;
  }

  private requestSpec(options?: DocumentFolderOptions): RequestSpec {
    return {
      params: { 'api-version': DOCUMENTS_API_VERSION },
      headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }),
    };
  }

  // Text and markdown are not JSON, so they are read as a blob to skip JSON parsing.
  private async getPlainContent(path: string, options?: DocumentFolderOptions): Promise<string> {
    const response = await this.get<Blob>(path, { ...this.requestSpec(options), responseType: RESPONSE_TYPES.BLOB });
    return response.data.text();
  }

  private validateContentArgs(runId: string, options: DocumentRunContentGetOptions | undefined, method: string): void {
    if (!runId) {
      throw new ValidationError({ message: `runId is required for ${method}` });
    }
    const pageNumber = options?.pageNumber;
    if (pageNumber !== undefined && (!Number.isInteger(pageNumber) || pageNumber < 1)) {
      throw new ValidationError({ message: `pageNumber must be a positive integer for ${method}` });
    }
  }
}
