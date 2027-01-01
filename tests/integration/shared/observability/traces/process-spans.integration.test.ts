import { it, expect, beforeAll, afterAll, vi } from 'vitest';
import { InstanceStatus } from '@/models/maestro';
import { describeIntegration, getServices, getTestConfig, InitMode } from '@tests/integration/config/unified-setup';
import { SpanPermissionStatus, SpanSource, SpanStatus, Traces } from '@/services/observability/traces';

const modes: InitMode[] = ['v1'];
/** A job can wait over 100 s to start, and its spans reach the trace store after they end. */
const WAIT = { timeout: 180_000, interval: 2000 };

// A PAT cannot read the trace store, so this runs with a user token.
describeIntegration('Process spans - Integration Tests', 'user', modes, () => {
  let traces!: Traces;
  let instanceId!: string;
  let traceId!: string;
  let folderKey!: string;

  // Reads the trace of a case this suite runs to its end, so no other run can change the spans.
  beforeAll(async () => {
    const services = getServices();
    const { maestroCompletedCaseProcessKey: processKey, folderId, folderKey: configuredFolderKey } = getTestConfig();
    if (!services.traces) throw new Error('Traces service not available');
    if (!processKey) throw new Error('MAESTRO_TEST_COMPLETED_CASE_PROCESS_KEY is not configured');
    if (!folderId || !configuredFolderKey) throw new Error('INTEGRATION_TEST_FOLDER_ID and INTEGRATION_TEST_FOLDER_KEY must be configured');
    traces = services.traces;
    folderKey = configuredFolderKey;

    const [job] = await services.processes.start({ processKey }, { folderId: Number(folderId) });
    instanceId = job.key;
    await vi.waitFor(async () => {
      const { latestRunStatus } = await services.caseInstances.getById(instanceId, folderKey);
      expect(latestRunStatus).toBe(InstanceStatus.COMPLETED);
    }, WAIT);

    const history = await services.caseInstances.getExecutionHistory(instanceId, folderKey);
    if (!history.traceId) throw new Error(`Instance ${instanceId} has no trace`);
    traceId = history.traceId;
    await vi.waitFor(async () => {
      const { items } = await traces.getProcessSpans(traceId);
      expect(items.length).toBeGreaterThan(1);
    }, WAIT);
  }, 2 * WAIT.timeout + 60_000);

  afterAll(async () => {
    if (!instanceId) return;
    const { caseInstances } = getServices();
    const { latestRunStatus } = await caseInstances.getById(instanceId, folderKey);
    if (latestRunStatus === InstanceStatus.RUNNING) await caseInstances.close(instanceId, folderKey);
  });

  it('should list the spans of the trace', async () => {
    const { items } = await traces.getProcessSpans(traceId);

    expect(items.length).toBeGreaterThan(1);
    expect(items.every(span => span.traceId === traceId)).toBe(true);
  });

  it('should return spans with SDK field names', async () => {
    const { items } = await traces.getProcessSpans(traceId);

    expect(items.length).toBeGreaterThan(0);
    for (const span of items) {
      expect(span.id).toBeTruthy();
      expect(span.startTime).toBeTruthy();
      expect(typeof span.attributes).toBe('object');
      expect(Object.values(SpanStatus)).toContain(span.status);
      expect(Object.values(SpanSource)).toContain(span.source);
      expect(Object.values(SpanPermissionStatus)).toContain(span.permissionStatus);
      expect(span).not.toHaveProperty('TraceId');
      expect(span).not.toHaveProperty('ExpiryTimeUtc');
    }
    // The case has finished, so a span whose status was read has one other than Unset
    expect(items.some(span => span.status !== SpanStatus.Unset)).toBe(true);
  });

  it('should continue from the cursor with spans the first page did not have', async () => {
    const first = await traces.getProcessSpans(traceId, { pageSize: 1 });
    expect(first.items).toHaveLength(1);
    if (!first.nextCursor) throw new Error('A trace with several spans gave no second page');

    const second = await traces.getProcessSpans(traceId, { pageSize: 1, cursor: first.nextCursor });

    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).not.toBe(first.items[0].id);
  });
});
