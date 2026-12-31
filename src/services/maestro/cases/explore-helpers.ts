import { CaseExploreFilterKind, CaseExploreSearchMatch } from '@/models/maestro/case-explore.types';
import type {
  CaseExploreAggregate,
  CaseExploreFilter,
  CaseExploreQuery,
  CaseExploreRangeFilter,
  CaseExploreResponse,
  CaseExploreValueFilter,
} from '@/models/maestro/case-explore.types';
import { CaseExploreValueType } from '@/models/maestro/case-explore.internal-types';
import type {
  RawCaseExploreColumns,
  RawCaseExploreFilter,
  RawCaseExplorePagedResponse,
  RawCaseExploreQuery,
  RawCaseExploreRangeFilter,
  RawCaseExploreValueFilter,
} from '@/models/maestro/case-explore.internal-types';
import { CASE_EXPLORE_MARKER_PREFIX } from '@/models/maestro/case-explore.constants';
import { ValidationError } from '@/core/errors';

/** The type the engine compares a value filter's values as, read from the values themselves. */
function toWireValueType(values: CaseExploreValueFilter['values']): RawCaseExploreValueFilter['Type'] {
  const candidates: readonly (string | number | boolean | null)[] = values;
  // The engine drops a null listed beside other values, so unset rows would go missing silently.
  if (candidates.length > 1 && candidates.includes(null)) {
    throw new ValidationError({ message: 'null must be the only value of an explore value filter' });
  }
  const types = new Set(candidates.map(value => (value === null ? 'string' : typeof value)));
  if (types.size > 1) {
    throw new ValidationError({ message: 'The values of an explore value filter must all be of one type' });
  }
  if (types.has('number')) return CaseExploreValueType.NumericValues;
  if (types.has('boolean')) return CaseExploreValueType.BooleanValues;
  return CaseExploreValueType.StringValues;
}

const toWireBound = (bound?: number | Date) => (bound instanceof Date ? bound.toISOString() : bound ?? null);

function toWireRangeFilter({ kind, field, start, end, includeEnd, invert }: CaseExploreRangeFilter): RawCaseExploreRangeFilter {
  const bounds = [start, end].filter(bound => bound !== undefined);
  const dateCount = bounds.filter(bound => bound instanceof Date).length;
  if (bounds.length === 0) {
    throw new ValidationError({ message: `The explore range filter on ${field} needs a start or an end` });
  }
  if (dateCount > 0 && dateCount < bounds.length) {
    throw new ValidationError({ message: `The start and end of the explore range filter on ${field} must be of one type` });
  }
  return {
    Kind: kind,
    Type: dateCount > 0 ? CaseExploreValueType.DateTimeValues : CaseExploreValueType.NumericValues,
    Dimension: field,
    Range: { Start: toWireBound(start), End: toWireBound(end), Inclusive: includeEnd ?? false },
    ...(invert ? { Invert: true } : {}),
  };
}

/**
 * Maps an SDK filter to the shape the query engine reads.
 *
 * @internal
 */
function toWireExploreFilter(filter: CaseExploreFilter): RawCaseExploreFilter {
  switch (filter.kind) {
    case CaseExploreFilterKind.Search:
      return {
        Kind: filter.kind,
        Dimension: filter.field,
        Pattern: filter.pattern,
        FilterType: filter.match ?? CaseExploreSearchMatch.StartsWith,
      };
    case CaseExploreFilterKind.Range:
      return toWireRangeFilter(filter);
    default:
      return {
        Kind: filter.kind,
        Type: toWireValueType(filter.values),
        Dimension: filter.field,
        Values: [...filter.values],
        ...(filter.invert ? { Invert: true } : {}),
      };
  }
}

function toWireExploreAggregate(aggregate: CaseExploreAggregate): RawCaseExploreQuery['aggregates'][number] {
  if ('measureRef' in aggregate) return { id: aggregate.id, measureRef: aggregate.measureRef };
  const { id, countField, filters } = aggregate;
  return {
    id,
    expression: {
      type: 'aggregate',
      aggregation: 'COUNT',
      id: `${id}_agg`,
      argument: { type: 'reference', id: `${id}_arg`, reference: countField },
      filters: filters.map(toWireExploreFilter),
    },
  };
}

/**
 * Builds the request body for a case explore query.
 *
 * @param query - The SDK query
 * @param pageSize - Page size when paginating; replaces `limit` so the body and query string agree
 * @returns Request body for the explore endpoint
 * @internal
 */
export function toWireExploreQuery(query: CaseExploreQuery, pageSize?: number): RawCaseExploreQuery {
  const limit = pageSize ?? query.limit;
  return {
    groupBy: [...query.groupBy],
    aggregates: (query.aggregates ?? []).map(toWireExploreAggregate),
    filters: (query.filters ?? []).map(group => group.map(toWireExploreFilter)),
    sort: (query.sort ?? []).map(({ field, direction }) => ({ Field: field, Direction: direction })),
    ...(limit !== undefined ? { limit } : {}),
  };
}

/**
 * Zips the engine's columnar result into rows, dropping its marker columns.
 *
 * @param columns - Result keyed by field id, one value array per column
 * @returns One row per index across the columns
 * @internal
 */
export function toExploreRows(columns: RawCaseExploreColumns): CaseExploreResponse[] {
  const entries = Object.entries(columns)
    .filter(([key]) => !key.toLowerCase().startsWith(CASE_EXPLORE_MARKER_PREFIX))
    .map(([key, column]) => [key, column?.values ?? []] as const);
  // Max rather than first column, so a short or absent column cannot under-report the row count.
  const rowCount = entries.reduce((max, [, values]) => Math.max(max, values.length), 0);

  return Array.from({ length: rowCount }, (_, index) => {
    const row: CaseExploreResponse = {};
    for (const [key, values] of entries) {
      row[key] = values[index] ?? null;
    }
    return row;
  });
}

/**
 * Whether a response carries the pagination envelope. The engine answers a bare, empty result
 * when the caller can view no case process, even for a paginated request.
 *
 * @internal
 */
export function isPagedExploreResponse(response: unknown): response is RawCaseExplorePagedResponse {
  if (typeof response !== 'object' || response === null) return false;
  if (!('data' in response) || !('pagination' in response)) return false;
  const { data, pagination } = response;
  return typeof data === 'object' && data !== null
    && typeof pagination === 'object' && pagination !== null
    && 'hasNextPage' in pagination && typeof pagination.hasNextPage === 'boolean'
    && 'pageSize' in pagination && typeof pagination.pageSize === 'number';
}
