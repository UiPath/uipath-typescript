// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AttachmentService } from '../../../../src/services/orchestrator/attachments';
import { ApiClient } from '../../../../src/core/http/api-client';
import {
  createMockDownloadableAttachment,
  createMockRawAttachment,
} from '@tests/utils/mocks/attachments';
import { createServiceTestDependencies, createMockApiClient } from '../../../utils/setup';
import { createMockError } from '../../../utils/mocks/core';
import { AttachmentGetByIdOptions } from '../../../../src/models/orchestrator/attachments.types';
import { ATTACHMENT_TEST_CONSTANTS } from '../../../utils/constants/attachments';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { ORCHESTRATOR_ATTACHMENT_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { FOLDER_ID, TRACEPARENT, UIPATH_TRACEPARENT_ID } from '@/utils/constants/headers';
import { TRACE_CONTEXT_KEY } from '@/core/context/trace';
import { TRACEPARENT_REGEX, TRACE_CONTEXT_TEST_CONSTANTS } from '@tests/utils/constants/tracing';
import {
  ValidationError,
  ServerError,
  AuthorizationError,
  NetworkError,
  PayloadTooLargeError,
  isPayloadTooLargeError,
} from '@/core/errors';

// ===== MOCKING =====
vi.mock('../../../../src/core/http/api-client');

// ===== TEST SUITE =====
describe('AttachmentService Unit Tests', () => {
  let attachmentService: AttachmentService;
  let mockApiClient: any;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    attachmentService = new AttachmentService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // A service whose configured base URL is an Automation Cloud API gateway
  const createGatewayService = () =>
    new AttachmentService(
      createServiceTestDependencies({ baseUrl: TEST_CONSTANTS.GATEWAY_BASE_URL }).instance
    );

  // A transfer that needs the token goes to the base URL, so it carries trace headers too
  const authenticatedHeaders = {
    Authorization: `Bearer ${TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN}`,
    [TRACEPARENT]: expect.stringMatching(TRACEPARENT_REGEX),
    [UIPATH_TRACEPARENT_ID]: expect.stringMatching(TRACEPARENT_REGEX),
  };

  describe('getById', () => {
    it('should get attachment by ID successfully with all fields mapped correctly', async () => {
      const mockAttachment = createMockRawAttachment();

      mockApiClient.get.mockResolvedValue(mockAttachment);

      const result = await attachmentService.getById(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID);

      expect(result).toBeDefined();
      expect(result.id).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID);
      expect(result.name).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME);
      expect(result.jobKey).toBe(ATTACHMENT_TEST_CONSTANTS.JOB_KEY);
      expect(result.attachmentCategory).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_CATEGORY);

      // Verify the API call uses the correct endpoint
      expect(mockApiClient.get).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID),
        expect.objectContaining({
          params: expect.any(Object),
        })
      );

      // Verify transform: CreationTime -> createdTime
      expect(result.createdTime).toBe(ATTACHMENT_TEST_CONSTANTS.CREATED_TIME);
      expect((result as any).CreationTime).toBeUndefined();

      // Verify transform: LastModificationTime -> lastModifiedTime
      expect(result.lastModifiedTime).toBe(ATTACHMENT_TEST_CONSTANTS.LAST_MODIFIED_TIME);
      expect((result as any).LastModificationTime).toBeUndefined();
    });

    it('should get attachment with options (select) and apply OData prefix', async () => {
      const mockAttachment = createMockRawAttachment();
      mockApiClient.get.mockResolvedValue(mockAttachment);

      const options: AttachmentGetByIdOptions = {
        select: ATTACHMENT_TEST_CONSTANTS.ODATA_SELECT_FIELDS,
      };

      const result = await attachmentService.getById(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID, options);

      expect(result).toBeDefined();
      expect(result.id).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID);

      // Verify API call received OData-prefixed params
      expect(mockApiClient.get).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID),
        expect.objectContaining({
          params: expect.objectContaining({
            '$select': ATTACHMENT_TEST_CONSTANTS.ODATA_SELECT_FIELDS,
          }),
        })
      );
    });

    it('should include blobFileAccess in the response', async () => {
      const mockAttachment = createMockRawAttachment();
      mockApiClient.get.mockResolvedValue(mockAttachment);

      const result = await attachmentService.getById(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID);

      expect(result.blobFileAccess).toBeDefined();
      expect(result.blobFileAccess.uri).toBe(ATTACHMENT_TEST_CONSTANTS.BLOB_URI);
      expect(result.blobFileAccess.httpMethod).toBe(ATTACHMENT_TEST_CONSTANTS.BLOB_HTTP_METHOD);
      expect(result.blobFileAccess.requiresAuth).toBe(false);
    });

    it('should throw ValidationError when id is empty string', async () => {
      await expect(attachmentService.getById('')).rejects.toThrow(
        ATTACHMENT_TEST_CONSTANTS.ERROR_ID_REQUIRED
      );

      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should handle API errors', async () => {
      const error = createMockError(ATTACHMENT_TEST_CONSTANTS.ERROR_ATTACHMENT_NOT_FOUND);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        attachmentService.getById(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID)
      ).rejects.toThrow(ATTACHMENT_TEST_CONSTANTS.ERROR_ATTACHMENT_NOT_FOUND);
    });

    it('should rewrite renamed SDK field names in select before calling the API', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawAttachment());

      await attachmentService.getById(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID,
        { select: 'name,createdTime,lastModifiedTime' },
      );

      // createdTime → creationTime, lastModifiedTime → lastModificationTime.
      expect(mockApiClient.get).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID),
        expect.objectContaining({
          params: expect.objectContaining({
            '$select': 'name,creationTime,lastModificationTime',
          }),
        }),
      );
    });

    it('should rewrite both AttachmentsMap and BucketMap field names in OData strings', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawAttachment());

      await attachmentService.getById(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID,
        { select: 'name,createdTime,blobFileAccess/path,blobFileAccess/httpMethod' },
      );

      // AttachmentsMap: createdTime → creationTime.
      // BucketMap (applied to nested blobFileAccess fields): path → fullPath, httpMethod → verb.
      expect(mockApiClient.get).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID),
        expect.objectContaining({
          params: expect.objectContaining({
            '$select': 'name,creationTime,blobFileAccess/fullPath,blobFileAccess/verb',
          }),
        }),
      );
    });
  });

  describe('create', () => {
    const uploadBody = new Blob([ATTACHMENT_TEST_CONSTANTS.UPLOAD_CONTENT]);
    let fetchMock: any;

    beforeEach(() => {
      fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201 });
      vi.stubGlobal('fetch', fetchMock);
      mockApiClient.post.mockResolvedValue(createMockRawAttachment());
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('should create the attachment and upload its content', async () => {
      const result = await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      expect(result.id).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID);
      expect(result.name).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME);

      // The content is PUT to the URI returned by the create call
      expect(fetchMock).toHaveBeenCalledWith(
        ATTACHMENT_TEST_CONSTANTS.BLOB_URI,
        expect.objectContaining({
          method: 'PUT',
          body: uploadBody,
        })
      );
    });

    it('should send a PascalCase body to the OData endpoint', async () => {
      await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.CREATE,
        expect.objectContaining({ Name: ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME }),
        expect.any(Object)
      );
    });

    it('should link to a job when jobKey is supplied', async () => {
      await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody,
        {
          jobKey: ATTACHMENT_TEST_CONSTANTS.JOB_KEY,
          category: ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_CATEGORY,
          folderId: TEST_CONSTANTS.FOLDER_ID,
        }
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.CREATE,
        expect.objectContaining({
          Name: ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
          JobKey: ATTACHMENT_TEST_CONSTANTS.JOB_KEY,
          AttachmentCategory: ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_CATEGORY,
        }),
        expect.objectContaining({
          headers: { [FOLDER_ID]: String(TEST_CONSTANTS.FOLDER_ID) },
        })
      );
    });

    it('should convert storage headers from key/value arrays before uploading', async () => {
      // Storage returns required headers as parallel arrays; sending them
      // unconverted drops x-ms-blob-type and the PUT is rejected.
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({
          BlobFileAccess: {
            Uri: ATTACHMENT_TEST_CONSTANTS.BLOB_URI,
            Verb: 'PUT',
            RequiresAuth: false,
            Headers: { Keys: ['x-ms-blob-type'], Values: ['BlockBlob'] },
          },
        })
      );

      await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      expect(fetchMock).toHaveBeenCalledWith(
        ATTACHMENT_TEST_CONSTANTS.BLOB_URI,
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-ms-blob-type': 'BlockBlob' }),
        })
      );
    });

    it('should not send a folder header when no folderId is supplied', async () => {
      await attachmentService.create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody);

      // The attachment then lands in the tenant's default folder. Sending the
      // header with an undefined value would target a folder that doesn't exist.
      const [, , config] = mockApiClient.post.mock.calls[0];
      expect(config.headers).not.toHaveProperty(FOLDER_ID);
    });

    it('should not expose the upload URI on the response', async () => {
      const result = await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      // The write URI is a short-lived credential and must not leak to callers
      expect((result as any).blobFileAccess).toBeUndefined();
    });

    it('should not leak OData transport metadata on the response', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({ '@odata.context': 'https://tenant/odata/$metadata#Attachments/$entity' })
      );

      const result = await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      expect((result as any)['@odata.context']).toBeUndefined();
    });

    it('should apply the transform pipeline to the created attachment', async () => {
      const result = await attachmentService.create(
        ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
        uploadBody
      );

      expect(result.createdTime).toBe(ATTACHMENT_TEST_CONSTANTS.CREATED_TIME);
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.lastModifiedTime).toBe(ATTACHMENT_TEST_CONSTANTS.LAST_MODIFIED_TIME);
      expect((result as any).LastModificationTime).toBeUndefined();
    });

    it('should throw ValidationError when name is empty string', async () => {
      await expect(
        attachmentService.create('', uploadBody)
      ).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when content is missing', async () => {
      await expect(
        attachmentService.create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, undefined as any)
      ).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should throw ServerError when the create response has no upload URI', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({ BlobFileAccess: { Uri: undefined } })
      );

      await expect(
        attachmentService.create(
          ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
          uploadBody
        )
      ).rejects.toBeInstanceOf(ServerError);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should throw when the content upload fails', async () => {
      fetchMock.mockResolvedValue(
        new Response(ATTACHMENT_TEST_CONSTANTS.XML_UPLOAD_ERROR_BODY, {
          status: 403,
          statusText: ATTACHMENT_TEST_CONSTANTS.ERROR_UPLOAD_FAILED,
          headers: { 'content-type': 'application/xml' },
        })
      );

      const error = await attachmentService
        .create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AuthorizationError);
      expect((error as AuthorizationError).message).toBe(
        ATTACHMENT_TEST_CONSTANTS.ERROR_UPLOAD_FAILED
      );
    });

    it('should keep the storage body out of the upload error', async () => {
      const body = JSON.stringify({
        message: `Signature mismatch for ${ATTACHMENT_TEST_CONSTANTS.BLOB_URI}`,
      });
      fetchMock.mockResolvedValue(
        new Response(body, { status: 403, headers: { 'content-type': 'application/json' } })
      );

      const error = await attachmentService
        .create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AuthorizationError);
      expect(error).toHaveProperty(
        'message',
        `Upload of attachment ${ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID} failed`
      );
    });

    it('should send Authorization when the upload requires auth on an Orchestrator address', async () => {
      const orchestratorUri = `${TEST_CONSTANTS.BASE_URL}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`;
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({
          BlobFileAccess: { Uri: orchestratorUri, Verb: 'PUT', RequiresAuth: true },
        })
      );

      await attachmentService.create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody);

      expect(fetchMock).toHaveBeenCalledWith(
        orchestratorUri,
        expect.objectContaining({
          headers: authenticatedHeaders,
        })
      );
    });

    it('should refuse to send Authorization to an upload address that is not an Orchestrator address', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({
          BlobFileAccess: {
            Uri: ATTACHMENT_TEST_CONSTANTS.BLOB_URI,
            Verb: 'PUT',
            RequiresAuth: true,
          },
        })
      );

      const error = await attachmentService
        .create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should upload to the base URL when Orchestrator names its platform host', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({
          BlobFileAccess: {
            Uri: `${TEST_CONSTANTS.GATEWAY_PLATFORM_ORIGIN}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
            Verb: 'PUT',
            RequiresAuth: true,
          },
        })
      );

      await createGatewayService().create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody);

      expect(fetchMock).toHaveBeenCalledWith(
        `${TEST_CONSTANTS.GATEWAY_BASE_URL}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
        expect.objectContaining({
          method: 'PUT',
          headers: authenticatedHeaders,
        })
      );
    });

    it('should upload to the base URL whatever host the address names', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockRawAttachment({
          BlobFileAccess: {
            Uri: `${ATTACHMENT_TEST_CONSTANTS.STORAGE_ORIGIN}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
            Verb: 'PUT',
            RequiresAuth: true,
          },
        })
      );

      await attachmentService.create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody);

      expect(fetchMock).toHaveBeenCalledWith(
        `${TEST_CONSTANTS.BASE_URL}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
        expect.objectContaining({ method: 'PUT' })
      );
    });

    it('should map a rejected upload to a NetworkError without the URI', async () => {
      fetchMock.mockRejectedValue(
        new TypeError(`Failed to parse URL from ${ATTACHMENT_TEST_CONSTANTS.BLOB_URI}`)
      );

      const error = await attachmentService
        .create(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME, uploadBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error).toHaveProperty(
        'message',
        `Upload of attachment ${ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_ID} failed`
      );
    });

    it('should handle API errors from the create call', async () => {
      const error = createMockError(ATTACHMENT_TEST_CONSTANTS.ERROR_ATTACHMENT_NOT_FOUND);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        attachmentService.create(
          ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME,
          uploadBody
        )
      ).rejects.toThrow(ATTACHMENT_TEST_CONSTANTS.ERROR_ATTACHMENT_NOT_FOUND);
    });
  });

  describe('downloadById', () => {
    const { ATTACHMENT_ID, DOWNLOAD_CONTENT, DOWNLOAD_URI } = ATTACHMENT_TEST_CONSTANTS;
    const orchestratorUri = `${TEST_CONSTANTS.BASE_URL}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`;
    const contentLength = DOWNLOAD_CONTENT.length;
    let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

    const contentResponse = (headers: Record<string, string> = {}) =>
      new Response(DOWNLOAD_CONTENT, {
        status: 200,
        headers: { 'content-type': ATTACHMENT_TEST_CONSTANTS.DOWNLOAD_CONTENT_TYPE, ...headers },
      });

    const streamlessResponse = () =>
      Object.defineProperty(contentResponse(), 'body', { value: null });

    const sentHeaders = () => fetchMock.mock.calls[0][1]?.headers;

    beforeEach(() => {
      fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => contentResponse());
      vi.stubGlobal('fetch', fetchMock);
      mockApiClient.get.mockResolvedValue(createMockDownloadableAttachment());
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('should return the attachment name and the exact bytes', async () => {
      const bytes = new Uint8Array([0, 255, 10, 13, 128]);
      fetchMock.mockResolvedValue(new Response(bytes));

      const result = await attachmentService.downloadById(ATTACHMENT_ID);

      expect(result.name).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME);
      expect(new Uint8Array(await result.content.arrayBuffer())).toEqual(bytes);
      expect(fetchMock).toHaveBeenCalledWith(
        DOWNLOAD_URI,
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('should convert storage headers from key/value arrays', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Headers: { Keys: ['x-ms-blob-type'], Values: ['BlockBlob'] },
        })
      );

      await attachmentService.downloadById(ATTACHMENT_ID);

      expect(sentHeaders()).toEqual({ 'x-ms-blob-type': 'BlockBlob' });
    });

    it('should send Authorization when the storage access requires auth on an Orchestrator address', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({ Uri: orchestratorUri, RequiresAuth: true })
      );

      await attachmentService.downloadById(ATTACHMENT_ID);

      expect(fetchMock).toHaveBeenCalledWith(orchestratorUri, expect.any(Object));
      expect(sentHeaders()).toEqual(authenticatedHeaders);
    });

    it('should join the session trace when the storage access requires auth', async () => {
      const { instance, executionContext } = createServiceTestDependencies();
      executionContext.set(TRACE_CONTEXT_KEY, () => ({
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
        spanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
      }));
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({ Uri: orchestratorUri, RequiresAuth: true })
      );

      await new AttachmentService(instance).downloadById(ATTACHMENT_ID);

      expect(sentHeaders()).toEqual({
        Authorization: `Bearer ${TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN}`,
        [UIPATH_TRACEPARENT_ID]: `00-${TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID}-${TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID}-01`,
      });
    });

    it('should refuse to send Authorization to a storage address that is not an Orchestrator address', async () => {
      mockApiClient.get.mockResolvedValue(createMockDownloadableAttachment({ RequiresAuth: true }));

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should refuse to send Authorization to a storage address that is not a URL', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Uri: TEST_CONSTANTS.BASE_URL_NOT_A_URL,
          RequiresAuth: true,
        })
      );

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(warn.mock.calls).toEqual([
        ['Could not parse the attachment storage address or the configured base URL'],
      ]);
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should refuse to send Authorization when the configured base URL is not a URL', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({ Uri: orchestratorUri, RequiresAuth: true })
      );
      const service = new AttachmentService(
        createServiceTestDependencies({ baseUrl: TEST_CONSTANTS.BASE_URL_NOT_A_URL }).instance
      );

      const error = await service.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(warn.mock.calls).toEqual([
        ['Could not parse the attachment storage address or the configured base URL'],
      ]);
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should download from the base URL when Orchestrator names its platform host', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Uri: `${TEST_CONSTANTS.GATEWAY_PLATFORM_ORIGIN}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
          RequiresAuth: true,
        })
      );

      await createGatewayService().downloadById(ATTACHMENT_ID);

      expect(fetchMock).toHaveBeenCalledWith(
        `${TEST_CONSTANTS.GATEWAY_BASE_URL}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
        expect.any(Object)
      );
      expect(sentHeaders()).toEqual(authenticatedHeaders);
    });

    it('should download from the base URL whatever host the address names', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Uri: `${ATTACHMENT_TEST_CONSTANTS.STORAGE_ORIGIN}${ATTACHMENT_TEST_CONSTANTS.ORCHESTRATOR_ADDRESS_PATH}`,
          RequiresAuth: true,
        })
      );

      await attachmentService.downloadById(ATTACHMENT_ID);

      expect(fetchMock).toHaveBeenCalledWith(orchestratorUri, expect.any(Object));
    });

    it('should refuse to send Authorization to a storage address whose path starts with two slashes', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Uri: `${TEST_CONSTANTS.GATEWAY_PLATFORM_ORIGIN}${ATTACHMENT_TEST_CONSTANTS.DOUBLE_SLASH_ADDRESS_PATH}`,
          RequiresAuth: true,
        })
      );

      const error = await createGatewayService().downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should refuse to send Authorization when the path leaves Orchestrator on the base URL', async () => {
      mockApiClient.get.mockResolvedValue(
        createMockDownloadableAttachment({
          Uri: ATTACHMENT_TEST_CONSTANTS.BACKSLASH_ADDRESS,
          RequiresAuth: true,
        })
      );

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty(
        'message',
        `Attachment ${ATTACHMENT_ID} asks for credentials on a storage address that is not an Orchestrator address`
      );
      expect(mockApiClient.getValidToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should not send Authorization when the storage access does not require auth', async () => {
      await attachmentService.downloadById(ATTACHMENT_ID);

      expect(sentHeaders()).toEqual({});
    });

    it('should reject an empty id without calling the API', async () => {
      await expect(attachmentService.downloadById('')).rejects.toThrow(
        ATTACHMENT_TEST_CONSTANTS.ERROR_ID_REQUIRED_DOWNLOAD
      );

      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it.each([0, -1, 1.5])('should reject maxBytes %s without calling the API', async (maxBytes) => {
      const error = await attachmentService
        .downloadById(ATTACHMENT_ID, { maxBytes })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect(error).toHaveProperty('message', ATTACHMENT_TEST_CONSTANTS.ERROR_MAX_BYTES);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject a content-length above maxBytes and cancel the body', async () => {
      const cancel = vi.fn();
      fetchMock.mockResolvedValue(
        new Response(new ReadableStream({ cancel }), { headers: { 'content-length': '11' } })
      );

      const error = await attachmentService
        .downloadById(ATTACHMENT_ID, { maxBytes: 10 })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PayloadTooLargeError);
      expect(isPayloadTooLargeError(error)).toBe(true);
      expect(error).not.toBeInstanceOf(ServerError);
      expect(error).toHaveProperty('message', `Attachment ${ATTACHMENT_ID} is larger than 10 bytes`);
      expect(error).toHaveProperty('statusCode', undefined);
      expect(cancel).toHaveBeenCalled();
    });

    it('should reject a body that grows above maxBytes and cancel the stream', async () => {
      const cancel = vi.fn();
      const endless = new ReadableStream<Uint8Array>({
        pull: (controller) => controller.enqueue(new Uint8Array(4)),
        cancel,
      });
      fetchMock.mockResolvedValue(new Response(endless));

      await expect(
        attachmentService.downloadById(ATTACHMENT_ID, { maxBytes: 10 })
      ).rejects.toBeInstanceOf(PayloadTooLargeError);

      expect(cancel).toHaveBeenCalled();
    });

    it('should accept a body of exactly maxBytes', async () => {
      fetchMock.mockResolvedValue(contentResponse({ 'content-length': String(contentLength) }));

      const result = await attachmentService.downloadById(ATTACHMENT_ID, { maxBytes: contentLength });

      expect(await result.content.text()).toBe(DOWNLOAD_CONTENT);
      expect(result.content.type).toBe(ATTACHMENT_TEST_CONSTANTS.DOWNLOAD_CONTENT_TYPE);
    });

    it('should apply the 100 MiB default limit', async () => {
      const tooLong = ATTACHMENT_TEST_CONSTANTS.DEFAULT_MAX_BYTES + 1;
      fetchMock.mockResolvedValue(contentResponse({ 'content-length': String(tooLong) }));

      await expect(attachmentService.downloadById(ATTACHMENT_ID)).rejects.toThrow(
        `larger than ${ATTACHMENT_TEST_CONSTANTS.DEFAULT_MAX_BYTES} bytes`
      );
    });

    it.each([
      ['application/xml', ATTACHMENT_TEST_CONSTANTS.XML_UPLOAD_ERROR_BODY],
      ['application/json', JSON.stringify({ message: `Signature mismatch for ${DOWNLOAD_URI}` })],
    ])('should map a storage 403 with an %s body to a typed error without the URI', async (contentType, body) => {
      fetchMock.mockResolvedValue(
        new Response(body, {
          status: 403,
          statusText: ATTACHMENT_TEST_CONSTANTS.ERROR_DOWNLOAD_FORBIDDEN,
          headers: { 'content-type': contentType },
        })
      );

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AuthorizationError);
      expect((error as AuthorizationError).message).not.toContain(DOWNLOAD_URI);
      expect(error).toHaveProperty('message', ATTACHMENT_TEST_CONSTANTS.ERROR_DOWNLOAD_FORBIDDEN);
    });

    it('should name the attachment when storage sends no status text', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty('message', `Download of attachment ${ATTACHMENT_ID} failed`);
    });

    it('should discard a storage error body without reading it', async () => {
      const pull = vi.fn();
      const cancel = vi.fn();
      const unread = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
      fetchMock.mockResolvedValue(
        new Response(unread, {
          status: 500,
          headers: { 'x-request-id': ATTACHMENT_TEST_CONSTANTS.STORAGE_REQUEST_ID },
        })
      );

      const error = await attachmentService
        .downloadById(ATTACHMENT_ID, { maxBytes: 10 })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty('requestId', ATTACHMENT_TEST_CONSTANTS.STORAGE_REQUEST_ID);
      expect(pull).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalled();
    });

    it.each([
      ['content-length is above maxBytes', { 'content-length': '11' }],
      ['the streamed body is above maxBytes', {}],
    ])('should still report the size limit when cancelling fails and %s', async (_case, headers) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uncancellable = new ReadableStream<Uint8Array>({
        pull: (controller) => controller.enqueue(new Uint8Array(11)),
        cancel: () => Promise.reject(new Error(`cannot cancel ${DOWNLOAD_URI}`)),
      });
      fetchMock.mockResolvedValue(new Response(uncancellable, { headers }));

      const error = await attachmentService
        .downloadById(ATTACHMENT_ID, { maxBytes: 10 })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(PayloadTooLargeError);
      expect(error).toHaveProperty('message', `Attachment ${ATTACHMENT_ID} is larger than 10 bytes`);
      expect(warn.mock.calls).toEqual([
        [`Could not cancel the download of attachment ${ATTACHMENT_ID}`],
      ]);
    });

    it('should throw ServerError when the download URI is missing', async () => {
      mockApiClient.get.mockResolvedValue(createMockDownloadableAttachment({ Uri: undefined }));

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServerError);
      expect(error).toHaveProperty('message', ATTACHMENT_TEST_CONSTANTS.ERROR_DOWNLOAD_URI_MISSING);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('should pass the signal to the metadata request and to the download', async () => {
      const { signal } = new AbortController();

      await attachmentService.downloadById(ATTACHMENT_ID, { signal });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        ORCHESTRATOR_ATTACHMENT_ENDPOINTS.GET_BY_ID(ATTACHMENT_ID),
        expect.objectContaining({ signal })
      );
      expect(fetchMock).toHaveBeenCalledWith(DOWNLOAD_URI, expect.objectContaining({ signal }));
    });

    it('should map a rejected fetch to a NetworkError without the URI', async () => {
      fetchMock.mockRejectedValue(new TypeError(`request to ${DOWNLOAD_URI} failed`));

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error).toHaveProperty('message', `Download of attachment ${ATTACHMENT_ID} failed`);
    });

    it.each([
      ['AbortError', 'Request was aborted'],
      ['TimeoutError', 'Request timed out'],
    ])('should report a body read stopped by %s as such', async (errorName, expected) => {
      const stopped = new DOMException('The operation was aborted due to timeout', errorName);
      fetchMock.mockResolvedValue(
        new Response(new ReadableStream({ pull: (controller) => controller.error(stopped) }))
      );

      const error = await attachmentService.downloadById(ATTACHMENT_ID).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error).toHaveProperty('message', expected);
    });

    it('should return the content when the runtime exposes no body stream', async () => {
      fetchMock.mockResolvedValue(streamlessResponse());

      const result = await attachmentService.downloadById(ATTACHMENT_ID);

      expect(result.name).toBe(ATTACHMENT_TEST_CONSTANTS.ATTACHMENT_NAME);
      expect(await result.content.text()).toBe(DOWNLOAD_CONTENT);
    });

    it('should enforce maxBytes when the runtime exposes no body stream', async () => {
      fetchMock.mockResolvedValue(streamlessResponse());

      await expect(
        attachmentService.downloadById(ATTACHMENT_ID, { maxBytes: contentLength - 1 })
      ).rejects.toBeInstanceOf(PayloadTooLargeError);
    });
  });
});
