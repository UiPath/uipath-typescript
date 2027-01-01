import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import {
  getServices,
  getTestConfig,
  describeIntegration,
  cleanupTestTask,
  InitMode,
} from '../../config/unified-setup';
import { randomUUID } from 'node:crypto';
import { isAuthorizationError } from '@/core/errors';
import { registerResource } from '../../utils/cleanup';
import { generateTestResourceName, generateRandomString } from '../../utils/helpers';
import { TaskPriority, TaskStatus, TaskType, TaskUserType, TaskAssignmentCriteria, type TaskSchemaGetResponse } from '@/models/action-center/tasks.types';
import type { TaskCreateResponse } from '@/models/action-center/tasks.models';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Action Center Tasks - Integration Tests', 'both', modes, (mode) => {
  let createdTaskId: number | null = null;
  const testTaskTitle = generateTestResourceName(`Task_${mode}`);

  describe('getAll', () => {
    it('should retrieve all tasks', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;
      const result = await tasks.getAll({ folderId, pageSize: 5 });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should retrieve tasks with pagination options', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;
      const result = await tasks.getAll({
        folderId,
        pageSize: 5,
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeLessThanOrEqual(5);
    });

    it('should retrieve tasks with filter', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;
      const result = await tasks.getAll({
        folderId,
        pageSize: 10,
        filter: "Status eq 'Unassigned'",
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });
  });

  describe('create', () => {
    it('should create a task', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const taskData = {
        title: testTaskTitle,
        priority: TaskPriority.Medium,
        type: TaskType.External,
        data: {
          description: 'Integration test task - will be automatically cleaned up',
          testFlag: true,
        },
      };

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        const result = await tasks.create(taskData, folderId!);

        expect(result).toBeDefined();
        expect(result.title).toBe(testTaskTitle);
        expect(result.id).toBeDefined();
        expect(typeof result.id).toBe('number');

        createdTaskId = result.id;
        registerResource('tasks', { id: createdTaskId, folderId });
      } catch (error: any) {
        throw new Error(
          `Task creation failed. This may require specific Action Center configuration: ${error.message}`
        );
      }
    });
  });

  describe('QuickForm', () => {
    const NOTE = 'Sample input for QuickForm integration test';
    let folderId!: number;
    let taskSchemaKey!: string;
    let quickFormTitle!: string;
    let created!: TaskCreateResponse;

    beforeAll(async () => {
      const { tasks } = getServices();
      const config = getTestConfig();
      if (!config.folderId) {
        throw new Error('QuickForm integration test requires folderId — set INTEGRATION_TEST_FOLDER_ID in the test environment');
      }
      folderId = Number(config.folderId);

      // Fresh schema key per run so we don't collide with prior tests.
      taskSchemaKey = crypto.randomUUID();
      quickFormTitle = generateTestResourceName(`QuickForm_${mode}`);

      created = await tasks.create({
        type: TaskType.QuickForm,
        title: quickFormTitle,
        taskSchemaKey,
        schema: {
          id: taskSchemaKey,
          fields: [
            { id: 'note', label: 'Reviewer Note', type: 'text', direction: 'input' },
          ],
          outcomes: [
            { id: 'approve', name: 'Approve', type: 'string', isPrimary: true },
            { id: 'reject', name: 'Reject', type: 'string', isPrimary: false },
          ],
        },
        data: { note: NOTE },
        priority: TaskPriority.Medium,
      }, folderId);
      registerResource('tasks', { id: created.id, folderId });
    });

    it('should create a QuickForm task with inline schema', () => {
      expect(created.title).toBe(quickFormTitle);
      expect(typeof created.id).toBe('number');
      expect(created.taskSchemaKey).toBe(taskSchemaKey);
    });

    it('should return the taskSchemaKey of a QuickForm task from getById', async () => {
      const { tasks } = getServices();

      const task = await tasks.getById(created.id, {}, folderId);

      expect(task.taskSchemaKey).toBe(taskSchemaKey);
    });

    describe('getSchemaByKey', () => {
      let fetchedSchema!: TaskSchemaGetResponse;

      beforeAll(async () => {
        fetchedSchema = await getServices().tasks.getSchemaByKey(taskSchemaKey, { folderId });
      });

      it('should get the registered schema by key', () => {
        expect(fetchedSchema.key).toBe(taskSchemaKey);
        expect(fetchedSchema.schema).toMatchObject({ id: taskSchemaKey });
        expect(fetchedSchema.folderId).toBe(folderId);
      });

      it('should return the schema with transformed fields', () => {
        expect(fetchedSchema.createdTime).toBeDefined();
        expect((fetchedSchema as any).creationTime).toBeUndefined();
        expect((fetchedSchema as any).organizationUnitId).toBeUndefined();
        expect((fetchedSchema as any).organizationUnitKey).toBeUndefined();
      });
    });

    it('should return the schema of a QuickForm task from getSchema, by id and from the task object', async () => {
      const { tasks } = getServices();

      const byId = await tasks.getSchema(created.id, { folderId });
      if (byId?.type !== TaskType.QuickForm) {
        throw new Error(`Expected a QuickForm schema, got ${JSON.stringify(byId)}`);
      }
      expect(byId.key).toBe(taskSchemaKey);
      expect(byId.schema).toMatchObject({ id: taskSchemaKey });
      expect(byId.folderId).toBe(folderId);

      const fromTask = await created.getSchema();
      expect(fromTask).toEqual(byId);
    });

    it('should return the taskSchemaKey of a QuickForm task from getDataById', async () => {
      const { tasks } = getServices();

      const taskData = await tasks.getDataById(created.id, { folderId });

      expect(taskData.taskSchemaKey).toBe(taskSchemaKey);
      expect(taskData.data).toMatchObject({ note: NOTE });
    });
  });

  describe('getSchema', () => {
    it('should return the schema of an App task', async () => {
      const { tasks } = getServices();

      const allTasks = await tasks.getAll({ filter: "type eq 'AppTask' and isDeleted eq false", pageSize: 5 });
      if (allTasks.items.length === 0) {
        throw new Error('No App task available in the test environment');
      }

      const result = await allTasks.items[0].getSchema();
      if (result?.type !== TaskType.App) {
        throw new Error(`Expected an App task schema, got ${JSON.stringify(result)}`);
      }
      expect(Array.isArray(result.schema.inputs)).toBe(true);
      expect(Array.isArray(result.schema.outputs)).toBe(true);
      expect(Array.isArray(result.schema.inOuts)).toBe(true);
      expect(Array.isArray(result.schema.outcomes)).toBe(true);
    });

    it('should return null for a task type without a schema', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }
      const { tasks } = getServices();
      const config = getTestConfig();
      if (!config.folderId) {
        throw new Error('folderId is required in the test config for getSchema tests');
      }
      const folderId = Number(config.folderId);

      const result = await tasks.getSchema(createdTaskId, { folderId });

      expect(result).toBeNull();
    });
  });

  describe('getById', () => {
    it('should retrieve the created task by ID', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }

      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        const result = await tasks.getById(createdTaskId, {}, folderId!);

        expect(result.id).toBe(createdTaskId);
        expect(result.title).toBe(testTaskTitle);
      } catch (error: any) {
        throw new Error(`Get task by ID failed: ${error.message}`);
      }
    });

    it('should retrieve the created task by ID with taskType skipping initial GET', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }

      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        const result = await tasks.getById(createdTaskId, { taskType: TaskType.External }, folderId!);

        expect(result.id).toBe(createdTaskId);
        expect(result.title).toBe(testTaskTitle);
      } catch (error: any) {
        throw new Error(`Get task by ID with taskType failed (may require External task): ${error.message}`);
      }
    });

    it('should retrieve an app task by ID with taskType', async () => {
      const { tasks } = getServices();

      // Find an existing App task
      const allTasks = await tasks.getAll({ filter: "Type eq 'AppTask' and Status eq 'Unassigned' and IsDeleted eq false", pageSize: 5 });

      if (allTasks.items.length === 0) {
        throw new Error('No App task available in the test environment');
      }

      const appTask = allTasks.items[0];
      const result = await tasks.getById(appTask.id, { taskType: TaskType.App }, appTask.folderId);

      expect(result.id).toBe(appTask.id);
      expect(result.title).toBe(appTask.title);
    });
  });

  describe('Assignment operations', () => {
    it('should get users with task permissions', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        const result = await tasks.getUsers(folderId!);

        expect(result).toBeDefined();
        expect(result.items).toBeDefined();
        expect(Array.isArray(result.items)).toBe(true);

        if (result.items.length > 0) {
          const user = result.items[0];
          expect(user).toBeDefined();
          expect(user.id).toBeDefined();
        }
      } catch (error: any) {
        throw new Error(`Get users failed: ${error.message}`);
      }
    });

    it('should assign a task to a user', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }

      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        if (!config.tasksTestUserId) {
          throw new Error('TASKS_TEST_USER_ID is required in the test config for single-user assignment');
        }
        const userId = Number(config.tasksTestUserId);

        const result = await tasks.assign({
          taskId: createdTaskId,
          userId: userId,
        });

        expect(result).toBeDefined();
        expect(result.success).toBe(true);

        const task = await tasks.getById(createdTaskId, {}, folderId!);
        expect(task.assignedToUser).toBeDefined();
      } catch (error: any) {
        throw new Error(`Task assignment failed: ${error.message}`);
      }
    });

    it('should unassign a task', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }

      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        let task = await tasks.getById(createdTaskId, {}, folderId!);

        if (!task.assignedToUser) {
          if (!config.tasksTestUserId) {
            throw new Error('TASKS_TEST_USER_ID is required in the test config for single-user assignment');
          }
          const userId = Number(config.tasksTestUserId);

          const assignResult = await tasks.assign({
            taskId: createdTaskId,
            userId: userId,
          });
          expect(assignResult).toBeDefined();
          expect(assignResult.success).toBe(true);
        }

        const result = await tasks.unassign(createdTaskId);

        expect(result).toBeDefined();
        expect(result.success).toBe(true);

        task = await tasks.getById(createdTaskId, {}, folderId!);
        expect(task.assignedToUser).toBeNull();
      } catch (error: any) {
        throw new Error(`Task unassignment failed: ${error.message}`);
      }
    });
  });

  describe('Assignment with criteria', () => {
    // Resolved once for the whole block — Action Center assignment is
    // folder-scoped, and the user/group must exist to exercise the paths.
    // (Single-user assignment by userId is already covered in "Assignment
    // operations"; this block adds the userNameOrEmail and group-criteria paths.)
    let folderId!: number;
    let userNameOrEmail!: string;
    let groupId!: number;
    let criteriaTaskId!: number;

    beforeAll(async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      if (!config.folderId) {
        throw new Error('folderId is required in the test config for assignment-criteria tests');
      }
      folderId = Number(config.folderId);

      if (!config.tasksTestUserGroupId) {
        throw new Error('TASKS_TEST_USER_GROUP_ID is required in the test config for group assignment-criteria tests');
      }
      groupId = Number(config.tasksTestUserGroupId);

      if (!config.tasksTestUserId) {
        throw new Error('TASKS_TEST_USER_ID is required in the test config for single-user assignment-criteria tests');
      }

      const users = await tasks.getUsers(folderId);

      // Resolve the configured user's name/email for the userNameOrEmail path.
      const configuredUser = users.items.find((u) => u.id === Number(config.tasksTestUserId));
      if (!configuredUser) {
        throw new Error(
          `TASKS_TEST_USER_ID (${config.tasksTestUserId}) is not a user with task permissions in folder ${folderId}`,
        );
      }
      userNameOrEmail = configuredUser.emailAddress || configuredUser.userName;

      // Fail fast with a clear message if the configured group isn't an
      // assignable directory group in this folder — otherwise the group
      // assignment below fails opaquely as success=false.
      const configuredGroup = users.items.find(
        (u) => u.type === TaskUserType.DirectoryGroup && u.id === groupId,
      );
      if (!configuredGroup) {
        throw new Error(
          `TASKS_TEST_USER_GROUP_ID (${groupId}) is not a directory group with task permissions in folder ${folderId}`,
        );
      }

      // One reusable External task; unassigned between cases so each assign
      // starts from a clean state. Tasks have no delete API, so cleanup only
      // unassigns — register it for the shared teardown.
      const created = await tasks.create(
        { title: generateTestResourceName(`CriteriaTask_${mode}`), priority: TaskPriority.Medium },
        folderId,
      );
      criteriaTaskId = created.id;
      registerResource('tasks', { id: criteriaTaskId, folderId });
    });

    // In a hook so a failed case can't leave the task assigned for the next one.
    afterEach(async () => {
      const { tasks } = getServices();
      await tasks.unassign(criteriaTaskId);
    });

    it('should assign to a single user by userNameOrEmail', async () => {
      const { tasks } = getServices();

      const result = await tasks.assign({ taskId: criteriaTaskId, userNameOrEmail });

      // On failure, result.data holds Action Center's per-item error details — surface them.
      expect(result.success, `assign by userNameOrEmail failed: ${JSON.stringify(result.data)}`).toBe(true);

      const task = await tasks.getById(criteriaTaskId, {}, folderId);
      expect(task.assignedToUser).toBeDefined();
    });

    it('should assign to a directory group with the AllUsers criteria', async () => {
      const { tasks } = getServices();

      const result = await tasks.assign({
        taskId: criteriaTaskId,
        userId: groupId,
        assignmentCriteria: TaskAssignmentCriteria.AllUsers,
      });

      // Action Center responds 200 with an empty body on a successful assignment
      // and with per-task failure details (errorCode/errorMessage) when an item
      // fails. The SDK maps the empty body to success=true and echoes the request
      // as `data`; a failure would instead surface error items here. Asserting the
      // exact echoed payload proves the response carried no failure details.
      // On failure, result.data holds Action Center's per-item error details — surface them.
      expect(result.success, `group assign failed: ${JSON.stringify(result.data)}`).toBe(true);
      expect(result.data).toEqual([
        { taskId: criteriaTaskId, userId: groupId, assignmentCriteria: TaskAssignmentCriteria.AllUsers },
      ]);
    });
  });

  describe('complete', () => {
    it('should complete a task', async () => {
      if (!createdTaskId) {
        throw new Error('No task ID available for testing');
      }

      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;

      try {
        if (!config.tasksTestUserId) {
          throw new Error('TASKS_TEST_USER_ID is required in the test config for single-user assignment');
        }

        await tasks.assign({
          taskId: createdTaskId,
          userId: Number(config.tasksTestUserId),
        });

        const result = await tasks.complete({
          taskId: createdTaskId,
          type: TaskType.External,
          data: {
            completed: true,
            completedAt: new Date().toISOString(),
          },
        }, folderId!);

        expect(result).toBeDefined();
        expect(result.success).toBe(true);

        const task = await tasks.getById(createdTaskId, {}, folderId!);
        expect(task.status).toMatch(/Completed/i);

        createdTaskId = null;
      } catch (error: any) {
        throw new Error(
          `Task completion failed. This may require specific task configuration: ${error.message}`
        );
      }
    });
  });

  describe('Task structure validation', () => {
    it('should have expected fields in task objects', async () => {
      const { tasks } = getServices();
      const config = getTestConfig();

      const folderId = config.folderId ? Number(config.folderId) : undefined;
      const result = await tasks.getAll({
        folderId,
        pageSize: 1,
      });

      if (result.items.length === 0) {
        throw new Error('No tasks available to validate structure');
      }

      const task = result.items[0];

      expect(task).toBeDefined();
      expect(task.id).toBeDefined();
      expect(typeof task.id).toBe('number');

      if (task.title) {
        expect(typeof task.title).toBe('string');
      }

      if (task.status) {
        expect(typeof task.status).toBe('string');
      }
    });
  });

  afterAll(async () => {
    const config = getTestConfig();
    if (!config.skipCleanup && createdTaskId) {
      await cleanupTestTask(createdTaskId);
    }
  });
}, { timeout: 120000 });

