import { it, expect, beforeAll } from 'vitest';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { Traces } from '@/services/observability/traces';

const modes: InitMode[] = ['v1'];
const INSTANCES_TO_SCAN = 10;

// A PAT cannot read the trace store, so this runs with a user token.
describeIntegration('Process spans - Integration Tests', 'user', modes, () => {
  let traces!: Traces;
  let traceId!: string;
  let folderKey!: string;

  beforeAll(async () => {
    const services = getServices();
    if (!services.traces) throw new Error('Traces service not available');
    traces = services.traces;

    const { items } = await services.processInstances.getAll({ pageSize: INSTANCES_TO_SCAN });
    for (const instance of items) {
      const [span] = await services.processInstances.getExecutionHistory(instance.instanceId, instance.folderKey);
      if (span) {
        traceId = span.traceId;
        folderKey = instance.folderKey;
        return;
      }
    }
    throw new Error('No recent process instance with a trace to read');
  }, 120_000);

  it('should list the spans of a process trace', async () => {
    const page = await traces.getProcessSpans(traceId, { folderKey });

    expect(page.items.length).toBeGreaterThan(0);
    const [span] = page.items;
    expect(span.id).toBeTruthy();
    expect(span.startTime).toBeTruthy();
    expect(typeof span.attributes).toBe('object');
    expect(span).not.toHaveProperty('TraceId');
    expect(span).not.toHaveProperty('ExpiryTimeUtc');
  });
});
