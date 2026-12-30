// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TaskService } from '../../../../src/services/action-center/tasks';
import {
  TaskType,
  TaskPriority,
  TaskStatus,
  TaskAssignmentCriteria,
  TaskAssignmentOptions,
  TaskCompletionOptions,
  TaskCreateOptions,
  TaskGetAllOptions,
  TaskGetUsersOptions,
  TaskLinkInstanceType,
  type TaskAssignmentForCaseAppOptions,
  type TaskAssignmentForCaseAppResponse
} from '@/models/action-center/tasks.types';
import type { TaskGetResponse } from '@/models/action-center/tasks.models';
import { PaginationHelpers } from '../../../../src/utils/pagination/helpers';
import { ApiClient } from '../../../../src/core/http/api-client';
import { createServiceTestDependencies, createMockApiClient } from '../../../utils/setup';
import { 
  createMockTaskResponse, 
  createMockTaskGetResponse, 
  createMockTasks, 
  createMockUsers 
} from '../../../utils/mocks/tasks';
import { createMockError, createMockBaseResponse, createMockCollection } from '../../../utils/mocks/core';
import { DEFAULT_TASK_EXPAND, TaskMap } from '../../../../src/models/action-center/tasks.constants';
import { transformOptions, transformData, pascalToCamelCaseKeys, camelToPascalCaseKeys, addPrefixToKeys, applyDataTransforms } from '../../../../src/utils/transform';
import { TASK_TEST_CONSTANTS } from '../../../utils/constants/tasks';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { TASK_ENDPOINTS, TASK_NOTE_ENDPOINTS } from '../../../../src/utils/constants/endpoints';
import { FOLDER_ID, FOLDER_KEY, FOLDER_PATH_ENCODED } from '../../../../src/utils/constants/headers';
import { ValidationError } from '../../../../src/core/errors';

// ===== MOCKING =====
// Mock the dependencies
vi.mock('../../../../src/core/http/api-client');

// Import mock objects using vi.hoisted() - this ensures they're available before vi.mock() calls
const mocks = vi.hoisted(() => {
  // Import/re-export the mock utilities from core
  return import('../../../utils/mocks/core');
});

// Setup all mocks at module level
vi.mock('../../../../src/utils/transform', async () => (await mocks).mockTransformUtils);
vi.mock('../../../../src/utils/pagination/helpers', async () => (await mocks).mockPaginationHelpers);

