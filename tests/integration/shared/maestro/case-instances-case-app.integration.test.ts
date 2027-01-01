import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { CASE_APP_UNKNOWN_VARIABLE_TYPE } from '@/models/maestro/case-app.constants';
import { isNotFoundError } from '@/core/errors';
import { CaseAppSlaStatus, CaseAppStageState, CaseAppState, CaseAppTaskState, CaseInstanceElementType, CaseInstanceMessageName, CaseInstanceSortBy, CaseInstanceSortOrder, CaseInstances, CasePriority, CaseInstanceReopenEventType, InstanceStatus } from '@/services/maestro/cases';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { generateRandomString } from '@tests/integration/utils/helpers';
import {
  ONE_TRANSITION_TIMEOUT_MS,
  ROLE_CASE_STAGE_NAME,
  TWO_TRANSITIONS_TIMEOUT_MS,
  cancelIfActive,
  deliverMessage,
  expectRows,
  findRoleCase,
  runOperation,
  startInstance,
  waitForRerun,
  waitForStatus,
  withRunning,
} from './maestro-fixtures';
import type { RoleCase } from './maestro-fixtures';

const modes: InitMode[] = ['v1'];

/** A task or stage name the case plan does not define. */
const unknownName = () => `sdk-it-${generateRandomString(8)}`;

