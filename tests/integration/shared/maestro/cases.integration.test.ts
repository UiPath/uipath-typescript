import { describe, it, expect, beforeAll } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSortDirection } from '@/models/maestro/case-explore.types';
import type { CaseExploreQuery } from '@/models/maestro/case-explore.types';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { describeInsights } from './insights-tests';
import { expectNumbers, expectRows, findRoleCase, fixtureFolderKey, fixtureProcessKey, insightsWindow } from './maestro-fixtures';

const modes: InitMode[] = ['v0', 'v1'];

describeIntegration('Maestro Cases - Integration Tests', 'both', modes, (_mode, authMode) => {
  describe('getAll', () => {
    it('should list the case processes only, with their instance counts', async () => {
      const processKey = fixtureProcessKey('maestroCompletedCaseProcessKey');

      const all = await getServices().cases.getAll();

      const caseProcess = all.find((item) => item.processKey === processKey);
      expect(caseProcess).toMatchObject({ processKey, folderKey: fixtureFolderKey() });
      expect(caseProcess?.name).toBeTruthy();
      expect(caseProcess?.packageVersions.length).toBeGreaterThan(0);
      expectNumbers(caseProcess ?? {}, ['runningCount', 'completedCount', 'faultedCount', 'cancelledCount']);
      expect(all.map((item) => item.processKey)).not.toContain(fixtureProcessKey('maestroTestProcessKey'));
    });

    it('should filter by processKey', async () => {
      const processKey = fixtureProcessKey('maestroCompletedCaseProcessKey');

      const filtered = await getServices().cases.getAll({ processKey });

      expect(filtered.map((item) => item.processKey)).toEqual([processKey]);
    });

    it('should filter by packageId', async () => {
      const { cases } = getServices();
      const [{ packageId }] = await cases.getAll({ processKey: fixtureProcessKey('maestroCompletedCaseProcessKey') });

      const filtered = expectRows(await cases.getAll({ packageId }));

      expect(new Set(filtered.map((item) => item.packageId))).toEqual(new Set([packageId]));
    });

    it('should filter by started time', async () => {
      const { cases } = getServices();
      const processKey = fixtureProcessKey('maestroCompletedCaseProcessKey');

      const recent = await cases.getAll({ processKey, ...insightsWindow() });
      // No instance can have started in 1970
      const none = await cases.getAll({ processKey, startTime: new Date(0), endTime: new Date(1000) });

      expect(recent.map((item) => item.processKey)).toEqual([processKey]);
      expect(none).toEqual([]);
    });
  });

  describeInsights({
    authMode,
    service: () => getServices().cases,
    processKey: () => fixtureProcessKey('maestroCompletedCaseProcessKey'),
    faults: false,
  });

  // insightsrtm_ rejects a PAT
  describe.skipIf(authMode !== 'user')('getVariableDefinitions', () => {
    it('should return the tracked variables of a case process with SDK field names', async () => {
      const { cases } = getServices();
      const { processKey } = await findRoleCase();
      const [caseProcess] = expectRows(await cases.getAll({ processKey }));

      const definitions = await caseProcess.getVariableDefinitions();

      // A case with no tracked variables has no definitions
      expect(Array.isArray(definitions)).toBe(true);
      for (const definition of definitions) {
        expect(definition.processKey).toBe(processKey);
        expect(definition.eventTime).toBeTruthy();
        expect(definition).not.toHaveProperty('eventTimeUtc');
        for (const variable of Object.values(definition.variables)) {
          expect(variable).toMatchObject({ variableType: expect.any(String), elementId: expect.any(String) });
        }
      }
    });
  });

  // insightsrtm_ rejects a PAT, and Explore returns only the cases the caller holds a case role on
  describe.skipIf(authMode !== 'user')('explore', () => {
    let roleCaseKey!: string;

    beforeAll(async () => {
      roleCaseKey = (await findRoleCase()).processKey;
    });

    const CASE_ID_FIELD = EXPLORE.FIELD_CASE_ID;
    const STATUS_FIELD = EXPLORE.FIELD_STATUS;
    const COUNT_ID = EXPLORE.AGGREGATE_ID;
    /** The current run of every role-case instance, so rows never depend on other cases in the tenant. */
    const latestCasesQuery = (): CaseExploreQuery => ({
      groupBy: [CASE_ID_FIELD, STATUS_FIELD],
      filters: [[
        { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] },
        {
          kind: CaseExploreFilterKind.Value,
          field: EXPLORE.FIELD_PROCESS_KEY,
          values: [roleCaseKey],
        },
      ]],
      sort: [{ field: CASE_ID_FIELD, direction: CaseExploreSortDirection.Ascending }],
    });

    it('should return one row per group keyed by field id, without engine marker columns', async () => {
      const { items } = await getServices().cases.explore({ ...latestCasesQuery(), limit: 5 });

      expect(expectRows(items).length).toBeLessThanOrEqual(5);
      for (const row of items) {
        expect(row[CASE_ID_FIELD]).toEqual(expect.any(String));
        expect(row[STATUS_FIELD]).toEqual(expect.any(String));
        expect(Object.keys(row).filter((key) => key.toLowerCase().startsWith('__uipath:'))).toEqual([]);
      }
    });

    it('should compute aggregates per group', async () => {
      const { items } = await getServices().cases.explore({
        groupBy: [STATUS_FIELD],
        aggregates: [{ id: COUNT_ID, measureRef: EXPLORE.MEASURE_CASE_COUNT }],
        filters: latestCasesQuery().filters,
        sort: [{ field: COUNT_ID, direction: CaseExploreSortDirection.Descending }],
      });

      const counts = expectRows(items).map((row) => Number(row[COUNT_ID]));
      expect(Math.min(...counts)).toBeGreaterThan(0);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
    });

    it('should page through results with a cursor', async () => {
      const { cases } = getServices();

      const first = await cases.explore(latestCasesQuery(), { pageSize: 1 });
      expect(first.items).toHaveLength(1);
      expect(first.currentPage).toBe(1);
      if (!first.nextCursor) throw new Error('Paging needs at least two cases');

      const second = await cases.explore(latestCasesQuery(), { cursor: first.nextCursor });
      expect(second.currentPage).toBe(2);
      expect(second.items).toHaveLength(1);
      expect(second.items[0][CASE_ID_FIELD]).not.toBe(first.items[0][CASE_ID_FIELD]);
    });
  });
});