// ===== TEST SUITE =====
describe('TaskService Unit Tests', () => {
  let taskService: TaskService;
  let mockApiClient: any;

  beforeEach(() => {
    // Create mock instances using centralized setup
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    // Mock the ApiClient constructor
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    // Reset pagination helpers mock before each test
    vi.mocked(PaginationHelpers.getAll).mockReset();

    taskService = new TaskService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('create', () => {
    it('should create a task successfully with all fields mapped correctly', async () => {
      const taskInput = {
        title: TASK_TEST_CONSTANTS.TASK_TITLE,
        priority: TaskPriority.High
      } as TaskCreateOptions;

      const mockResponse = createMockTaskResponse({
        title: TASK_TEST_CONSTANTS.TASK_TITLE,
        priority: TaskPriority.High
      });

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.create(taskInput, TEST_CONSTANTS.FOLDER_ID);

      // Verify the result
      expect(result).toBeDefined();
      expect(result.title).toBe(TASK_TEST_CONSTANTS.TASK_TITLE);
      expect(result.priority).toBe(TaskPriority.High);

      // Verify the API call has correct endpoint, body, and headers
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.CREATE_GENERIC_TASK,
        expect.objectContaining({
          title: TASK_TEST_CONSTANTS.TASK_TITLE,
          priority: TaskPriority.High,
          type: TaskType.External // SDK adds this automatically
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString()
          })
        })
      );
    });

    it('should handle optional data field with nested objects', async () => {
      const taskInput = {
        title: TASK_TEST_CONSTANTS.TASK_TITLE_COMPLEX,
        priority: TaskPriority.Critical,
        data: TASK_TEST_CONSTANTS.CUSTOM_DATA
      } as TaskCreateOptions;

      const mockResponse = createMockTaskResponse({
        priority: TaskPriority.Critical,
        data: taskInput.data
      });

      mockApiClient.post.mockResolvedValue(mockResponse);

      await taskService.create(taskInput, TEST_CONSTANTS.FOLDER_ID);

      // Verify complex data structures are passed through
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          data: TASK_TEST_CONSTANTS.CUSTOM_DATA
        }),
        expect.any(Object)
      );
    });

    it('converts labels into tags for external tasks (labels is a common field)', async () => {
      mockApiClient.post.mockResolvedValue(createMockTaskResponse({ title: TASK_TEST_CONSTANTS.TASK_TITLE }));

      await taskService.create({
        title: TASK_TEST_CONSTANTS.TASK_TITLE,
        labels: ['finance'],
      } as TaskCreateOptions, TEST_CONSTANTS.FOLDER_ID);

      const body = mockApiClient.post.mock.calls[0][1] as Record<string, unknown>;
      expect(body.type).toBe(TaskType.External);
      expect(body.tags).toEqual([
        { name: 'finance', displayName: 'finance', displayValue: 'finance' },
      ]);
      // `labels` is the SDK input field; only `tags` goes on the wire.
      expect('labels' in body).toBe(false);
    });

    it('should handle API errors', async () => {
      const taskInput = {
        title: TASK_TEST_CONSTANTS.TASK_TITLE,
        priority: TaskPriority.High
      } as TaskCreateOptions;

      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(taskService.create(taskInput, TEST_CONSTANTS.FOLDER_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('create (QuickForm)', () => {
    const QF_SCHEMA_KEY = TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY;
    const QF_SCHEMA: Record<string, unknown> = {
      id: QF_SCHEMA_KEY,
      fields: [
        { id: 'invoice', type: 'text', label: 'Invoice', direction: 'input' },
      ],
      outcomes: [
        { id: 'approve', name: 'Approve', type: 'string', isPrimary: true },
      ],
    };

    const baseInput = (): TaskCreateOptions => ({
      type: TaskType.QuickForm,
      title: TASK_TEST_CONSTANTS.TASK_TITLE,
      taskSchemaKey: QF_SCHEMA_KEY,
      schema: QF_SCHEMA,
    });

    const postBody = (): Record<string, unknown> => mockApiClient.post.mock.calls[0][1] as Record<string, unknown>;

    beforeEach(() => {
      mockApiClient.post.mockResolvedValue(createMockTaskResponse({
        title: TASK_TEST_CONSTANTS.TASK_TITLE,
      }));
    });

    it('posts to the GenericTasks/CreateTask endpoint with type=QuickFormTask, schema, and taskSchemaKey', async () => {
      await taskService.create(baseInput(), TEST_CONSTANTS.FOLDER_ID);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.CREATE_GENERIC_TASK,
        expect.objectContaining({
          type: TaskType.QuickForm,
          taskSchemaKey: QF_SCHEMA_KEY,
          schema: QF_SCHEMA,
          title: TASK_TEST_CONSTANTS.TASK_TITLE,
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString(),
          }),
        })
      );
    });

    it('passes optional fields through verbatim and converts labels into tags', async () => {
      await taskService.create({
        ...baseInput(),
        data: { invoice: 'INV-1234' },
        priority: TaskPriority.High,
        labels: ['finance', 'agent-escalation'],
        isActionableMessageEnabled: true,
        actionableMessageMetaData: { fieldSet: {}, actionSet: {} },
        creatorJobKey: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      }, TEST_CONSTANTS.FOLDER_ID);

      const body = postBody();
      expect(body.data).toEqual({ invoice: 'INV-1234' });
      expect(body.priority).toBe(TaskPriority.High);
      expect(body.isActionableMessageEnabled).toBe(true);
      expect(body.actionableMessageMetaData).toEqual({ fieldSet: {}, actionSet: {} });
      expect(body.creatorJobKey).toBe('3fa85f64-5717-4562-b3fc-2c963f66afa6');
      expect(body.tags).toEqual([
        { name: 'finance', displayName: 'finance', displayValue: 'finance' },
        { name: 'agent-escalation', displayName: 'agent-escalation', displayValue: 'agent-escalation' },
      ]);
      // labels is the SDK input field; tags is the wire field — labels should NOT leak through
      expect('labels' in body).toBe(false);
    });

    it('omits optional fields from the payload when not provided', async () => {
      await taskService.create(baseInput(), TEST_CONSTANTS.FOLDER_ID);

      const body = postBody();
      for (const omitted of [
        'priority',
        'tags',
        'isActionableMessageEnabled',
        'actionableMessageMetaData',
        'creatorJobKey',
        'labels',
      ]) {
        expect(omitted in body).toBe(false);
      }
    });

    it('propagates API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        taskService.create(baseInput(), TEST_CONSTANTS.FOLDER_ID)
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('throws before calling the API when a QuickForm task has no taskSchemaKey', async () => {
      const { taskSchemaKey: _omitted, ...withoutKey } = baseInput();

      await expect(
        taskService.create(withoutKey as TaskCreateOptions, TEST_CONSTANTS.FOLDER_ID)
      ).rejects.toThrow(/taskSchemaKey is required/);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });
  });

  describe('assign', () => {
    it('should assign a single task successfully', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userId: TASK_TEST_CONSTANTS.USER_ID
      } as TaskAssignmentOptions;

      const mockResponse = {
        value: [] // Empty array means success
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.assign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.ASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: assignment.taskId,
              userId: assignment.userId
            })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should assign multiple tasks successfully', async () => {
      const assignments = [
        { taskId: TASK_TEST_CONSTANTS.TASK_ID, userId: TASK_TEST_CONSTANTS.USER_ID },
        { taskId: TASK_TEST_CONSTANTS.TASK_ID_2, userId: TASK_TEST_CONSTANTS.USER_ID_2 }
      ] as TaskAssignmentOptions[];

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.assign(assignments);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(assignments);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({ taskId: TASK_TEST_CONSTANTS.TASK_ID, userId: TASK_TEST_CONSTANTS.USER_ID }),
            expect.objectContaining({ taskId: TASK_TEST_CONSTANTS.TASK_ID_2, userId: TASK_TEST_CONSTANTS.USER_ID_2 })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should support assignment with email', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userNameOrEmail: TASK_TEST_CONSTANTS.USER_EMAIL
      } as TaskAssignmentOptions;

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.assign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: TASK_TEST_CONSTANTS.TASK_ID,
              userNameOrEmail: TASK_TEST_CONSTANTS.USER_EMAIL
            })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should include assignmentCriteria when assigning to a group', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userId: TASK_TEST_CONSTANTS.USER_ID,
        assignmentCriteria: TaskAssignmentCriteria.AllUsers
      } as TaskAssignmentOptions;

      mockApiClient.post.mockResolvedValue({ value: [] });

      const result = await taskService.assign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.ASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: assignment.taskId,
              userId: assignment.userId,
              assignmentCriteria: TaskAssignmentCriteria.AllUsers
            })
          ])
        }),
        expect.any(Object)
      );
    });
  });

  describe('reassign', () => {
    it('should reassign a single task successfully', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userId: TASK_TEST_CONSTANTS.USER_ID
      } as TaskAssignmentOptions;

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.reassign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.REASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: assignment.taskId,
              userId: assignment.userId
            })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should reassign multiple tasks successfully', async () => {
      const assignments = [
        { taskId: TASK_TEST_CONSTANTS.TASK_ID, userId: TASK_TEST_CONSTANTS.USER_ID },
        { taskId: TASK_TEST_CONSTANTS.TASK_ID_2, userId: TASK_TEST_CONSTANTS.USER_ID_2 }
      ] as TaskAssignmentOptions[];

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.reassign(assignments);

      // Verify complete OperationResponse structure
      expect(result.success).toBe(true);
      expect(result.data).toEqual(assignments);

      // Verify API call
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.REASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({ taskId: TASK_TEST_CONSTANTS.TASK_ID, userId: TASK_TEST_CONSTANTS.USER_ID }),
            expect.objectContaining({ taskId: TASK_TEST_CONSTANTS.TASK_ID_2, userId: TASK_TEST_CONSTANTS.USER_ID_2 })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should reassign task with email address', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userNameOrEmail: TASK_TEST_CONSTANTS.USER_EMAIL
      } as TaskAssignmentOptions;

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.reassign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);

      // Verify email is passed to API
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.REASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: TASK_TEST_CONSTANTS.TASK_ID,
              userNameOrEmail: TASK_TEST_CONSTANTS.USER_EMAIL
            })
          ])
        }),
        expect.any(Object)
      );
    });

    it('should include assignmentCriteria when reassigning to a group', async () => {
      const assignment = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userId: TASK_TEST_CONSTANTS.USER_ID,
        assignmentCriteria: TaskAssignmentCriteria.AllUsers
      } as TaskAssignmentOptions;

      mockApiClient.post.mockResolvedValue({ value: [] });

      const result = await taskService.reassign(assignment);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([assignment]);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.REASSIGN_TASKS,
        expect.objectContaining({
          taskAssignments: expect.arrayContaining([
            expect.objectContaining({
              taskId: assignment.taskId,
              userId: assignment.userId,
              assignmentCriteria: TaskAssignmentCriteria.AllUsers
            })
          ])
        }),
        expect.any(Object)
      );
    });
  });

  describe('unassign', () => {
    it('should unassign a single task successfully', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.unassign(taskId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([{ taskId: taskId }]);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.UNASSIGN_TASKS,
        expect.objectContaining({
          taskIds: [taskId]
        }),
        expect.any(Object)
      );
    });

    it('should unassign multiple tasks successfully', async () => {
      const taskIds = [TASK_TEST_CONSTANTS.TASK_ID, TASK_TEST_CONSTANTS.TASK_ID_2, TASK_TEST_CONSTANTS.TASK_ID_3];

      const mockResponse = {
        value: []
      };

      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await taskService.unassign(taskIds);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(taskIds.map(taskId => ({ taskId })));
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.UNASSIGN_TASKS,
        expect.objectContaining({
          taskIds
        }),
        expect.any(Object)
      );
    });

    it('should handle unassignment failure for invalid task ID', async () => {
      const invalidTaskId = 9999;

      const mockErrorResponse = {
        value: [{
          taskId: invalidTaskId,
          userId: null,
          errorCode: 1002,
          errorMessage: 'Action does not exist.',
          userNameOrEmail: null
        }]
      };

      mockApiClient.post.mockResolvedValue(mockErrorResponse);

      const result = await taskService.unassign(invalidTaskId);

      expect(result.success).toBe(false);
      expect(result.data).toEqual(mockErrorResponse.value);
      expect(result.data[0]).toHaveProperty('taskId', invalidTaskId);
      expect(result.data[0]).toHaveProperty('errorCode', 1002);
      expect(result.data[0]).toHaveProperty('errorMessage', 'Action does not exist.');
    });
  });

  describe('complete', () => {
    it('should complete a generic task successfully', async () => {
      const completionOptions = {
        type: TaskType.External,
        taskId: TASK_TEST_CONSTANTS.TASK_ID
      } as TaskCompletionOptions;
      
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      mockApiClient.post.mockResolvedValue(undefined);

      const result = await taskService.complete(completionOptions, folderId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(completionOptions);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.COMPLETE_GENERIC_TASK,
        completionOptions,
        expect.objectContaining({
          headers: expect.any(Object)
        })
      );
    });

    it('should complete a form task successfully', async () => {
      const completionOptions = {
        type: TaskType.Form,
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        data: TASK_TEST_CONSTANTS.FORM_DATA,
        action: TASK_TEST_CONSTANTS.ACTION_SUBMIT
      } as TaskCompletionOptions;
      
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      mockApiClient.post.mockResolvedValue(undefined);

      const result = await taskService.complete(completionOptions, folderId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(completionOptions);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.COMPLETE_FORM_TASK,
        completionOptions,
        expect.any(Object)
      );
    });

    it('should complete an app task successfully', async () => {
      const completionOptions = {
        type: TaskType.App,
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        action: TASK_TEST_CONSTANTS.ACTION_APPROVE,
        data: TASK_TEST_CONSTANTS.APP_TASK_DATA
      } as TaskCompletionOptions;
      
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      mockApiClient.post.mockResolvedValue(undefined);

      const result = await taskService.complete(completionOptions, folderId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(completionOptions);
      
      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_ENDPOINTS.COMPLETE_APP_TASK,
        completionOptions,
        expect.any(Object)
      );
    });

    it('should include folderId in headers', async () => {
      const completionOptions = {
        type: TaskType.External,
        taskId: TASK_TEST_CONSTANTS.TASK_ID
      } as TaskCompletionOptions;
      
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      mockApiClient.post.mockResolvedValue(undefined);

      await taskService.complete(completionOptions, folderId);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: folderId.toString()
          })
        })
      );
    });
  });

  describe('getById', () => {
    it('should get a task by ID successfully', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;
      const mockResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE
      });

      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await taskService.getById(taskId, {}, folderId);

      expect(result.id).toBe(taskId);
      expect(result.title).toBe(TASK_TEST_CONSTANTS.TASK_TITLE);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.stringContaining(taskId.toString()),
        expect.any(Object)
      );
    });

    it('should return the taskSchemaKey of a QuickForm task', async () => {
      mockApiClient.get.mockResolvedValue(createMockTaskGetResponse({
        type: TaskType.QuickForm,
        taskSchemaKey: TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY
      }));

      const result = await taskService.getById(TASK_TEST_CONSTANTS.TASK_ID, { taskType: TaskType.QuickForm }, TEST_CONSTANTS.FOLDER_ID);

      expect(result.taskSchemaKey).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY);
    });

    it('should include folderId in headers', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;
      const mockResponse = createMockTaskGetResponse({
        id: taskId,
        folderId: folderId
      });

      mockApiClient.get.mockResolvedValue(mockResponse);

      await taskService.getById(taskId, {}, folderId);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: folderId.toString()
          })
        })
      );
    });

    it('should handle form tasks by calling getFormTaskById with provided folderId', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE_FORM,
        type: TaskType.Form,
        folderId: folderId
      });

      const mockFormTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE_FORM,
        type: TaskType.Form,
        folderId: folderId,
        formLayout: { /* form-specific data */ },
        actionLabel: TASK_TEST_CONSTANTS.ACTION_SUBMIT
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockTaskResponse)
        .mockResolvedValueOnce(mockFormTaskResponse);

      await taskService.getById(taskId, {}, folderId);

      expect(mockApiClient.get).toHaveBeenCalledTimes(2);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_TASK_FORM_BY_ID,
        expect.any(Object)
      );
    });

    it('should skip GET_BY_ID and call getFormTaskById directly when taskType is Form', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockFormTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE_FORM,
        type: TaskType.Form,
        folderId: folderId,
        formLayout: {},
        actionLabel: TASK_TEST_CONSTANTS.ACTION_SUBMIT
      });

      mockApiClient.get.mockResolvedValueOnce(mockFormTaskResponse);

      await taskService.getById(taskId, { taskType: TaskType.Form }, folderId);

      // Should only call GET once (getFormTaskById), not GET_BY_ID first
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_TASK_FORM_BY_ID,
        expect.any(Object)
      );
    });

    it('should skip GET_BY_ID and call getByTaskType directly when taskType is DocumentValidation', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockDocValidationResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'Document Validation Task',
        type: TaskType.DocumentValidation,
        folderId: folderId
      });

      mockApiClient.get.mockResolvedValueOnce(mockDocValidationResponse);

      await taskService.getById(taskId, { taskType: TaskType.DocumentValidation }, folderId);

      // Should only call GET once (getByTaskType), not GET_BY_ID first
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID,
        expect.objectContaining({
          params: expect.objectContaining({
            taskId: taskId,
          }),
          headers: expect.objectContaining({
            [FOLDER_ID]: folderId.toString()
          })
        })
      );
    });

    it('should auto-detect DocumentValidation type from GET_BY_ID response and call getByTaskType', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'Document Validation Task',
        type: TaskType.DocumentValidation,
        folderId: folderId
      });

      const mockDocValidationResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'Document Validation Task',
        type: TaskType.DocumentValidation,
        folderId: folderId
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockTaskResponse)
        .mockResolvedValueOnce(mockDocValidationResponse);

      await taskService.getById(taskId, {}, folderId);

      expect(mockApiClient.get).toHaveBeenCalledTimes(2);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID,
        expect.any(Object)
      );
    });

    it('should skip GET_BY_ID and call getAppTaskById directly when taskType is App', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockAppTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'App Task',
        type: TaskType.App,
        folderId: folderId
      });

      mockApiClient.get.mockResolvedValueOnce(mockAppTaskResponse);

      await taskService.getById(taskId, { taskType: TaskType.App }, folderId);

      // Should only call GET once (getAppTaskById), not GET_BY_ID first
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_APP_TASK_BY_ID,
        expect.objectContaining({
          params: expect.objectContaining({
            taskId: taskId,
          }),
          headers: expect.objectContaining({
            [FOLDER_ID]: folderId.toString()
          })
        })
      );
    });

    it('should auto-detect App type from GET_BY_ID response and call getAppTaskById', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'App Task',
        type: TaskType.App,
        folderId: folderId
      });

      const mockAppTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'App Task',
        type: TaskType.App,
        folderId: folderId
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockTaskResponse)
        .mockResolvedValueOnce(mockAppTaskResponse);

      await taskService.getById(taskId, {}, folderId);

      expect(mockApiClient.get).toHaveBeenCalledTimes(2);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_APP_TASK_BY_ID,
        expect.any(Object)
      );
    });

    it('should skip GET_BY_ID and call getGenericTaskById directly when taskType is External', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'External Task',
        type: TaskType.External,
        folderId: folderId
      });

      mockApiClient.get.mockResolvedValueOnce(mockResponse);

      await taskService.getById(taskId, { taskType: TaskType.External }, folderId);

      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID,
        expect.objectContaining({
          params: expect.objectContaining({
            taskId: taskId,
          }),
          headers: expect.objectContaining({
            [FOLDER_ID]: folderId.toString()
          })
        })
      );
    });

    it('should send expandOnFormLayout param for Form tasks', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const folderId = TEST_CONSTANTS.FOLDER_ID;

      const mockFormTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE_FORM,
        type: TaskType.Form,
        folderId: folderId,
        formLayout: {},
        actionLabel: TASK_TEST_CONSTANTS.ACTION_SUBMIT
      });

      mockApiClient.get.mockResolvedValueOnce(mockFormTaskResponse);

      await taskService.getById(taskId, { taskType: TaskType.Form }, folderId);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_TASK_FORM_BY_ID,
        expect.objectContaining({
          params: expect.objectContaining({
            taskId: taskId,
            expandOnFormLayout: true
          })
        })
      );
    });

    it('should resolve folderId from response when not provided', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const taskFolderId = TEST_CONSTANTS.FOLDER_ID;

      const mockTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'App Task',
        type: TaskType.App,
        folderId: taskFolderId
      });

      const mockAppTaskResponse = createMockTaskGetResponse({
        id: taskId,
        title: 'App Task',
        type: TaskType.App,
        folderId: taskFolderId
      });

      mockApiClient.get
        .mockResolvedValueOnce(mockTaskResponse)
        .mockResolvedValueOnce(mockAppTaskResponse);

      // Call without folderId — should resolve from response
      await taskService.getById(taskId);

      expect(mockApiClient.get).toHaveBeenCalledTimes(2);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_APP_TASK_BY_ID,
        expect.objectContaining({
          headers: expect.objectContaining({
            [FOLDER_ID]: taskFolderId.toString()
          })
        })
      );
    });

    it('should throw ValidationError when taskType is provided without folderId', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;

      await expect(
        taskService.getById(taskId, { taskType: TaskType.External })
      ).rejects.toThrow(ValidationError);

      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should merge custom expand with default expand parameters', async () => {
      const taskId = TASK_TEST_CONSTANTS.TASK_ID;
      const mockResponse = createMockTaskGetResponse({
        id: taskId,
        title: TASK_TEST_CONSTANTS.TASK_TITLE
      });

      mockApiClient.get.mockResolvedValue(mockResponse);

      // Test with custom expand parameter
      await taskService.getById(taskId, { expand: 'CustomField' }, TEST_CONSTANTS.FOLDER_ID);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.stringContaining(taskId.toString()),
        expect.objectContaining({
          params: expect.objectContaining({
            expand: `${DEFAULT_TASK_EXPAND},CustomField`
          })
        })
      );
    });

    it('should run options through transformOptions with TaskMap before prefixing for OData', async () => {
      const taskId = 123;
      const mockTask = createMockTasks(1)[0];
      mockApiClient.get.mockResolvedValue(mockTask);
      vi.mocked(transformOptions).mockClear();

      await taskService.getById(
        taskId,
        { select: 'title,createdTime,completedTime' },
        TEST_CONSTANTS.FOLDER_ID,
      );

      // transformOptions is invoked with the default-expand-augmented options
      // + TaskMap so SDK names in select get rewritten to API names before
      // addPrefixToKeys runs.
      expect(transformOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          select: 'title,createdTime,completedTime',
          expand: DEFAULT_TASK_EXPAND,
        }),
        TaskMap,
      );
    });
  });

  describe('getAll', () => {
    beforeEach(() => {
      // Reset the mock before each test
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it('should return all tasks without pagination', async () => {
      // Mock the pagination helper to return our test data
      const mockTasks = createMockTasks(3);
      const mockResponse = {
        items: mockTasks,
        totalCount: 3
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await taskService.getAll();

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        undefined
      );

      expect(result).toEqual(mockResponse);
    });

    it('should return paginated tasks when pagination options provided', async () => {
      // Mock the pagination helper to return our test data
      const mockTasks = createMockTasks(10);
      const mockResponse = {
        items: mockTasks,
        totalCount: 100,
        hasNextPage: true,
        nextCursor: TASK_TEST_CONSTANTS.CURSOR_NEXT,
        previousCursor: null,
        currentPage: 1,
        totalPages: 10
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options = {
        pageSize: TEST_CONSTANTS.PAGE_SIZE,
        jumpToPage: 1
      } as TaskGetAllOptions;

      const result = await taskService.getAll(options);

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
          jumpToPage: 1
        })
      );

      expect(result).toEqual(mockResponse);
    });

    it('should handle filtering options', async () => {
      // Mock the pagination helper to return our test data
      const mockTasks = createMockTasks(2);
      const mockResponse = {
        items: mockTasks,
        totalCount: 2
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options = {
        filter: "status eq 'Pending'"
      } as TaskGetAllOptions;

      await taskService.getAll(options);

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          filter: "status eq 'Pending'"
        })
      );
    });

    it('should call processParametersFn with folderId when provided', async () => {
      const mockTasks = createMockTasks(1);
      const mockResponse = {
        items: mockTasks,
        totalCount: 1
      };

      // Mock PaginationHelpers.getAll and capture the processParametersFn
      let capturedProcessParametersFn: ((options: any, folderId?: number) => any) | undefined;
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (config: any) => {
        capturedProcessParametersFn = config.processParametersFn;
        return mockResponse;
      });

      await taskService.getAll({ folderId: TEST_CONSTANTS.FOLDER_ID });

      // Verify the process parameters function was captured
      expect(capturedProcessParametersFn).toBeDefined();

      // Test processParametersFn with folderId and no existing filter
      const optionsWithoutFilter = { select: 'id,title' };
      const processedWithoutFilter = capturedProcessParametersFn!(optionsWithoutFilter, TEST_CONSTANTS.FOLDER_ID);
      expect(processedWithoutFilter).toHaveProperty('filter', `organizationUnitId eq ${TEST_CONSTANTS.FOLDER_ID}`);
      expect(processedWithoutFilter).toHaveProperty('expand');

      // Test processParametersFn with folderId and existing filter
      const optionsWithFilter = { filter: 'status eq "Pending"' };
      const processedWithFilter = capturedProcessParametersFn!(optionsWithFilter, TEST_CONSTANTS.FOLDER_ID);
      expect(processedWithFilter.filter).toBe(`status eq "Pending" and organizationUnitId eq ${TEST_CONSTANTS.FOLDER_ID}`);

      // Test processParametersFn without folderId
      const optionsNoFolder = { select: 'id' };
      const processedNoFolder = capturedProcessParametersFn!(optionsNoFolder);
      expect(processedNoFolder.filter).toBeUndefined();
    });

    it('should use admin endpoint when asTaskAdmin is true', async () => {
      const mockTasks = createMockTasks(2);
      const mockResponse = {
        items: mockTasks,
        totalCount: 2
      };

      // Mock PaginationHelpers.getAll and capture the getEndpoint function
      let capturedEndpoint: string | undefined;
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (config: any) => {
        capturedEndpoint = config.getEndpoint();
        return mockResponse;
      });

      await taskService.getAll({ asTaskAdmin: true });

      // Verify the admin endpoint was used
      expect(capturedEndpoint).toBe(TASK_ENDPOINTS.GET_TASKS_ACROSS_FOLDERS_ADMIN);
    });

    it('should use non-admin endpoint when asTaskAdmin is not provided', async () => {
      const mockTasks = createMockTasks(2);
      const mockResponse = {
        items: mockTasks,
        totalCount: 2
      };

      // Mock PaginationHelpers.getAll and capture the getEndpoint function
      let capturedEndpoint: string | undefined;
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (config: any) => {
        capturedEndpoint = config.getEndpoint();
        return mockResponse;
      });

      await taskService.getAll();

      // Verify the non-admin endpoint was used (default behavior)
      expect(capturedEndpoint).toBe(TASK_ENDPOINTS.GET_TASKS_ACROSS_FOLDERS);
    });

    it('should run options through transformOptions with TaskMap before delegating', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({
        items: createMockTasks(0),
        totalCount: 0,
      });
      vi.mocked(transformOptions).mockClear();

      const options = {
        filter: "createdTime gt 2026-01-01 and folderId eq 7",
        orderby: 'completedTime desc',
      };
      await taskService.getAll(options);

      // transformOptions is invoked with the user's options + TaskMap so SDK
      // field names like createdTime / folderId / completedTime are rewritten
      // to API names before the request is built.
      expect(transformOptions).toHaveBeenCalledWith(options, TaskMap);
    });
  });

  describe('getAllForCaseApp', () => {
    type ListConfig = Parameters<typeof PaginationHelpers.getAll>[0];
    let config: ListConfig;

    beforeEach(() => {
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (listConfig) => {
        config = listConfig;
        return { items: [], totalCount: 0 };
      });
    });

    it.each([
      [undefined, TASK_ENDPOINTS.CASE_APP.GET_ALL],
      [false, TASK_ENDPOINTS.CASE_APP.GET_ALL],
      [true, TASK_ENDPOINTS.CASE_APP.GET_ALL_ADMIN],
    ])('should pick the endpoint for asTaskAdmin %s and not send the flag', async (asTaskAdmin, endpoint) => {
      await taskService.getAllForCaseApp({ asTaskAdmin, pageSize: TEST_CONSTANTS.PAGE_SIZE });

      expect(config.getEndpoint()).toBe(endpoint);
      expect(vi.mocked(PaginationHelpers.getAll).mock.calls[0][1]).toEqual({ pageSize: TEST_CONSTANTS.PAGE_SIZE });
    });

    it('should call the case route without options', async () => {
      const result = await taskService.getAllForCaseApp();

      expect(config.getEndpoint()).toBe(TASK_ENDPOINTS.CASE_APP.GET_ALL);
      expect(result.items).toEqual([]);
    });

    it('should rewrite SDK field names in the query', async () => {
      const options = { filter: 'createdTime gt 2026-01-01', orderby: 'createdTime desc' };

      await taskService.getAllForCaseApp(options);

      expect(transformOptions).toHaveBeenCalledWith(options, TaskMap);
    });

    it('should transform tasks and their links and attach the bound methods', async () => {
      const actual = await vi.importActual<typeof import('@/utils/transform')>('@/utils/transform');
      vi.mocked(pascalToCamelCaseKeys).mockImplementationOnce(actual.pascalToCamelCaseKeys);
      vi.mocked(transformData).mockImplementationOnce(actual.transformData);
      await taskService.getAllForCaseApp();

      const task = config.transformFn!({
        Id: TASK_TEST_CONSTANTS.TASK_ID,
        CreationTime: TASK_TEST_CONSTANTS.CREATION_TIME,
        OrganizationUnitId: TEST_CONSTANTS.FOLDER_ID,
        TaskLinks: [{
          InstanceId: TASK_TEST_CONSTANTS.CASE_INSTANCE_ID,
          InstanceType: TaskLinkInstanceType.CaseManagement,
          HierarchyKey: null,
          ProcessKey: TASK_TEST_CONSTANTS.CASE_PROCESS_KEY,
        }],
      }) as TaskGetResponse;

      expect(task.createdTime).toBe(TASK_TEST_CONSTANTS.CREATION_TIME);
      expect(task.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect(task.taskLinks).toEqual([{
        instanceId: TASK_TEST_CONSTANTS.CASE_INSTANCE_ID,
        instanceType: TaskLinkInstanceType.CaseManagement,
        hierarchyKey: null,
        processKey: TASK_TEST_CONSTANTS.CASE_PROCESS_KEY,
      }]);
      for (const wireKey of ['CreationTime', 'creationTime', 'OrganizationUnitId', 'organizationUnitId', 'TaskLinks']) {
        expect(task).not.toHaveProperty(wireKey);
      }
      expect(task.assignForCaseApp).toBeTypeOf('function');
    });

    it('should propagate request errors', async () => {
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(taskService.getAllForCaseApp()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('assignForCaseApp', () => {
    const byKey: TaskAssignmentForCaseAppOptions = { taskId: TASK_TEST_CONSTANTS.TASK_ID, userKey: TASK_TEST_CONSTANTS.USER_KEY };
    const byKeyOnWire = { taskId: TASK_TEST_CONSTANTS.TASK_ID, userId: TASK_TEST_CONSTANTS.USER_KEY };
    const byEmail: TaskAssignmentForCaseAppOptions = { taskId: TASK_TEST_CONSTANTS.TASK_ID_2, userNameOrEmail: TASK_TEST_CONSTANTS.USER_EMAIL };

    it.each([
      ['one assignment', byKey, [byKey], [byKeyOnWire]],
      ['several assignments', [byKey, byEmail], [byKey, byEmail], [byKeyOnWire, byEmail]],
    ])('should send %s in camelCase and accept an empty response body', async (_name, input, requested, sent) => {
      vi.mocked(camelToPascalCaseKeys).mockClear();
      mockApiClient.post.mockResolvedValue(undefined);

      const result = await taskService.assignForCaseApp(input);

      expect(result).toEqual({ success: true, data: requested });
      expect(mockApiClient.post).toHaveBeenCalledWith(TASK_ENDPOINTS.CASE_APP.ASSIGN, { taskAssignments: sent }, expect.any(Object));
      expect(camelToPascalCaseKeys).not.toHaveBeenCalled();
    });

    it('should report the assignments the server rejected', async () => {
      const rejected: TaskAssignmentForCaseAppResponse = {
        taskId: TASK_TEST_CONSTANTS.TASK_ID,
        userKey: TASK_TEST_CONSTANTS.USER_KEY,
        userId: TASK_TEST_CONSTANTS.USER_ID,
        errorCode: 2417,
        errorMessage: TASK_TEST_CONSTANTS.ERROR_ALREADY_ASSIGNED,
        userNameOrEmail: null,
      };
      mockApiClient.post.mockResolvedValue([rejected]);

      const result = await taskService.assignForCaseApp(byKey);

      expect(result).toEqual({ success: false, data: [rejected] });
    });

    it('should report success when the server lists no failures', async () => {
      mockApiClient.post.mockResolvedValue([]);

      const result = await taskService.assignForCaseApp(byKey);

      expect(result).toEqual({ success: true, data: [byKey] });
    });

    it('should reject an empty list before calling the API', async () => {
      await expect(taskService.assignForCaseApp([])).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate request errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TASK_TEST_CONSTANTS.ERROR_CASE_ACCESS_DENIED));

      await expect(taskService.assignForCaseApp(byKey)).rejects.toThrow(TASK_TEST_CONSTANTS.ERROR_CASE_ACCESS_DENIED);
    });
  });

  describe('getUsers', () => {
    beforeEach(() => {
      // Reset the mock before each test
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it('should return all users without pagination', async () => {
      // Mock the pagination helper to return our test data
      const folderId = TEST_CONSTANTS.FOLDER_ID;
      const mockUsers = createMockUsers(3);
      const mockResponse = {
        items: mockUsers,
        totalCount: 3
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await taskService.getUsers(folderId);

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          folderId: folderId
        })
      );

      expect(result).toEqual(mockResponse);
    });

    it('should return paginated users when pagination options provided', async () => {
      // Mock the pagination helper to return our test data
      const folderId = TEST_CONSTANTS.FOLDER_ID;
      const mockUsers = createMockUsers(10);
      const mockResponse = {
        items: mockUsers,
        totalCount: 50,
        hasNextPage: true,
        nextCursor: TASK_TEST_CONSTANTS.CURSOR_NEXT,
        previousCursor: null,
        currentPage: 1,
        totalPages: 5
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options = {
        pageSize: TEST_CONSTANTS.PAGE_SIZE
      } as TaskGetUsersOptions;

      const result = await taskService.getUsers(folderId, options);

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          folderId: folderId,
          pageSize: TEST_CONSTANTS.PAGE_SIZE
        })
      );

      expect(result).toEqual(mockResponse);
    });

    it('should handle filtering options', async () => {
      // Mock the pagination helper to return our test data
      const folderId = TEST_CONSTANTS.FOLDER_ID;
      const mockUsers = createMockUsers(1);
      const mockResponse = {
        items: mockUsers,
        totalCount: 1
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options = {
        filter: "name eq 'abc'"
      } as TaskGetUsersOptions;

      await taskService.getUsers(folderId, options);

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          transformFn: expect.any(Function),
          pagination: expect.any(Object)
        }),
        expect.objectContaining({
          folderId: folderId,
          filter: "name eq 'abc'"
        })
      );
    });

    it('should handle API errors', async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(taskService.getUsers(TEST_CONSTANTS.FOLDER_ID)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('pagination configuration closures', () => {
    beforeEach(async () => {
      await useRealTransforms();
    });

    afterEach(() => {
      useIdentityTransforms();
    });

    it('should resolve the users endpoint from the folder id and camelCase user items in getUsers', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      await taskService.getUsers(TEST_CONSTANTS.FOLDER_ID);

      const [[config]] = vi.mocked(PaginationHelpers.getAll).mock.calls;
      const user = config.transformFn!({
        Id: 7,
        DisplayName: TASK_TEST_CONSTANTS.USER_DISPLAY_NAME_PREFIX,
        EmailAddress: `${TASK_TEST_CONSTANTS.USER_USERNAME_PREFIX}@example.com`
      });

      expect(config.getEndpoint(TEST_CONSTANTS.FOLDER_ID)).toBe(TASK_ENDPOINTS.GET_TASK_USERS(TEST_CONSTANTS.FOLDER_ID));
      expect(user).toEqual({
        id: 7,
        displayName: TASK_TEST_CONSTANTS.USER_DISPLAY_NAME_PREFIX,
        emailAddress: `${TASK_TEST_CONSTANTS.USER_USERNAME_PREFIX}@example.com`
      });
      expect(user).not.toHaveProperty('DisplayName');
    });

    it('should rename fields, map status and attach bound methods for items returned by getAll', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      await taskService.getAll();

      const [[config]] = vi.mocked(PaginationHelpers.getAll).mock.calls;
      const task = config.transformFn!({
        Id: TASK_TEST_CONSTANTS.TASK_ID,
        Title: TASK_TEST_CONSTANTS.TASK_TITLE,
        Status: 1,
        CreationTime: TASK_TEST_CONSTANTS.CREATION_TIME,
        OrganizationUnitId: TEST_CONSTANTS.FOLDER_ID
      }) as TaskGetResponse;

      expect(task.id).toBe(TASK_TEST_CONSTANTS.TASK_ID);
      expect(task.title).toBe(TASK_TEST_CONSTANTS.TASK_TITLE);
      expect(task.status).toBe(TaskStatus.Pending);
      expect(task.createdTime).toBe(TASK_TEST_CONSTANTS.CREATION_TIME);
      expect(task.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect(task).not.toHaveProperty('CreationTime');
      expect(task).not.toHaveProperty('OrganizationUnitId');
      expect(typeof task.assign).toBe('function');
      expect(typeof task.complete).toBe('function');
    });
  });

  describe('getById with an unrecognised task type', () => {
    it('should return the task from the generic endpoint response with bound methods without a type-specific lookup', async () => {
      const unknownType = 'FutureTask';
      mockApiClient.get.mockResolvedValue(createMockTaskGetResponse({
        id: TASK_TEST_CONSTANTS.TASK_ID,
        type: unknownType
      }));

      const result = await taskService.getById(TASK_TEST_CONSTANTS.TASK_ID, {}, TEST_CONSTANTS.FOLDER_ID);

      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(result.id).toBe(TASK_TEST_CONSTANTS.TASK_ID);
      expect(result.type).toBe(unknownType);
      expect(typeof result.assign).toBe('function');
    });
  });
});

