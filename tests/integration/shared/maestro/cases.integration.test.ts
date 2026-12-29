import { describe, it, expect } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSortDirection } from '@/models/maestro/case-explore.types';
import type { CaseExploreQuery } from '@/models/maestro/case-explore.types';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { getServices, describeIntegration, InitMode } from '../../config/unified-setup';
import { testGetTopRunCount, testGetInstanceStatusTimeline, testGetIncidentsTimeline, testGetElementStats, testGetInstanceStats } from '../../utils/helpers';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Maestro Cases - Integration Tests', 'both', modes, (_mode, authMode) => {
  describe('Case access and structure', () => {
    it('should instantiate cases service', async () => {
      const { cases } = getServices();

      expect(cases).toBeDefined();
    });

    it('should retrieve case definitions', async () => {
      const { cases } = getServices();

      try {
        const result = await cases.getAll();

        expect(result).toBeDefined();
        expect(Array.isArray(result)).toBe(true);

        if (result.length > 0) {
          const caseItem = result[0];
          expect(caseItem).toBeDefined();
          expect(caseItem.processKey || caseItem.key).toBeDefined();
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

  describe('getAll filtering', () => {
    it('should filter case processes by packageId', async () => {
      const { cases } = getServices();

      const all = await cases.getAll();
      if (all.length === 0) {
        throw new Error('No case processes available to test packageId filtering');
      }

      const { packageId } = all[0];
      const filtered = await cases.getAll({ packageId });

      expect(Array.isArray(filtered)).toBe(true);
      expect(filtered.length).toBeGreaterThan(0);
      for (const caseItem of filtered) {
        expect(caseItem.packageId).toBe(packageId);
      }
    });

    it('should accept a started-time range filter', async () => {
      const { cases } = getServices();

      const result = await cases.getAll({
        startTime: new Date(0),
        endTime: new Date(),
      });

      expect(Array.isArray(result)).toBe(true);
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getInstanceStatusTimeline', () => {
    it('should retrieve instance status by date for case management', async () => {
      const { cases } = getServices();
      await testGetInstanceStatusTimeline(cases);
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getIncidentsTimeline', () => {
    it('should retrieve incident counts bucketed by time for case management', async () => {
      const { cases } = getServices();
      await testGetIncidentsTimeline(cases);
    });
  });

  describe('Case CRUD operations', () => {
    it('should support case definition operations', async () => {
      const { cases } = getServices();

      expect(cases).toBeDefined();
      expect(typeof cases.getAll).toBe('function');

      console.log(
        'Case CRUD tests require appropriate permissions and Maestro configuration. ' +
          'These operations are typically performed through the UiPath UI.'
      );
    });

    it('should have separate case instances service', async () => {
      const { cases, caseInstances } = getServices();

      expect(cases).toBeDefined();
      expect(caseInstances).toBeDefined();
      expect(cases).not.toBe(caseInstances);

      expect(typeof cases.getAll).toBe('function');
      expect(typeof caseInstances.getAll).toBe('function');
    });
  });

  describe('Case metadata and validation', () => {
    it('should validate case API structure', () => {
      const { cases, caseInstances } = getServices();

      expect(cases).toBeDefined();
      expect(caseInstances).toBeDefined();
      expect(typeof cases).toBe('object');
      expect(typeof caseInstances).toBe('object');
    });

    it('should have expected methods on cases service', () => {
      const { cases } = getServices();

      expect(typeof cases.getAll).toBe('function');
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getTopRunCount', () => {
    it('should retrieve top case processes by run count', async () => {
      const { cases } = getServices();
      await testGetTopRunCount(cases);
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getTopFaultedCount', () => {
    it('should retrieve top case processes by failure count', async () => {
      const { cases } = getServices();
      const now = new Date();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const result = await cases.getTopFaultedCount(sevenDaysAgo, now);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      if (result.length === 0) {
        throw new Error('No top cases by failure count returned — cannot validate response structure');
      }

      const topProcess = result[0];
      expect(topProcess.packageId).toBeDefined();
      expect(typeof topProcess.faultedCount).toBe('number');
      expect(topProcess.name).toBeDefined();
      expect(typeof topProcess.name).toBe('string');
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getTopElementFailedCount', () => {
    it('should retrieve top elements by failure count for cases', async () => {
      const { cases } = getServices();
      const now = new Date();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const result = await cases.getTopElementFailedCount(sevenDaysAgo, now);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      if (result.length === 0) {
        throw new Error('No top elements by failure count returned — cannot validate response structure');
      }

      const element = result[0];
      expect(element.elementName).toBeDefined();
      expect(typeof element.elementName).toBe('string');
      expect(element.elementType).toBeDefined();
      expect(typeof element.failedCount).toBe('number');
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getTopExecutionDuration', () => {
    it('should retrieve top case processes by duration', async () => {
      const { cases } = getServices();
      const now = new Date();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const result = await cases.getTopExecutionDuration(sevenDaysAgo, now);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      if (result.length === 0) {
        throw new Error('No top cases by duration returned — cannot validate response structure');
      }

      const topProcess = result[0];
      expect(topProcess.packageId).toBeDefined();
      expect(typeof topProcess.packageId).toBe('string');
      expect(topProcess.duration).toBeDefined();
      expect(typeof topProcess.duration).toBe('number');
      expect(topProcess.processKey).toBeDefined();
      expect(typeof topProcess.processKey).toBe('string');
      expect(topProcess.name).toBeDefined();
      expect(typeof topProcess.name).toBe('string');
    });
  });

  describe('Service verification', () => {
    it('should use the same SDK instance as other Maestro services', () => {
      const services = getServices();

      expect(services.sdk).toBeDefined();
      expect(services.cases).toBeDefined();
      expect(services.caseInstances).toBeDefined();
      expect(services.maestroProcesses).toBeDefined();
      expect(services.sdk.isAuthenticated()).toBe(true);
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getElementStats', () => {
    it('should retrieve element stats for a case', async () => {
      const { cases } = getServices();
      await testGetElementStats(cases, 'cases');
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  describe.skipIf(authMode !== 'user')('getVariableDefinitions', () => {
    it('should retrieve the tracked variables of a case process', async () => {
      const { cases } = getServices();
      const [caseItem] = await cases.getAll();
      if (!caseItem) {
        throw new Error('No case processes available to test getVariableDefinitions');
      }

      const definitions = await caseItem.getVariableDefinitions();

      expect(Array.isArray(definitions)).toBe(true);
      for (const definition of definitions) {
        expect(definition.processKey).toBe(caseItem.processKey);
        expect(definition.eventTime).toBeDefined();
        expect(definition).not.toHaveProperty('eventTimeUtc');
        Object.values(definition.variables).forEach(variable => {
          expect(typeof variable.variableType).toBe('string');
          expect(typeof variable.elementId).toBe('string');
        });
      }
    });
  });

  // insightsrtm_ rejects PAT — user-token cell only.
  // TODO: unskip once the CI integration user holds Case view grants in the test tenant. Without them
  // the explore query answers no rows, so every test here fails its own data guard.
  describe.skip('explore', () => {
    const CASE_ID_FIELD = EXPLORE.FIELD_CASE_ID;
    const STATUS_FIELD = EXPLORE.FIELD_STATUS;
    const COUNT_ID = EXPLORE.AGGREGATE_ID;
    const latestCasesQuery: CaseExploreQuery = {
      groupBy: [CASE_ID_FIELD, STATUS_FIELD],
      filters: [[{ kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] }]],
      sort: [{ field: CASE_ID_FIELD, direction: CaseExploreSortDirection.Ascending }],
    };

    it('should return one row per group keyed by field id, without engine marker columns', async () => {
      const { cases } = getServices();

      const result = await cases.explore({ ...latestCasesQuery, limit: 5 });

      expect(Array.isArray(result.items)).toBe(true);
      if (result.items.length === 0) {
        throw new Error('No case runs available to test explore');
      }
      expect(result.items.length).toBeLessThanOrEqual(5);
      for (const row of result.items) {
        expect(typeof row[CASE_ID_FIELD]).toBe('string');
        expect(Object.keys(row).some(key => key.toLowerCase().startsWith('__uipath:'))).toBe(false);
      }
    });

    it('should compute aggregates per group', async () => {
      const { cases } = getServices();

      const result = await cases.explore({
        groupBy: [STATUS_FIELD],
        aggregates: [{ id: COUNT_ID, measureRef: EXPLORE.MEASURE_CASE_COUNT }],
        filters: latestCasesQuery.filters,
        sort: [{ field: COUNT_ID, direction: CaseExploreSortDirection.Descending }],
      });

      if (result.items.length === 0) {
        throw new Error('No case runs available to test explore aggregates');
      }
      for (const row of result.items) {
        expect(Number(row[COUNT_ID])).toBeGreaterThan(0);
      }
    });

    it('should page through results with a cursor', async () => {
      const { cases } = getServices();

      const first = await cases.explore(latestCasesQuery, { pageSize: 1 });

      expect(first.items.length).toBeLessThanOrEqual(1);
      expect(first.currentPage).toBe(1);
      if (!first.hasNextPage || !first.nextCursor) {
        throw new Error('Need at least two case runs to test explore pagination');
      }

      const second = await cases.explore(latestCasesQuery, { cursor: first.nextCursor });

      expect(second.currentPage).toBe(2);
      expect(second.items).toHaveLength(1);
      expect(second.items[0][CASE_ID_FIELD]).not.toBe(first.items[0][CASE_ID_FIELD]);
    });
  });

  // skip: the duration fields (minDurationMs onward) come back undefined — the
  // tenant has no completed instances in the window to compute them from.
  describe.skip('getInstanceStats', () => {
    it('should retrieve instance stats for a case', async () => {
      const { cases } = getServices();
      await testGetInstanceStats(cases, 'cases');
    });
  });
}, {
  // insightsrtm_ (the Insights block) answers take up to the 60 s gateway limit on the CI tenant, so the 30 s
  // default fails healthy responses; 90 s covers one slow call plus a follow-up.
  timeout: 90_000,
});
