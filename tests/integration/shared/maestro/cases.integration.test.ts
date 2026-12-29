import { describe, it, expect, beforeAll } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSortDirection } from '@/models/maestro/case-explore.types';
import type { CaseExploreQuery } from '@/models/maestro/case-explore.types';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { describeIntegration, getServices, InitMode } from '@tests/integration/config/unified-setup';
import { describeInsights } from './insights-tests';
import { expectNumbers, expectRows, findRoleCase, fixtureFolderKey, fixtureProcessKey, insightsWindow, settledRoleCaseIds } from './maestro-fixtures';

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
    it('should answer for a case process, with SDK field names on any variables it tracks', async () => {
      const { cases } = getServices();
      const { processKey } = await findRoleCase();
      const [caseProcess] = expectRows(await cases.getAll({ processKey }));

      const definitions = await caseProcess.getVariableDefinitions();

      // The fixture case need not track any variable; the unit tests cover the mapping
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
    const CASE_ID_FIELD = EXPLORE.FIELD_CASE_ID;
    const STATUS_FIELD = EXPLORE.FIELD_STATUS;
    const COUNT_ID = EXPLORE.AGGREGATE_ID;
    const countAggregate = { id: COUNT_ID, measureRef: EXPLORE.MEASURE_CASE_COUNT };
    let caseIds!: [string, string];

    beforeAll(async () => {
      caseIds = await settledRoleCaseIds(await findRoleCase());
    });

    /** The current run of two settled cases, so every row and count is known in advance. */
    const settledCasesQuery = (): CaseExploreQuery => ({
      groupBy: [CASE_ID_FIELD, STATUS_FIELD],
      filters: [[
        { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] },
        { kind: CaseExploreFilterKind.Value, field: CASE_ID_FIELD, values: caseIds },
      ]],
      sort: [{ field: CASE_ID_FIELD, direction: CaseExploreSortDirection.Ascending }],
    });

    it('should return one row per group keyed by field id, without engine marker columns', async () => {
      const { items } = await getServices().cases.explore(settledCasesQuery());

      expect(items).toEqual(caseIds.map((id) => ({ [CASE_ID_FIELD]: id, [STATUS_FIELD]: EXPLORE.STATUS_COMPLETED })));
    });

    it('should compute aggregates per group', async () => {
      const { items } = await getServices().cases.explore({
        groupBy: [STATUS_FIELD],
        aggregates: [countAggregate],
        filters: settledCasesQuery().filters,
      });

      expect(items.map((row) => ({ ...row, [COUNT_ID]: Number(row[COUNT_ID]) })), JSON.stringify(items))
        .toEqual([{ [STATUS_FIELD]: EXPLORE.STATUS_COMPLETED, [COUNT_ID]: caseIds.length }]);
    });

    it('should accept an aggregate as the sort field', async () => {
      const { items } = await getServices().cases.explore({
        groupBy: [CASE_ID_FIELD],
        aggregates: [countAggregate],
        filters: settledCasesQuery().filters,
        sort: [
          { field: COUNT_ID, direction: CaseExploreSortDirection.Descending },
          { field: CASE_ID_FIELD, direction: CaseExploreSortDirection.Ascending },
        ],
      });

      expect(items.map((row) => ({ ...row, [COUNT_ID]: Number(row[COUNT_ID]) })), JSON.stringify(items))
        .toEqual(caseIds.map((id) => ({ [CASE_ID_FIELD]: id, [COUNT_ID]: 1 })));
    });

    it('should page through results with a cursor', async () => {
      const { cases } = getServices();

      const first = await cases.explore(settledCasesQuery(), { pageSize: 1 });
      expect(first.items.map((row) => row[CASE_ID_FIELD])).toEqual([caseIds[0]]);
      expect(first.currentPage).toBe(1);
      if (!first.nextCursor) throw new Error('The first page has no cursor, though a second case follows');

      const second = await cases.explore(settledCasesQuery(), { cursor: first.nextCursor });
      expect(second.items.map((row) => row[CASE_ID_FIELD])).toEqual([caseIds[1]]);
      expect(second.currentPage).toBe(2);
    });
  });
});