// ===== Extended + comment method suites =====
// These suites exercise the real transform pipeline, so they swap the module-level
// identity transform mocks for the real implementations, and restore identity afterwards
// so the suites above (which rely on identity transforms) remain unaffected.
async function useRealTransforms() {
  const actual = await vi.importActual<typeof import('../../../../src/utils/transform')>('../../../../src/utils/transform');
  vi.mocked(transformData).mockImplementation(actual.transformData);
  vi.mocked(pascalToCamelCaseKeys).mockImplementation(actual.pascalToCamelCaseKeys);
  vi.mocked(camelToPascalCaseKeys).mockImplementation(actual.camelToPascalCaseKeys);
  vi.mocked(addPrefixToKeys).mockImplementation(actual.addPrefixToKeys);
  vi.mocked(applyDataTransforms).mockImplementation(actual.applyDataTransforms);
  vi.mocked(transformOptions).mockImplementation(actual.transformOptions);
}

const identityTransform = (value: any) => value;

function useIdentityTransforms() {
  const identity = identityTransform;
  vi.mocked(transformData).mockImplementation(identity);
  vi.mocked(pascalToCamelCaseKeys).mockImplementation(identity);
  vi.mocked(camelToPascalCaseKeys).mockImplementation(identity);
  vi.mocked(addPrefixToKeys).mockImplementation(identity);
  vi.mocked(applyDataTransforms).mockImplementation(identity);
  vi.mocked(transformOptions).mockImplementation(identity);
}

