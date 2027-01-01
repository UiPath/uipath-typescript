import { describe, it, expect, beforeAll } from 'vitest';
import { InstanceFinalStatus } from '@/models/maestro';
import type {
  ElementGetTopFailedCountResponse,
  ElementStats,
  GetTopDurationResponse,
  GetTopFaultedCountResponse,
  GetTopRunCountResponse,
  IncidentTimelineResponse,
  InstanceStats,
  InstanceStatusTimelineResponse,
  MaestroProcessStatsRequest,
  TimelineOptions,
  TopQueryOptions,
} from '@/models/maestro';
import type { AuthMode } from '@tests/integration/config/unified-setup';
import {
  DURATION_FIELDS,
  ELEMENT_COUNT_FIELDS,
  INSTANCE_COUNT_FIELDS,
  expectNumbers,
  expectRows,
  insightsWindow,
  runOperation,
  statsRequest,
} from './maestro-fixtures';

/** The Insights reads that MaestroProcesses and Cases have in common. */
interface InsightsService {
  getTopRunCount(start: Date, end: Date, options?: TopQueryOptions): Promise<Array<GetTopRunCountResponse & { name: string }>>;
  getTopFaultedCount(start: Date, end: Date, options?: TopQueryOptions): Promise<Array<GetTopFaultedCountResponse & { name: string }>>;
  getTopExecutionDuration(start: Date, end: Date, options?: TopQueryOptions): Promise<Array<GetTopDurationResponse & { name: string }>>;
  getTopElementFailedCount(start: Date, end: Date, options?: TopQueryOptions): Promise<ElementGetTopFailedCountResponse[]>;
  getInstanceStatusTimeline(start: Date, end: Date, options?: TimelineOptions): Promise<InstanceStatusTimelineResponse[]>;
  getIncidentsTimeline(start: Date, end: Date, options?: TimelineOptions): Promise<IncidentTimelineResponse[]>;
  getElementStats(request: MaestroProcessStatsRequest): Promise<ElementStats[]>;
  getInstanceStats(request: MaestroProcessStatsRequest): Promise<InstanceStats>;
}

interface InsightsFixture {
  authMode: AuthMode;
  service: () => InsightsService;
  /** Process the daily run starts, so the last week always holds instances of it. */
  processKey: () => string;
  /** Whether that process faults. A process that never faults has no failure rows to require. */
  faults: boolean;
}

/**
 * Declares the Insights tests for one service. Each query is scoped to a fixture process, which
 * keeps it fast and its rows predictable however busy the tenant is.
 */
export function describeInsights({ authMode, service, processKey, faults }: InsightsFixture): void {
  const failureRows = <T>(rows: T[]): T[] => {
    if (faults) return expectRows(rows);
    expect(Array.isArray(rows)).toBe(true);
    return rows;
  };

  // insightsrtm_ rejects a PAT
  describe.skipIf(authMode !== 'user')('Insights', () => {
    let request!: MaestroProcessStatsRequest;

    beforeAll(async () => {
      request = await statsRequest(processKey());
    });

    it('getTopRunCount should count the runs of the process', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getTopRunCount(startTime, endTime, { processKey: processKey() }));

      for (const row of expectRows(rows)) {
        expect(row.processKey).toBe(processKey());
        expect(row.packageId).toBeTruthy();
        expect(row.name).toBeTruthy();
        expect(row.runCount).toBeGreaterThan(0);
      }
    });

    it('getTopExecutionDuration should total the duration of the process', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getTopExecutionDuration(startTime, endTime, { processKey: processKey() }));

      for (const row of expectRows(rows)) {
        expect(row.processKey).toBe(processKey());
        expect(row.name).toBeTruthy();
        expectNumbers(row, ['duration']);
      }
    });

    it('getTopFaultedCount should count the faulted runs under the SDK field name', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getTopFaultedCount(startTime, endTime, { processKey: processKey() }));

      for (const row of failureRows(rows)) {
        // The route leaves processKey null, so it comes from the filter
        expect(row.processKey).toBe(processKey());
        expect(row.name).toBeTruthy();
        // A process that never faults is listed with a zero
        expect(row.faultedCount).toBeGreaterThanOrEqual(faults ? 1 : 0);
        expect(row).not.toHaveProperty('runCount');
      }
    });

    it('getTopElementFailedCount should count the failed elements under the SDK field name', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getTopElementFailedCount(startTime, endTime, { processKey: processKey() }));

      for (const row of failureRows(rows)) {
        expect(row.processKey).toBe(processKey());
        expect(row.elementName).toBeTruthy();
        expect(row.elementType).toBeTruthy();
        expect(row.failedCount).toBeGreaterThan(0);
        expect(row).not.toHaveProperty('count');
      }
    });

    it('getInstanceStatusTimeline should count the ended instances per bucket', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getInstanceStatusTimeline(startTime, endTime, { processKeys: [processKey()] }));

      for (const row of expectRows(rows)) {
        expect(row.startTime).toBeTruthy();
        expect(Object.values(InstanceFinalStatus)).toContain(row.status);
        expectNumbers(row, ['count']);
      }
    });

    it('getIncidentsTimeline should count the incidents per bucket', async () => {
      const { startTime, endTime } = insightsWindow();
      const rows = await runOperation(() => service().getIncidentsTimeline(startTime, endTime, { processKeys: [processKey()] }));

      for (const row of failureRows(rows)) {
        expect(row.startTime).toBeTruthy();
        expect(row.endTime).toBeTruthy();
        expectNumbers(row, ['count']);
      }
    });

    it('getElementStats should report counts and durations per element', async () => {
      const rows = await runOperation(() => service().getElementStats(request));

      for (const row of expectRows(rows)) {
        expect(row.elementId).toBeTruthy();
        expectNumbers(row, [...ELEMENT_COUNT_FIELDS, ...DURATION_FIELDS]);
      }
    });

    it('getInstanceStats should report counts and durations under the SDK field names', async () => {
      const stats = await runOperation(() => service().getInstanceStats(request));

      expectNumbers(stats, [...INSTANCE_COUNT_FIELDS, ...DURATION_FIELDS]);
      expect(stats.totalCount).toBeGreaterThan(0);
      expect(stats).not.toHaveProperty('countOfAllInstances');
    });
  });
}
