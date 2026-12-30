// ===== IMPORTS =====
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CaseInstancesService } from '../../../../src/services/maestro/cases/case-instances';
import { MAESTRO_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { ApiClient } from '../../../../src/core/http/api-client';
import { FOLDER_KEY, CONTENT_TYPES } from '../../../../src/utils/constants/headers';
import { PaginationHelpers } from '../../../../src/utils/pagination/helpers';
import {
  MAESTRO_TEST_CONSTANTS,
  CASE_COVERAGE_TEST_CONSTANTS,
  TEST_CONSTANTS,
  createMockCaseInstance,
  createMockRawCaseInstance,
  createMockCaseJsonResponse,
  createMockCaseJsonWithStages,
  createMockCaseStageNode,
  createMockCaseSlaRule,
  createMockCaseSla,
  createMockCaseTask,
  createMockCaseJsonWithSections,
  createMockCaseJsonRoot,
  createMockCaseInstanceExecutionHistory,
  createMockMaestroApiOperationResponse,
  createMockActionTasksResponse,
  createMockSlaSummaryResponse,
  createMockCaseInstanceStageSLAResponse,
  createMockCaseInstanceStageSLAStage,
  createMockBpmnWithVariables,
  createMockProcessVariables,
} from '../../../utils/mocks';
import { HTTP_METHODS } from '../../../../src/utils/constants/common';
import { createMockBaseResponse } from '../../../utils/mocks/core';
import { createServiceTestDependencies, createMockApiClient } from '../../../utils/setup';
import type {
  CaseInstanceGetAllWithPaginationOptions,
  CaseInstanceOperationOptions,
  CaseInstanceReopenOptions,
  CaseInstanceSendMessageOptions,
  CaseInstanceGetResponse,
  CaseInstanceGetVariablesOptions
} from '../../../../src/models/maestro';
import { CaseInstanceMessageName } from '../../../../src/models/maestro';
import type { PaginatedResponse } from '../../../../src/utils/pagination/types';
import { ProcessType } from '../../../../src/models/maestro/cases.internal-types';
import type { SlaSummaryResponse } from '@/models/maestro/case-instances.types';
import { SlaSummaryStatus } from '../../../../src/models/maestro/case-instances.types';
import { PaginationType } from '../../../../src/utils/pagination/internal-types';

// ===== MOCKING =====
// Mock the dependencies
vi.mock('../../../../src/core/http/api-client');

// Use vi.hoisted to ensure mockPaginationHelpers is available during hoisting
const mocks = vi.hoisted(() => {
  return import('../../../utils/mocks/core');
});

vi.mock('../../../../src/utils/pagination/helpers', async () => (await mocks).mockPaginationHelpers);

// ===== TEST SUITE =====
describe('CaseInstancesService', () => {
  let service: CaseInstancesService;
  let mockApiClient: any;

  beforeEach(async () => {
    // Create mock instances using centralized setup
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    // Mock the ApiClient constructor
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    // Reset pagination helpers mock before each test
    vi.mocked(PaginationHelpers.getAll).mockReset();

    service = new CaseInstancesService(instance);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAll', () => {
    it('should return all case instances without pagination', async () => {
      // Mock the pagination helper to return our test data
      const mockResponse = {
        items: [createMockCaseInstance()],
        totalCount: 1
      };
      
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getAll();

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          processType: ProcessType.CaseManagement
        })
      );

      expect(result).toEqual(mockResponse);
    });

    it('should return paginated case instances when pagination options provided', async () => {
      const mockResponse = {
        items: [createMockCaseInstance()],
        totalCount: 100,
        hasNextPage: true,
        nextCursor: { value: TEST_CONSTANTS.NEXT_CURSOR },
        previousCursor: undefined,
        currentPage: 1,
        totalPages: 10,
        supportsPageJump: true
      };
      
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options: CaseInstanceGetAllWithPaginationOptions = {
        pageSize: TEST_CONSTANTS.PAGE_SIZE
      } as CaseInstanceGetAllWithPaginationOptions;

      const result = await service.getAll(options) as PaginatedResponse<CaseInstanceGetResponse>;

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          pageSize: TEST_CONSTANTS.PAGE_SIZE,
          processType: ProcessType.CaseManagement
        })
      );

      expect(result).toEqual(mockResponse);
      expect(result.hasNextPage).toBe(true);
    });

    it('should handle filtering options', async () => {
      // Mock the pagination helper to return our test data
      const mockResponse = {
        items: [],
        totalCount: 0
      };
      
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options: CaseInstanceGetAllWithPaginationOptions = {
        processKey: MAESTRO_TEST_CONSTANTS.CASE_PROCESS_KEY,
        packageId: MAESTRO_TEST_CONSTANTS.CASE_PACKAGE_ID,
        errorCode: MAESTRO_TEST_CONSTANTS.ERROR_CODE
      };

      await service.getAll(options);

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          processKey: MAESTRO_TEST_CONSTANTS.CASE_PROCESS_KEY,
          packageId: MAESTRO_TEST_CONSTANTS.CASE_PACKAGE_ID,
          errorCode: MAESTRO_TEST_CONSTANTS.ERROR_CODE,
          processType: ProcessType.CaseManagement
        })
      );
    });

    it('should handle API errors', async () => {
      // Mock the pagination helper to throw an error
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(service.getAll()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getById', () => {
    it('should return case instance by ID with operation methods and transformed properties', async () => {
      
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      // Mock raw API response with UTC time fields (before transformation)
      const mockRawApiResponse = createMockRawCaseInstance();
      
      const mockCaseJsonResponse = createMockCaseJsonResponse();

      mockApiClient.get
        .mockResolvedValueOnce(mockRawApiResponse)
        .mockResolvedValueOnce(mockCaseJsonResponse);
      
      const result = await service.getById(instanceId, folderKey);

      // Verify API calls
      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.GET_BY_ID(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.GET_CASE_JSON(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      // Verify the result has the transformed properties (PascalCase -> camelCase)
      expect(result).toHaveProperty('instanceId', MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID);
      expect(result).toHaveProperty('packageKey', MAESTRO_TEST_CONSTANTS.PACKAGE_KEY);
      expect(result).toHaveProperty('packageId', MAESTRO_TEST_CONSTANTS.CASE_PACKAGE_ID);
      expect(result).toHaveProperty('latestRunStatus', TEST_CONSTANTS.RUNNING);
      expect(result).toHaveProperty('startedTime', MAESTRO_TEST_CONSTANTS.START_TIME); // StartedTimeUtc -> startedTime
      expect(result).not.toHaveProperty('startedTimeUtc'); // Original field should be removed
      
      // Verify case JSON fields are present (from enhancement)
      expect(result).toHaveProperty('caseType', MAESTRO_TEST_CONSTANTS.CASE_JSON_RESPONSE.root.name);
      expect(result).toHaveProperty('caseTitle', MAESTRO_TEST_CONSTANTS.CASE_JSON_RESPONSE.root.description);
      expect(result).toHaveProperty('caseAppConfig');
      expect(result.caseAppConfig).toBeDefined();
      
      // Verify operation methods are attached
      expect(result).toHaveProperty('close');
      expect(result).toHaveProperty('pause');
      expect(result).toHaveProperty('reopen');
      expect(typeof result.pause).toBe('function');
      expect(typeof result.resume).toBe('function');
      expect(typeof result.reopen).toBe('function');
      expect(result).toHaveProperty('sendMessage');
      expect(typeof result.sendMessage).toBe('function');
      expect(result).toHaveProperty('getExecutionHistory');
      expect(result).toHaveProperty('getStages');
      expect(result).toHaveProperty('getActionTasks');
      expect(result).toHaveProperty('getVariables');
      expect(typeof result.getVariables).toBe('function');
    });

    it('should handle case JSON without caseAppConfig', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      // Mock raw API response with UTC time fields (before transformation)
      const mockRawApiResponse = createMockRawCaseInstance();

      // Case JSON without caseAppConfig
      const mockCaseJson = createMockBaseResponse({
        root: {
          name: MAESTRO_TEST_CONSTANTS.CASE_TYPE,
          description: MAESTRO_TEST_CONSTANTS.CASE_SUMMARY
          // No caseAppConfig
        }
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockRawApiResponse)
        .mockResolvedValueOnce(mockCaseJson);
      
      const result = await service.getById(instanceId, folderKey);
      
      expect(result).toHaveProperty('caseType', MAESTRO_TEST_CONSTANTS.CASE_TYPE);
      expect(result).toHaveProperty('caseTitle', MAESTRO_TEST_CONSTANTS.CASE_SUMMARY);
      expect(result).not.toHaveProperty('caseAppConfig');
    });

    it('should remove id field from overview items in caseAppConfig', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      const mockRawApiResponse = createMockRawCaseInstance();
      const mockCaseJson = createMockCaseJsonWithSections();

      mockApiClient.get
        .mockResolvedValueOnce(mockRawApiResponse)
        .mockResolvedValueOnce(mockCaseJson);
      
      const result = await service.getById(instanceId, folderKey);
      
      expect(result).toHaveProperty('caseAppConfig');
      expect(result.caseAppConfig).toBeDefined();
      expect(result.caseAppConfig).toHaveProperty('overview');
      
      const overview = result.caseAppConfig?.overview;
      expect(Array.isArray(overview)).toBe(true);
      expect(overview).toHaveLength(2);
      
      // Verify id field is removed from overview items
      overview?.forEach((item: any) => {
        expect(item).not.toHaveProperty('id');
        expect(item).toHaveProperty('title');
        expect(item).toHaveProperty('details');
      });
      
      // Verify constants are used correctly
      if (overview) {
        expect(overview[0].title).toBe(MAESTRO_TEST_CONSTANTS.CASE_APP_OVERVIEW_TITLE);
        expect(overview[0].details).toBe(MAESTRO_TEST_CONSTANTS.CASE_APP_OVERVIEW_DETAILS);
      }
    });

    it('should read the plan details from a plan without a root wrapper', async () => {
      const { name, description, caseAppConfig } = createMockCaseJsonWithSections().root;
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawCaseInstance())
        .mockResolvedValueOnce({ name, description, metadata: { caseAppConfig }, nodes: [] });

      const result = await service.getById(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY);

      expect(result.caseType).toBe(MAESTRO_TEST_CONSTANTS.CASE_TYPE);
      expect(result.caseTitle).toBe(MAESTRO_TEST_CONSTANTS.CASE_SUMMARY);
      expect(result.caseAppConfig?.overview?.[0].title).toBe(MAESTRO_TEST_CONSTANTS.CASE_APP_OVERVIEW_TITLE);
    });

    it('should handle case JSON with empty description', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      // Mock raw API response with UTC time fields (before transformation)
      const mockRawApiResponse = createMockRawCaseInstance();

      // Case JSON with empty description
      const mockCaseJson = createMockBaseResponse({
        root: {
          name: MAESTRO_TEST_CONSTANTS.CASE_TYPE,
          description: ''
        }
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockRawApiResponse)
        .mockResolvedValueOnce(mockCaseJson);
      
      const result = await service.getById(instanceId, folderKey);
      
      expect(result).toHaveProperty('caseType', MAESTRO_TEST_CONSTANTS.CASE_TYPE);
      expect(result).not.toHaveProperty('caseTitle'); // Should not have caseTitle when description is empty
      expect(result).not.toHaveProperty('caseAppConfig');
    });

    it('should handle case JSON fetch failure', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      // Mock raw API response with UTC time fields (before transformation)
      const mockRawApiResponse = createMockRawCaseInstance();

      mockApiClient.get
        .mockResolvedValueOnce(mockRawApiResponse)
        .mockRejectedValueOnce(new Error('Case JSON fetch failed'));
      
      const result = await service.getById(instanceId, folderKey);
      
      expect(result).toHaveProperty('instanceId', instanceId);
      expect(result).not.toHaveProperty('caseType');
      expect(result).not.toHaveProperty('caseTitle');
    });

    it('should handle initial API error', async () => {
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(service.getById(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY))
        .rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should return instance without enhancement when folderKey is missing', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      
      // Mock raw API response without folderKey (using override to set it to undefined)
      const mockRawApiResponse = createMockRawCaseInstance({ folderKey: undefined });

      mockApiClient.get.mockResolvedValueOnce(mockRawApiResponse);
      
      const result = await service.getById(instanceId, folderKey);

      // Verify only one API call was made (no case JSON call)
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.GET_BY_ID(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      // Verify the result doesn't have enhanced properties
      expect(result).toHaveProperty('instanceId', MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID);
      expect(result).not.toHaveProperty('caseType');
      expect(result).not.toHaveProperty('caseTitle');
      expect(result).not.toHaveProperty('caseAppConfig');
      // folderKey is undefined, which triggers the early return
      expect(result.folderKey).toBeUndefined();
    });
  });

  describe('getById case JSON enrichment', () => {
    it('should return the instance without case JSON details when the case JSON cannot be applied', async () => {
      const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawCaseInstance())
        .mockResolvedValueOnce(createMockCaseJsonResponse({
          root: { name: MAESTRO_TEST_CONSTANTS.CASE_NAME, caseAppConfig: { overview: CASE_COVERAGE_TEST_CONSTANTS.MALFORMED_OVERVIEW } }
        }));

      const result = await service.getById(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY);

      expect(result.instanceId).toBe(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID);
      expect(result).not.toHaveProperty('caseType');
      expect(debug).toHaveBeenCalledWith(expect.stringContaining(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID), expect.any(TypeError));
    });
  });

  describe('close', () => {
    it('should close case instance successfully', async () => {
      
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceOperationOptions = {
        comment: MAESTRO_TEST_CONSTANTS.CANCEL_COMMENT
      };
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: TEST_CONSTANTS.CANCELLED
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.close(instanceId, folderKey, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.CANCEL(instanceId),
        options,
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should close case instance without options', async () => {
      
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: TEST_CONSTANTS.CANCELLED
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);
      
      const result = await service.close(instanceId, folderKey);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.CANCEL(instanceId),
        {},
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should handle API errors', async () => {
      
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);
      
      await expect(service.close(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('pause', () => {
    it('should pause case instance successfully', async () => {
      
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceOperationOptions = {
        comment: 'Pausing case instance'
      };
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: MAESTRO_TEST_CONSTANTS.TASK_STATUS_PAUSED
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.pause(instanceId, folderKey, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.PAUSE(instanceId),
        options,
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should handle API errors', async () => {
      
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);
      
      await expect(service.pause(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('resume', () => {
    it('should resume case instance successfully', async () => {

      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceOperationOptions = {
        comment: 'Resuming case instance'
      };
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: TEST_CONSTANTS.RUNNING
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.resume(instanceId, folderKey, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.RESUME(instanceId),
        options,
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should handle API errors', async () => {

      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(service.resume(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('reopen', () => {
    it('should reopen case instance successfully with stageId and comment', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceReopenOptions = {
        stageId: MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID,
        comment: MAESTRO_TEST_CONSTANTS.TEST_COMMENT
      };
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: TEST_CONSTANTS.RUNNING
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.reopen(instanceId, folderKey, options);

      // Verify API is called with transformed request body (PascalCase)
      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.REOPEN(instanceId),
        {
          StartElementId: MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID,
          Comment: MAESTRO_TEST_CONSTANTS.TEST_COMMENT
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should reopen case instance with only stageId', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceReopenOptions = {
        stageId: MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID
      };
      const mockApiResponse = createMockMaestroApiOperationResponse({
        status: TEST_CONSTANTS.RUNNING
      });

      mockApiClient.post.mockResolvedValue(mockApiResponse);

      const result = await service.reopen(instanceId, folderKey, options);

      // Verify API is called with transformed request body (PascalCase, no Comment)
      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.REOPEN(instanceId),
        {
          StartElementId: MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockApiResponse);
    });

    it('should handle API errors', async () => {
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      const options: CaseInstanceReopenOptions = {
        stageId: MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID
      };

      await expect(service.reopen(
        MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID,
        MAESTRO_TEST_CONSTANTS.FOLDER_KEY,
        options
      )).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('sendMessage', () => {
    const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
    const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;

    beforeEach(() => {
      mockApiClient.post.mockResolvedValue(undefined);
    });

    it('should send a select-stage message with the default instance reference', async () => {
      const options: CaseInstanceSendMessageOptions = {
        itemData: { stageName: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_STAGE_NAME }
      };

      await service.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserSelectStage, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.SEND_MESSAGE,
        {
          name: CaseInstanceMessageName.UserSelectStage,
          reference: `case-${instanceId}`,
          itemData: { stageName: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_STAGE_NAME }
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );
    });

    it('should send an ad-hoc trigger message with a task name list payload', async () => {
      const options: CaseInstanceSendMessageOptions = {
        itemData: { taskNames: [MAESTRO_TEST_CONSTANTS.CASE_TASK_NAME] }
      };

      await service.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserAdhocTrigger, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.SEND_MESSAGE,
        {
          name: CaseInstanceMessageName.UserAdhocTrigger,
          reference: `case-${instanceId}`,
          itemData: { taskNames: [MAESTRO_TEST_CONSTANTS.CASE_TASK_NAME] }
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );
    });

    it('should use the reference override when provided in options', async () => {
      const options: CaseInstanceSendMessageOptions = {
        reference: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_REFERENCE,
        itemData: { stageName: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_STAGE_NAME }
      };

      await service.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserSelectStage, options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.SEND_MESSAGE,
        {
          name: CaseInstanceMessageName.UserSelectStage,
          reference: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_REFERENCE,
          itemData: { stageName: MAESTRO_TEST_CONSTANTS.CASE_MESSAGE_STAGE_NAME }
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );
    });

    it('should default itemData to an empty object when no options are provided', async () => {
      await service.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserAdhocTrigger);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.SEND_MESSAGE,
        {
          name: CaseInstanceMessageName.UserAdhocTrigger,
          reference: `case-${instanceId}`,
          itemData: {}
        },
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );
    });

    it('should handle API errors', async () => {
      const error = new Error(MAESTRO_TEST_CONSTANTS.ERROR_SEND_MESSAGE_FAILED);
      mockApiClient.post.mockRejectedValue(error);

      await expect(service.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserSelectStage))
        .rejects.toThrow(MAESTRO_TEST_CONSTANTS.ERROR_SEND_MESSAGE_FAILED);
    });
  });

  describe('getExecutionHistory', () => {
    it('should return execution history for case instance with proper transformation', async () => {
      
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;

      // Mock raw API response (before transformation) with UTC time fields
      const mockRawApiResponse = createMockCaseInstanceExecutionHistory();

      mockApiClient.get.mockResolvedValue(mockRawApiResponse);
      
      const result = await service.getExecutionHistory(instanceId, folderKey);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.GET_ELEMENT_EXECUTIONS(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          })
        }
      );

      // Verify the result has the transformed properties
      expect(result).toHaveProperty('instanceId', MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID);
      expect(result).toHaveProperty('elementExecutions');
      expect(Array.isArray(result.elementExecutions)).toBe(true);
      expect(result.elementExecutions).toHaveLength(1);
      
      // Verify transformation of element execution
      const elementExecution = result.elementExecutions[0];
      expect(elementExecution).toHaveProperty('elementId', MAESTRO_TEST_CONSTANTS.CASE_TASK_ID);
      expect(elementExecution).toHaveProperty('startedTime', MAESTRO_TEST_CONSTANTS.START_TIME); // Transformed field
      expect(elementExecution).toHaveProperty('completedTime', MAESTRO_TEST_CONSTANTS.END_TIME); // Transformed field
      expect(elementExecution).toHaveProperty('parentElementId', MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID);
      
      // Verify that raw UTC fields are not present (transformed away)
      expect(elementExecution).not.toHaveProperty('startedTimeUtc');

      // Verify transformation of nested element runs
      expect(elementExecution).toHaveProperty('elementRuns');
      expect(Array.isArray(elementExecution.elementRuns)).toBe(true);
      expect(elementExecution.elementRuns).toHaveLength(1);
      
      const elementRun = elementExecution.elementRuns[0];
      expect(elementRun).toHaveProperty('elementRunId', MAESTRO_TEST_CONSTANTS.ELEMENT_RUN_ID);
      expect(elementRun).toHaveProperty('startedTime', MAESTRO_TEST_CONSTANTS.START_TIME); // Transformed field
      expect(elementRun).toHaveProperty('completedTime', MAESTRO_TEST_CONSTANTS.END_TIME); // Transformed field
      expect(elementRun).toHaveProperty('parentElementRunId', null);
      
      // Verify that raw UTC fields are not present in nested runs (transformed away)
      expect(elementRun).not.toHaveProperty('completedTimeUtc');
    });

    it('should handle API errors', async () => {
      
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);
      
      await expect(service.getExecutionHistory(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getStages', () => {
    const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;

    it('should return case stages with tasks, SLA, and execution data', async () => {
      const mockExecutionHistory = createMockCaseInstanceExecutionHistory();
      const mockCaseJson = createMockCaseJsonWithStages(); // Default scenario with all features

      mockApiClient.get
        .mockResolvedValueOnce(mockExecutionHistory)
        .mockResolvedValueOnce(mockCaseJson);

      const result = await service.getStages(instanceId, folderKey);

      // Verify API calls
      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.GET_ELEMENT_EXECUTIONS(instanceId),
        { headers: expect.objectContaining({ [FOLDER_KEY]: folderKey }) }
      );
      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.CASES.GET_CASE_JSON(instanceId),
        { headers: expect.objectContaining({ [FOLDER_KEY]: folderKey }) }
      );

      // Verify stage data
      expect(result).toHaveLength(1);
      const stage = result[0];
      expect(stage.id).toBe(MAESTRO_TEST_CONSTANTS.CASE_STAGE_ID);
      expect(stage.name).toBe(MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME);
      
      // Verify SLA data is read from slaRules and renamed
      expect(stage.sla).toBeDefined();
      expect(stage.sla).toHaveProperty('length', MAESTRO_TEST_CONSTANTS.SLA_COUNT_14_DAYS);
      expect(stage.sla).toHaveProperty('duration', MAESTRO_TEST_CONSTANTS.SLA_DURATION_DAYS);
      expect(stage.sla!.escalationRule).toHaveLength(1);
      expect((stage.sla as any).count).toBeUndefined();
      expect((stage.sla as any).unit).toBeUndefined();
      expect(stage.slaRules).toHaveLength(1);
      expect(stage.slaRules![0]).toMatchObject({
        id: MAESTRO_TEST_CONSTANTS.SLA_RULE_DEFAULT_ID,
        displayName: MAESTRO_TEST_CONSTANTS.SLA_RULE_DEFAULT_NAME,
        expression: MAESTRO_TEST_CONSTANTS.SLA_RULE_DEFAULT_EXPRESSION,
        length: MAESTRO_TEST_CONSTANTS.SLA_COUNT_14_DAYS,
        duration: MAESTRO_TEST_CONSTANTS.SLA_DURATION_DAYS
      });
      expect((stage.slaRules![0] as any).count).toBeUndefined();
      expect((stage.slaRules![0] as any).unit).toBeUndefined();
      
      // Verify task data with execution history
      expect(stage.tasks).toHaveLength(1);
      const task = stage.tasks[0][0];
      expect(task.id).toBe(MAESTRO_TEST_CONSTANTS.CASE_TASK_ID);
      expect(task.name).toBe(MAESTRO_TEST_CONSTANTS.CASE_TASK_NAME);
      expect(task.status).toBe(MAESTRO_TEST_CONSTANTS.TASK_STATUS_COMPLETED);
      expect(task.startedTime).toBe(MAESTRO_TEST_CONSTANTS.START_TIME);
      expect(task.completedTime).toBe(MAESTRO_TEST_CONSTANTS.END_TIME);
    });

    it('should pick the default rule among multiple slaRules', async () => {
      const conditionalRule = createMockCaseSlaRule({
        id: MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_ID,
        displayName: MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_NAME,
        expression: MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_EXPRESSION
      });
      const defaultRule = createMockCaseSlaRule({
        count: MAESTRO_TEST_CONSTANTS.SLA_COUNT_30_MINUTES,
        unit: MAESTRO_TEST_CONSTANTS.SLA_DURATION_MINUTES
      });
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockBaseResponse({
          nodes: [createMockCaseStageNode({
            data: {
              label: MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME,
              slaRules: [conditionalRule, defaultRule],
              tasks: [[createMockCaseTask()]]
            }
          })]
        }));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].sla).toMatchObject({
        expression: MAESTRO_TEST_CONSTANTS.SLA_RULE_DEFAULT_EXPRESSION,
        length: MAESTRO_TEST_CONSTANTS.SLA_COUNT_30_MINUTES,
        duration: MAESTRO_TEST_CONSTANTS.SLA_DURATION_MINUTES
      });
      expect(result[0].slaRules).toHaveLength(2);
      expect(result[0].slaRules![0].expression).toBe(MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_EXPRESSION);
      expect((result[0].sla as any).count).toBeUndefined();
      expect((result[0].sla as any).unit).toBeUndefined();
      expect((result[0].slaRules![0] as any).count).toBeUndefined();
      expect((result[0].slaRules![0] as any).unit).toBeUndefined();
    });

    it('should leave sla undefined when only conditional slaRules exist', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('conditional-sla-only'));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].sla).toBeUndefined();
      expect(result[0].slaRules).toHaveLength(1);
      expect(result[0].slaRules![0].id).toBe(MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_ID);
      expect((result[0].slaRules![0] as any).count).toBeUndefined();
      expect((result[0].slaRules![0] as any).unit).toBeUndefined();
    });

    it('should ignore legacy data.sla when slaRules has no default rule', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockBaseResponse({
          nodes: [createMockCaseStageNode({
            data: {
              label: MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME,
              sla: createMockCaseSla(),
              slaRules: [createMockCaseSlaRule({
                id: MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_ID,
                expression: MAESTRO_TEST_CONSTANTS.SLA_RULE_CONDITIONAL_EXPRESSION
              })],
              tasks: [[createMockCaseTask()]]
            }
          })]
        }));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].sla).toBeUndefined();
      expect(result[0].slaRules).toHaveLength(1);
    });

    it('should skip null entries in slaRules', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockBaseResponse({
          nodes: [createMockCaseStageNode({
            data: {
              label: MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME,
              slaRules: [null, createMockCaseSlaRule()],
              tasks: [[createMockCaseTask()]]
            }
          })]
        }));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].slaRules).toHaveLength(1);
      expect(result[0].sla).toHaveProperty('length', MAESTRO_TEST_CONSTANTS.SLA_COUNT_14_DAYS);
      expect((result[0].sla as any).count).toBeUndefined();
      expect((result[0].sla as any).unit).toBeUndefined();
    });

    it('should fall back to legacy data.sla when slaRules is absent', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('legacy-sla'));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].sla).toHaveProperty('length', MAESTRO_TEST_CONSTANTS.SLA_COUNT_14_DAYS);
      expect(result[0].sla).toHaveProperty('duration', MAESTRO_TEST_CONSTANTS.SLA_DURATION_DAYS);
      expect((result[0].sla as any).count).toBeUndefined();
      expect((result[0].sla as any).unit).toBeUndefined();
      expect(result[0].slaRules).toBeUndefined();
    });

    it('should handle edge cases gracefully', async () => {
      // Test missing case JSON
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(null);

      let result = await service.getStages(instanceId, folderKey);
      expect(result).toEqual([]);
      
      mockApiClient.get.mockReset();

      // Test empty nodes
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('empty'));

      result = await service.getStages(instanceId, folderKey);
      expect(result).toEqual([]);
      
      mockApiClient.get.mockReset();

      // Test stage without tasks
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('no-tasks'));
      
      result = await service.getStages(instanceId, folderKey);
      expect(result).toHaveLength(1);
      expect(result[0].tasks).toEqual([]);
      
      mockApiClient.get.mockReset();

      // Test stage without SLA
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('no-sla'));
      
      result = await service.getStages(instanceId, folderKey);
      expect(result).toHaveLength(1);
      expect(result[0].sla).toBeUndefined();
      expect(result[0].slaRules).toBeUndefined();
      
      mockApiClient.get.mockReset();

      // Test task name from bindings
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('binding-task'));
      
      result = await service.getStages(instanceId, folderKey);
      expect(result).toHaveLength(1);
      expect(result[0].tasks[0][0].name).toBe(MAESTRO_TEST_CONSTANTS.BINDING_DEFAULT_RESOLVED);
    });

    it('should resolve a bound task name from a plan with top-level bindings', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(createMockCaseJsonWithStages('binding-task', {
          root: undefined,
          bindings: createMockCaseJsonRoot().data.uipath.bindings
        }));

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].tasks[0][0].name).toBe(MAESTRO_TEST_CONSTANTS.BINDING_DEFAULT_RESOLVED);
    });

    it('should keep a task name that is not a binding expression as written', async () => {
      const caseJson = createMockCaseJsonWithStages(undefined, {
        nodes: [createMockCaseStageNode({
          data: {
            label: MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME,
            tasks: [[createMockCaseTask({
              displayName: undefined,
              data: { name: CASE_COVERAGE_TEST_CONSTANTS.PLAIN_TASK_NAME }
            })]]
          }
        })]
      });
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(caseJson);

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].tasks[0][0].name).toBe(CASE_COVERAGE_TEST_CONSTANTS.PLAIN_TASK_NAME);
    });

    it('should return an empty task list for a task group that is not a list', async () => {
      const caseJson = createMockCaseJsonWithStages(undefined, {
        nodes: [createMockCaseStageNode({
          data: {
            label: MAESTRO_TEST_CONSTANTS.CASE_STAGE_NAME,
            tasks: [CASE_COVERAGE_TEST_CONSTANTS.MALFORMED_TASK_GROUP]
          }
        })]
      });
      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockResolvedValueOnce(caseJson);

      const result = await service.getStages(instanceId, folderKey);

      expect(result[0].tasks).toEqual([[]]);
    });

    it('should handle API errors gracefully', async () => {
      mockApiClient.get
        .mockRejectedValueOnce(new Error(TEST_CONSTANTS.ERROR_MESSAGE))
        .mockRejectedValueOnce(new Error(TEST_CONSTANTS.ERROR_MESSAGE));
      
      const result = await service.getStages(instanceId, folderKey);
      expect(result).toEqual([]);

      mockApiClient.get
        .mockResolvedValueOnce(createMockCaseInstanceExecutionHistory())
        .mockRejectedValueOnce(new Error(TEST_CONSTANTS.ERROR_MESSAGE));
      
      const result2 = await service.getStages(instanceId, folderKey);
      expect(result2).toEqual([]);
    });
  });

  describe('getActionTasks', () => {
    it('should return human in the loop tasks for case instance', async () => {
      
      const caseInstanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const mockResponse = createMockActionTasksResponse();

      const mockTaskService = {
        getAll: vi.fn().mockResolvedValue(mockResponse)
      };
      (service as any).taskService = mockTaskService;

      const result = await service.getActionTasks(caseInstanceId);

      expect(mockTaskService.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: expect.stringContaining(caseInstanceId),
          expand: expect.any(String)
        })
      );

      expect(result).toEqual(mockResponse);
    });

    it('should combine existing filter with case instance filter', async () => {
      
      const caseInstanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const existingFilter = 'Status eq \'Pending\'';
      const mockResponse = {
        items: [],
        totalCount: 0
      };

      const mockTaskService = {
        getAll: vi.fn().mockResolvedValue(mockResponse)
      };
      (service as any).taskService = mockTaskService;

      const options = {
        filter: existingFilter
      };

      const result = await service.getActionTasks(caseInstanceId, options);

      expect(mockTaskService.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: expect.stringMatching(new RegExp(`.*${caseInstanceId}.*${existingFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*`)),
          expand: expect.any(String)
        })
      );

      expect(result).toEqual(mockResponse);
    });

  });

  describe('getSlaSummary', () => {
    it('should return SLA summary without pagination options', async () => {
      const mockResponse = {
        items: [
          createMockSlaSummaryResponse(),
          createMockSlaSummaryResponse({
            caseInstanceId: MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID_2,
            slaStatus: SlaSummaryStatus.OVERDUE
          })
        ],
        totalCount: 2
      };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getSlaSummary();

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          method: HTTP_METHODS.POST,
          pagination: expect.objectContaining({
            paginationType: PaginationType.OFFSET,
            itemsField: 'data',
            totalCountField: 'pagination.totalCount'
          })
        }),
        undefined
      );

      expect(result.items).toHaveLength(2);
      expect(result.items[0].caseInstanceId).toBe(MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID);
      expect(result.items[0].slaStatus).toBe(SlaSummaryStatus.ON_TRACK);
      expect(result.items[1].slaStatus).toBe(SlaSummaryStatus.OVERDUE);
      expect(result.totalCount).toBe(2);
    });

    it('should pass pagination options through', async () => {
      const mockResponse = {
        items: [createMockSlaSummaryResponse()],
        totalCount: 100,
        hasNextPage: true
      };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getSlaSummary({ pageSize: 10 });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          method: HTTP_METHODS.POST
        }),
        { pageSize: 10 }
      );

      expect(result.items).toHaveLength(1);
    });

    it('should handle API errors', async () => {
      const error = new Error(MAESTRO_TEST_CONSTANTS.ERROR_SLA_SUMMARY_FAILED);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(service.getSlaSummary()).rejects.toThrow(
        MAESTRO_TEST_CONSTANTS.ERROR_SLA_SUMMARY_FAILED
      );
    });

    it('should convert the SLA times of each item to ISO UTC through the transform', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getSlaSummary();

      const { transformFn } = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      const transformed = transformFn!(createMockSlaSummaryResponse()) as SlaSummaryResponse;

      expect(transformed.slaDueTime).toBe(CASE_COVERAGE_TEST_CONSTANTS.SLA_DUE_TIME_ISO);
      expect(transformed.lastModifiedTime).toBe(CASE_COVERAGE_TEST_CONSTANTS.SLA_LAST_MODIFIED_TIME_ISO);
      expect(transformed.caseInstanceId).toBe(MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID);
    });

    it('should query the SLA summary endpoint', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getSlaSummary();

      const { getEndpoint } = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      expect(getEndpoint(undefined)).toBe(MAESTRO_ENDPOINTS.INSIGHTS.SLA_SUMMARY);
    });

    it('should send the time window as ISO strings', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getSlaSummary({
        startTimeUtc: CASE_COVERAGE_TEST_CONSTANTS.SLA_WINDOW_START,
        endTimeUtc: CASE_COVERAGE_TEST_CONSTANTS.SLA_WINDOW_END,
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({ method: HTTP_METHODS.POST }),
        expect.objectContaining({
          startTimeUtc: CASE_COVERAGE_TEST_CONSTANTS.SLA_WINDOW_START.toISOString(),
          endTimeUtc: CASE_COVERAGE_TEST_CONSTANTS.SLA_WINDOW_END.toISOString(),
        })
      );
    });

    it('should return empty items when no cases exist', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      const result = await service.getSlaSummary();

      expect(result.items).toEqual([]);
      expect(result.totalCount).toBe(0);
    });
  });

  describe('getStagesSlaSummary', () => {
    it('should return stages SLA summary without options', async () => {
      const mockItems = [
        createMockCaseInstanceStageSLAResponse(),
        createMockCaseInstanceStageSLAResponse({
          caseInstanceId: MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID_2,
          stages: [createMockCaseInstanceStageSLAStage({ latestStatus: MAESTRO_TEST_CONSTANTS.STAGE_SLA_LATEST_STATUS_COMPLETED })]
        })
      ];
      mockApiClient.post.mockResolvedValue(mockItems);

      const result = await service.getStagesSlaSummary();

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.STAGES_SUMMARY,
        {
          caseInstanceId: undefined,
        },
        expect.any(Object)
      );

      expect(result).toHaveLength(2);
      expect(result[0].caseInstanceId).toBe(MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID);
      expect(result[0].stages[0].elementId).toBe(MAESTRO_TEST_CONSTANTS.STAGE_SLA_ELEMENT_ID);
      expect(result[0].stages[0].latestStatus).toBe(MAESTRO_TEST_CONSTANTS.STAGE_SLA_LATEST_STATUS);
      expect(result[1].stages[0].latestStatus).toBe(MAESTRO_TEST_CONSTANTS.STAGE_SLA_LATEST_STATUS_COMPLETED);
    });

    it('should pass filter options through', async () => {
      const mockItems = [createMockCaseInstanceStageSLAResponse()];
      mockApiClient.post.mockResolvedValue(mockItems);

      const options = {
        caseInstanceId: MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID,
      };

      const result = await service.getStagesSlaSummary(options);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSIGHTS.STAGES_SUMMARY,
        {
          caseInstanceId: MAESTRO_TEST_CONSTANTS.SLA_CASE_INSTANCE_ID,
        },
        expect.any(Object)
      );

      expect(result).toHaveLength(1);
    });

    it('should handle API errors', async () => {
      const error = new Error(MAESTRO_TEST_CONSTANTS.ERROR_STAGES_SLA_SUMMARY_FAILED);
      mockApiClient.post.mockRejectedValue(error);

      await expect(service.getStagesSlaSummary()).rejects.toThrow(
        MAESTRO_TEST_CONSTANTS.ERROR_STAGES_SLA_SUMMARY_FAILED
      );
    });

    it('should return empty array when no data exists', async () => {
      mockApiClient.post.mockResolvedValue(null);

      const result = await service.getStagesSlaSummary();

      expect(result).toEqual([]);
    });

    it('should return stages with SLA status from SlaSummaryStatus enum', async () => {
      const mockItems = [
        createMockCaseInstanceStageSLAResponse({
          stages: [createMockCaseInstanceStageSLAStage({ slaStatus: SlaSummaryStatus.ON_TRACK })]
        })
      ];
      mockApiClient.post.mockResolvedValue(mockItems);

      const result = await service.getStagesSlaSummary();

      expect(result[0].stages[0].slaStatus).toBe(SlaSummaryStatus.ON_TRACK);
    });
  });

  describe('getVariables', () => {
    it('should return variables for case instance with BPMN metadata', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const mockBpmnXml = createMockBpmnWithVariables({
        elementId: MAESTRO_TEST_CONSTANTS.START_EVENT_ID,
        elementName: MAESTRO_TEST_CONSTANTS.START_EVENT_NAME,
        variableId: MAESTRO_TEST_CONSTANTS.VARIABLE_ID,
        variableName: MAESTRO_TEST_CONSTANTS.VARIABLE_NAME
      });

      const mockVariablesResponse = createMockProcessVariables({
        globals: {
          [MAESTRO_TEST_CONSTANTS.VARIABLE_ID]: MAESTRO_TEST_CONSTANTS.VARIABLE_VALUE
        },
        instanceId
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockBpmnXml) // First call for BPMN
        .mockResolvedValueOnce(mockVariablesResponse); // Second call for variables

      const result = await service.getVariables(instanceId, folderKey);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.GET_BPMN(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey,
            'Accept': CONTENT_TYPES.XML
          })
        }
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.GET_VARIABLES(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          }),
          params: undefined
        }
      );

      expect(result).toHaveProperty('instanceId', instanceId);
      expect(result).toHaveProperty('elements');
      expect(result).toHaveProperty('globalVariables');
      expect(result.globalVariables).toHaveLength(1);
      expect(result.globalVariables[0]).toMatchObject({
        id: MAESTRO_TEST_CONSTANTS.VARIABLE_ID,
        name: MAESTRO_TEST_CONSTANTS.VARIABLE_NAME,
        type: MAESTRO_TEST_CONSTANTS.VARIABLE_TYPE,
        elementId: MAESTRO_TEST_CONSTANTS.START_EVENT_ID,
        source: MAESTRO_TEST_CONSTANTS.START_EVENT_NAME,
        value: MAESTRO_TEST_CONSTANTS.VARIABLE_VALUE
      });
      // Raw globals map should be reshaped, not passed through
      expect(result).not.toHaveProperty('globals');
    });

    it('should resolve variable source when BPMN attributes are in reverse order', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;

      // name precedes id — XML does not guarantee attribute ordering
      const mockBpmnXml = `<?xml version="1.0" encoding="UTF-8"?>
        <bpmn:definitions>
          <bpmn:process id="proc1" name="Proc">
            <bpmn:startEvent name="${MAESTRO_TEST_CONSTANTS.START_EVENT_NAME}" id="${MAESTRO_TEST_CONSTANTS.START_EVENT_ID}">
              <uipath:inputOutput id="${MAESTRO_TEST_CONSTANTS.VARIABLE_ID}" name="${MAESTRO_TEST_CONSTANTS.VARIABLE_NAME}" type="${MAESTRO_TEST_CONSTANTS.VARIABLE_TYPE}" elementId="${MAESTRO_TEST_CONSTANTS.START_EVENT_ID}"/>
            </bpmn:startEvent>
          </bpmn:process>
        </bpmn:definitions>`;

      const mockVariablesResponse = createMockProcessVariables({
        globals: {
          [MAESTRO_TEST_CONSTANTS.VARIABLE_ID]: MAESTRO_TEST_CONSTANTS.VARIABLE_VALUE
        },
        instanceId
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockBpmnXml)
        .mockResolvedValueOnce(mockVariablesResponse);

      const result = await service.getVariables(instanceId, folderKey);

      expect(result.globalVariables).toHaveLength(1);
      expect(result.globalVariables[0].source).toBe(MAESTRO_TEST_CONSTANTS.START_EVENT_NAME);
    });

    it('should return variables with parentElementId filter', async () => {
      const instanceId = MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID;
      const folderKey = MAESTRO_TEST_CONSTANTS.FOLDER_KEY;
      const options: CaseInstanceGetVariablesOptions = {
        parentElementId: MAESTRO_TEST_CONSTANTS.PARENT_ELEMENT_ID
      };

      const mockVariablesResponse = createMockProcessVariables({
        globals: {},
        instanceId,
        parentElementId: MAESTRO_TEST_CONSTANTS.PARENT_ELEMENT_ID
      });

      mockApiClient.get
        .mockResolvedValueOnce('<?xml version="1.0"?><bpmn:definitions></bpmn:definitions>')
        .mockResolvedValueOnce(mockVariablesResponse);

      const result = await service.getVariables(instanceId, folderKey, options);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        MAESTRO_ENDPOINTS.INSTANCES.GET_VARIABLES(instanceId),
        {
          headers: expect.objectContaining({
            [FOLDER_KEY]: folderKey
          }),
          params: {
            parentElementId: MAESTRO_TEST_CONSTANTS.PARENT_ELEMENT_ID
          }
        }
      );

      expect(result.parentElementId).toBe(MAESTRO_TEST_CONSTANTS.PARENT_ELEMENT_ID);
    });

    it('should handle API errors', async () => {
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(service.getVariables(MAESTRO_TEST_CONSTANTS.CASE_INSTANCE_ID, MAESTRO_TEST_CONSTANTS.FOLDER_KEY)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

});
