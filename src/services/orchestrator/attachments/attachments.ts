import { ValidationError, ServerError, PayloadTooLargeError } from '@/core/errors';
import { HttpHeaders } from '@/core/errors/constants';
import { ErrorFactory } from '@/core/errors/error-factory';
import {
  AttachmentResponse,
  AttachmentGetByIdOptions,
  AttachmentCreateOptions,
  AttachmentCreateResponse,
  AttachmentDownloadByIdOptions,
  AttachmentDownloadResponse,
} from '@/models/orchestrator/attachments.types';
import { BucketGetUriResponse } from '../../../models/orchestrator/buckets.types';
import { AttachmentServiceModel } from '../../../models/orchestrator/attachments.models';
import {
  pascalToCamelCaseKeys,
  camelToPascalCaseKeys,
  addPrefixToKeys,
  transformData,
  transformOptions,
  arrayDictionaryToRecord,
} from '../../../utils/transform';
import {
  ORCHESTRATOR_ADDRESS_PATH,
  ORCHESTRATOR_ATTACHMENT_ENDPOINTS,
} from '@/utils/constants/endpoints';
import { ODATA_PREFIX } from '../../../utils/constants/common';
import { createHeaders } from '../../../utils/http/headers';
import { FOLDER_ID } from '../../../utils/constants/headers';
import { track } from '../../../core/telemetry';
import {
  ATTACHMENT_DEFAULT_MAX_BYTES,
  AttachmentsMap,
} from '@/models/orchestrator/attachments.constants';
import { BaseService } from '../../../services/base';
import { BucketMap } from '../../../models/orchestrator/buckets.constants';
import type { IUiPath } from '@/core/types';
import type { ExecutionContext } from '@/core/context/execution';
import { SDKInternalsRegistry } from '@/core/internals';
import { currentTraceContext, traceHeaders } from '@/core/context/trace';

export class AttachmentService extends BaseService implements AttachmentServiceModel {
  /**
   * Configured SDK base URL. A blob transfer that needs the token goes to its origin.
   */
  readonly #baseUrl: string;

  /**
   * Execution context, read for the trace headers of a transfer to the base URL.
   */
  readonly #executionContext: ExecutionContext;

  /**
   * Creates an instance of the Attachments service.
   *
   * @param instance - UiPath SDK instance providing authentication and configuration
   * @param headers - Optional headers sent with every request of this service
   */
  constructor(instance: IUiPath, headers?: Record<string, string>) {
    super(instance, headers);
    this.#baseUrl = instance.config.baseUrl;
    this.#executionContext = SDKInternalsRegistry.get(instance).context;
  }

  @track('Attachments.GetById')
  async getById(id: string, options: AttachmentGetByIdOptions = {}): Promise<AttachmentResponse> {
    if (!id) {
      throw new ValidationError({ message: 'id is required for getById' });
    }

    return this.fetchById(id, options);
  }

  @track('Attachments.DownloadById')
  async downloadById(
    id: string,
    options: AttachmentDownloadByIdOptions = {}
  ): Promise<AttachmentDownloadResponse> {
    if (!id) {
      throw new ValidationError({ message: 'id is required for downloadById' });
    }
    const maxBytes = options.maxBytes ?? ATTACHMENT_DEFAULT_MAX_BYTES;
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
      throw new ValidationError({ message: 'maxBytes must be a positive integer for downloadById' });
    }

    const { name, blobFileAccess } = await this.fetchById(id, {}, options.signal);
    if (!blobFileAccess?.uri) {
      throw new ServerError({ message: 'Attachment download URI missing from the response' });
    }

    const request = await this.#blobRequest(id, blobFileAccess);
    const headers = createHeaders(request.headers);
    const response = await this.transferBlob(id, 'download', () =>
      fetch(request.url, { method: 'GET', headers, signal: options.signal })
    );

    if (!response.ok) {
      throw await this.blobStatusError(id, 'download', response);
    }