const EXT_TASK = { ID: 5001, FOLDER: TEST_CONSTANTS.FOLDER_ID, CREATED: '2026-04-01T00:00:00.000Z' };

// The GenericTasks getData endpoint returns camelCase, with the user payload under `data`.
const createMockRawTaskData = (overrides: Partial<any> = {}): any =>
  createMockBaseResponse({
    id: EXT_TASK.ID,
    key: '33333333-3333-3333-3333-333333333333',
    title: 'Approve invoice',
    type: TaskType.External,
    status: 1, // numeric -> TaskStatus.Pending
    priority: TaskPriority.Medium,
    organizationUnitId: EXT_TASK.FOLDER,
    data: { amount: 1200 },
    action: null,
    creationTime: EXT_TASK.CREATED,
    lastModificationTime: null,
    tags: [],
  }, overrides);

const NOTE = {
  ID: 900,
  KEY: '22222222-2222-2222-2222-222222222222',
  TASK_ID: 5001,
  TEXT: 'Escalated to finance',
  CREATED_TIME: '2026-03-01T00:00:00.000Z',
};

const createMockRawNote = (overrides: Partial<any> = {}): any =>
  createMockBaseResponse({
    Id: NOTE.ID,
    Key: NOTE.KEY,
    TaskId: NOTE.TASK_ID,
    OrganizationUnitId: TEST_CONSTANTS.FOLDER_ID,
    Text: NOTE.TEXT,
    CreatorUserId: TEST_CONSTANTS.USER_ID,
    CreationTime: NOTE.CREATED_TIME,
  }, overrides);

