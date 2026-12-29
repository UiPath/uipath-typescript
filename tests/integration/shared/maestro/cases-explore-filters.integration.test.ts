import { describe, it, expect } from 'vitest';
import { CaseExploreFilterKind, CaseExploreSearchMatch } from '@/models/maestro/case-explore.types';
import type { CaseExploreFilter } from '@/models/maestro/case-explore.types';
import { CASE_EXPLORE_TEST_CONSTANTS as EXPLORE } from '@tests/utils/constants/case-explore';
import { getServices, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';

const modes: InitMode[] = ['v0', 'v1'];

const LATEST: CaseExploreFilter = { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_IS_LATEST, values: [EXPLORE.IS_LATEST] };

// The explore query answers a caller by the case processes their user may view, so it needs a user token.
describeIntegration('Case Explore schema and filters - Integration Tests', 'user', modes, () => {
  it('should list the fields and measures the query can name', async () => {
    const { cases } = getServices();

    const schema = await cases.getExploreSchema();

    expect(schema.fields).toContain(EXPLORE.FIELD_STATUS);
    expect(schema.measures).toContain(EXPLORE.MEASURE_CASE_COUNT);
  });

  describe('filters', () => {
    it.each<[string, CaseExploreFilter]>([
      ['a date range', { kind: CaseExploreFilterKind.Range, field: EXPLORE.FIELD_START_TIME, start: new Date(0), end: new Date(), includeEnd: true }],
      ['an inverted value filter', { kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: ['NoSuchStatus'], invert: true }],
      ['an ends-with search', { kind: CaseExploreFilterKind.Search, field: EXPLORE.FIELD_STATUS, pattern: 'ed', match: CaseExploreSearchMatch.EndsWith }],
    ])('should accept %s', async (_name, filter) => {
      const { cases } = getServices();

      const { items } = await cases.explore({ groupBy: [EXPLORE.FIELD_STATUS], filters: [[LATEST, filter]] });

      if (items.length === 0) {
        throw new Error('No case runs visible to the test user to filter');
      }
      expect(typeof items[0][EXPLORE.FIELD_STATUS]).toBe('string');
    });
  });

  it('should count the rows that pass an aggregate\'s own filters', async () => {
    const { cases } = getServices();

    const { items } = await cases.explore({
      groupBy: [EXPLORE.FIELD_STATUS],
      filters: [[LATEST]],
      aggregates: [
        { id: EXPLORE.COUNT_AGGREGATE_ID, countField: EXPLORE.FIELD_CASE_ID, filters: [{ kind: CaseExploreFilterKind.Range, field: EXPLORE.FIELD_START_TIME, start: new Date(0) }] },
        { id: 'none', countField: EXPLORE.FIELD_CASE_ID, filters: [{ kind: CaseExploreFilterKind.Value, field: EXPLORE.FIELD_STATUS, values: ['NoSuchStatus'] }] },
      ],
    });

    if (items.length === 0) {
      throw new Error('No case runs visible to the test user to count');
    }
    for (const row of items) {
      expect(Number(row[EXPLORE.COUNT_AGGREGATE_ID])).toBeGreaterThan(0);
      expect(Number(row.none)).toBe(0);
    }
  });
}, {
  // Same allowance as the other Insights suites: answers can take up to the 60 s gateway limit.
  timeout: 90_000,
});