describeIntegration('Action Center Tasks (extended) - Integration Tests', 'both', ['v1'] as InitMode[], () => {
  let folderId: number;
  let folderKey: string;
  let folderPath: string;
  let taskId: number;
  let taskKey: string;

  beforeAll(async () => {
    const config = getTestConfig();
    if (!config.folderId || !config.folderKey || !config.folderPath) {
      throw new Error('INTEGRATION_TEST_FOLDER_ID, INTEGRATION_TEST_FOLDER_KEY and INTEGRATION_TEST_FOLDER_PATH must all be configured to run tasks-extended integration tests');
    }
    folderId = Number(config.folderId);
    folderKey = config.folderKey;
    folderPath = config.folderPath;

    const { tasks } = getServices();
    const created = await tasks.create({ title: `sdk-it-ext-${generateRandomString(8)}` }, folderId);
    taskId = created.id;
    taskKey = created.key;
    registerResource('tasks', { id: taskId, folderId });
  });

  describe('getDataById', () => {
    it('should get a task\'s data with transformed fields (folder by id)', async () => {
      const { tasks } = getServices();

      const result = await tasks.getDataById(taskId, { folderId });

      expect(result.id).toBe(taskId);
      expect(result.status).toBeDefined();
      expect(typeof result.status).toBe('string'); // numeric code mapped to enum
      expect(result.folderId).toBe(folderId);
      expect((result as any).OrganizationUnitId).toBeUndefined();
      expect(result.createdTime).toBeDefined();
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.taskSchemaKey).toBeNull(); // not a QuickForm task
    });

    it('should get a task\'s data addressing the folder by key', async () => {
      const { tasks } = getServices();

      const result = await tasks.getDataById(taskId, { folderKey });

      expect(result.id).toBe(taskId);
    });

    it('should get a task\'s data addressing the folder by path', async () => {
      const { tasks } = getServices();

      const result = await tasks.getDataById(taskId, { folderPath });

      expect(result.id).toBe(taskId);
    });
  });

  describe('getDataByKey', () => {
    it('should get a task\'s data by key with transformed fields', async () => {
      const { tasks } = getServices();

      const result = await tasks.getDataByKey(taskKey, { folderId });

      expect(result.id).toBe(taskId);
      expect(result.key).toBe(taskKey);
      expect(result.folderId).toBe(folderId);
      expect((result as any).CreationTime).toBeUndefined();
      expect(result.createdTime).toBeDefined();
    });
  });

  describe('saveData', () => {
    it('should save task data (folder by key) and surface it via getDataById, preserving key casing', async () => {
      const { tasks } = getServices();
      const marker = `note-${generateRandomString(6)}`;

      // Include a PascalCase key to verify getDataById does not case-convert the user payload.
      // Pass the task type to exercise type-based endpoint routing (External uses the generic save endpoint).
      const result = await tasks.saveData(taskId, { InvoiceNumber: marker, note: marker }, { folderKey, type: TaskType.External });
      expect(result).toBeUndefined();

      const after = await tasks.getDataById(taskId, { folderId });
      expect((after.data as any)?.InvoiceNumber).toBe(marker);
      expect((after.data as any)?.note).toBe(marker);
    });

    it('should save without an explicit type by looking the type up first', async () => {
      const { tasks } = getServices();
      const marker = `note-${generateRandomString(6)}`;

      // No type passed: saveData looks up the task type, then routes (External -> generic here).
      const result = await tasks.saveData(taskId, { note: marker }, { folderKey });
      expect(result).toBeUndefined();

      const after = await tasks.getDataById(taskId, { folderId });
      expect((after.data as any)?.note).toBe(marker);
    });
  });

  describe('saveTags', () => {
    it('should save tags and surface them via getData', async () => {
      const { tasks } = getServices();
      const tagName = `sdkit${generateRandomString(6)}`;

      const result = await tasks.saveTags(
        taskId,
        [{ name: tagName, displayName: tagName, displayValue: 'yes' }],
        { folderId },
      );
      expect(result).toBeUndefined();

      const after = await tasks.getDataById(taskId, { folderId });
      expect(after.tags?.some((t) => t.name === tagName)).toBe(true);
    });
  });

  describe('editMetadata', () => {
    it('should edit the task title (folder by path) and surface it via getDataById', async () => {
      const { tasks } = getServices();
      const newTitle = `sdk-it-edited-${generateRandomString(6)}`;

      const result = await tasks.editMetadata(taskId, { title: newTitle, priority: TaskPriority.High, folderPath });
      expect(result).toBeUndefined();

      const after = await tasks.getDataById(taskId, { folderId });
      expect(after.title).toBe(newTitle);
    });
  });
});