    const parts = await this.readWithinLimit(id, response, maxBytes);
    return {
      name,
      content: new Blob(parts, { type: response.headers.get('content-type') ?? '' }),
    };
  }

  @track('Attachments.Create')
  async create(
    name: string,
    content: Blob | Uint8Array<ArrayBuffer> | File,
    options?: AttachmentCreateOptions
  ): Promise<AttachmentCreateResponse> {
    if (!name) {
      throw new ValidationError({ message: 'name is required for create' });
    }
    if (!content) {
      throw new ValidationError({ message: 'content is required for create' });
    }

    // Built with the API's own field names — AttachmentsMap only covers the two
    // timestamp renames, so running this through it would be a no-op.
    // Passing jobKey links the attachment to the job as part of creation.
    const response = await this.post<Record<string, unknown>>(
      ORCHESTRATOR_ATTACHMENT_ENDPOINTS.CREATE,
      camelToPascalCaseKeys({
        name,
        jobKey: options?.jobKey,
        attachmentCategory: options?.category,
      }),
      { headers: createHeaders({ [FOLDER_ID]: options?.folderId }) }
    );

    const camelCased = pascalToCamelCaseKeys(response.data) as AttachmentResponse;
    camelCased.blobFileAccess = transformData(camelCased.blobFileAccess, BucketMap);
    const attachment = transformData(camelCased, AttachmentsMap);

    await this.uploadContent(attachment.id, attachment.blobFileAccess, content);

    // The write URI is a short-lived credential and is spent by this point;
    // the OData context is transport metadata that callers never need.
    const {
      blobFileAccess: _blobFileAccess,
      '@odata.context': _odataContext,
      ...created
    } = attachment as AttachmentResponse & { '@odata.context'?: string };
    return created;
  }

  /**
   * Uploads content to the short-lived URI returned alongside a new attachment.
   * The URI carries its own credential, so no SDK auth header is added unless
   * the response explicitly asks for one.
   */
  private async uploadContent(
    id: string,
    blobFileAccess: BucketGetUriResponse,
    content: Blob | Uint8Array<ArrayBuffer> | File
  ): Promise<void> {
    if (!blobFileAccess?.uri) {
      throw new ServerError({ message: 'Attachment upload URI missing from the create response' });
    }

    const request = await this.#blobRequest(id, blobFileAccess);

    const response = await this.transferBlob(id, 'upload', () =>
      fetch(request.url, {
        method: 'PUT',
        body: content,
        headers: createHeaders(request.headers),
      })
    );

    if (!response.ok) {
      throw await this.blobStatusError(id, 'upload', response);
    }
  }

  /**
   * Builds the error for a storage error status. The body is discarded unread
   * because it has no size limit and can echo the URI, which is a credential.
   */
  private async blobStatusError(id: string, transfer: 'download' | 'upload', response: Response) {
    await this.cancelBody(id, transfer, response.body);
    const label = transfer === 'download' ? 'Download' : 'Upload';
    return ErrorFactory.createFromHttpStatus(response.status, {
      message: response.statusText || `${label} of attachment ${id} failed`,
      code: String(response.status),
      details: {},
      requestId: response.headers.get(HttpHeaders.X_REQUEST_ID) || undefined,
    });
  }

  private async fetchById(
    id: string,
    options: AttachmentGetByIdOptions,
    signal?: AbortSignal
  ): Promise<AttachmentResponse> {
    // Response applies both maps (BucketMap on blobFileAccess, AttachmentsMap on top-level);
    // merge so SDK names from either are rewritten in one pass.
    const apiFieldOptions = transformOptions(options, { ...AttachmentsMap, ...BucketMap });
    const apiOptions = addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions));

    const response = await this.get<AttachmentResponse>(
      ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(id),
      {
        params: apiOptions,
        signal,
      }
    );

    // Transform response from PascalCase to camelCase, then apply field maps
    const camelCased = pascalToCamelCaseKeys(response.data) as AttachmentResponse;
    camelCased.blobFileAccess = transformData(camelCased.blobFileAccess, BucketMap);
    return transformData(camelCased, AttachmentsMap);
  }

  async #blobRequest(
    id: string,
    blobFileAccess: BucketGetUriResponse
  ): Promise<{ url: string; headers: Record<string, string> }> {
    // Storage returns its required headers (e.g. x-ms-blob-type) as parallel
    // key/value arrays; sending them unconverted drops them and the PUT is rejected.
    const rawHeaders = blobFileAccess.headers;
    const headers: Record<string, string> =
      rawHeaders && 'keys' in rawHeaders && 'values' in rawHeaders
        ? arrayDictionaryToRecord(rawHeaders as unknown as { keys: string[]; values: string[] })
        : { ...rawHeaders };

    // No trace headers: the URI points at blob storage, not a UiPath service
    if (!blobFileAccess.requiresAuth) {
      return { url: blobFileAccess.uri, headers };
    }

    // The URI is server-provided: the token goes only to the configured base URL
    const url = this.#orchestratorUrl(blobFileAccess.uri);
    if (!url) {
      throw new ServerError({
        message: `Attachment ${id} asks for credentials on a storage address that is not an Orchestrator address`,
      });
    }
    headers['Authorization'] = `Bearer ${await this.getValidAuthToken()}`;
    // Sent to the base URL, so it carries the trace headers of any other SDK call
    Object.assign(headers, traceHeaders(currentTraceContext(this.#executionContext), url, this.#baseUrl));
    return { url, headers };
  }

  #orchestratorUrl(uri: string): string | undefined {
    try {
      // Orchestrator sends an absolute address, so a relative one is refused, not resolved
      const { pathname, search } = new URL(uri);
      // Orchestrator names its own host, which is not the base URL behind an API gateway
      const url = new URL(new URL(this.#baseUrl).origin);
      url.pathname = pathname;
      url.search = search;
      // Checked after the assignment, which can rewrite the path
      return ORCHESTRATOR_ADDRESS_PATH.test(url.pathname) ? url.href : undefined;
    } catch {
      // The caught error is not logged because its message can contain the URI
      console.warn('Could not parse the attachment storage address or the configured base URL');
      return undefined;
    }
  }

  /**
   * Runs one step of a blob transfer. The URI is a credential and a fetch
   * error message can contain it, so only abort and timeout errors pass through.
   */
  private async transferBlob<T>(
    id: string,
    transfer: 'download' | 'upload',
    step: () => Promise<T>
  ): Promise<T> {
    try {
      return await step();
    } catch (error) {
      const isCancellation =
        error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      const label = transfer === 'download' ? 'Download' : 'Upload';
      throw ErrorFactory.createNetworkError(
        isCancellation ? error : new Error(`${label} of attachment ${id} failed`)
      );
    }
  }

  private async cancelBody(
    id: string,
    transfer: 'download' | 'upload',
    source: { cancel(): Promise<void> } | null
  ): Promise<void> {
    try {
      await source?.cancel();
    } catch {
      // The caught error is not logged because its message can contain the URI
      console.warn(`Could not cancel the ${transfer} of attachment ${id}`);
    }
  }

  private async readWithinLimit(
    id: string,
    response: Response,
    maxBytes: number
  ): Promise<BlobPart[]> {
    const tooLarge = () =>
      new PayloadTooLargeError({
        message: `Attachment ${id} is larger than ${maxBytes} bytes`,
      });

    if (Number(response.headers.get('content-length')) > maxBytes) {
      await this.cancelBody(id, 'download', response.body);
      throw tooLarge();
    }

    // Runtimes without response streams must not return silently empty content
    if (!response.body) {
      const blob = await this.transferBlob(id, 'download', () => response.blob());
      if (blob.size > maxBytes) {
        throw tooLarge();
      }
      return [blob];
    }

    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await this.transferBlob(id, 'download', () => reader.read());
      if (done) {
        return chunks;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await this.cancelBody(id, 'download', reader);
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
}
