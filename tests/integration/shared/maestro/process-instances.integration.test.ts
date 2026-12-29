import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { isNotFoundError } from '@/core/errors';
import { InstanceStatus } from '@/models/maestro';
import type { ProcessInstanceGetResponse } from '@/models/maestro';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import {
  ENDED_STATUSES,
  ONE_TRANSITION_TIMEOUT_MS,
  TWO_TRANSITIONS_TIMEOUT_MS,
  cancelIfActive,
  expectRows,
  fixtureFolderKey,
  fixtureProcessKey,
  pollUntil,
  runOperation,
  startInstance,
  waitForStatus,
} from './maestro-fixtures';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Maestro Process Instances - Integration Tests', 'both', modes, (_mode, authMode) => {
  // Every test works on instances this suite started, so a concurrent run cannot change them.
  const startedIds: string[] = [];
  const start = async (processKey: string): Promise<string> => {
    const instanceId = await startInstance(processKey);
    startedIds.push(instanceId);
    return instanceId;
  };

  afterAll(async () => {
    await Promise.all(startedIds.map((id) => cancelIfActive(id)));
  });

  describe('getAll', () => {
    it('should filter by processKey and return SDK field names', async () => {
      const processKey = fixtureProcessKey('maestroTestProcessKey');

      const { items } = await getServices().processInstances.getAll({ processKey, pageSize: 5 });

      expect(expectRows(items).length).toBeLessThanOrEqual(5);
      for (const instance of items) {
        expect(instance.processKey).toBe(processKey);
        expect(instance.instanceId).toBeTruthy();
        expect(instance.latestRunStatus).toBeTruthy();
        expect(instance).toHaveProperty('startedTime');
        expect(instance).not.toHaveProperty('startedTimeUtc');
      }
    });

    it('should page with a cursor', async () => {
      const { processInstances } = getServices();
      const processKey = fixtureProcessKey('maestroTestProcessKey');

      const first = await processInstances.getAll({ processKey, pageSize: 2 });
      if (!first.hasNextPage) throw new Error('Paging needs at least three instances of the fixture process');
      expect(first.items).toHaveLength(2);

      const second = await processInstances.getAll({ processKey, pageSize: 2, cursor: first.nextCursor });
      const firstIds = first.items.map((item) => item.instanceId);
      for (const instance of expectRows(second.items)) {
        expect(firstIds).not.toContain(instance.instanceId);
      }
    });
  });

  // The fixture process always faults a few seconds into its run. That gives an instance that
  // stopped changing, with incidents and history to read, and one that retry accepts.
  describe('faulted instance', () => {
    let instance!: ProcessInstanceGetResponse;

    beforeAll(async () => {
      const instanceId = await start(fixtureProcessKey('maestroTestProcessKey'));
      await waitForStatus(instanceId, InstanceStatus.FAULTED);
      instance = await getServices().processInstances.getById(instanceId, fixtureFolderKey());
    }, ONE_TRANSITION_TIMEOUT_MS);

    it('getById should return the instance with SDK field names and bound methods', () => {
      expect(instance).toMatchObject({
        processKey: fixtureProcessKey('maestroTestProcessKey'),
        folderKey: fixtureFolderKey(),
        latestRunStatus: InstanceStatus.FAULTED,
        startedTime: expect.any(String),
        cancel: expect.any(Function),
        retry: expect.any(Function),
      });
      expect(instance).not.toHaveProperty('startedTimeUtc');
    });

    it('getVariables should return the variables reshaped into globalVariables', async () => {
      const result = await instance.getVariables();

      expect(result.instanceId).toBe(instance.instanceId);
      expect(Array.isArray(result.elements)).toBe(true);
      expect(Array.isArray(result.globalVariables)).toBe(true);
      expect(result).not.toHaveProperty('globals');
    });

    it('getBpmn should return the BPMN XML', async () => {
      const bpmn = await instance.getBpmn();

      expect(bpmn).toContain('<bpmn:');
    });

    it('getIncidents should return the incident that faulted it', async () => {
      const incidents = await pollUntil(
        'The incident of the faulted instance being recorded',
        () => instance.getIncidents(),
        (rows) => rows.length > 0,
      );

      for (const incident of incidents) {
        expect(incident.instanceId).toBe(instance.instanceId);
        expect(incident.errorCode).toBeTruthy();
        expect(incident.errorTime).toBeTruthy();
        expect(incident).not.toHaveProperty('errorTimeUtc');
      }
    }, ONE_TRANSITION_TIMEOUT_MS);

    // A PAT gets 503 TracePiiMaskingUnavailable from the trace store when there are spans to return
    it.skipIf(authMode !== 'user')('getExecutionHistory should return the executed elements in camelCase', async () => {
      const history = await pollUntil(
        'The trace of the faulted instance being recorded',
        () => instance.getExecutionHistory(),
        (rows) => rows.length > 0,
      );

      for (const entry of history) {
        expect(entry).toMatchObject({
          id: expect.any(String),
          traceId: expect.any(String),
          name: expect.any(String),
          startedTime: expect.any(String),
        });
        for (const wireName of ['Id', 'TraceId', 'ParentId', 'Name', 'StartTime', 'EndTime']) {
          expect(entry).not.toHaveProperty(wireName);
        }
      }
    }, ONE_TRANSITION_TIMEOUT_MS);

    // Last: it sets the instance running again
    it('retry should run it again', async () => {
      const result = await instance.retry({ comment: 'Integration test retry' });

      expect(result.success).toBe(true);
      expect(result.data.instanceId).toBe(instance.instanceId);
    });
  });

  // These run on the timer case: a case is a process instance to these routes, and it stays
  // Running for about 45 s, while the faulting process may never be seen Running at all.
  describe('running instance', () => {
    it('pause and resume should stop it and set it going again', async () => {
      const { processInstances } = getServices();
      const instanceId = await start(fixtureProcessKey('maestroCompletedCaseProcessKey'));
      await waitForStatus(instanceId, InstanceStatus.RUNNING);

      const paused = await runOperation(() => processInstances.pause(instanceId, fixtureFolderKey()));
      expect(paused.success).toBe(true);
      await waitForStatus(instanceId, InstanceStatus.PAUSED);

      const resumed = await runOperation(() => processInstances.resume(instanceId, fixtureFolderKey()));
      expect(resumed.success).toBe(true);
      // Its timer can run out while it is paused, and then it completes as soon as it resumes
      await waitForStatus(instanceId, [InstanceStatus.RUNNING, InstanceStatus.COMPLETED]);
    }, TWO_TRANSITIONS_TIMEOUT_MS);

    it('cancel should end it', async () => {
      const { processInstances } = getServices();
      const instanceId = await start(fixtureProcessKey('maestroCompletedCaseProcessKey'));
      await waitForStatus(instanceId, InstanceStatus.RUNNING);

      const result = await runOperation(() => processInstances.cancel(instanceId, fixtureFolderKey(), { comment: 'Integration test cancel' }));

      expect(result.success).toBe(true);
      expect(result.data.instanceId).toBe(instanceId);
      await waitForStatus(instanceId, InstanceStatus.CANCELLED);
    }, TWO_TRANSITIONS_TIMEOUT_MS);
  });
});

// The route answers only the signed-in user who started the instance, so a PAT is rejected.
describeIntegration('Maestro Process Instances - getResponse - Integration Tests', 'user', modes, () => {
  describe('getResponse', () => {
    it('should return the status and a null response for an instance the caller started', async () => {
      // Needs no cleanup: this process faults by itself
      const instanceId = await startInstance(fixtureProcessKey('maestroTestProcessKey'));

      const result = await pollUntil(
        'The started instance ending',
        () => getServices().processInstances.getResponse(instanceId),
        ({ instanceStatus }) => ENDED_STATUSES.includes(instanceStatus),
      );

      expect(result.instanceStatus).toBe(InstanceStatus.FAULTED);
      // The test process designates no response element
      expect(result.response).toBeNull();
    }, ONE_TRANSITION_TIMEOUT_MS);

    it('should fail with a not found error for an unknown instance', async () => {
      await expect(getServices().processInstances.getResponse(crypto.randomUUID())).rejects.toSatisfy(isNotFoundError);
    });
  });
});