describeIntegration('Action Center Task Comments - Integration Tests', 'both', ['v1'] as InitMode[], () => {
  let folderId: number;
  let folderKey: string;
  let folderPath: string;
  let taskId: number;

  beforeAll(async () => {
    const config = getTestConfig();
    if (!config.folderId || !config.folderKey || !config.folderPath) {
      throw new Error('INTEGRATION_TEST_FOLDER_ID, INTEGRATION_TEST_FOLDER_KEY and INTEGRATION_TEST_FOLDER_PATH must all be configured to run Task Notes integration tests');
    }
    folderId = Number(config.folderId);
    folderKey = config.folderKey;
    folderPath = config.folderPath;

    // Create a fresh task to attach comments to, so the suite doesn't depend on
    // whatever getAll returns first (which can be a completed/deleted task).
    const { tasks } = getServices();
    const created = await tasks.create({ title: `sdk-it-notes-${generateRandomString(8)}` }, folderId);
    taskId = created.id;
    registerResource('tasks', { id: taskId, folderId });
  });

  describe('getComments', () => {
    it('should list comments for a task addressing the folder by id', async () => {
      const { tasks } = getServices();

      const result = await tasks.getComments(taskId, { folderId, pageSize: 50 });

      expect(result).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should list comments addressing the folder by key', async () => {
      const { tasks } = getServices();

      const result = await tasks.getComments(taskId, { folderKey, pageSize: 50 });

      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should list comments addressing the folder by path', async () => {
      const { tasks } = getServices();

      const result = await tasks.getComments(taskId, { folderPath, pageSize: 50 });

      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should surface comment items with camelCase fields and no PascalCase leaks', async () => {
      const { tasks } = getServices();
      const text = `sdk-it-transform-${generateRandomString(6)}`;
      await tasks.createComment(taskId, text, { folderId });

      const result = await tasks.getComments(taskId, { folderId, pageSize: 100 });
      const comment = result.items.find((c) => c.text === text);
      if (!comment) throw new Error('Created comment not found in getComments list');

      expect(comment.createdTime).toBeDefined();
      expect((comment as any).CreationTime).toBeUndefined();
      expect(comment.folderId).toBe(folderId);
      expect((comment as any).OrganizationUnitId).toBeUndefined();
      expect(comment.taskId).toBe(taskId);
    });
  });

  describe('createComment', () => {
    it('should create a comment on a task and surface it in the list', async () => {
      const { tasks } = getServices();
      const text = `sdk-it note ${generateRandomString(8)}`;

      const created = await tasks.createComment(taskId, text, { folderId });

      expect(created.id).toBeGreaterThan(0);
      expect(created.text).toBe(text);
      expect(created.taskId).toBe(taskId);
      expect(created.createdTime).toBeDefined();
      expect((created as any).CreationTime).toBeUndefined();
      expect((created as any).OrganizationUnitId).toBeUndefined();

      const comments = await tasks.getComments(taskId, { folderId, pageSize: 100 });
      expect(comments.items.some((n) => n.text === text)).toBe(true);
    });
  });
});

