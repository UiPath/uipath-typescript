/**
 * Internal types for the case explore query
 */

import type { CaseExploreFilterKind, CaseExploreSearchMatch, CaseExploreSortDirection } from './case-explore.types';

/** The type a filter compares a field as. */
export enum CaseExploreValueType {
  StringValues = 'StringValues',
  NumericValues = 'NumericValues',
  BooleanValues = 'BooleanValues',
  DateTimeValues = 'DateTimeValues',
}

/** Cell values as the query engine returns them. */
export type RawCaseExploreValue = string | number | boolean | null;

/** One column of a result. Row N is the Nth entry of every column's `values`. */
export interface RawCaseExploreColumn {
  values: RawCaseExploreValue[] | null;
  ungrouped: unknown;
  stackValues: unknown;
}

/** A result, keyed by field id or aggregate id. */
export type RawCaseExploreColumns = Record<string, RawCaseExploreColumn | undefined>;

/** Page state the engine reports when `page` and `pageSize` are sent. */
export interface RawCaseExplorePagination {
  page: number;
  pageSize: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

/** A paginated result: the columns move under `data`. */
export interface RawCaseExplorePagedResponse {
  data: RawCaseExploreColumns;
  pagination: RawCaseExplorePagination;
}

/** A value filter as the engine reads it. */
export interface RawCaseExploreValueFilter {
  Kind: CaseExploreFilterKind.Value;
  Type: CaseExploreValueType.StringValues | CaseExploreValueType.NumericValues | CaseExploreValueType.BooleanValues;
  Dimension: string;
  Values: (string | number | boolean | null)[];
  Invert?: boolean;
}

/** A range filter as the engine reads it. `null` leaves a bound open; `Inclusive` applies to `End` alone. */
export interface RawCaseExploreRangeFilter {
  Kind: CaseExploreFilterKind.Range;
  Type: CaseExploreValueType.NumericValues | CaseExploreValueType.DateTimeValues;
  Dimension: string;
  Range: { Start: number | string | null; End: number | string | null; Inclusive: boolean };
  Invert?: boolean;
}

/** A search filter as the engine reads it. */
export interface RawCaseExploreSearchFilter {
  Kind: CaseExploreFilterKind.Search;
  Dimension: string;
  Pattern: string;
  FilterType: CaseExploreSearchMatch;
}

export type RawCaseExploreFilter = RawCaseExploreValueFilter | RawCaseExploreRangeFilter | RawCaseExploreSearchFilter;

/** A stored measure as the engine reads it. */
export interface RawCaseExploreMeasureAggregate {
  id: string;
  measureRef: string;
}

/** A filtered count as the engine reads it: an expression tree whose nodes each need an id. */
export interface RawCaseExploreCountAggregate {
  id: string;
  expression: {
    type: 'aggregate';
    aggregation: 'COUNT';
    id: string;
    argument: { type: 'reference'; id: string; reference: string };
    filters: RawCaseExploreFilter[];
  };
}

/** The request body as the engine reads it. */
export interface RawCaseExploreQuery {
  groupBy: string[];
  aggregates: (RawCaseExploreMeasureAggregate | RawCaseExploreCountAggregate)[];
  filters: RawCaseExploreFilter[][];
  sort: { Field: string; Direction: CaseExploreSortDirection }[];
  limit?: number;
}

/** The parts of the schema answer the SDK reads: one entry per table. */
export interface RawCaseExploreInfoResponse {
  data: { fields?: { id: string }[] | null; measures?: { id: string }[] | null }[] | null;
}
