import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { CaseInstanceMessageName, CasePriority, CaseInstanceSortBy, CaseInstanceSortOrder, InstanceStatus, SlaSummaryStatus } from '@/models/maestro';
import type { CaseInstanceGetResponse, SlaSummaryResponse } from '@/models/maestro';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { generateRandomString } from '@tests/integration/utils/helpers';
import {
  ONE_TRANSITION_TIMEOUT_MS,
  TWO_TRANSITIONS_TIMEOUT_MS,
  cancelIfActive,
  expectRows,
  fixtureFolderKey,
  findRoleCase,
  fixtureProcessKey,
  insightsWindow,
  pollUntil,
  runOperation,
  startInstance,
  waitForStatus,
} from './maestro-fixtures';

const modes: InitMode[] = ['v0', 'v1'];

/** Subprocess scope that every case model has. */
const TASKS_EVENT_SUBPROCESS_ID = 'tasksEventSubProcess';
/** The SLA aggregations have taken over 20 s in CI. */
const SLA_TIMEOUT_MS = 120_000;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describeIntegration('Maestro Case Instances - Integration Tests', 'both', modes, (_mode, authMode) => {
  // Every test works on timer cases this suite started: they run for about 45 s and then complete
  // without a person, and a concurrent run cannot change them.
  const startedIds: string[] = [];
  const startTimerCase = async (): Promise<string> => {
    const instanceId = await startInstance(fixtureProcessKey('maestroCompletedCaseProcessKey'));
    startedIds.push(instanceId);
    return instanceId;
  };

  // Started first, so it completes while the earlier tests run
  let completingId!: string;

  beforeAll(async () => {
    completingId = await startTimerCase();
  });

  afterAll(async () => {
    await Promise.all(startedIds.map((id) => cancelIfActive(id)));
  });

  describe('getAll', () => {
    it('should filter by processKey and return SDK field names', async () => {
      const processKey = fixtureProcessKey('maestroCompletedCaseProcessKey');

      const { items } = await getServices().caseInstances.getAll({ processKey, pageSize: 3 });

      expect(expectRows(items).length).toBeLessThanOrEqual(3);
      for (const instance of items) {
        expect(instance.processKey).toBe(processKey);
        expect(instance.latestRunStatus).toBeTruthy();
        expect(instance).toHaveProperty('startedTime');
        expect(instance).not.toHaveProperty('startedTimeUtc');
        expect(instance).not.toHaveProperty('externalId');
      }
    });

    it('should filter by status and started time, and sort', async () => {
      const { startTime, endTime } = insightsWindow();

      const { items } = await getServices().caseInstances.getAll({
        processKey: fixtureProcessKey('maestroCompletedCaseProcessKey'),
        statuses: [InstanceStatus.CANCELLED, InstanceStatus.COMPLETED],
        startedTimeStart: startTime,
        startedTimeEnd: endTime,
        sortBy: CaseInstanceSortBy.StartedTime,
        order: CaseInstanceSortOrder.Asc,
        pageSize: 5,
      });

      const startedTimes = expectRows(items).map((item) => new Date(item.startedTime).getTime());
      expect(startedTimes).toEqual([...startedTimes].sort((a, b) => a - b));
      expect(startedTimes[0]).toBeGreaterThanOrEqual(startTime.getTime());
      for (const { latestRunStatus } of items) {
        expect([InstanceStatus.CANCELLED, InstanceStatus.COMPLETED]).toContain(latestRunStatus);
      }
    });

    it('should page with a cursor', async () => {
      const { caseInstances } = getServices();
      const processKey = fixtureProcessKey('maestroCompletedCaseProcessKey');

      const first = await caseInstances.getAll({ processKey, pageSize: 2 });
      if (!first.hasNextPage) throw new Error('Paging needs at least three instances of the fixture process');
      expect(first.items).toHaveLength(2);

      const second = await caseInstances.getAll({ processKey, pageSize: 2, cursor: first.nextCursor });
      const firstIds = first.items.map((item) => item.instanceId);
      for (const instance of expectRows(second.items)) {
        expect(firstIds).not.toContain(instance.instanceId);
      }
    });
  });

  describe('running instance', () => {
    it('pause and resume should stop it and set it going again', async () => {
      const { caseInstances } = getServices();
      const instanceId = await startTimerCase();
      await waitForStatus(instanceId, InstanceStatus.RUNNING);

      const paused = await runOperation(() => caseInstances.pause(instanceId, fixtureFolderKey()));
      expect(paused.success).toBe(true);
      await waitForStatus(instanceId, InstanceStatus.PAUSED);

      const resumed = await runOperation(() => caseInstances.resume(instanceId, fixtureFolderKey()));
      expect(resumed.success).toBe(true);
      // Its timer can run out while it is paused, and then it completes as soon as it resumes
      await waitForStatus(instanceId, [InstanceStatus.RUNNING, InstanceStatus.COMPLETED]);
    }, TWO_TRANSITIONS_TIMEOUT_MS);

    it('updatePriority should change the priority, sendMessage should be accepted, and close should end the case', async () => {
      const { caseInstances } = getServices();
      const instanceId = await startTimerCase();
      await waitForStatus(instanceId, InstanceStatus.RUNNING);

      const updated = await runOperation(() => caseInstances.updatePriority(instanceId, fixtureFolderKey(), CasePriority.High, {
        reason: 'Integration test priority',
      }));
      expect(updated).toMatchObject({ instanceId, priority: CasePriority.High, changed: true });
      expect((await caseInstances.getById(instanceId, fixtureFolderKey())).priority).toBe(CasePriority.High);

      // A task name the case does not define reaches the engine without starting any work
      await expect(
        caseInstances.sendMessage(instanceId, fixtureFolderKey(), CaseInstanceMessageName.UserAdhocTrigger, {
          itemData: { taskNames: [`sdk-integration-${generateRandomString(8)}`] },
        }),
      ).resolves.toBeUndefined();

      const closed = await runOperation(() => caseInstances.close(instanceId, fixtureFolderKey(), { comment: 'Integration test close' }));
      expect(closed.success).toBe(true);
      expect(closed.data.instanceId).toBe(instanceId);
      await waitForStatus(instanceId, InstanceStatus.CANCELLED);
    }, TWO_TRANSITIONS_TIMEOUT_MS);
  });

  describe('completed instance', () => {
    let instance!: CaseInstanceGetResponse;

    beforeAll(async () => {
      await waitForStatus(completingId, InstanceStatus.COMPLETED);
      instance = await getServices().caseInstances.getById(completingId, fixtureFolderKey());
    }, ONE_TRANSITION_TIMEOUT_MS);

    it('getById should return the instance with SDK field names and bound methods', () => {
      expect(instance).toMatchObject({
        instanceId: completingId,
        processKey: fixtureProcessKey('maestroCompletedCaseProcessKey'),
        folderKey: fixtureFolderKey(),
        latestRunStatus: InstanceStatus.COMPLETED,
        startedTime: expect.any(String),
        completedTime: expect.any(String),
        close: expect.any(Function),
        reopen: expect.any(Function),
      });
      expect(instance).not.toHaveProperty('completedTimeUtc');
      expect(instance).not.toHaveProperty('externalId');
    });

    it('getExecutionHistory should return the executed elements with SDK time names', async () => {
      const history = await instance.getExecutionHistory();

      expect(history.instanceId).toBe(completingId);
      expect(history).not.toHaveProperty('startedTimeUtc');
      for (const execution of expectRows(history.elementExecutions)) {
        expect(execution.elementId).toBeTruthy();
        expect(execution).toHaveProperty('startedTime');
        expect(execution).not.toHaveProperty('startedTimeUtc');
      }
    });

    it('getStages should return the stages with their tasks and status', async () => {
      const stages = await instance.getStages();

      for (const stage of expectRows(stages)) {
        expect(stage).toMatchObject({ id: expect.any(String), name: expect.any(String), status: expect.any(String) });
        expect(Array.isArray(stage.tasks)).toBe(true);
      }
      expect(stages.map((stage) => stage.status)).toContain('Completed');
    });

    it('getVariables should return the variables reshaped into globalVariables', async () => {
      const result = await instance.getVariables();

      expect(result.instanceId).toBe(completingId);
      expect(Array.isArray(result.elements)).toBe(true);
      for (const variable of expectRows(result.globalVariables)) {
        expect(variable).toMatchObject({
          id: expect.any(String),
          name: expect.any(String),
          type: expect.any(String),
          elementId: expect.any(String),
        });
      }
      for (const wireName of ['globals', 'workflowId', 'globalDefinitions']) {
        expect(result).not.toHaveProperty(wireName);
      }
    });

    it('getVariables should scope to a parent element', async () => {
      const result = await instance.getVariables({ parentElementId: TASKS_EVENT_SUBPROCESS_ID });

      expect(result.parentElementId).toBe(TASKS_EVENT_SUBPROCESS_ID);
      expect(Array.isArray(result.elements)).toBe(true);
    });

    it('getActionTasks should accept the case filter', async () => {
      const { items } = await instance.getActionTasks({ pageSize: 5 });

      // A timer case creates no human task
      expect(items).toEqual([]);
    });

    // Last: it sets the instance running again
    it('reopen should run it again from a stage', async () => {
      const stages = await instance.getStages();
      const stage = stages.find(({ tasks }) => tasks.flat().length > 0);
      if (!stage) throw new Error('The timer case has no stage with tasks to reopen from');

      const result = await instance.reopen({ stageId: stage.id, comment: 'Integration test reopen' });

      expect(result.success).toBe(true);
      expect(result.data.instanceId).toBe(completingId);
      await waitForStatus(completingId, InstanceStatus.RUNNING);
    }, ONE_TRANSITION_TIMEOUT_MS);
  });

  it('getStages should return the SLA rules with SDK field names', async () => {
    // The human-task case is the one with SLAs. Its plan is readable whatever state it is in.
    const instanceId = await startInstance(fixtureProcessKey('maestroCaseProcessKey'));
    startedIds.push(instanceId);

    const rules = await pollUntil(
      'The SLA rules of the case being readable',
      async () => {
        const stages = await getServices().caseInstances.getStages(instanceId, fixtureFolderKey());
        return stages.flatMap((stage) => stage.slaRules ?? []);
      },
      (found) => found.length > 0,
    );

    for (const rule of rules) {
      expect(rule.expression).toEqual(expect.any(String));
      expect(rule).not.toHaveProperty('count');
      expect(rule).not.toHaveProperty('unit');
    }
  }, ONE_TRANSITION_TIMEOUT_MS);

  // insightsrtm_ rejects a PAT. The SLA routes return only the cases the caller holds Cases.View on,
  // which is the role case. An instance reaches Insights minutes after it runs, so these read
  // whichever of its instances has a summary instead of one this suite started.
  describe.skipIf(authMode !== 'user')('SLA summaries', () => {
    let summary!: SlaSummaryResponse;

    beforeAll(async () => {
      const { startTime, endTime } = insightsWindow();
      const { folderKey } = await findRoleCase();
      const { items } = await getServices().caseInstances.getSlaSummary({
        startTimeUtc: startTime,
        endTimeUtc: endTime,
        pageSize: 100,
      });
      const found = items.find((item) => item.folderKey === folderKey);
      if (!found) throw new Error('The role case has no SLA summary in the last week');
      summary = found;
    }, SLA_TIMEOUT_MS);

    it('getSlaSummary should return the summary of one case', async () => {
      const { items } = await getServices().caseInstances.getSlaSummary({
        caseInstanceId: summary.caseInstanceId,
        pageSize: 5,
      });

      for (const item of expectRows(items)) {
        expect(item.caseInstanceId).toBe(summary.caseInstanceId);
        expect(item.folderKey).toBe(summary.folderKey);
        expect(Object.values(SlaSummaryStatus)).toContain(item.slaStatus);
        expect(item.lastModifiedTime).toMatch(ISO_TIMESTAMP);
      }
    }, SLA_TIMEOUT_MS);

    it('getStagesSlaSummary should return the stages of one case', async () => {
      const rows = await getServices().caseInstances.getStagesSlaSummary({ caseInstanceId: summary.caseInstanceId });

      expect(rows.map((row) => row.caseInstanceId)).toEqual([summary.caseInstanceId]);
      for (const stage of expectRows(rows[0].stages)) {
        expect(stage.elementId).toBeTruthy();
        expect(stage.name).toBeTruthy();
        expect(Object.values(SlaSummaryStatus)).toContain(stage.slaStatus);
      }
    }, SLA_TIMEOUT_MS);
  });
});