/** The highest id a task can have, so no task has it. */
const MISSING_TASK_ID = 2 ** 31 - 1;

// Case tasks are authorized on the caller's case role, which only a user can hold.
describeIntegration('Action Center Case Tasks - Integration Tests', 'user', modes, () => {
  describe('getAllForCaseApp', () => {
    it('should retrieve a page of tasks across cases', async () => {
      const { tasks } = getServices();

      const result = await tasks.getAllForCaseApp({ pageSize: 5 });

      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeLessThanOrEqual(5);
    });

    it('should accept filtering, ordering and expanding by SDK field names', async () => {
      const { tasks } = getServices();

      const result = await tasks.getAllForCaseApp({
        filter: "status ne 'Completed' and isDeleted eq false",
        orderby: 'priority desc,createdTime desc,id desc',
        expand: 'taskLinks',
        pageSize: 5,
      });

      expect(Array.isArray(result.items)).toBe(true);
      result.items.forEach((task) => {
        expect(task.status).not.toBe(TaskStatus.Completed);
        expect(task.createdTime).toBeDefined();
        expect(task).not.toHaveProperty('CreationTime');
        expect(task).not.toHaveProperty('TaskLinks');
      });
    });

    it('should return no tasks for a case instance that has none', async () => {
      const { items } = await getServices().tasks.getAllForCaseApp({
        filter: `taskLinks/any(l: l/instanceId eq ${randomUUID()})`,
        expand: 'taskLinks',
        pageSize: 5,
      });

      expect(items).toEqual([]);
    });
  });

  describe('assignForCaseApp', () => {
    // The case role is checked before the task is looked up, so an unknown id is refused, not reported missing.
    // Assigning a real case task needs a case with a human task that the test user holds a role on.
    it('should refuse a task the caller holds no case role on', async () => {
      const { tasks } = getServices();

      await expect(
        tasks.assignForCaseApp({ taskId: MISSING_TASK_ID, userNameOrEmail: 'nobody@example.com' }),
      ).rejects.toSatisfy(isAuthorizationError);
    });
  });
});
