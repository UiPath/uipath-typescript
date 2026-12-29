import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { isNotFoundError } from '@/core/errors';
import { CaseInstanceElementType, CaseInstanceMessageName, CaseInstances, InstanceStatus } from '@/services/maestro/cases';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { generateRandomString } from '@tests/integration/utils/helpers';
import {
  ONE_TRANSITION_TIMEOUT_MS,
  TWO_TRANSITIONS_TIMEOUT_MS,
  cancelIfActive,
  expectRows,
  fixtureFolderKey,
  fixtureProcessKey,
  startInstance,
  waitForStatus,
} from './maestro-fixtures';

const modes: InitMode[] = ['v1'];

/** A task or stage name the case plan does not define. */
const unknownName = () => `sdk-it-${generateRandomString(8)}`;

// 'user': the Case App routes authorize through the caller's Case persona grants, and the grant lookup
// fails closed with 403 for a PAT.
// skip: the timer case defines no roles, so the CI user cannot hold one and every route answers 403.
// Re-enable once the case has a role with every permission and the CI user holds it.
describeIntegration('Maestro Case Instances (Case App routes) - Integration Tests', 'user', modes, () => {
  let caseApp!: CaseInstances;
  // Completes without a person about 45 s after its start
  let completedId!: string;
  const startedIds: string[] = [];

  const startTimerCase = async (): Promise<string> => {
    const instanceId = await startInstance(fixtureProcessKey('maestroCompletedCaseProcessKey'));
    startedIds.push(instanceId);
    return instanceId;
  };

  beforeAll(async () => {
    caseApp = new CaseInstances(getServices().sdk, { useCaseAppRoutes: true });
    completedId = await startTimerCase();
    await waitForStatus(completedId, InstanceStatus.COMPLETED);
  }, ONE_TRANSITION_TIMEOUT_MS);

  // Cleanup and status polling use the folder-permission routes, so a missing grant leaves nothing running.
  afterAll(async () => {
    await Promise.all(startedIds.map(cancelIfActive));
  });

  describe('completed instance', () => {
    it('getAll should list it with SDK field names', async () => {
      const { items } = await caseApp.getAll({
        folderKey: fixtureFolderKey(),
        processKey: fixtureProcessKey('maestroCompletedCaseProcessKey'),
        statuses: [InstanceStatus.COMPLETED],
        pageSize: 20,
      });

      const instance = items.find((item) => item.instanceId === completedId);
      expect(instance).toMatchObject({ folderKey: fixtureFolderKey(), startedTime: expect.any(String) });
      expect(instance).not.toHaveProperty('startedTimeUtc');
      expect(instance).not.toHaveProperty('externalId');
      expect(new Set(items.map((item) => item.latestRunStatus))).toEqual(new Set([InstanceStatus.COMPLETED]));
    });

    it('getStagesForCaseApp should return its stages', async () => {
      const result = await caseApp.getStagesForCaseApp(completedId, fixtureFolderKey());

      expect(result.caseInstanceId).toBe(completedId);
      expectRows(result.stages);
    });

    it('getSlaSummaryForCaseApp should return its SLA summary', async () => {
      const result = await caseApp.getSlaSummaryForCaseApp(completedId, fixtureFolderKey());

      expect(result.caseInstanceId).toBe(completedId);
      expect(result.instanceStatus).toBe(InstanceStatus.COMPLETED);
      expect(result).not.toHaveProperty('externalId');
    });

    it('getCaseJsonForCaseApp should return its plan', async () => {
      const result = await caseApp.getCaseJsonForCaseApp(completedId, fixtureFolderKey());

      expect(result).toHaveProperty('root');
      expect(result).toHaveProperty('nodes');
    });

    it('getExecutionHistory should return the timeline with SDK time names', async () => {
      const result = await caseApp.getExecutionHistory(completedId, fixtureFolderKey());

      expect(result.instanceId).toBe(completedId);
      expect(result.startedTime).toBeTruthy();
      expect(result).not.toHaveProperty('startedTimeUtc');
      for (const execution of expectRows(result.elementExecutions)) {
        expect(execution).not.toHaveProperty('startedTimeUtc');
      }
    });

    it('getExecutionHistory should filter by element type', async () => {
      const result = await caseApp.getExecutionHistory(completedId, fixtureFolderKey(), {
        elementTypes: [CaseInstanceElementType.Hitl],
      });

      // A timer case has no human task
      expect(result.elementExecutions).toEqual([]);
    });

    it('getIncidentsForCaseApp should return no incidents for a clean run', async () => {
      await expect(caseApp.getIncidentsForCaseApp(completedId, fixtureFolderKey())).resolves.toEqual([]);
    });

    it('getAdhocTasksForCaseApp should return the triggerable tasks by stage', async () => {
      const result = await caseApp.getAdhocTasksForCaseApp(completedId, fixtureFolderKey());

      expect(result.every((stage) => Array.isArray(stage.tasks))).toBe(true);
    });

    it('getStages should build the stages from the Case App routes', async () => {
      const stages = await caseApp.getStages(completedId, fixtureFolderKey());

      for (const stage of expectRows(stages)) {
        expect(stage.id).toBeTruthy();
      }
    });

    // Last: it sets the instance running again
    it('reopen should run it again from a stage', async () => {
      const stages = await caseApp.getStages(completedId, fixtureFolderKey());
      const stage = stages.find(({ tasks }) => tasks.flat().length > 0);
      if (!stage) throw new Error('The timer case has no stage with tasks to reopen from');

      const result = await caseApp.reopen(completedId, fixtureFolderKey(), {
        stageId: stage.id,
        comment: 'Integration test reopen',
      });

      expect(result.data.instanceId).toBe(completedId);
      await waitForStatus(completedId, InstanceStatus.RUNNING);
    }, ONE_TRANSITION_TIMEOUT_MS);
  });

  describe('running instance', () => {
    it('should accept a message, reject unknown names, and close', async () => {
      const instanceId = await startTimerCase();
      const folderKey = fixtureFolderKey();
      await waitForStatus(instanceId, InstanceStatus.RUNNING);

      // Unknown names go through routing, authorization and body parsing without starting work on the case
      await expect(
        caseApp.sendMessage(instanceId, folderKey, CaseInstanceMessageName.UserAdhocTrigger, {
          itemData: { taskNames: [unknownName()] },
        }),
      ).resolves.toBeUndefined();
      await expect(caseApp.triggerAdhocTaskForCaseApp(instanceId, folderKey, unknownName())).rejects.toSatisfy(isNotFoundError);
      await expect(caseApp.selectStageForCaseApp(instanceId, folderKey, unknownName())).rejects.toSatisfy(isNotFoundError);

      const closed = await caseApp.close(instanceId, folderKey, { comment: 'Integration test close' });
      expect(closed.data.instanceId).toBe(instanceId);
      expect(closed.data.isCompleted).toEqual(expect.any(Boolean));
      await waitForStatus(instanceId, InstanceStatus.CANCELLED);
    }, TWO_TRANSITIONS_TIMEOUT_MS);
  });
}, { skip: true });
