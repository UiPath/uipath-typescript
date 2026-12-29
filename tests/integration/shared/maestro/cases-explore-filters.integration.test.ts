import { beforeAll, describe, it, expect } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSearchMatch } from '@/models/maestro/case-explore.types';
import type { CaseExploreFilter } from '@/models/maestro/case-explore.types';
import { CaseInstanceSortBy, CaseInstanceSortOrder, InstanceStatus } from '@/models/maestro';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { getServices, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';

const modes: InitMode[] = ['v0', 'v1'];

/** The case the CI user holds a case role on; Explore answers only for cases like it. */
const ROLE_CASE_NAME = 'SDK.Timer.Case';
const MISSING_STATUS = 'NoSuchStatus';

// The explore query answers a caller by the case processes their user may view, so it needs a user token.
describeIntegration('Case Explore schema and filters - Integration Tests', 'user', modes, () => {
  let settledCases!: CaseExploreFilter[];
  /** The one row the settled cases give when a filter keeps them. */
  const kept = [{ [EXPLORE.FIELD_STATUS]: EXPLORE.STATUS_COMPLETED, [EXPLORE.AGGREGATE_ID]: 2 }];

  /** Counts of the two settled cases by status, narrowed by `filter`. */
  const explore = async (filter?: CaseExploreFilter) => {
    const { items } = await getServices().cases.explore({
      groupBy: [EXPLORE.FIELD_STATUS],
      aggregates: [{ id: EXPLORE.AGGREGATE_ID, measureRef: EXPLORE.MEASURE_CASE_COUNT }],
      filters: [filter ? [...settledCases, filter] : settledCases],
    });
    return items.map((row) => ({ ...row, [EXPLORE.AGGREGATE_ID]: Number(row[EXPLORE.AGGREGATE_ID]) }));
  };

  // Reads the two oldest completed runs: no test changes them, and later runs only add newer ones.
  beforeAll(async () => {
    const { processes, caseInstances } = getServices();
    const { items: roleCases } = await processes.getAll({ filter: `name eq '${ROLE_CASE_NAME}'` });
    if (roleCases.length !== 1) throw new Error(`Expected one process named ${ROLE_CASE_NAME}, found ${roleCases.length}`);
    const { items: runs } = await caseInstances.getAll({
      processKey: roleCases[0].key,
      statuses: [InstanceStatus.COMPLETED],
      sortBy: CaseInstanceSortBy.StartedTime,
      order: CaseInstanceSortOrder.Asc,
      pageSize: 2,
    });
    if (runs.length !== 2) throw new Error(`${ROLE_CASE_NAME} needs two completed instances, found ${runs.length}`);
    settledCases = [
      { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] },
      { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_CASE_ID, values: runs.map((run) => run.instanceId) },
    ];
    expect(await explore()).toEqual(kept);
  });

  it('should list the fields and measures the query can name', async () => {
    const schema = await getServices().cases.getExploreSchema();

    expect(schema.fields).toEqual(expect.arrayContaining([EXPLORE.FIELD_STATUS, EXPLORE.FIELD_START_TIME, EXPLORE.FIELD_CASE_ID]));
    expect(schema.measures).toContain(EXPLORE.MEASURE_CASE_COUNT);
  });

  describe('filters', () => {
    it.each([
      ['around the start times', false, true],
      ['around the start times', true, false],
      ['before the start times', false, false],
      ['before the start times', true, true],
    ])('a range %s, inverted: %s, should keep the cases: %s', async (place, invert, keeps) => {
      const end = place === 'around the start times' ? new Date() : new Date(1000);

      const rows = await explore({ kind: CaseExploreFilterKind.Range, field: EXPLORE.FIELD_START_TIME, start: new Date(0), end, invert });

      expect(rows).toEqual(keeps ? kept : []);
    });

    it.each([
      [EXPLORE.STATUS_COMPLETED, false, true],
      [EXPLORE.STATUS_COMPLETED, true, false],
      [MISSING_STATUS, false, false],
      [MISSING_STATUS, true, true],
    ])('a value filter for %s, inverted: %s, should keep the cases: %s', async (status, invert, keeps) => {
      const rows = await explore({ kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: [status], invert });

      expect(rows).toEqual(keeps ? kept : []);
    });

    it.each([
      [CaseExploreSearchMatch.StartsWith, 'Compl', true],
      [CaseExploreSearchMatch.EndsWith, 'pleted', true],
      [CaseExploreSearchMatch.Contains, 'mplet', true],
      [CaseExploreSearchMatch.StartsWith, 'pleted', false],
      [CaseExploreSearchMatch.EndsWith, 'Compl', false],
    ])('a %s search for "%s" should match Completed: %s', async (match, pattern, matches) => {
      const rows = await explore({ kind: CaseExploreFilterKind.Search, field: EXPLORE.FIELD_STATUS, pattern, match });

      expect(rows).toEqual(matches ? kept : []);
    });
  });

  it('should count the rows that pass an aggregate\'s own filters', async () => {
    const count = (id: string, status: string) => ({
      id,
      countField: EXPLORE.FIELD_CASE_ID,
      filters: [{ kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: [status] } satisfies CaseExploreFilter],
    });

    const { items } = await getServices().cases.explore({
      groupBy: [EXPLORE.FIELD_STATUS],
      aggregates: [count(EXPLORE.COUNT_AGGREGATE_ID, EXPLORE.STATUS_COMPLETED), count('none', MISSING_STATUS)],
      filters: [settledCases],
    });

    expect(items).toHaveLength(1);
    expect(items[0][EXPLORE.FIELD_STATUS]).toBe(EXPLORE.STATUS_COMPLETED);
    expect(Number(items[0][EXPLORE.COUNT_AGGREGATE_ID])).toBe(2);
    expect(Number(items[0].none)).toBe(0);
  });
}, {
  // Same allowance as the other Insights suites: answers can take up to the 60 s gateway limit.
  timeout: 90_000,
});
