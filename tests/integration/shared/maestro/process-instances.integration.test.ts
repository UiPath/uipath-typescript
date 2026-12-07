import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import {
  getServices,
  getTestConfig,
  describeIntegration,
  InitMode,
} from '../../config/unified-setup';
import { InstanceStatus } from '../../../../src/models/maestro';
import { isNotFoundError } from '@/core/errors';
import { wait } from '@tests/integration/utils/helpers';
import { registerResource } from '@tests/integration/utils/cleanup';
import type {
  ProcessInstanceExecutionHistoryResponse,
  ProcessInstanceGetResponseResponse,
} from '@/models/maestro/process-instances.types';

const modes: InitMode[] = ['v0', 'v1'];

// Terminal states in which an instance has stopped mutating and its history is complete.
const SETTLED_STATUSES: ReadonlySet<string> = new Set([
  InstanceStatus.COMPLETED,
  InstanceStatus.FAULTED,
  InstanceStatus.CANCELLED,
]);

describeIntegration('Maestro Process Instances - Integration Tests', 'both', modes, () => {
  let testInstanceId: string | null = null;
  let testFolderKey: string | null = null;

  // Faulting-process instance started at suite start for the retry test. It faults in the
  // background (~15s idle, minutes under full-suite load) while earlier tests run.
  let seededFaultedJobKey: string | null = null;

  beforeAll(async () => {
    const { processes, processInstances } = getServices();
    const config = getTestConfig();

    if (!config.maestroTestProcessKey || !config.folderId) {
      return;
    }

    // Reuse an existing Faulted instance when one exists — the retry test consumes its
    // fixture, so a Faulted leftover can only come from an interrupted run, and
    // scavenging it keeps the tenant clean (instances cannot be deleted via API).
    // Only when none exists is a fresh instance seeded.
    const existing = await processInstances.getAll({
      processKey: config.maestroTestProcessKey,
      pageSize: 20,
    });
    // The folder must match the configured one — the retry test reads the instance with
    // config.folderKey, so an orphan from another folder would 404 there
    const orphan = existing.items.find(
      (inst) =>
        inst.latestRunStatus === InstanceStatus.FAULTED && inst.folderKey === config.folderKey
    );
    if (orphan) {
      seededFaultedJobKey = orphan.instanceId;
      return;
    }

    const [job] = await processes.start(
      { processKey: config.maestroTestProcessKey },
      { folderId: Number(config.folderId) }
    );
    seededFaultedJobKey = job.key;
  }, 60_000);

  describe('getAll', () => {
    it('should retrieve all process instances', async () => {
      const { processInstances } = getServices();

      try {
        const result = await processInstances.getAll();

        expect(result).toBeDefined();
        expect(result.items).toBeDefined();
        expect(Array.isArray(result.items)).toBe(true);

        // Never select the seeded retry fixture: pausing it stops its execution, so it
        // would never fault and the retry test would time out waiting
        const instance = result.items.find(
          (item) => item.instanceId && item.folderKey && item.instanceId !== seededFaultedJobKey
        );
        if (instance) {
          testInstanceId = instance.instanceId;
          testFolderKey = instance.folderKey;
        }
      } catch (error: any) {
        if (error.message?.includes('Forbidden') || error.statusCode === 403) {
          console.log(
            'Skipping test: PAT token does not have Maestro permissions. ' +
              'Grant Maestro (Read) scope when creating the token.'
          );
          return;
        }
        throw error;
      }
    });

    it('should retrieve instances with limit', async () => {
      const { processInstances } = getServices();

      try {
        const result = await processInstances.getAll({
          pageSize: 5,
        });

        expect(result).toBeDefined();
        expect(result.items).toBeDefined();
        expect(result.items.length).toBeLessThanOrEqual(5);
      } catch (error: any) {
        if (error.message?.includes('Forbidden') || error.statusCode === 403) {
          console.log(
            'Skipping test: PAT token does not have Maestro permissions. ' +
              'Grant Maestro (Read) scope when creating the token.'
          );
          return;
        }
        throw error;
      }
    });

    it('should handle pagination with cursor', async () => {
      const { processInstances } = getServices();

      try {
        const firstPage = await processInstances.getAll({
          pageSize: 2,
        });

        expect(firstPage).toBeDefined();
        expect(firstPage.items).toBeDefined();

        if (firstPage.hasNextPage && firstPage.nextCursor) {
          const secondPage = await processInstances.getAll({
            pageSize: 2,
            cursor: firstPage.nextCursor,
          });

          expect(secondPage).toBeDefined();
          expect(secondPage.items).toBeDefined();
        }
      } catch (error: any) {
        if (error.message?.includes('Forbidden') || error.statusCode === 403) {
          console.log(
            'Skipping test: PAT token does not have Maestro permissions. ' +
              'Grant Maestro (Read) scope when creating the token.'
          );
          return;
        }
        throw error;
      }
    });
  });

  describe('getById', () => {
    it('should retrieve a specific process instance by ID', async () => {
      if (!testInstanceId || !testFolderKey) {
        throw new Error('No process instance with a folder key available — cannot test getById');
      }

      const { processInstances } = getServices();

      const result = await processInstances.getById(testInstanceId, testFolderKey);

      expect(result).toBeDefined();
      expect(result.instanceId).toBe(testInstanceId);
    });
  });

  // Skipped: the only process the test tenant provides faults ~15s after it starts and
  // often never reaches Running, so pause, resume and cancel race that fault. Re-enable
  // once a test process that stays Running is available.
  describe.skip('Instance lifecycle operations', () => {
    it('should pause a process instance', async () => {
      if (!testInstanceId || !testFolderKey) {
        throw new Error('No process instance with a folder key available — cannot test pause');
      }

      const { processInstances } = getServices();

      try {
        const result = await processInstances.pause(testInstanceId, testFolderKey);

        expect(result).toBeDefined();
        expect(result.success).toBe(true);

        const instance = await processInstances.getById(testInstanceId, testFolderKey);
        expect(instance.latestRunStatus).toMatch(/paused|suspended/i);
      } catch (error: any) {
        console.log(
          'Pause test failed. Instance may not be in a pausable state:',
          error.message
        );
      }
    });

    it('should resume a paused process instance', async () => {
      if (!testInstanceId || !testFolderKey) {
        throw new Error('No process instance with a folder key available — cannot test resume');
      }

      const { processInstances } = getServices();

      try {
        const result = await processInstances.resume(testInstanceId, testFolderKey);

        expect(result).toBeDefined();
        expect(result.success).toBe(true);

        const instance = await processInstances.getById(testInstanceId, testFolderKey);
        expect(instance.latestRunStatus).toMatch(/running|active|resumed/i);
      } catch (error: any) {
        console.log(
          'Resume test failed. Instance may not be in a resumable state:',
          error.message
        );
      }
    });

    it('should cancel a process instance', async () => {
      const { processInstances } = getServices();

      const { processes } = getServices();
      const config = getTestConfig();

      if (!config.maestroTestProcessKey || !config.folderId || !config.folderKey) {
        throw new Error(
          'MAESTRO_TEST_PROCESS_KEY / folder config not set — cannot seed an instance for cancel'
        );
      }

      // Seed our own instance and cancel it during its Pending/Running window (the
      // faulting process runs ~15s before it faults). Operating only on our own
      // instance keeps the test safe under parallel runs.
      const [job] = await processes.start(
        { processKey: config.maestroTestProcessKey },
        { folderId: Number(config.folderId) }
      );

      // Wait for Running specifically — cancelling while still Pending is rejected.
      // If the instance faults before the poll catches the brief Running window, retry
      // it once: the retried run re-enters Running, which is cancellable. The status may
      // keep reading Faulted for a few polls after the retry (propagation lag), so a
      // repeat Faulted reading is not treated as a second fault — the attempt cap bounds
      // a genuinely stuck instance instead.
      let running = false;
      let faultRetried = false;
      // PIMS takes over a minute to bring a fresh instance to Running under load
      // (observed four times in the first days of October with 20 x 2 s polls)
      const runningDeadline = Date.now() + 120_000;
      while (Date.now() < runningDeadline) {
        let status: string | null = null;
        try {
          status = (await processInstances.getById(job.key, config.folderKey)).latestRunStatus;
        } catch {
          // not yet visible in PIMS
        }

        if (status === InstanceStatus.RUNNING) {
          running = true;
          break;
        }
        if (status === InstanceStatus.FAULTED && !faultRetried) {
          // Outside the visibility catch: a failing retry() must propagate, not be
          // silently swallowed and re-attempted every poll
          faultRetried = true;
          await processInstances.retry(job.key, config.folderKey);
        }

        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (!running) {
        throw new Error('Seeded instance did not reach Running within 120s — cannot test cancel');
      }

      const result = await processInstances.cancel(job.key, config.folderKey);

      expect(result).toBeDefined();
      expect(result.success).toBe(true);

      const instance = await processInstances.getById(job.key, config.folderKey);
      expect(instance.latestRunStatus).toMatch(/cancel|stopped|terminated/i);
      // the wait-for-Running poll alone may take 120s before the cancel call and verification
    }, 180_000);
  });

  // Self-seeding: starts a fresh instance of the deliberately-faulting process (faults in
  // ~15s), retries it, then cancels it so nothing keeps executing. Operating only on our
  // own instance makes the test safe when multiple runs execute in parallel.
  describe('retry', () => {
    it('should retry a faulted process instance', async () => {
      const { processes, processInstances } = getServices();
      const config = getTestConfig();

      if (!config.maestroTestProcessKey || !config.folderId || !config.folderKey) {
        throw new Error(
          'MAESTRO_TEST_PROCESS_KEY / folder config not set — cannot seed a faulted instance for retry'
        );
      }

      // Use the instance started in beforeAll — it has been faulting in the background
      // while the earlier tests ran. Fall back to seeding one here if the hook could not.
      let instanceId = seededFaultedJobKey;
      if (!instanceId) {
        const [job] = await processes.start(
          { processKey: config.maestroTestProcessKey },
          { folderId: Number(config.folderId) }
        );
        instanceId = job.key;
      }

      // Check immediately, then poll: faulting takes ~15s on an idle tenant but can take
      // minutes when the full integration suite loads the tenant (e.g. the CI PR gate)
      let faulted = false;
      for (let attempt = 0; attempt < 36; attempt++) {
        try {
          const instance = await processInstances.getById(instanceId, config.folderKey);
          if (instance.latestRunStatus === InstanceStatus.FAULTED) {
            faulted = true;
            break;
          }
        } catch {
          // not yet visible in PIMS
        }
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
      if (!faulted) {
        throw new Error('Seeded instance of the faulting process did not fault within 180s');
      }

      const result = await processInstances.retry(instanceId, config.folderKey, {
        comment: 'Integration test retry',
      });

      expect(result).toBeDefined();
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Cleanup: cancel the retried (re-running) instance so it does not keep executing.
      // The Retrying→Canceling transition can be briefly invalid, so allow a few attempts.
      let cancelled = false;
      for (let attempt = 0; attempt < 10 && !cancelled; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        try {
          await processInstances.cancel(instanceId, config.folderKey);
          cancelled = true;
        } catch {
          // transition not yet valid
        }
      }
      if (!cancelled) {
        console.log(`Could not cancel retried instance ${instanceId} — it will fault again on its own`);
      }
    }, 180_000);
  });

  describe('Instance details', () => {
    it('should retrieve process variables', async () => {
      if (!testInstanceId || !testFolderKey) {
        throw new Error('No process instance with a folder key available — cannot test getVariables');
      }

      const { processInstances } = getServices();

      const result = await processInstances.getVariables(testInstanceId, testFolderKey);

      expect(result).toBeDefined();
      expect(result.instanceId).toBe(testInstanceId);
      expect(Array.isArray(result.globalVariables)).toBe(true);
    });

    // TODO: unskip once the fixture is stable. Fails intermittently with no folder key or a 503 from PIMS.
    describe.skip('execution history', () => {
      let executionHistory!: ProcessInstanceExecutionHistoryResponse[];

      beforeAll(async () => {
        if (!testFolderKey) {
          throw new Error('No folder key available — cannot test getExecutionHistory');
        }

        const { processInstances } = getServices();

        // getAll lists newest first, and the newest instance is often one another suite
        // cancelled before it executed a single element, leaving an empty history. Read
        // from a settled instance that has actually run something instead.
        const { items } = await processInstances.getAll({ pageSize: 20 });
        const settled = items.filter(
          (inst) =>
            inst.folderKey === testFolderKey &&
            inst.instanceId !== seededFaultedJobKey &&
            SETTLED_STATUSES.has(inst.latestRunStatus)
        );
        for (const inst of settled.slice(0, 5)) {
          const history = await processInstances.getExecutionHistory(inst.instanceId, inst.folderKey);
          if (history.length > 0) {
            executionHistory = history;
            return;
          }
        }
        throw new Error(
          'No settled process instance with execution history found — cannot test getExecutionHistory'
        );
      }, 60_000);

      it('should retrieve execution history', () => {
        expect(executionHistory).toBeDefined();
        expect(Array.isArray(executionHistory)).toBe(true);

        if (executionHistory.length > 0) {
          const historyItem = executionHistory[0];
          expect(typeof historyItem.id).toBe('string');
          expect(typeof historyItem.traceId).toBe('string');
          expect(typeof historyItem.name).toBe('string');
          expect(typeof historyItem.startedTime).toBe('string');
          expect(historyItem.parentId === null || typeof historyItem.parentId === 'string').toBe(true);
          expect(historyItem.endTime === null || typeof historyItem.endTime === 'string').toBe(true);
        }
      });

      it('should transform execution history fields from PascalCase to camelCase', () => {
        if (executionHistory.length === 0) {
          throw new Error('No execution history available to validate transform');
        }

        const historyItem = executionHistory[0];

        // (a) transformed camelCase fields exist
        expect(historyItem.id).toBeDefined();
        expect(historyItem.traceId).toBeDefined();
        expect(historyItem.name).toBeDefined();
        expect(historyItem.startedTime).toBeDefined();

        // (b) original PascalCase API fields are absent
        expect((historyItem as any).Id).toBeUndefined();
        expect((historyItem as any).TraceId).toBeUndefined();
        expect((historyItem as any).ParentId).toBeUndefined();
        expect((historyItem as any).Name).toBeUndefined();
        expect((historyItem as any).StartTime).toBeUndefined();
        expect((historyItem as any).EndTime).toBeUndefined();
      });
    });
  });

  describe('Instance structure validation', () => {
    it('should have expected fields in instance objects', async () => {
      const { processInstances } = getServices();

      try {
        const result = await processInstances.getAll({
          pageSize: 1,
        });

        if (result.items.length === 0) {
          throw new Error('No process instances available — cannot validate instance structure');
        }

        const instance = result.items[0];

        expect(instance.instanceId).toBeDefined();
        expect(typeof instance.instanceId).toBe('string');

        if (instance.latestRunStatus) {
          expect(typeof instance.latestRunStatus).toBe('string');
        }
      } catch (error: any) {
        if (error.message?.includes('Forbidden') || error.statusCode === 403) {
          console.log(
            'Skipping test: PAT token does not have Maestro permissions. ' +
              'Grant Maestro (Read) scope when creating the token.'
          );
          return;
        }
        throw error;
      }
    });
  });

  afterAll(async () => {
    // Note: We don't cleanup test instances as they may be pre-existing
  });
}, {
  // PIMS answers take up to the 60 s gateway limit on the CI tenant, so the 30 s
  // default fails healthy responses; 90 s covers one slow call plus a follow-up.
  timeout: 90_000,
});

// The route accepts only a signed-in user's token, so a PAT is rejected.
describeIntegration('Maestro Process Instances - getResponse - Integration Tests', 'user', modes, () => {
  describe('getResponse', () => {
    it('should return the status and a null response for an instance the caller started', async () => {
      const { processes, processInstances } = getServices();
      const config = getTestConfig();

      if (!config.maestroTestProcessKey || !config.folderId) {
        throw new Error(
          'MAESTRO_TEST_PROCESS_KEY / folder config not set — cannot start an instance for getResponse'
        );
      }

      // Only the user who started an instance can read its response, so start one here
      // instead of reusing an instance another identity may have started.
      const [job] = await processes.start(
        { processKey: config.maestroTestProcessKey },
        { folderId: Number(config.folderId) }
      );
      registerResource('processInstances', { id: job.key, folderKey: config.folderKey });

      let result: ProcessInstanceGetResponseResponse | undefined;
      for (let attempt = 0; attempt < 12 && !result; attempt++) {
        try {
          result = await processInstances.getResponse(job.key);
        } catch (error) {
          if (!isNotFoundError(error)) {
            throw error;
          }
          console.warn('getResponse: instance not yet visible in PIMS, retrying...', error);
          await wait(5000);
        }
      }
      if (!result) {
        throw new Error('Started instance did not become readable through getResponse within 60s');
      }

      expect(Object.values(InstanceStatus)).toContain(result.instanceStatus);
      // The test process designates no response element.
      expect(result.response).toBeNull();
    }, 90_000);

    it('should fail with a not found error for an unknown instance', async () => {
      const { processInstances } = getServices();

      await expect(processInstances.getResponse(crypto.randomUUID())).rejects.toSatisfy(isNotFoundError);
    });
  });
}, {
  timeout: 90_000,
});
