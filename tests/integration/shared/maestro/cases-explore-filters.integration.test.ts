import { beforeAll, describe, it, expect } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSearchMatch } from '@/models/maestro/case-explore.types';
import type { CaseExploreFilter, CaseExploreQuery, CaseExploreResponse } from '@/models/maestro/case-explore.types';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { getServices, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';

const modes: InitMode[] = ['v0', 'v1'];

/** The case the CI user holds a case role on; Explore answers only for cases like it. */
const ROLE_CASE_NAME = 'SDK.Timer.Case';
/** Runs from before this moment have settled, so a run in progress cannot change an answer between two reads. */
const SETTLED_BEFORE = new Date(Date.now() - 60 * 60 * 1000);
const MISSING_STATUS = 'NoSuchStatus';

// The explore query answers a caller by the case processes their user may view, so it needs a user token.
describeIntegration('Case Explore schema and filters - Integration Tests', 'user', modes, () => {
  let settledCases!: CaseExploreFilter[];

  /** Counts of the settled cases by status, narrowed by `filters`. */
  const statuses = async (filters: CaseExploreFilter[], query?: Partial<CaseExploreQuery>): Promise<CaseExploreResponse[]> => {
    const { items } = await getServices().cases.explore({
      groupBy: [EXPLORE.FIELD_STATUS],
      aggregates: [{ id: EXPLORE.AGGREGATE_ID, measureRef: EXPLORE.MEASURE_CASE_COUNT }],
      filters: [[...settledCases, ...filters]],
      ...query,
    });
    return items;
  };
  const statusNames = (rows: CaseExploreResponse[]) => rows.map((row) => String(row[EXPLORE.FIELD_STATUS])).sort();

  beforeAll(async () => {
    const { items } = await getServices().processes.getAll({ filter: `name eq '${ROLE_CASE_NAME}'` });
    if (items.length !== 1) throw new Error(`Expected one process named ${ROLE_CASE_NAME}, found ${items.length}`);
    settledCases = [
      { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] },
      { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_PROCESS_KEY, values: [items[0].key] },
      { kind: CaseExploreFilterKind.Range, field: EXPLORE.FIELD_START_TIME, end: SETTLED_BEFORE },
    ];
  });

  it('should list the fields and measures the query can name', async () => {
    const schema = await getServices().cases.getExploreSchema();

    expect(schema.fields).toEqual(expect.arrayContaining([EXPLORE.FIELD_STATUS, EXPLORE.FIELD_START_TIME, EXPLORE.FIELD_CASE_ID]));
    expect(schema.measures).toContain(EXPLORE.MEASURE_CASE_COUNT);
  });

  describe('filters', () => {
    it('a range should keep the rows inside it and an inverted one the rest', async () => {
      const range = { kind: CaseExploreFilterKind.Range, field: EXPLORE.FIELD_START_TIME, start: new Date(0), end: SETTLED_BEFORE } as const;

      expect(statusNames(await statuses([range]))).toContain(EXPLORE.STATUS_COMPLETED);
      expect(await statuses([{ ...range, invert: true }])).toEqual([]);
    });

    it('a value filter should keep the matching status and an inverted one the others', async () => {
      const completed = { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: [EXPLORE.STATUS_COMPLETED] } as const;
      const all = statusNames(await statuses([]));

      expect(statusNames(await statuses([{ ...completed, values: [...completed.values] }]))).toEqual([EXPLORE.STATUS_COMPLETED]);
      expect(statusNames(await statuses([{ ...completed, values: [...completed.values], invert: true }])))
        .toEqual(all.filter((status) => status !== EXPLORE.STATUS_COMPLETED));
    });

    it.each([
      [CaseExploreSearchMatch.StartsWith, 'Compl', true],
      [CaseExploreSearchMatch.EndsWith, 'pleted', true],
      [CaseExploreSearchMatch.Contains, 'mplet', true],
      [CaseExploreSearchMatch.StartsWith, 'pleted', false],
      [CaseExploreSearchMatch.EndsWith, 'Compl', false],
    ])('a %s search for "%s" should match Completed: %s', async (match, pattern, matches) => {
      const rows = await statuses([{ kind: CaseExploreFilterKind.Search, field: EXPLORE.FIELD_STATUS, pattern, match }]);

      expect(statusNames(rows)).toEqual(matches ? [EXPLORE.STATUS_COMPLETED] : []);
    });
  });

  it('should count the rows that pass an aggregate\'s own filters', async () => {
    const count = (id: string, status: string) => ({
      id,
      countField: EXPLORE.FIELD_CASE_ID,
      filters: [{ kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: [status] } satisfies CaseExploreFilter],
    });

    const rows = await statuses([], {
      aggregates: [count(EXPLORE.COUNT_AGGREGATE_ID, EXPLORE.STATUS_COMPLETED), count('none', MISSING_STATUS)],
    });

    expect(statusNames(rows)).toContain(EXPLORE.STATUS_COMPLETED);
    for (const row of rows) {
      expect(Number(row[EXPLORE.COUNT_AGGREGATE_ID]) > 0).toBe(row[EXPLORE.FIELD_STATUS] === EXPLORE.STATUS_COMPLETED);
      expect(Number(row.none)).toBe(0);
    }
  });
}, {
  // Same allowance as the other Insights suites: answers can take up to the 60 s gateway limit.
  timeout: 90_000,
});