// 'user': the Case App routes authorize through the caller's Case persona grants, and the grant lookup
// fails closed with 403 for a PAT.
describeIntegration('Maestro Case Instances (Case App routes) - Integration Tests', 'user', modes, () => {
  let caseApp!: CaseInstances;
  let roleCase!: RoleCase;
  // Completes without a person about 45 s after its start
  let completedId!: string;
  const startedIds: string[] = [];

  const startTimerCase = async (): Promise<string> => {
    const instanceId = await startInstance(roleCase.processKey, roleCase.folderId);
    startedIds.push(instanceId);
    return instanceId;
  };

  beforeAll(async () => {
    caseApp = new CaseInstances(getServices().sdk, { useCaseAppRoutes: true });
    roleCase = await findRoleCase();
    completedId = await startTimerCase();
    await waitForStatus(completedId, InstanceStatus.COMPLETED, roleCase.folderKey);
  }, ONE_TRANSITION_TIMEOUT_MS);

  // Cleanup and status polling use the folder-permission routes, so a missing grant leaves nothing running.
  afterAll(async () => {
    await Promise.all(startedIds.map((id) => cancelIfActive(id, roleCase.folderKey)));
  });

  describe('completed instance', () => {
    it('getAll should list it with SDK field names', async () => {
      const { items } = await caseApp.getAll({
        folderKey: roleCase.folderKey,
        processKey: roleCase.processKey,
        statuses: [InstanceStatus.COMPLETED],
        sortBy: CaseInstanceSortBy.StartedTime,
        order: CaseInstanceSortOrder.Desc,
        pageSize: 20,
      });

      const instance = items.find((item) => item.instanceId === completedId);
      expect(instance).toMatchObject({ folderKey: roleCase.folderKey, startedTime: expect.any(String) });
      expect(instance).not.toHaveProperty('startedTimeUtc');
      expect(instance).not.toHaveProperty('externalId');
      expect(new Set(items.map((item) => item.latestRunStatus))).toEqual(new Set([InstanceStatus.COMPLETED]));
    });

    it('getById should return it with SDK field names', async () => {
      const instance = await caseApp.getById(completedId, roleCase.folderKey);

      expect(instance).toMatchObject({
        instanceId: completedId,
        latestRunStatus: InstanceStatus.COMPLETED,
        startedTime: expect.any(String),
      });
      expect(instance).not.toHaveProperty('startedTimeUtc');
      expect(instance).not.toHaveProperty('externalId');
    });

    it('getStatusForCaseApp should return the stage, task and milestone statuses', async () => {
      const { stages, tasks, milestones } = await caseApp.getStatusForCaseApp(completedId, roleCase.folderKey);

      expect(stages.map((stage) => stage.name)).toEqual([ROLE_CASE_STAGE_NAME]);
      for (const { status } of stages) expect(Object.values(CaseAppStageState)).toContain(status);
      for (const { status } of tasks) expect(Object.values(CaseAppTaskState)).toContain(status);
      for (const entry of [...stages, ...expectRows(tasks), ...milestones]) {
        expect(entry.name).toBeTruthy();
        expect(entry).not.toHaveProperty('lastUpdated');
      }
    });

    it('getVariablesForCaseApp should return the variables with a name and type', async () => {
      const result = await caseApp.getVariablesForCaseApp(completedId, roleCase.folderKey);

      expect(result.instanceId).toBe(completedId);
      for (const variable of expectRows(result.globalVariables)) {
        expect(variable).toMatchObject({ name: expect.any(String), type: expect.any(String) });
      }
      const types = result.globalVariables.map(({ type }) => type);
      expect(types.some((type) => type !== CASE_APP_UNKNOWN_VARIABLE_TYPE), `Types: ${types.join(', ')}`).toBe(true);
      for (const wireName of ['globals', 'globalDefinitions']) {
        expect(result).not.toHaveProperty(wireName);
      }
    });

    it('getStagesForCaseApp should return its stages', async () => {
      const result = await caseApp.getStagesForCaseApp(completedId, roleCase.folderKey);

      expect(result.caseInstanceId).toBe(completedId);
      for (const stage of expectRows(result.stages)) {
        expect(stage).toMatchObject({ elementId: expect.any(String), latestStatus: expect.any(String), startedTime: expect.any(String) });
        expect(Object.values(CaseAppSlaStatus)).toContain(stage.slaStatus);
        for (const wireName of ['startedTimeUtc', 'completedTimeUtc']) {
          expect(stage).not.toHaveProperty(wireName);
        }
      }
    });

    it('getSlaSummaryForCaseApp should return its SLA summary', async () => {
      const result = await caseApp.getSlaSummaryForCaseApp(completedId, roleCase.folderKey);

      expect(result.caseInstanceId).toBe(completedId);
      expect(result.instanceStatus).toBe(InstanceStatus.COMPLETED);
      expect(result.state).toBe(CaseAppState.Completed);
      expect(Object.values(CaseAppSlaStatus)).toContain(result.slaStatus);
      expect(result).not.toHaveProperty('externalId');
    });

    it('getCaseJsonForCaseApp should return its plan', async () => {
      const result = await caseApp.getCaseJsonForCaseApp(completedId, roleCase.folderKey);

      expect(result).toMatchObject({ id: expect.any(String), version: expect.any(String), nodes: expect.any(Array) });
    });

    it('getExecutionHistory should return the timeline with SDK time names', async () => {
      const result = await caseApp.getExecutionHistory(completedId, roleCase.folderKey);

      expect(result.instanceId).toBe(completedId);
      expect(result.startedTime).toBeTruthy();
      expect(result).not.toHaveProperty('startedTimeUtc');
      for (const execution of expectRows(result.elementExecutions)) {
        expect(execution).not.toHaveProperty('startedTimeUtc');
      }
    });

    it('getExecutionHistory should filter by element type', async () => {
      const result = await caseApp.getExecutionHistory(completedId, roleCase.folderKey, {
        elementTypes: [CaseInstanceElementType.Hitl],
      });

      // A timer case has no human task
      expect(result.elementExecutions).toEqual([]);
    });

    it('getIncidentsForCaseApp should return no incidents for a clean run', async () => {
      await expect(caseApp.getIncidentsForCaseApp(completedId, roleCase.folderKey)).resolves.toEqual([]);
    });

    it('getAdhocTasksForCaseApp should return the triggerable tasks by stage', async () => {
      const result = await caseApp.getAdhocTasksForCaseApp(completedId, roleCase.folderKey);

      expect(result.every((stage) => Array.isArray(stage.tasks))).toBe(true);
    });

    it('getStages should build the stages from the Case App routes', async () => {
      const stages = await caseApp.getStages(completedId, roleCase.folderKey);

      for (const stage of expectRows(stages)) {
        expect(stage.id).toBeTruthy();
      }
    });

    // Last: it sets the instance running again
    it('reopen should run it again from a stage', async () => {
      const completed = await getServices().caseInstances.getById(completedId, roleCase.folderKey);
      const stages = await caseApp.getStages(completedId, roleCase.folderKey);
      const stage = stages.find(({ tasks }) => tasks.flat().length > 0);
      if (!stage) throw new Error('The timer case has no stage with tasks to reopen from');

      const result = await runOperation(() => caseApp.reopen(completedId, roleCase.folderKey, {
        stageId: stage.id,
        comment: 'Integration test reopen',
      }));

      expect(result.data.instanceId).toBe(completedId);
      await waitForRerun(completed);
    }, ONE_TRANSITION_TIMEOUT_MS);
  });

  it('reopen should enter the stage an event names', async () => {
    const { folderKey } = roleCase;
    const instanceId = await startTimerCase();
    await waitForStatus(instanceId, InstanceStatus.COMPLETED, folderKey);
    const completed = await getServices().caseInstances.getById(instanceId, folderKey);

    const result = await runOperation(() => caseApp.reopen(instanceId, folderKey, {
      event: { type: CaseInstanceReopenEventType.StageEntered, parameters: { stageNames: [ROLE_CASE_STAGE_NAME] } },
      comment: 'Integration test reopen',
    }));

    expect(result.data.instanceId).toBe(instanceId);
    await waitForRerun(completed);
  }, TWO_TRANSITIONS_TIMEOUT_MS);

  describe('running instance', () => {
    it('should accept a message, reject unknown names, change priority, and close', async () => {
      const { folderKey } = roleCase;
      await withRunning(startTimerCase, async (instanceId) => {
        // Unknown names go through routing, authorization and body parsing without starting work on the case
        await deliverMessage(() =>
          caseApp.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserAdhocTrigger, {
            itemData: { taskNames: [unknownName()] },
          }),
        );
        await expect(caseApp.triggerAdhocTaskForCaseApp(instanceId, folderKey, unknownName())).rejects.toSatisfy(isNotFoundError);
        await expect(caseApp.selectStageForCaseApp(instanceId, folderKey, unknownName())).rejects.toSatisfy(isNotFoundError);

        const priorityReason = 'Integration test priority';
        const updated = await runOperation(() => caseApp.updatePriority(instanceId, folderKey, CasePriority.High, { reason: priorityReason }));
        expect(updated).toMatchObject({ instanceId, priority: CasePriority.High });
        expect(await caseApp.getById(instanceId, folderKey)).toMatchObject({ priority: CasePriority.High, priorityReason });

        const closed = await runOperation(() => caseApp.close(instanceId, folderKey, { comment: 'Integration test close' }));
        expect(closed.data.instanceId).toBe(instanceId);
        expect(closed.data.isCompleted).toEqual(expect.any(Boolean));
        await waitForStatus(instanceId, InstanceStatus.CANCELLED, folderKey);
      }, folderKey);
    }, TWO_TRANSITIONS_TIMEOUT_MS);
  });
});
