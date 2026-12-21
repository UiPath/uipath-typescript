// ===== IMPORTS =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { field, resource } from '@/resources';
import { ProcessService } from '../../../../src/services/orchestrator/processes';
import { PROCESS_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { ApiClient } from '../../../../src/core/http/api-client';
import { PaginationHelpers } from '../../../../src/utils/pagination/helpers';
import { 
  createMockRawOrchestratorProcess, 
  createMockProcessStartResponse,
  createMockProcessStartApiResponse,
  createMockOrchestratorProcesses
} from '../../../utils/mocks/processes';
import { 
  createMockError, 
  TEST_CONSTANTS
} from '../../../utils/mocks';
import { 
  PROCESS_TEST_CONSTANTS
} from '../../../utils/constants';
import { createServiceTestDependencies, createMockApiClient } from '../../../utils/setup';
import { createHeldSessionLicense } from '../../../utils/mocks/session-license';
import { JobPriority, ProcessGetAllOptions, ProcessGetResponse, ProcessGetByIdOptions, ProcessRef, ProcessStartRefOptions, ProcessStartRequest } from '@/models/orchestrator/processes.types';
import { FOLDER_ID, FOLDER_KEY, FOLDER_PATH_ENCODED, JOB_KEY } from '../../../../src/utils/constants/headers';
import { DEBUG_CONTEXT_KEY } from '../../../../src/core/context/execution';
import { TRACE_CONTEXT_KEY } from '@/core/context/trace';
import { SESSION_TRACER_KEY } from '@/core/tracing/constants';
import type { SessionTracer } from '@/core/tracing/types';
import { TRACE_CONTEXT_TEST_CONSTANTS } from '@tests/utils/constants/tracing';
import { JOB_TEST_CONSTANTS } from '../../../utils/constants/jobs';
import { OVERRIDE_TEST_CONSTANTS } from '../../../utils/constants/overrides';
import { RequestOptions } from '../../../../src/models/common';
import { AuthenticationError, NotFoundError, ValidationError } from '../../../../src/core/errors';

// ===== MOCKING =====
// Mock the dependencies
vi.mock('../../../../src/core/http/api-client');

// Import mock objects using vi.hoisted() - this ensures they're available before vi.mock() calls
const mocks = vi.hoisted(() => {
  // Import/re-export the mock utilities from core
  return import('../../../utils/mocks/core');
});

// Setup mocks at module level
// NOTE: We do NOT mock transformData - we want to test the actual transformation logic!
vi.mock('../../../../src/utils/pagination/helpers', async () => (await mocks).mockPaginationHelpers);

// ===== TEST SUITE =====
describe('ProcessService Unit Tests', () => {
  let service: ProcessService;
  let mockApiClient: any;

  beforeEach(() => {
    // Create mock instances using centralized setup
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    // Mock the ApiClient constructor
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    service = new ProcessService(instance);

    // Reset pagination helpers mock before each test
    vi.mocked(PaginationHelpers.getAll).mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getAll', () => {
    it('should return all processes with pagination when pagination options provided', async () => {
      const mockProcesses = createMockOrchestratorProcesses(2);
      const mockResponse = {
        items: mockProcesses,
        totalCount: 2,
        hasNextPage: true,
        nextCursor: TEST_CONSTANTS.NEXT_CURSOR,
        previousCursor: null,
        currentPage: 1,
        totalPages: 1
      };

      // Mock PaginationHelpers.getAll
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getAll({ pageSize: TEST_CONSTANTS.PAGE_SIZE });

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          getByFolderEndpoint: PROCESS_ENDPOINTS.GET_ALL,
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          pageSize: TEST_CONSTANTS.PAGE_SIZE
        })
      );

      expect(result).toEqual(mockResponse);
      expect(result.items).toHaveLength(2);
    });

    it('should not wait for the session license', async () => {
      const { license } = createHeldSessionLicense();
      const { instance } = createServiceTestDependencies({ sessionLicense: license });
      const mockResponse = { items: createMockOrchestratorProcesses(2), totalCount: 2 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      await expect(new ProcessService(instance).getAll()).resolves.toEqual(mockResponse);

      expect(license.ensure).not.toHaveBeenCalled();
    });

    it('should return all processes without pagination when no pagination options provided', async () => {
      const mockProcesses = createMockOrchestratorProcesses(2);
      const mockResponse = {
        items: mockProcesses,
        totalCount: 2
      };

      // Mock PaginationHelpers.getAll
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getAll();

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          getByFolderEndpoint: PROCESS_ENDPOINTS.GET_ALL,
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        undefined
      );

      expect(result).toEqual(mockResponse);
      expect(result.items).toHaveLength(2);
    });

    it('should transform each raw process to SDK field names', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getAll();

      const { transformFn } = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      const transformed = transformFn!(createMockRawOrchestratorProcess()) as ProcessGetResponse;

      expect(transformed.id).toBe(PROCESS_TEST_CONSTANTS.PROCESS_ID);
      expect(transformed.packageKey).toBe(PROCESS_TEST_CONSTANTS.PROCESS_KEY);
      expect(transformed.packageVersion).toBe(PROCESS_TEST_CONSTANTS.PACKAGE_VERSION);
      expect(transformed.createdTime).toBe(PROCESS_TEST_CONSTANTS.TIME);
      expect(transformed).not.toHaveProperty('ProcessVersion');
      expect(transformed).not.toHaveProperty('CreationTime');
    });

    it('should list processes from the same endpoint whether or not a folder is given', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getAll();

      const { getEndpoint } = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      expect(getEndpoint(undefined)).toBe(PROCESS_ENDPOINTS.GET_ALL);
      expect(getEndpoint(TEST_CONSTANTS.FOLDER_ID)).toBe(PROCESS_ENDPOINTS.GET_ALL);
    });

    it('should handle folderId filter', async () => {
      const mockResponse = {
        items: createMockOrchestratorProcesses(1),
        totalCount: 1
      };

      // Mock PaginationHelpers.getAll
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options: ProcessGetAllOptions = { folderId: TEST_CONSTANTS.FOLDER_ID };
      await service.getAll(options);

      // Verify PaginationHelpers.getAll was called with folderId
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          getByFolderEndpoint: PROCESS_ENDPOINTS.GET_ALL,
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({ folderId: TEST_CONSTANTS.FOLDER_ID })
      );
    });

    it('should handle API errors', async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);

      // Mock PaginationHelpers.getAll to throw error
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(service.getAll()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should translate SDK field names to API names in filter/orderby before delegating', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(
        createMockOrchestratorProcesses(),
      );

      await service.getAll({
        filter: "processName eq 'InvoiceBot' and processKey eq 'abc'",
        orderby: 'createdTime desc',
      });

      // processName → releaseName, processKey → releaseKey, createdTime → creationTime.
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          filter: "releaseName eq 'InvoiceBot' and releaseKey eq 'abc'",
          orderby: 'creationTime desc',
        }),
      );
    });

  });

  describe('getById', () => {
    it('should get process by ID successfully with all fields mapped correctly', async () => {
      const mockProcess = createMockRawOrchestratorProcess();
      mockApiClient.get.mockResolvedValue(mockProcess);

      const result = await service.getById(
        PROCESS_TEST_CONSTANTS.PROCESS_ID, 
        TEST_CONSTANTS.FOLDER_ID
      );
      
      // Verify the result (after transformation)
      expect(result).toBeDefined();
      expect(result.id).toBe(PROCESS_TEST_CONSTANTS.PROCESS_ID);
      expect(result.lastModifiedTime).toBe(PROCESS_TEST_CONSTANTS.TIME);
      expect(result.createdTime).toBe(PROCESS_TEST_CONSTANTS.TIME);
      expect(result.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect(result.packageKey).toBe(PROCESS_TEST_CONSTANTS.PROCESS_KEY);
      expect(result.packageVersion).toBe(PROCESS_TEST_CONSTANTS.PACKAGE_VERSION);

      // Verify the API call has correct endpoint and headers
      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_BY_ID(PROCESS_TEST_CONSTANTS.PROCESS_ID),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString()
          }),
          params: expect.any(Object)
        })
      );
    });

    it('should get process by ID with options', async () => {
      const mockProcess = createMockRawOrchestratorProcess();
      mockApiClient.get.mockResolvedValue(mockProcess);

      const options: ProcessGetByIdOptions = { expand: PROCESS_TEST_CONSTANTS.EXPAND_ARGUMENTS };
      await service.getById(
        PROCESS_TEST_CONSTANTS.PROCESS_ID, 
        TEST_CONSTANTS.FOLDER_ID,
        options
      );

      // Verify options are passed in params with $ prefix
      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_BY_ID(PROCESS_TEST_CONSTANTS.PROCESS_ID),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString()
          }),
          params: expect.objectContaining({
            '$expand': PROCESS_TEST_CONSTANTS.EXPAND_ARGUMENTS
          })
        })
      );
    });

    it('should handle API errors', async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(service.getById(
        PROCESS_TEST_CONSTANTS.PROCESS_ID,
        TEST_CONSTANTS.FOLDER_ID
      )).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should rewrite renamed SDK field names in select before calling the API', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawOrchestratorProcess());

      await service.getById(
        PROCESS_TEST_CONSTANTS.PROCESS_ID,
        TEST_CONSTANTS.FOLDER_ID,
        { select: 'name,processName,createdTime' },
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_BY_ID(PROCESS_TEST_CONSTANTS.PROCESS_ID),
        expect.objectContaining({
          params: expect.objectContaining({
            '$select': 'name,releaseName,creationTime',
          }),
        }),
      );
    });
  });

  describe('start under a debug context', () => {
    const startRequest = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;

    it('carries the parent job key on StartJobs while a debug context is set', async () => {
      const { instance, executionContext } = createServiceTestDependencies();
      executionContext.set(DEBUG_CONTEXT_KEY, { jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      await new ProcessService(instance).start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.any(Object),
        expect.objectContaining({ headers: expect.objectContaining({ [JOB_KEY]: JOB_TEST_CONSTANTS.JOB_KEY }) })
      );
    });

    it('sends no job key without a debug context', async () => {
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      await service.start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      const [, , options] = mockApiClient.post.mock.calls[0];
      expect(options.headers).not.toHaveProperty(JOB_KEY);
    });

    it('carries the job key Action Center delivers with the first token of the session', async () => {
      const { instance, executionContext } = createServiceTestDependencies();
      mockApiClient.getValidToken.mockImplementation(async () => {
        executionContext.set(DEBUG_CONTEXT_KEY, { jobKey: JOB_TEST_CONSTANTS.JOB_KEY });
        return TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN;
      });
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      await new ProcessService(instance).start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      const [, , options] = mockApiClient.post.mock.calls[0];
      expect(options.headers[JOB_KEY]).toBe(JOB_TEST_CONSTANTS.JOB_KEY);
    });

    it('rejects without calling StartJobs when no token can be obtained', async () => {
      mockApiClient.getValidToken.mockRejectedValue(new AuthenticationError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(service.start(startRequest, TEST_CONSTANTS.FOLDER_ID)).rejects.toBeInstanceOf(AuthenticationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });
  });

  describe('start under a session trace', () => {
    const startRequest = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;

    function tracedService(spanId?: string): ProcessService {
      const { instance, executionContext } = createServiceTestDependencies();
      executionContext.set(TRACE_CONTEXT_KEY, () => ({ traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID, spanId }));
      return new ProcessService(instance);
    }

    beforeEach(() => {
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));
    });

    it('links the job to the session trace and the active span', async () => {
      await tracedService(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID).start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo).toEqual(expect.objectContaining({
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
        parentOperationId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      }));
    });

    it('links the job by the ref form too', async () => {
      await tracedService(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID).start(
        { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME },
        { folderId: TEST_CONSTANTS.FOLDER_ID }
      );

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo).toEqual(expect.objectContaining({
        releaseName: PROCESS_TEST_CONSTANTS.PROCESS_NAME,
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
      }));
    });

    it('links the job by parentOperationId alone when no span is active', async () => {
      await tracedService().start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.parentOperationId).toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
      expect(body.startInfo).not.toHaveProperty('traceId');
      expect(body.startInfo).not.toHaveProperty('parentSpanId');
    });

    it('keeps the caller parentOperationId', async () => {
      await tracedService(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID).start(
        { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME },
        { folderId: TEST_CONSTANTS.FOLDER_ID, parentOperationId: TRACE_CONTEXT_TEST_CONSTANTS.CALLER_PARENT_OPERATION_ID }
      );

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo).toEqual(expect.objectContaining({
        parentOperationId: TRACE_CONTEXT_TEST_CONSTANTS.CALLER_PARENT_OPERATION_ID,
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID,
      }));
    });

    it('replaces untyped trace fields with the session trace under an active span', async () => {
      // traceId and parentSpanId are not typed start fields; the ref form forwards extra fields as they are.
      const options = {
        folderId: TEST_CONSTANTS.FOLDER_ID,
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.CALLER_TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID,
      } as ProcessStartRefOptions;

      await tracedService(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID).start({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME }, options);

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.traceId).toBe(TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID);
      expect(body.startInfo.parentSpanId).toBe(TRACE_CONTEXT_TEST_CONSTANTS.SPAN_ID);
    });

    it('leaves untyped trace fields as the caller set them when no span is active', async () => {
      const options = {
        folderId: TEST_CONSTANTS.FOLDER_ID,
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.CALLER_TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID,
      } as ProcessStartRefOptions;

      await tracedService().start({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME }, options);

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo).toEqual(expect.objectContaining({
        traceId: TRACE_CONTEXT_TEST_CONSTANTS.CALLER_TRACE_ID,
        parentSpanId: TRACE_CONTEXT_TEST_CONSTANTS.OTHER_SPAN_ID,
        parentOperationId: TRACE_CONTEXT_TEST_CONSTANTS.TRACE_ID,
      }));
    });

    it('adds no trace fields without a session trace', async () => {
      await service.start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo).not.toHaveProperty('traceId');
      expect(body.startInfo).not.toHaveProperty('parentSpanId');
      expect(body.startInfo).not.toHaveProperty('parentOperationId');
    });
  });

  describe('start with a session tracer', () => {
    const startRequest = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
    let end: ReturnType<typeof vi.fn>;
    let tracer: SessionTracer & { startJobStart: ReturnType<typeof vi.fn> };

    function recordedService(): ProcessService {
      const { instance, executionContext } = createServiceTestDependencies();
      executionContext.set(SESSION_TRACER_KEY, tracer);
      return new ProcessService(instance);
    }

    beforeEach(() => {
      end = vi.fn();
      tracer = { startHttpCall: vi.fn(), startJobStart: vi.fn().mockReturnValue({ end }) };
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));
    });

    it('starts the job record before the request is sent', async () => {
      mockApiClient.post.mockImplementation(async () => {
        expect(tracer.startJobStart).toHaveBeenCalledTimes(1);
        return createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      });

      await recordedService().start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      expect(mockApiClient.post).toHaveBeenCalledTimes(1);
    });

    it('ends the job record with the key of the started job', async () => {
      const [started] = await recordedService().start(startRequest, TEST_CONSTANTS.FOLDER_ID);

      expect(started.key).toBeDefined();
      expect(end).toHaveBeenCalledWith({ jobKey: started.key });
    });

    it('ends the job record with the error when the start fails', async () => {
      const failure = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(failure);

      await expect(recordedService().start(startRequest, TEST_CONSTANTS.FOLDER_ID)).rejects.toThrow(failure);

      expect(end).toHaveBeenCalledWith({ error: failure });
    });

    it('starts the job as before when the record cannot be made', async () => {
      tracer.startJobStart.mockReturnValue(undefined);

      await expect(recordedService().start(startRequest, TEST_CONSTANTS.FOLDER_ID)).resolves.toHaveLength(1);
    });
  });

  describe('start', () => {
    it('should start process by processKey successfully with transformations applied', async () => {
      const mockJob = createMockProcessStartResponse();
      const mockResponse = createMockProcessStartApiResponse([mockJob]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      const result = await service.start(request, TEST_CONSTANTS.FOLDER_ID);

      // Verify the result with transformations applied
      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result[0].key).toBe(PROCESS_TEST_CONSTANTS.JOB_KEY);
      expect(result[0].processName).toBe(PROCESS_TEST_CONSTANTS.PROCESS_NAME);
      expect(result[0].folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect(result[0].state).toBe('Running');

      // Verify the API call has correct endpoint, body, and headers
      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.objectContaining({
          startInfo: expect.objectContaining({
            releaseKey: PROCESS_TEST_CONSTANTS.PROCESS_KEY,
            jobPriority: JobPriority.Normal,
            inputArguments: PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST.inputArguments
          })
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString()
          }),
          params: expect.any(Object)
        })
      );
    });

    it('should wait for the session license before posting the start request', async () => {
      const { license, release } = createHeldSessionLicense();
      const { instance } = createServiceTestDependencies({ sessionLicense: license });
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      const starting = new ProcessService(instance).start(
        PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest,
        TEST_CONSTANTS.FOLDER_ID
      );
      await vi.waitFor(() => expect(license.ensure).toHaveBeenCalledTimes(1));
      expect(mockApiClient.post).not.toHaveBeenCalled();

      release();

      await expect(starting).resolves.toHaveLength(1);
      expect(mockApiClient.post).toHaveBeenCalledTimes(1);
    });

    it('should start process by processName successfully with transformations applied', async () => {
      const mockJob = createMockProcessStartResponse();
      const mockResponse = createMockProcessStartApiResponse([mockJob]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST_WITH_NAME as ProcessStartRequest;
      const result = await service.start(request, TEST_CONSTANTS.FOLDER_ID);

      // Verify the result
      expect(result).toBeDefined();
      expect(result).toHaveLength(1);
      expect(result[0].key).toBe(PROCESS_TEST_CONSTANTS.JOB_KEY);

      // Verify the API call has correct body with processName mapped to releaseName
      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.objectContaining({
          startInfo: expect.objectContaining({
            releaseName: PROCESS_TEST_CONSTANTS.PROCESS_NAME,
            jobPriority: JobPriority.High,
            inputArguments: PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST_WITH_NAME.inputArguments
          })
        }),
        expect.any(Object)
      );
    });

    it('should start process with options', async () => {
      const mockJob = createMockProcessStartResponse();
      const mockResponse = createMockProcessStartApiResponse([mockJob]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      const options: RequestOptions = { expand: PROCESS_TEST_CONSTANTS.EXPAND_ROBOT };
      await service.start(request, TEST_CONSTANTS.FOLDER_ID, options);

      // Verify options are passed in params with $ prefix
      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.any(Object),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString()
          }),
          params: expect.objectContaining({
            '$expand': PROCESS_TEST_CONSTANTS.EXPAND_ROBOT
          })
        })
      );
    });

    it('should handle multiple jobs returned from start', async () => {
      const mockJobs = [
        createMockProcessStartResponse(),
        createMockProcessStartResponse({ 
          key: PROCESS_TEST_CONSTANTS.JOB_KEY,
          id: 2
        })
      ];
      const mockResponse = createMockProcessStartApiResponse(mockJobs);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      const result = await service.start(request, TEST_CONSTANTS.FOLDER_ID);

      // Verify the result
      expect(result).toBeDefined();
      expect(result).toHaveLength(2);
      expect(result[1].key).toBe(PROCESS_TEST_CONSTANTS.JOB_KEY);
    });

    it('should handle API errors', async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await expect(service.start(request, TEST_CONSTANTS.FOLDER_ID))
        .rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should accept the new options-object form with folderId', async () => {
      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await service.start(request, { folderId: TEST_CONSTANTS.FOLDER_ID });

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString(),
      });
      expect(requestSpec.headers[FOLDER_KEY]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should route folderKey from the options object to X-UIPATH-FolderKey', async () => {
      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await service.start(request, { folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_KEY]: PROCESS_TEST_CONSTANTS.FOLDER_KEY,
      });
      expect(requestSpec.headers[FOLDER_ID]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should route folderPath from the options object to X-UIPATH-FolderPath-Encoded', async () => {
      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await service.start(request, { folderPath: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE });

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_PATH_ENCODED]: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE_ENCODED,
      });
      expect(requestSpec.headers[FOLDER_ID]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_KEY]).toBeUndefined();
    });

    it('should pass OData query options when using the new options-object form', async () => {
      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await service.start(request, {
        folderId: TEST_CONSTANTS.FOLDER_ID,
        expand: PROCESS_TEST_CONSTANTS.EXPAND_ROBOT,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.any(Object),
        expect.objectContaining({
          params: expect.objectContaining({
            '$expand': PROCESS_TEST_CONSTANTS.EXPAND_ROBOT,
          }),
        }),
      );
    });

    it('should fall back to the SDK init-time folderKey when no folder context is supplied', async () => {
      const { instance } = createServiceTestDependencies({ folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });
      vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
      const scopedService = new ProcessService(instance);

      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await scopedService.start(request);

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_KEY]: PROCESS_TEST_CONSTANTS.FOLDER_KEY,
      });
    });

    it('should start a process bound to the current folder (".") in the SDK init-time folder', async () => {
      const { instance } = createServiceTestDependencies({ folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });
      vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
      const scopedService = new ProcessService(instance);
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      await scopedService.start({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessRef, { folderPath: '.' });

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers[FOLDER_KEY]).toBe(PROCESS_TEST_CONSTANTS.FOLDER_KEY);
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should start in the SDK init-time folder when an override pins a "." process to an empty folder path', async () => {
      // A debug session's overrides give a process of the solution an empty folder path, so it runs next to the session.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}`]: { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME, folderPath: '' },
      });

      try {
        const { instance } = createServiceTestDependencies({ folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });
        vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
        const scopedService = new ProcessService(instance);
        mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

        await scopedService.start({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessRef, { folderPath: '.' });

        const [, body, requestSpec] = mockApiClient.post.mock.calls[0];
        expect(body.startInfo.releaseName).toBe(PROCESS_TEST_CONSTANTS.PROCESS_NAME);
        expect(requestSpec.headers[FOLDER_KEY]).toBe(PROCESS_TEST_CONSTANTS.FOLDER_KEY);
        expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it('should throw ValidationError when no folder context can be resolved', async () => {
      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await expect(service.start(request)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should rewrite renamed SDK field names in query options before calling the API', async () => {
      const mockResponse = createMockProcessStartApiResponse([createMockProcessStartResponse()]);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const request = PROCESS_TEST_CONSTANTS.PROCESS_START_REQUEST as ProcessStartRequest;
      await service.start(request, {
        folderId: TEST_CONSTANTS.FOLDER_ID,
        filter: "processName eq 'InvoiceBot'",
      });

      // processName → releaseName (ProcessMap reversed).
      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.any(Object),
        expect.objectContaining({
          params: expect.objectContaining({
            '$filter': "releaseName eq 'InvoiceBot'",
          }),
        }),
      );
    });

    it('accepts a { name } ProcessRef and sends ReleaseName on the wire', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockProcessStartApiResponse([createMockProcessStartResponse()]),
      );

      await service.start(
        { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessRef,
        { folderId: TEST_CONSTANTS.FOLDER_ID, jobPriority: JobPriority.High },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.objectContaining({
          startInfo: expect.objectContaining({
            releaseName: PROCESS_TEST_CONSTANTS.PROCESS_NAME,
            jobPriority: JobPriority.High,
          }),
        }),
        expect.objectContaining({
          headers: expect.objectContaining({ [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString() }),
        }),
      );
    });

    it('accepts a { key } ProcessRef and sends ReleaseKey on the wire', async () => {
      mockApiClient.post.mockResolvedValue(
        createMockProcessStartApiResponse([createMockProcessStartResponse()]),
      );

      await service.start(
        { key: PROCESS_TEST_CONSTANTS.PROCESS_KEY } as ProcessRef,
        { folderId: TEST_CONSTANTS.FOLDER_ID },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.START_PROCESS,
        expect.objectContaining({
          startInfo: expect.objectContaining({
            releaseKey: PROCESS_TEST_CONSTANTS.PROCESS_KEY,
          }),
        }),
        expect.anything(),
      );
    });

    it('ignores runtime overrides on the { key } ProcessRef — keys are stable GUIDs, not overridable identities', async () => {
      // Overrides are keyed by design-time names (PLT-92768) — asking the SDK to look up
      // `process.<guid>` in the override table is a category error. Even when the table
      // happens to contain that key, the { key } branch bypasses the lookup and passes the
      // caller's key through to the wire.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_KEY}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockProcessStartApiResponse([createMockProcessStartResponse()]),
        );

        await service.start(
          { key: PROCESS_TEST_CONSTANTS.PROCESS_KEY } as ProcessRef,
          { folderId: TEST_CONSTANTS.FOLDER_ID },
        );

        const [, body] = mockApiClient.post.mock.calls[0];
        // The caller's key rides through unchanged; the "override" table entry is inert.
        expect(body.startInfo.releaseKey).toBe(PROCESS_TEST_CONSTANTS.PROCESS_KEY);
        expect(body.startInfo.releaseName).toBeUndefined();
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it('does not send an empty ReleaseKey when a runtime override redirects the legacy { processKey } request to a name', async () => {
      // Regression guard for a leak: a key→name override on the legacy path used to spread
      // `{ processName, processKey: '' }` over the request, sending both `ReleaseName` and
      // an empty `ReleaseKey` on the wire. The impl now drops processKey via `dropProcessKey`.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_KEY}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockProcessStartApiResponse([createMockProcessStartResponse()]),
        );

        await service.start(
          { processKey: PROCESS_TEST_CONSTANTS.PROCESS_KEY } as ProcessStartRequest,
          { folderId: TEST_CONSTANTS.FOLDER_ID },
        );

        const [, body] = mockApiClient.post.mock.calls[0];
        expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
        expect(body.startInfo.releaseKey).toBeUndefined();
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it('drops a caller-supplied processKey when a legacy { processName } override redirects to a different name', async () => {
      // Mixed-identity request `{ processName, processKey }` was previously left with a stale
      // `ReleaseKey` on the wire after a processName redirect — the redirected name pointed
      // at process A while the untouched key still pointed at process B. `dropProcessKey`
      // now scrubs the stale key so the wire body carries only the redirected identity.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockProcessStartApiResponse([createMockProcessStartResponse()]),
        );

        await service.start(
          {
            processName: PROCESS_TEST_CONSTANTS.PROCESS_NAME,
            processKey: PROCESS_TEST_CONSTANTS.PROCESS_KEY,
          } as ProcessStartRequest,
          { folderId: TEST_CONSTANTS.FOLDER_ID },
        );

        const [, body] = mockApiClient.post.mock.calls[0];
        expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
        expect(body.startInfo.releaseKey).toBeUndefined();
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it('rejects a missing first argument with ValidationError before hitting the API', async () => {
      // @ts-expect-error -- deliberately malformed: a null identity is neither a ProcessRef nor a request
      await expect(service.start(null, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('rejects a first argument that is not an object with ValidationError before hitting the API', async () => {
      // @ts-expect-error -- deliberately malformed: a string is neither a ProcessRef nor a request
      await expect(service.start(PROCESS_TEST_CONSTANTS.PROCESS_NAME, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('sends the legacy request unchanged when it carries an empty identity and no override applies', async () => {
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));

      await service.start({ processKey: '' }, { folderId: TEST_CONSTANTS.FOLDER_ID });

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.releaseName).toBeUndefined();
      expect(body.startInfo.releaseKey).toBe('');
    });

    it('rejects an empty ProcessRef with ValidationError before hitting the API', async () => {
      await expect(
        service.start({} as ProcessRef, { folderId: TEST_CONSTANTS.FOLDER_ID }),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('does not send empty $expand/$select/$filter/$orderby params when the caller omits OData options on a ref call', async () => {
      // Ref form previously built `queryOptions = { expand, select, filter, orderby }` with all
      // four keys — even when undefined. `addPrefixToKeys` propagates that, and only the HTTP
      // serializer's undefined-filter kept `?$expand=&$select=&…` off the wire. Guard the
      // request-spec shape directly so a future serializer change can't silently regress.
      mockApiClient.post.mockResolvedValue(
        createMockProcessStartApiResponse([createMockProcessStartResponse()]),
      );

      await service.start(
        { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessRef,
        { folderId: TEST_CONSTANTS.FOLDER_ID },
      );

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      const params = requestSpec?.params ?? {};
      expect(params).not.toHaveProperty('$expand');
      expect(params).not.toHaveProperty('$select');
      expect(params).not.toHaveProperty('$filter');
      expect(params).not.toHaveProperty('$orderby');
    });

    it('accepts ProcessRef with a key when name is explicitly undefined (spread-shape input)', async () => {
      // `{ ...maybeName, key: 'K' }` where maybeName is empty produces `{ name: undefined, key: 'K' }`.
      // Value-based dispatch routes cleanly to the key branch; presence-based dispatch would
      // have thrown a misleading "processRef.name must be a non-empty string" error.
      mockApiClient.post.mockResolvedValue(
        createMockProcessStartApiResponse([createMockProcessStartResponse()]),
      );

      await service.start(
        { name: undefined, key: PROCESS_TEST_CONSTANTS.PROCESS_KEY } as unknown as ProcessRef,
        { folderId: TEST_CONSTANTS.FOLDER_ID },
      );

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.releaseKey).toBe(PROCESS_TEST_CONSTANTS.PROCESS_KEY);
      expect(body.startInfo.releaseName).toBeUndefined();
    });

    it('rejects ProcessRef with empty-string name via ValidationError before hitting the API', async () => {
      await expect(
        service.start(
          { name: '' } as ProcessRef,
          { folderId: TEST_CONSTANTS.FOLDER_ID },
        ),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('rejects ProcessRef with empty-string key via ValidationError before hitting the API', async () => {
      await expect(
        service.start(
          { key: '' } as ProcessRef,
          { folderId: TEST_CONSTANTS.FOLDER_ID },
        ),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('redirects both the wire ReleaseName and folderPath header when a runtime override matches the { name } ProcessRef', async () => {
      // Publish a cross-folder override: PROCESS_NAME in Shared/Apps → TARGET_NAME in TARGET_FOLDER_PATH.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}.Shared/Apps`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
          folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockProcessStartApiResponse([createMockProcessStartResponse()]),
        );

        await service.start(
          { name: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessRef,
          { folderPath: 'Shared/Apps' },
        );

        const [, body, opts] = mockApiClient.post.mock.calls[0];
        expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
        expect(opts?.headers?.[FOLDER_PATH_ENCODED]).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH_ENCODED);
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it('redirects both the wire ReleaseName and folderPath header when a runtime override matches the legacy { processName } request', async () => {
      // Parity: the legacy signature must apply overrides too, matching Assets/Queues.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}.Shared/Apps`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
          folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockProcessStartApiResponse([createMockProcessStartResponse()]),
        );

        await service.start(
          { processName: PROCESS_TEST_CONSTANTS.PROCESS_NAME } as ProcessStartRequest,
          { folderPath: 'Shared/Apps' },
        );

        const [, body, opts] = mockApiClient.post.mock.calls[0];
        expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
        expect(opts?.headers?.[FOLDER_PATH_ENCODED]).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH_ENCODED);
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });
  });

  describe('start with a resource handle', () => {
    const nightly = resource.process({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME, folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH });
    const typedNightly = nightly.withArguments({
      input: { batchSize: field.number(), tags: field.array(field.string()).optional() },
      output: { processed: field.number() },
    });

    beforeEach(() => {
      mockApiClient.post.mockResolvedValue(createMockProcessStartApiResponse([createMockProcessStartResponse()]));
    });

    afterEach(() => {
      delete (globalThis as Record<symbol, unknown>)[Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY)];
    });

    it('scopes the job to the handle folderPath when options name no folder', async () => {
      await service.start(nightly);

      const [, body, requestSpec] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.releaseName).toBe(PROCESS_TEST_CONSTANTS.PROCESS_NAME);
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBe(PROCESS_TEST_CONSTANTS.FOLDER_PATH_ENCODED);
    });

    it('lets an explicit folder option take precedence over the handle folderPath', async () => {
      await service.start(nightly, { folderId: TEST_CONSTANTS.FOLDER_ID });

      const [, , requestSpec] = mockApiClient.post.mock.calls[0];
      expect(requestSpec.headers[FOLDER_ID]).toBe(TEST_CONSTANTS.FOLDER_ID.toString());
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('applies the override published under the handle folder, whatever folder the call names', async () => {
      (globalThis as Record<symbol, unknown>)[Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY)] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}.${PROCESS_TEST_CONSTANTS.FOLDER_PATH}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
          folderPath: OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH,
        },
      });

      await service.start(typedNightly, { inputArguments: { batchSize: PROCESS_TEST_CONSTANTS.TYPED_INPUT_BATCH_SIZE }, folderPath: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE });

      const [, body, requestSpec] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_FOLDER_PATH_ENCODED);
    });

    it('serializes object inputArguments from a typed handle to the JSON string StartJobs takes', async () => {
      const inputArguments = { batchSize: PROCESS_TEST_CONSTANTS.TYPED_INPUT_ARGUMENTS.batchSize, tags: [...PROCESS_TEST_CONSTANTS.TYPED_INPUT_ARGUMENTS.tags] };

      await service.start(typedNightly, { inputArguments, jobPriority: JobPriority.High });

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.inputArguments).toBe(JSON.stringify(inputArguments));
      expect(body.startInfo.jobPriority).toBe(JobPriority.High);
    });

    it('passes string inputArguments through unchanged', async () => {
      const inputArguments = JSON.stringify({ batchSize: PROCESS_TEST_CONSTANTS.TYPED_INPUT_BATCH_SIZE });

      await service.start(nightly, { inputArguments });

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.inputArguments).toBe(inputArguments);
    });

    it('rejects inputArguments that cannot be sent as JSON with ValidationError before hitting the API', async () => {
      const circular: { batchSize: number; self?: unknown } = { batchSize: PROCESS_TEST_CONSTANTS.TYPED_INPUT_BATCH_SIZE };
      circular.self = circular;

      await expect(service.start(typedNightly, { inputArguments: circular })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('passes null inputArguments through unchanged', async () => {
      await service.start(nightly, { inputArguments: null });

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.inputArguments).toBeNull();
    });

    it('keeps a plain { name } ref keyed by the call folder for overrides', async () => {
      (globalThis as Record<symbol, unknown>)[Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY)] = () => ({
        [`process.${PROCESS_TEST_CONSTANTS.PROCESS_NAME}.${TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      await service.start({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME }, { folderPath: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE });

      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.startInfo.releaseName).toBe(OVERRIDE_TEST_CONSTANTS.TARGET_NAME);
    });
  });

  describe('getByName', () => {
    it('should accept a uipath_resources.ts handle and scope the lookup by its folderPath', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(
        resource.process({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME, folderPath: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE }),
      );

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.params).toMatchObject({ '$filter': `Name eq '${PROCESS_TEST_CONSTANTS.PROCESS_NAME}'` });
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_PATH_ENCODED]: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE_ENCODED,
      });
    });

    it('should let an explicit folder option take precedence over the handle folderPath', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(
        resource.process({ name: PROCESS_TEST_CONSTANTS.PROCESS_NAME, folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH }),
        { folderId: TEST_CONSTANTS.FOLDER_ID },
      );

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({ [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString() });
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should return a transformed process when the OData response contains one item', async () => {
      const rawProcess = createMockRawOrchestratorProcess();
      mockApiClient.get.mockResolvedValue({ value: [rawProcess] });

      const result = await service.getByName(
        PROCESS_TEST_CONSTANTS.PROCESS_NAME,
        { folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH },
      );

      expect(result).toBeDefined();
      expect(result.id).toBe(PROCESS_TEST_CONSTANTS.PROCESS_ID);
      expect(result.key).toBe(PROCESS_TEST_CONSTANTS.PROCESS_KEY);
      expect(result.name).toBe(PROCESS_TEST_CONSTANTS.PROCESS_NAME);

      // Transform validation — camelCase fields present, PascalCase originals absent
      expect(result.createdTime).toBe(PROCESS_TEST_CONSTANTS.TIME);
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.lastModifiedTime).toBe(PROCESS_TEST_CONSTANTS.TIME);
      expect((result as any).LastModificationTime).toBeUndefined();
      expect(result.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect((result as any).OrganizationUnitId).toBeUndefined();

      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_ALL,
        expect.objectContaining({
          params: expect.objectContaining({
            '$filter': `Name eq '${PROCESS_TEST_CONSTANTS.PROCESS_NAME}'`,
            '$top': '1',
          }),
        }),
      );
    });

    it('should rewrite renamed SDK field names in select before calling the API', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME, {
        folderId: TEST_CONSTANTS.FOLDER_ID,
        select: 'name,processName,createdTime',
      });

      // processName → releaseName, createdTime → creationTime (from ProcessMap reversed).
      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_ALL,
        expect.objectContaining({
          params: expect.objectContaining({
            '$select': 'name,releaseName,creationTime',
          }),
        }),
      );
    });

    it('should route a numeric folderId to X-UIPATH-OrganizationUnitId', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME, { folderId: TEST_CONSTANTS.FOLDER_ID });

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString(),
      });
      expect(requestSpec.headers[FOLDER_KEY]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should route folderKey to X-UIPATH-FolderKey', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME, { folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_KEY]: PROCESS_TEST_CONSTANTS.FOLDER_KEY,
      });
      expect(requestSpec.headers[FOLDER_ID]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should route folderPath to X-UIPATH-FolderPath-Encoded (base64-of-UTF-16-LE)', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(
        PROCESS_TEST_CONSTANTS.PROCESS_NAME,
        { folderPath: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE },
      );

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_PATH_ENCODED]: TEST_CONSTANTS.FOLDER_PATH_WITH_SPACE_ENCODED,
      });
      expect(requestSpec.headers[FOLDER_ID]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_KEY]).toBeUndefined();
    });

    it('should pass OData query options through to the request', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(
        PROCESS_TEST_CONSTANTS.PROCESS_NAME,
        {
          folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH,
          expand: PROCESS_TEST_CONSTANTS.EXPAND_ARGUMENTS,
        },
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_ALL,
        expect.objectContaining({
          params: expect.objectContaining({
            '$expand': PROCESS_TEST_CONSTANTS.EXPAND_ARGUMENTS,
          }),
        }),
      );
    });

    it('should OData-escape single quotes in the name', async () => {
      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await service.getByName(
        PROCESS_TEST_CONSTANTS.PROCESS_NAME_WITH_QUOTE,
        { folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY },
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        PROCESS_ENDPOINTS.GET_ALL,
        expect.objectContaining({
          params: expect.objectContaining({
            '$filter': `Name eq '${PROCESS_TEST_CONSTANTS.PROCESS_NAME_WITH_QUOTE_ESCAPED}'`,
          }),
        }),
      );
    });

    it('should throw NotFoundError when the OData value array is empty', async () => {
      mockApiClient.get.mockResolvedValue({ value: [] });

      await expect(
        service.getByName(PROCESS_TEST_CONSTANTS.MISSING_PROCESS_NAME, { folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('should throw ValidationError for an empty name', async () => {
      await expect(
        service.getByName('   ', { folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should fall back to SDK init-time folderKey when no folder is provided', async () => {
      // Simulates the coded-app meta-tag (`uipath:folder-key`) path.
      const { instance } = createServiceTestDependencies({ folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });
      vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
      const scopedService = new ProcessService(instance);

      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await scopedService.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME);

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_KEY]: PROCESS_TEST_CONSTANTS.FOLDER_KEY,
      });
      expect(requestSpec.headers[FOLDER_ID]).toBeUndefined();
      expect(requestSpec.headers[FOLDER_PATH_ENCODED]).toBeUndefined();
    });

    it('should suppress the init-time folderKey fallback when the caller provides explicit folder', async () => {
      const { instance } = createServiceTestDependencies({ folderKey: PROCESS_TEST_CONSTANTS.FOLDER_KEY });
      vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
      const scopedService = new ProcessService(instance);

      mockApiClient.get.mockResolvedValue({ value: [createMockRawOrchestratorProcess()] });

      await scopedService.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME, { folderPath: PROCESS_TEST_CONSTANTS.FOLDER_PATH });

      const [, requestSpec] = mockApiClient.get.mock.calls[0];
      expect(requestSpec.headers).toMatchObject({
        [FOLDER_PATH_ENCODED]: PROCESS_TEST_CONSTANTS.FOLDER_PATH_ENCODED,
      });
      expect(requestSpec.headers[FOLDER_KEY]).toBeUndefined();
    });

    it('should throw ValidationError when no folder context is resolvable', async () => {
      // No folder arg AND no init-time folderKey on config — must reject.
      await expect(service.getByName(PROCESS_TEST_CONSTANTS.PROCESS_NAME))
        .rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });
  });
});
