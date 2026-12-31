/**
 * Case Explore Types
 * Types for the case management explore query, which aggregates case and element runs.
 */

/**
 * Kind of a filter in a case explore query.
 *
 * @internal
 */
export enum CaseExploreFilterKind {
  /** Matches rows whose field equals one of the given values */
  Value = 'ValueFilter',
  /** Matches rows whose field lies between two bounds */
  Range = 'RangeFilter',
  /** Matches rows whose field holds the given text */
  Search = 'SearchFilter',
}

/**
 * Where a search filter looks for its pattern.
 *
 * @internal
 */
export enum CaseExploreSearchMatch {
  /** Anywhere in the text */
  Contains = 'Default',
  StartsWith = 'StartsWith',
  EndsWith = 'EndsWith',
}

/**
 * Sort direction for a case explore query.
 *
 * @internal
 */
export enum CaseExploreSortDirection {
  Ascending = 'asc',
  Descending = 'desc',
}

/**
 * Matches rows whose field equals one of `values`.
 *
 * @internal
 */
export interface CaseExploreValueFilter {
  kind: CaseExploreFilterKind.Value;
  /** Field id, e.g. `PROCESSRUNS.STATUS` */
  field: string;
  /**
   * Values to match, all of one type. Strings compare as strings, so a flag such as `ISLATEST` is
   * matched with `'1'`; numbers and booleans compare as that type. `[null]` matches an unset field, and
   * `null` cannot be combined with other values. An empty list turns the filter off, so every row matches.
   */
  values: string[] | number[] | boolean[] | [null];
  /** Match the rows that hold none of `values` instead. Rows where the field is unset then match too, except with `[null]` */
  invert?: boolean;
}

/**
 * Matches rows whose field lies between `start` and `end`. At least one bound is required, and two
 * bounds must be of the same type.
 *
 * @internal
 */
export interface CaseExploreRangeFilter {
  kind: CaseExploreFilterKind.Range;
  /** Field id, e.g. `PROCESSRUNS.STARTTIMEUTC` */
  field: string;
  /** Lower bound, inclusive. Left open when omitted */
  start?: number | Date;
  /** Upper bound, exclusive unless `includeEnd` is set. Left open when omitted */
  end?: number | Date;
  /** Match rows equal to `end` too. Defaults to `false` */
  includeEnd?: boolean;
  /** Match the rows outside the range instead. Rows where the field is unset then match too */
  invert?: boolean;
}

/**
 * Matches rows whose field holds `pattern`, at its start unless `match` says otherwise.
 *
 * @internal
 */
export interface CaseExploreSearchFilter {
  kind: CaseExploreFilterKind.Search;
  /** Field id, e.g. `PROCESSRUNS.CASETITLE` */
  field: string;
  /** Text to look for */
  pattern: string;
  /** Where to look for `pattern`. Defaults to the start of the text */
  match?: CaseExploreSearchMatch;
}

/**
 * A filter in a case explore query.
 *
 * @internal
 */
export type CaseExploreFilter = CaseExploreValueFilter | CaseExploreRangeFilter | CaseExploreSearchFilter;

/**
 * Orders the result by a field.
 *
 * @internal
 */
export interface CaseExploreSort {
  /** Field id, or the `id` of an aggregate in the same query */
  field: string;
  direction: CaseExploreSortDirection;
}

/**
 * A stored measure computed per group.
 *
 * @internal
 */
export interface CaseExploreMeasureAggregate {
  /** Key the measure is returned under in each row */
  id: string;
  /** Stored measure name, e.g. `PROCESSRUNS.CASE_COUNT` or `ELEMENTRUNS.TASK_COUNT` */
  measureRef: string;
}

/**
 * A count of the rows in each group that pass its own filters. They apply on top of the query's
 * filters, so one query can count several subsets of the same rows.
 *
 * @internal
 */
export interface CaseExploreCountAggregate {
  /**
   * Key the count is returned under in each row. Use a name without a dot; a query filter whose
   * `field` is this `id` then applies to the count, after grouping
   */
  id: string;
  /** Field id to count, e.g. `PROCESSRUNS.CASEINSTANCEID`. Rows where it is unset are not counted */
  countField: string;
  /** Filters a row must pass to be counted, all of them */
  filters: CaseExploreFilter[];
}

/**
 * A value computed per group.
 *
 * @internal
 */
export type CaseExploreAggregate = CaseExploreMeasureAggregate | CaseExploreCountAggregate;

/**
 * A case explore query.
 *
 * Field ids are `<TABLE>.<COLUMN>`: `PROCESSRUNS` holds one row per case status change and
 * `ELEMENTRUNS` one row per stage or task status change, so filter `ISLATEST` to `'1'` to read
 * only the current state.
 *
 * @internal
 */
export interface CaseExploreQuery {
  /** Field ids to group by. Each distinct combination is one row */
  groupBy: string[];
  /** Measures to compute per group */
  aggregates?: CaseExploreAggregate[];
  /** Outer array is OR groups, inner array is AND within a group */
  filters?: CaseExploreFilter[][];
  /** Sort order, applied in sequence */
  sort?: CaseExploreSort[];
  /** Maximum rows to return. Ignored when paginating — `pageSize` takes its place */
  limit?: number;
}

/**
 * One row of a case explore result, keyed by field id or aggregate `id`.
 * A field the tenant's schema does not carry is absent.
 *
 * @internal
 */
export type CaseExploreResponse = {
  [fieldId: string]: string | number | boolean | null;
};

/**
 * Options for reading the case explore schema.
 *
 * @internal
 */
export interface CaseExploreSchemaOptions {
  /** Limit the custom variable fields to one case process. All processes' variables are listed when omitted */
  processKey?: string;
}

/**
 * What a case explore query can name on this tenant.
 *
 * @internal
 */
export interface CaseExploreSchema {
  /** Field ids to group, filter and sort by, e.g. `PROCESSRUNS.STATUS` */
  fields: string[];
  /** Stored measures for an aggregate's `measureRef`, e.g. `PROCESSRUNS.CASE_COUNT` */
  measures: string[];
}