const createMockNoteCollection = (count = 1): any => {
  const items = createMockCollection(count, (index) => ({
    id: NOTE.ID + index,
    key: `${index}-${NOTE.KEY}`,
    taskId: NOTE.TASK_ID,
    folderId: TEST_CONSTANTS.FOLDER_ID,
    text: `${NOTE.TEXT} ${index}`,
    createdTime: NOTE.CREATED_TIME,
  }));
  return createMockBaseResponse({ items, totalCount: count });
};

describe('TaskService (extended: getDataById/getDataByKey/saveData/saveTags/editMetadata)', () => {
  let service: TaskService;
  let mockApiClient: any;

  beforeEach(async () => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    await useRealTransforms();
    service = new TaskService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
    useIdentityTransforms();
  });

  describe('getDataById', () => {
    it('should throw ValidationError when taskId or folder is missing', async () => {
      await expect(service.getDataById(0, { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.getDataById(EXT_TASK.ID)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should GET by id with folder header and transform the response', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData());

      const result = await service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID,
        expect.objectContaining({
          params: expect.objectContaining({ taskId: EXT_TASK.ID }),
          headers: expect.objectContaining({ [FOLDER_ID]: EXT_TASK.FOLDER.toString() }),
        }),
      );

      expect(result.id).toBe(EXT_TASK.ID);
      expect(result.status).toBe(TaskStatus.Pending); // numeric 1 -> enum
      expect(result.folderId).toBe(EXT_TASK.FOLDER);
      expect((result as any).organizationUnitId).toBeUndefined(); // renamed to folderId
      expect(result.createdTime).toBe(EXT_TASK.CREATED);
      expect((result as any).creationTime).toBeUndefined(); // renamed to createdTime
      expect(result.data).toEqual({ amount: 1200 });
    });

    it('should route folderKey to the folder-key header', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData());

      await service.getDataById(EXT_TASK.ID, { folderKey: 'my-folder-key' });

      const [, spec] = mockApiClient.get.mock.calls[0];
      expect(spec.headers[FOLDER_KEY]).toBe('my-folder-key');
      expect(spec.headers[FOLDER_ID]).toBeUndefined();
    });

    it('should route folderPath to the encoded folder-path header', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData());

      await service.getDataById(EXT_TASK.ID, { folderPath: 'Shared' });

      const [, spec] = mockApiClient.get.mock.calls[0];
      expect(spec.headers[FOLDER_PATH_ENCODED]).toBeDefined();
      expect(spec.headers[FOLDER_ID]).toBeUndefined();
    });

    it('should preserve user-defined Data payload keys verbatim (no case conversion)', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ data: { InvoiceNumber: '123', VendorName: 'Acme', nested: { LineTotal: 5 } } }));

      const result = await service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER });

      expect(result.folderId).toBe(EXT_TASK.FOLDER);
      expect(result.data).toEqual({ InvoiceNumber: '123', VendorName: 'Acme', nested: { LineTotal: 5 } });
    });

    it('should return data as null when the task has no Data payload', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ data: null }));

      const result = await service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER });

      expect(result.data).toBeNull();
    });

    it('should return taskSchemaKey for a QuickForm task and null for other task types', async () => {
      mockApiClient.get.mockResolvedValueOnce(createMockRawTaskData({ taskSchemaKey: TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY }));
      const quickForm = await service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER });
      expect(quickForm.taskSchemaKey).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY);

      mockApiClient.get.mockResolvedValueOnce(createMockRawTaskData({ taskSchemaKey: null }));
      const external = await service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER });
      expect(external.taskSchemaKey).toBeNull();
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.getDataById(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getDataByKey', () => {
    const TASK_KEY = '11111111-1111-1111-1111-111111111111';

    it('should throw ValidationError when key or folder is missing', async () => {
      await expect(service.getDataByKey('', { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.getDataByKey(TASK_KEY)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should GET by key with folder header and transform the response', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData());

      const result = await service.getDataByKey(TASK_KEY, { folderId: EXT_TASK.FOLDER });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_KEY,
        expect.objectContaining({
          params: expect.objectContaining({ taskKey: TASK_KEY }),
          headers: expect.objectContaining({ [FOLDER_ID]: EXT_TASK.FOLDER.toString() }),
        }),
      );

      expect(result.id).toBe(EXT_TASK.ID);
      expect(result.folderId).toBe(EXT_TASK.FOLDER);
      expect((result as any).organizationUnitId).toBeUndefined();
      expect(result.createdTime).toBe(EXT_TASK.CREATED);
      expect((result as any).creationTime).toBeUndefined(); // renamed to createdTime
      expect(result.data).toEqual({ amount: 1200 });
    });

    it('should return taskSchemaKey for a QuickForm task', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ taskSchemaKey: TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY }));

      const result = await service.getDataByKey(TASK_KEY, { folderId: EXT_TASK.FOLDER });

      expect(result.taskSchemaKey).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.getDataByKey(TASK_KEY, { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('getSchemaByKey', () => {
    const SCHEMA_KEY = TASK_TEST_CONSTANTS.TASK_SCHEMA_KEY;
    // Wire shape of TaskSchemas/GetByKey: camelCase, nullable fields sent as null.
    // jobProcessName and organizationUnitKey are only sent by some tenants' backend.
    const createMockRawSchema = (overrides: Record<string, unknown> = {}) =>
      createMockBaseResponse({
        key: SCHEMA_KEY,
        name: TASK_TEST_CONSTANTS.TASK_SCHEMA_NAME,
        schema: TASK_TEST_CONSTANTS.TASK_SCHEMA_BODY,
        creatorJobKey: null,
        processKey: TASK_TEST_CONSTANTS.TASK_SCHEMA_PROCESS_KEY,
        jobProcessName: TASK_TEST_CONSTANTS.TASK_SCHEMA_JOB_PROCESS_NAME,
        organizationUnitId: EXT_TASK.FOLDER,
        organizationUnitKey: TASK_TEST_CONSTANTS.TASK_SCHEMA_FOLDER_KEY,
        creationTime: EXT_TASK.CREATED,
        ...overrides,
      });

    it('should throw ValidationError when the key or folder is missing', async () => {
      await expect(service.getSchemaByKey('', { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.getSchemaByKey(SCHEMA_KEY)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should GET the schema by key with the folder header and transform system fields', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawSchema());

      const result = await service.getSchemaByKey(SCHEMA_KEY, { folderId: EXT_TASK.FOLDER });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_TASK_SCHEMA_BY_KEY,
        expect.objectContaining({
          params: expect.objectContaining({ key: SCHEMA_KEY }),
          headers: expect.objectContaining({ [FOLDER_ID]: EXT_TASK.FOLDER.toString() }),
        }),
      );

      expect(result.key).toBe(SCHEMA_KEY);
      expect(result.name).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_NAME);
      expect(result.schema).toEqual(TASK_TEST_CONSTANTS.TASK_SCHEMA_BODY);
      expect(result.processKey).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_PROCESS_KEY);
      expect(result.jobProcessName).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_JOB_PROCESS_NAME);
      expect(result.folderKey).toBe(TASK_TEST_CONSTANTS.TASK_SCHEMA_FOLDER_KEY);
      expect((result as any).organizationUnitKey).toBeUndefined(); // renamed to folderKey
      expect(result.creatorJobKey).toBeNull();
      expect(result.folderId).toBe(EXT_TASK.FOLDER);
      expect((result as any).organizationUnitId).toBeUndefined(); // renamed to folderId
      expect(result.createdTime).toBe(EXT_TASK.CREATED);
      expect((result as any).creationTime).toBeUndefined(); // renamed to createdTime
    });

    it('should leave folderKey and jobProcessName undefined when the backend does not send them', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawSchema({ jobProcessName: undefined, organizationUnitKey: undefined }));

      const result = await service.getSchemaByKey(SCHEMA_KEY, { folderId: EXT_TASK.FOLDER });

      expect(result.folderKey).toBeUndefined();
      expect(result.jobProcessName).toBeUndefined();
      expect(result.folderId).toBe(EXT_TASK.FOLDER);
    });

    it('should leave the keys inside the schema body untouched', async () => {
      const body = { creationTime: 'user-defined', organizationUnitId: 'user-defined' };
      mockApiClient.get.mockResolvedValue(createMockRawSchema({ schema: body }));

      const result = await service.getSchemaByKey(SCHEMA_KEY, { folderId: EXT_TASK.FOLDER });

      expect(result.schema).toEqual(body);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TASK_TEST_CONSTANTS.ERROR_TASK_SCHEMA_NOT_FOUND));
      await expect(service.getSchemaByKey(SCHEMA_KEY, { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TASK_TEST_CONSTANTS.ERROR_TASK_SCHEMA_NOT_FOUND);
    });
  });

  describe('getSchema', () => {
    const { TASK_GUID_KEY, TASK_SCHEMA_KEY, TASK_SCHEMA_NAME, TASK_SCHEMA_BODY, APP_TASK_SCHEMA } = TASK_TEST_CONSTANTS;
    const folder = { folderId: EXT_TASK.FOLDER };
    const folderHeader = expect.objectContaining({ [FOLDER_ID]: EXT_TASK.FOLDER.toString() });

    // The app-task endpoint returns the whole task; getSchema reads only taskSchema.
    const createMockRawAppTask = (taskSchema: unknown = APP_TASK_SCHEMA): any =>
      createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY, taskSchema });

    const createMockRawTaskSchema = (): any =>
      createMockBaseResponse({
        key: TASK_SCHEMA_KEY,
        name: TASK_SCHEMA_NAME,
        schema: TASK_SCHEMA_BODY,
        creatorJobKey: null,
        processKey: null,
        organizationUnitId: EXT_TASK.FOLDER,
        creationTime: EXT_TASK.CREATED,
      });

    // A task object as the SDK returns it, with the read that produced it cleared from the mock.
    const getTaskObject = async (overrides: Partial<any>) => {
      mockApiClient.get.mockResolvedValueOnce(createMockRawTaskData(overrides));
      const task = await service.getById(EXT_TASK.ID, { taskType: overrides.type }, EXT_TASK.FOLDER);
      mockApiClient.get.mockClear();
      return task;
    };

    it('should throw ValidationError when taskId or folder is missing', async () => {
      await expect(service.getSchema(0, folder)).rejects.toBeInstanceOf(ValidationError);
      await expect(service.getSchema(EXT_TASK.ID)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should read an App task schema by task key without a lookup when called on a task object', async () => {
      const task = await getTaskObject({ type: TaskType.App, key: TASK_GUID_KEY });
      mockApiClient.get.mockResolvedValue(createMockRawAppTask());

      const result = await task.getSchema();

      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_APP_TASK_BY_KEY,
        expect.objectContaining({ params: { taskKey: TASK_GUID_KEY }, headers: folderHeader }),
      );
      expect(result).toEqual({ type: TaskType.App, schema: APP_TASK_SCHEMA });
    });

    it('should look up the task and then read the App task schema when only the id is passed', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY, taskSchemaKey: null }))
        .mockResolvedValueOnce(createMockRawAppTask());

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        1,
        TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID,
        expect.objectContaining({ params: { taskId: EXT_TASK.ID }, headers: folderHeader }),
      );
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_APP_TASK_BY_KEY,
        expect.objectContaining({ params: { taskKey: TASK_GUID_KEY }, headers: folderHeader }),
      );
      expect(result).toEqual({ type: TaskType.App, schema: APP_TASK_SCHEMA });
    });

    it('should look up the task key when a task object does not hold it', async () => {
      const task = await getTaskObject({ type: TaskType.App, key: undefined });
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY }))
        .mockResolvedValueOnce(createMockRawAppTask());

      await task.getSchema();

      expect(mockApiClient.get.mock.calls[0][0]).toBe(TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID);
      expect(mockApiClient.get.mock.calls[1][1].params).toEqual({ taskKey: TASK_GUID_KEY });
    });

    it('should ignore task details passed in the options and read the task by its id', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY }))
        .mockResolvedValueOnce(createMockRawAppTask());
      const otherTask = { type: TaskType.App, taskKey: 'another-task-key', key: 'another-task-key' };

      await service.getSchema(EXT_TASK.ID, { ...folder, ...otherTask });

      expect(mockApiClient.get.mock.calls[0][0]).toBe(TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID);
      expect(mockApiClient.get.mock.calls[1][1].params).toEqual({ taskKey: TASK_GUID_KEY });
    });

    it('should return the App task schema property names verbatim', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY }))
        .mockResolvedValueOnce(createMockRawAppTask());

      const result = await service.getSchema(EXT_TASK.ID, folder);

      if (result?.type !== TaskType.App) throw new Error('expected an App task schema');
      expect(result.schema.inputs[0].name).toBe('InvoiceNumber'); // not case-converted
      expect(result.schema.outcomes[0].name).toBe('Approve');
    });

    it('should return null when an App task carries no schema', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY }))
        .mockResolvedValueOnce(createMockRawAppTask(null));

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(result).toBeNull();
    });

    it('should return null when an App task has no key', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ type: TaskType.App, key: undefined }));

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(result).toBeNull();
      expect(mockApiClient.get).toHaveBeenCalledTimes(1); // the lookup only
    });

    it('should read a QuickForm schema by schema key without a lookup when called on a task object', async () => {
      const task = await getTaskObject({ type: TaskType.QuickForm, taskSchemaKey: TASK_SCHEMA_KEY });
      mockApiClient.get.mockResolvedValue(createMockRawTaskSchema());

      const result = await task.getSchema();

      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        TASK_ENDPOINTS.GET_TASK_SCHEMA_BY_KEY,
        expect.objectContaining({ params: { key: TASK_SCHEMA_KEY }, headers: folderHeader }),
      );
      // Same as getSchemaByKey returns, plus the task type.
      expect(result).toEqual({
        type: TaskType.QuickForm,
        key: TASK_SCHEMA_KEY,
        name: TASK_SCHEMA_NAME,
        schema: TASK_SCHEMA_BODY,
        creatorJobKey: null,
        processKey: null,
        folderId: EXT_TASK.FOLDER,
        createdTime: EXT_TASK.CREATED,
      });
    });

    it('should look up the schema key and then read the QuickForm schema when only the id is passed', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.QuickForm, taskSchemaKey: TASK_SCHEMA_KEY }))
        .mockResolvedValueOnce(createMockRawTaskSchema());

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(mockApiClient.get.mock.calls[0][0]).toBe(TASK_ENDPOINTS.GET_GENERIC_TASK_BY_ID);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        TASK_ENDPOINTS.GET_TASK_SCHEMA_BY_KEY,
        expect.objectContaining({ params: { key: TASK_SCHEMA_KEY }, headers: folderHeader }),
      );
      expect(result?.type).toBe(TaskType.QuickForm);
    });

    it('should return null when a QuickForm task has no schema key', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ type: TaskType.QuickForm, taskSchemaKey: null }));

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(result).toBeNull();
      expect(mockApiClient.get).toHaveBeenCalledTimes(1); // the lookup only
    });

    it('should return null for a task type without a schema, with no request when called on a task object', async () => {
      const task = await getTaskObject({ type: TaskType.External });

      const result = await task.getSchema();

      expect(result).toBeNull();
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should return null for a task type without a schema after looking the type up', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ type: TaskType.Form }));

      const result = await service.getSchema(EXT_TASK.ID, folder);

      expect(result).toBeNull();
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
    });

    it('should propagate API errors from the schema read', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(createMockRawTaskData({ type: TaskType.App, key: TASK_GUID_KEY }))
        .mockRejectedValueOnce(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.getSchema(EXT_TASK.ID, folder)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      expect(mockApiClient.get).toHaveBeenCalledTimes(2);
    });

    it('should propagate API errors from the task lookup', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.getSchema(EXT_TASK.ID, folder)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('saveData', () => {
    it('should throw ValidationError when taskId or folder is missing', async () => {
      await expect(service.saveData(0, {}, { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.saveData(EXT_TASK.ID, {})).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });

    it('should PUT { TaskId, Data } with the folder header and leave data keys untouched', async () => {
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));

      const data = { line_total: 5, isApproved: true };
      const result = await service.saveData(EXT_TASK.ID, data, { folderId: EXT_TASK.FOLDER, type: TaskType.External });

      expect(result).toBeUndefined();
      const [url, body, spec] = mockApiClient.put.mock.calls[0];
      expect(url).toBe(TASK_ENDPOINTS.SAVE_TASK_DATA);
      expect(body.TaskId).toBe(EXT_TASK.ID);
      expect(body.Data).toEqual({ line_total: 5, isApproved: true }); // keys not case-converted
      expect(spec.headers[FOLDER_ID]).toBe(EXT_TASK.FOLDER.toString());
    });

    it('should route Form tasks to the form save endpoint', async () => {
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));
      await service.saveData(EXT_TASK.ID, { a: 1 }, { folderId: EXT_TASK.FOLDER, type: TaskType.Form });
      expect(mockApiClient.put.mock.calls[0][0]).toBe(TASK_ENDPOINTS.SAVE_FORM_TASK_DATA);
    });

    it('should route App tasks to the app save endpoint and not look up the type', async () => {
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));
      await service.saveData(EXT_TASK.ID, { a: 1 }, { folderId: EXT_TASK.FOLDER, type: TaskType.App });
      expect(mockApiClient.put.mock.calls[0][0]).toBe(TASK_ENDPOINTS.SAVE_APP_TASK_DATA);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should route other task types to the generic save endpoint', async () => {
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));
      await service.saveData(EXT_TASK.ID, { a: 1 }, { folderId: EXT_TASK.FOLDER, type: TaskType.External });
      expect(mockApiClient.put.mock.calls[0][0]).toBe(TASK_ENDPOINTS.SAVE_TASK_DATA);
    });

    it('should look up the type when not passed and route Form/App to their endpoint', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ type: TaskType.App }));
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));
      await service.saveData(EXT_TASK.ID, { a: 1 }, { folderId: EXT_TASK.FOLDER });
      expect(mockApiClient.get).toHaveBeenCalled();
      expect(mockApiClient.put.mock.calls[0][0]).toBe(TASK_ENDPOINTS.SAVE_APP_TASK_DATA);
    });

    it('should look up the type when not passed and route other types to the generic endpoint', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawTaskData({ type: TaskType.External }));
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));
      await service.saveData(EXT_TASK.ID, { a: 1 }, { folderId: EXT_TASK.FOLDER });
      expect(mockApiClient.get).toHaveBeenCalled();
      expect(mockApiClient.put.mock.calls[0][0]).toBe(TASK_ENDPOINTS.SAVE_TASK_DATA);
    });

    it('should propagate API errors', async () => {
      mockApiClient.put.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.saveData(EXT_TASK.ID, {}, { folderId: EXT_TASK.FOLDER, type: TaskType.External })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should propagate errors from the type lookup when no type is passed', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.saveData(EXT_TASK.ID, {}, { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });
  });

  describe('saveTags', () => {
    it('should throw ValidationError when taskId or folder is missing', async () => {
      await expect(service.saveTags(0, [], { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.saveTags(EXT_TASK.ID, [])).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });

    it('should PUT { TaskId, Tags } in PascalCase with the folder header', async () => {
      mockApiClient.put.mockResolvedValue(createMockBaseResponse({}));

      await service.saveTags(EXT_TASK.ID, [{ name: 'priority', displayName: 'Priority', displayValue: 'High' }], { folderId: EXT_TASK.FOLDER });

      const [url, body, spec] = mockApiClient.put.mock.calls[0];
      expect(url).toBe(TASK_ENDPOINTS.SAVE_TASK_TAGS);
      expect(body.TaskId).toBe(EXT_TASK.ID);
      expect(body.Tags).toEqual([{ Name: 'priority', DisplayName: 'Priority', DisplayValue: 'High' }]);
      expect(spec.headers[FOLDER_ID]).toBe(EXT_TASK.FOLDER.toString());
    });

    it('should propagate API errors', async () => {
      mockApiClient.put.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.saveTags(EXT_TASK.ID, [], { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('editMetadata', () => {
    it('should throw ValidationError when taskId or folder is missing', async () => {
      await expect(service.editMetadata(0, { folderId: EXT_TASK.FOLDER })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.editMetadata(EXT_TASK.ID)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should POST the metadata edit in PascalCase with the folder header', async () => {
      mockApiClient.post.mockResolvedValue(createMockBaseResponse({}));

      await service.editMetadata(EXT_TASK.ID, { title: 'Review invoice', priority: TaskPriority.High, folderId: EXT_TASK.FOLDER });

      const [url, body, spec] = mockApiClient.post.mock.calls[0];
      expect(url).toBe(TASK_ENDPOINTS.EDIT_TASK_METADATA);
      expect(body).toEqual(expect.objectContaining({ TaskId: EXT_TASK.ID, Title: 'Review invoice', Priority: TaskPriority.High }));
      expect(body.FolderId).toBeUndefined();
      expect(spec.headers[FOLDER_ID]).toBe(EXT_TASK.FOLDER.toString());
    });

    it('should include UnsetTaskCatalog in body when unlinkTaskCatalog is true', async () => {
      mockApiClient.post.mockResolvedValue(createMockBaseResponse({}));
      await service.editMetadata(EXT_TASK.ID, { unlinkTaskCatalog: true, folderId: EXT_TASK.FOLDER });
      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.UnsetTaskCatalog).toBe(true);
    });

    it('should include UnsetTaskCatalog: false in body when unlinkTaskCatalog is false', async () => {
      mockApiClient.post.mockResolvedValue(createMockBaseResponse({}));
      await service.editMetadata(EXT_TASK.ID, { unlinkTaskCatalog: false, folderId: EXT_TASK.FOLDER });
      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.UnsetTaskCatalog).toBe(false);
    });

    it('should omit UnsetTaskCatalog from body when unlinkTaskCatalog is undefined', async () => {
      mockApiClient.post.mockResolvedValue(createMockBaseResponse({}));
      await service.editMetadata(EXT_TASK.ID, { title: 'x', folderId: EXT_TASK.FOLDER });
      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.UnsetTaskCatalog).toBeUndefined();
    });

    it('should not leak expand/select into the request body', async () => {
      mockApiClient.post.mockResolvedValue(createMockBaseResponse({}));
      await service.editMetadata(EXT_TASK.ID, { title: 'x', folderId: EXT_TASK.FOLDER, expand: 'Tags', select: 'title' });
      const [, body] = mockApiClient.post.mock.calls[0];
      expect(body.Expand).toBeUndefined();
      expect(body.Select).toBeUndefined();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.editMetadata(EXT_TASK.ID, { folderId: EXT_TASK.FOLDER })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });
});

describe('TaskService - Task Comment methods', () => {
  let service: TaskService;
  let mockApiClient: any;

  beforeEach(async () => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    vi.mocked(PaginationHelpers.getAll).mockReset();
    await useRealTransforms();
    service = new TaskService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
    useIdentityTransforms();
  });

  describe('getComments', () => {
    it('should throw ValidationError when taskId is missing', async () => {
      await expect(service.getComments(0, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toBeInstanceOf(ValidationError);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when no folder is provided', async () => {
      await expect(service.getComments(NOTE.TASK_ID)).rejects.toBeInstanceOf(ValidationError);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it('should list comments for a task (folderId routed to org-unit header)', async () => {
      const mockResponse = createMockNoteCollection(2);
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await service.getComments(NOTE.TASK_ID, { folderId: TEST_CONSTANTS.FOLDER_ID });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.toSatisfy((fn: Function) => fn() === TASK_NOTE_ENDPOINTS.GET_BY_TASK_ID(NOTE.TASK_ID)),
          headers: expect.objectContaining({ [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString() }),
          transformFn: expect.any(Function),
          pagination: expect.any(Object),
        }),
        expect.not.objectContaining({ folderId: TEST_CONSTANTS.FOLDER_ID }),
      );
      expect(result).toEqual(mockResponse);
    });

    it('should route folderKey to the folder-key header', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(createMockNoteCollection());

      await service.getComments(NOTE.TASK_ID, { folderKey: 'my-folder-key' });

      const [[config]] = vi.mocked(PaginationHelpers.getAll).mock.calls;
      expect(config.headers).toMatchObject({ [FOLDER_KEY]: 'my-folder-key' });
      expect(config.headers[FOLDER_ID]).toBeUndefined();
    });

    it('should transform items returned by getComments (camelCase, no PascalCase leaks)', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(createMockNoteCollection());
      await service.getComments(NOTE.TASK_ID, { folderId: TEST_CONSTANTS.FOLDER_ID });

      const [[config]] = vi.mocked(PaginationHelpers.getAll).mock.calls;
      const result = config.transformFn(createMockRawNote());

      expect(result.createdTime).toBe(NOTE.CREATED_TIME);
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect((result as any).OrganizationUnitId).toBeUndefined();
    });

    it('should propagate API errors', async () => {
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.getComments(NOTE.TASK_ID, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('createComment', () => {
    it('should throw ValidationError when taskId, text, or folder is missing', async () => {
      await expect(service.createComment(0, NOTE.TEXT, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.createComment(NOTE.TASK_ID, '', { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toBeInstanceOf(ValidationError);
      await expect(service.createComment(NOTE.TASK_ID, NOTE.TEXT)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should POST a PascalCase body to the create action and transform the response', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawNote());

      const result = await service.createComment(NOTE.TASK_ID, NOTE.TEXT, { folderId: TEST_CONSTANTS.FOLDER_ID });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        TASK_NOTE_ENDPOINTS.CREATE,
        expect.objectContaining({ TaskId: NOTE.TASK_ID, Text: NOTE.TEXT }),
        expect.objectContaining({
          headers: expect.objectContaining({ [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID.toString() }),
        }),
      );

      expect(result.id).toBe(NOTE.ID);
      expect(result.text).toBe(NOTE.TEXT);
      expect(result.taskId).toBe(NOTE.TASK_ID);
      expect(result.createdTime).toBe(NOTE.CREATED_TIME);
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.folderId).toBe(TEST_CONSTANTS.FOLDER_ID);
      expect((result as any).OrganizationUnitId).toBeUndefined();
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));
      await expect(service.createComment(NOTE.TASK_ID, NOTE.TEXT, { folderId: TEST_CONSTANTS.FOLDER_ID })).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });
});
