/**
 * Maestro Cases Models
 * Model classes for Maestro cases
 */

import { CaseGetAllResponse, CaseGetAllOptions, CaseGetTopRunCountResponse, CaseGetTopFaultedCountResponse, CaseGetTopDurationResponse, CaseGetVariableDefinitionsOptions, CaseGetVariableDefinitionsResponse } from './cases.types';
import { CaseExploreQuery, CaseExploreResponse } from './case-explore.types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions, PaginationOptions } from '@/utils/pagination';
import { TopQueryOptions, IncidentTimelineResponse, InstanceStatusTimelineResponse, TimelineOptions, ElementGetTopFailedCountResponse, ElementStats, InstanceStats, MaestroProcessStatsRequest } from './insights.types';

/**
 * Service for managing UiPath Maestro Cases
 *
 * UiPath Maestro Case Management describes solutions that help manage and automate the full flow of complex E2E scenarios.
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { Cases } from '@uipath/uipath-typescript/cases';
 *
 * const cases = new Cases(sdk);
 * const allCases = await cases.getAll();
 * ```
 */
export interface CasesServiceModel {
  /**
   * Get all case management processes with their instance statistics.
   *
   * Returns every case process with aggregated instance counts by status. Pass `options`
   * to narrow the results by process key, package, or the time range their instances started in.
   *
   * @param options - Optional filters (processKey, packageId, startTime, endTime)
   * @returns Promise resolving to an array of {@link CaseGetAllWithMethodsResponse}
   * @example
   * ```typescript
   * // Get all case management processes
   * const allCases = await cases.getAll();
   *
   * // Access case information
   * for (const caseProcess of allCases) {
   *   console.log(`Case Process: ${caseProcess.processKey}`);
   *   console.log(`Running instances: ${caseProcess.runningCount}`);
   *   console.log(`Completed instances: ${caseProcess.completedCount}`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Filter by package and the time range instances started in
   * const filtered = await cases.getAll({
   *   packageId: '<packageId>',
   *   startTime: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   endTime: new Date(),
   * });
   * ```
   */
  getAll(options?: CaseGetAllOptions): Promise<CaseGetAllWithMethodsResponse[]>;

  /**
   * Get the top 5 case processes ranked by run count within a time range.
   *
   * Returns an array of up to 5 case processes sorted by how many times they were executed,
   * useful for identifying the most active case processes in a given period.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional filters (packageId, processKey, version)
   * @returns Promise resolving to an array of {@link CaseGetTopRunCountResponse}
   * @example
   * ```typescript
   * import { Cases } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Get top case processes by run count for the last 7 days
   * const topProcesses = await cases.getTopRunCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date()
   * );
   *
   * for (const process of topProcesses) {
   *   console.log(`${process.packageId}: ${process.runCount} runs`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Get top case processes by run count for a specific package
   * const filtered = await cases.getTopRunCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date(),
   *   { packageId: '<packageId>' }
   * );
   * ```
   */
  getTopRunCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopRunCountResponse[]>;

  /**
   * Get the top 10 case processes ranked by failure count within a time range.
   *
   * Returns an array of up to 10 case processes sorted by how many instances faulted,
   * useful for identifying the most error-prone case processes in a given period.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional filters (packageId, processKey, version)
   * @returns Promise resolving to an array of {@link CaseGetTopFaultedCountResponse}
   * @example
   * ```typescript
   * import { Cases } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Get top case processes by faulted count for the last 7 days
   * const topFailing = await cases.getTopFaultedCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date()
   * );
   *
   * for (const process of topFailing) {
   *   console.log(`${process.packageId}: ${process.faultedCount} failures`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Get top case processes by faulted count for a specific package
   * const filtered = await cases.getTopFaultedCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date(),
   *   { packageId: '<packageId>' }
   * );
   * ```
   */
  getTopFaultedCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopFaultedCountResponse[]>;

  /**
   * Get the top 10 BPMN elements ranked by failure count within a time range.
   *
   * Returns an array of up to 10 elements sorted by how many times they failed,
   * useful for identifying the most error-prone activities in case processes.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional filters (packageId, processKey, version)
   * @returns Promise resolving to an array of {@link ElementGetTopFailedCountResponse}
   * @example
   * ```typescript
   * import { Cases } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Get top failing elements for the last 7 days
   * const topFailing = await cases.getTopElementFailedCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date()
   * );
   *
   * for (const element of topFailing) {
   *   console.log(`${element.elementName} (${element.elementType}): ${element.failedCount} failures`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Get top failing elements for a specific process
   * const filtered = await cases.getTopElementFailedCount(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date(),
   *   { processKey: '<processKey>' }
   * );
   * ```
   */
  getTopElementFailedCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<ElementGetTopFailedCountResponse[]>;

  /**
   * Get all instances status counts aggregated by date for case management processes.
   *
   * Returns time-grouped counts of case instances grouped by status (Completed, Faulted, Cancelled),
   * useful for rendering time-series charts. Use `groupBy` to control the time bucket size
   * (hour, day, or week) — defaults to day if not provided.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional settings for filtering and time bucket granularity
   * @returns Promise resolving to an array of {@link InstanceStatusTimelineResponse}
   *
   * @example
   * ```typescript
   * // Get daily instance status for the last 7 days
   * const now = new Date();
   * const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
   * const statuses = await cases.getInstanceStatusTimeline(sevenDaysAgo, now);
   *
   * for (const entry of statuses) {
   *   console.log(`${entry.startTime} — ${entry.status}: ${entry.count}`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * import { TimeInterval } from '@uipath/uipath-typescript/cases';
   *
   * // Get weekly breakdown
   * const statuses = await cases.getInstanceStatusTimeline(startTime, endTime, {
   *   groupBy: TimeInterval.Week,
   * });
   * ```
   *
   * @example
   * ```typescript
   * // Filter to a specific case process
   * const filtered = await cases.getInstanceStatusTimeline(startTime, endTime, {
   *   processKeys: ['<processKey>'],
   * });
   * ```
   *
   * @example
   * ```typescript
   * // Get all-time data (from Unix epoch to now)
   * const allTime = await cases.getInstanceStatusTimeline(new Date(0), new Date());
   * ```
   */
  getInstanceStatusTimeline(
    startTime: Date,
    endTime: Date,
    options?: TimelineOptions,
  ): Promise<InstanceStatusTimelineResponse[]>;

  /**
   * Get incident counts aggregated by time bucket for case management processes.
   *
   * Returns time-grouped counts of incidents that occurred within each bucket,
   * useful for rendering incident time-series charts. Use `groupBy` to control
   * the time bucket size (hour, day, or week) — defaults to day if not provided.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional settings for filtering and time bucket granularity
   * @returns Promise resolving to an array of {@link IncidentTimelineResponse}
   *
   * @example
   * ```typescript
   * // Get daily incident counts for the last 7 days
   * const now = new Date();
   * const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
   * const incidents = await cases.getIncidentsTimeline(sevenDaysAgo, now);
   *
   * for (const incident of incidents) {
   *   console.log(`${incident.startTime} → ${incident.endTime}: ${incident.count} incidents`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * import { TimeInterval } from '@uipath/uipath-typescript/cases';
   *
   * // Get weekly breakdown
   * const incidents = await cases.getIncidentsTimeline(startTime, endTime, {
   *   groupBy: TimeInterval.Week,
   * });
   * ```
   *
   * @example
   * ```typescript
   * // Filter to a specific case process
   * const filtered = await cases.getIncidentsTimeline(startTime, endTime, {
   *   processKeys: ['<processKey>'],
   * });
   * ```
   */
  getIncidentsTimeline(
    startTime: Date,
    endTime: Date,
    options?: TimelineOptions,
  ): Promise<IncidentTimelineResponse[]>;

  /**
   * Get the top 5 case processes ranked by total duration within a time range.
   *
   * Returns an array of up to 5 case processes sorted by their total execution time,
   * useful for identifying the longest-running case processes in a given period.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional filters (packageId, processKey, version)
   * @returns Promise resolving to an array of {@link CaseGetTopDurationResponse}
   * @example
   * ```typescript
   * import { Cases } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Get top case processes by duration for the last 7 days
   * const topProcesses = await cases.getTopExecutionDuration(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date()
   * );
   *
   * for (const process of topProcesses) {
   *   console.log(`${process.packageId}: ${process.duration}ms total`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Get top case processes by duration for a specific package
   * const filtered = await cases.getTopExecutionDuration(
   *   new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
   *   new Date(),
   *   { packageId: '<packageId>' }
   * );
   * ```
   */
  getTopExecutionDuration(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopDurationResponse[]>;

  /**
   * Get element stats for case instances
   *
   * Returns per-element execution counts (success, fail, terminated, paused, in-progress) and
   * duration percentile metrics (min, max, avg, p50, p95, p99) for BPMN elements within a case.
   *
   * @param request - Process scope + time range to aggregate over
   * @returns Promise resolving to an array of {@link ElementStats}
   * @example
   * ```typescript
   * // First, list cases to find the processKey, packageId, and available versions
   * const allCases = await cases.getAll();
   * const caseItem = allCases[0];
   *
   * // Get element metrics for that case
   * const elements = await cases.getElementStats({
   *   processKey: caseItem.processKey,
   *   packageId: caseItem.packageId,
   *   packageVersion: caseItem.packageVersions[0],
   *   startTime: new Date('2026-04-01'),
   *   endTime: new Date(),
   * });
   *
   * // Find elements with failures
   * const failedElements = elements.filter(e => e.failCount > 0);
   * for (const element of failedElements) {
   *   console.log(`Failed element: ${element.elementId}, failures: ${element.failCount}`);
   * }
   *
   * // Using bound method on a case — auto-fills processKey and packageId
   * const boundElements = await caseItem.getElementStats(
   *   new Date('2026-04-01'),
   *   new Date(),
   *   caseItem.packageVersions[0]
   * );
   * ```
   */
  getElementStats(request: MaestroProcessStatsRequest): Promise<ElementStats[]>;

  /**
   * Get instance stats for a case.
   *
   * Returns total instance counts broken down by status (running, completed, faulted, etc.)
   * and the average execution duration for all instances of a case within a time range.
   *
   * @param request - Process scope + time range to aggregate over
   * @returns Promise resolving to {@link InstanceStats}
   * @example
   * ```typescript
   * // First, list cases to find the processKey, packageId, and available versions
   * const allCases = await cases.getAll();
   * const caseItem = allCases[0];
   *
   * // Get instance status breakdown for that case
   * const counts = await cases.getInstanceStats({
   *   processKey: caseItem.processKey,
   *   packageId: caseItem.packageId,
   *   packageVersion: caseItem.packageVersions[0],
   *   startTime: new Date('2026-04-01'),
   *   endTime: new Date(),
   * });
   *
   * console.log(`Total: ${counts.totalCount}`);
   * console.log(`Completed: ${counts.completedCount}, Faulted: ${counts.faultedCount}`);
   *
   * // Using bound method on a case — auto-fills processKey and packageId
   * const boundCounts = await caseItem.getInstanceStats(
   *   new Date('2026-04-01'),
   *   new Date(),
   *   caseItem.packageVersions[0]
   * );
   * ```
   */
  getInstanceStats(request: MaestroProcessStatsRequest): Promise<InstanceStats>;

  /**
   * Get the variables tracked for a case process.
   *
   * Returns one entry for the version whose definitions were saved last, or for `packageVersion` when
   * given, listing its variables by name with their type and the element that sets them. The array is
   * empty when no variables are tracked.
   *
   * @param processKey - Key of the case process
   * @param options - Optional published version to read
   * @returns Promise resolving to an array of {@link CaseGetVariableDefinitionsResponse}
   * @example
   * ```typescript
   * // First, get case processes with cases.getAll()
   * const definitions = await cases.getVariableDefinitions('<processKey>');
   *
   * for (const [name, { variableType }] of Object.entries(definitions[0]?.variables ?? {})) {
   *   console.log(`${name} (${variableType})`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // A specific version, using the bound method on a case
   * const allCases = await cases.getAll();
   * const caseItem = allCases[0];
   * const definitions = await caseItem.getVariableDefinitions({ packageVersion: caseItem.packageVersions[0] });
   * ```
   */
  getVariableDefinitions(processKey: string, options?: CaseGetVariableDefinitionsOptions): Promise<CaseGetVariableDefinitionsResponse[]>;

  /**
   * Run an explore query over case and element runs.
   *
   * @internal
   *
   * Groups, filters and aggregates the case management data behind case dashboards, and returns one
   * row per group keyed by field id or aggregate `id`. For a signed-in user, results are limited to the
   * case processes the user has permission to view.
   *
   * Field ids are `<TABLE>.<COLUMN>`: `PROCESSRUNS` holds one row per case status change and
   * `ELEMENTRUNS` one row per stage or task status change, so filter `ISLATEST` to `'1'` to read the
   * current state only.
   *
   * @param query - Fields to group by, plus optional filters, aggregates, sort and limit
   * @param options - Pagination options. Pages report `hasNextPage` but no total count
   * @returns Promise resolving to {@link NonPaginatedResponse} of {@link CaseExploreResponse} rows without pagination options, or {@link PaginatedResponse} of {@link CaseExploreResponse} rows with them
   * @example
   * ```typescript
   * import { Cases, CaseExploreFilterKind } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Current status of every case
   * const { items } = await cases.explore({
   *   groupBy: ['PROCESSRUNS.CASEINSTANCEID', 'PROCESSRUNS.STATUS'],
   *   filters: [[{ kind: CaseExploreFilterKind.Value, field: 'PROCESSRUNS.ISLATEST', values: ['1'] }]],
   * });
   *
   * for (const row of items) {
   *   console.log(`${row['PROCESSRUNS.CASEINSTANCEID']}: ${row['PROCESSRUNS.STATUS']}`);
   * }
   * ```
   *
   * @example
   * ```typescript
   * import { Cases, CaseExploreFilterKind, CaseExploreSortDirection } from '@uipath/uipath-typescript/cases';
   * import type { CaseExploreQuery } from '@uipath/uipath-typescript/cases';
   *
   * const cases = new Cases(sdk);
   *
   * // Case count per status for one case process, largest first, 20 rows per page
   * const query: CaseExploreQuery = {
   *   groupBy: ['PROCESSRUNS.STATUS'],
   *   aggregates: [{ id: 'count', measureRef: 'PROCESSRUNS.CASE_COUNT' }],
   *   filters: [[
   *     { kind: CaseExploreFilterKind.Value, field: 'PROCESSRUNS.ISLATEST', values: ['1'] },
   *     { kind: CaseExploreFilterKind.Value, field: 'PROCESSRUNS.PROCESSKEY', values: ['<processKey>'] },
   *   ]],
   *   sort: [{ field: 'count', direction: CaseExploreSortDirection.Descending }],
   * };
   *
   * const page = await cases.explore(query, { pageSize: 20 });
   *
   * if (page.nextCursor) {
   *   const nextPage = await cases.explore(query, { cursor: page.nextCursor });
   *   console.log(nextPage.items);
   * }
   * ```
   */
  explore<T extends PaginationOptions = PaginationOptions>(
    query: CaseExploreQuery,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<CaseExploreResponse>
      : NonPaginatedResponse<CaseExploreResponse>
  >;
}

// Method interface that will be added to case objects
export interface CaseMethods {
  /**
   * Get element stats for this case
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param packageVersion - Package version to filter by
   * @returns Promise resolving to an array of {@link ElementStats}
   */
  getElementStats(startTime: Date, endTime: Date, packageVersion: string): Promise<ElementStats[]>;

  /**
   * Get instance stats for this case
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param packageVersion - Package version to filter by
   * @returns Promise resolving to {@link InstanceStats}
   */
  getInstanceStats(startTime: Date, endTime: Date, packageVersion: string): Promise<InstanceStats>;

  /**
   * Get instance status counts aggregated by date for this case process.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional settings for filtering and time bucket granularity (processKey is auto-captured from this case)
   * @returns Promise resolving to an array of {@link InstanceStatusTimelineResponse}
   */
  getInstanceStatusTimeline(startTime: Date, endTime: Date, options?: Omit<TimelineOptions, 'processKeys'>): Promise<InstanceStatusTimelineResponse[]>;

  /**
   * Get incident counts aggregated by time bucket for this case process.
   *
   * @param startTime - Start of the time range to query
   * @param endTime - End of the time range to query
   * @param options - Optional settings for filtering and time bucket granularity (processKey is auto-captured from this case)
   * @returns Promise resolving to an array of {@link IncidentTimelineResponse}
   */
  getIncidentsTimeline(startTime: Date, endTime: Date, options?: Omit<TimelineOptions, 'processKeys'>): Promise<IncidentTimelineResponse[]>;

  /**
   * Get the variables tracked for this case process, for the version saved last or for `packageVersion`.
   *
   * @param options - Optional published version to read
   * @returns Promise resolving to an array of {@link CaseGetVariableDefinitionsResponse}
   */
  getVariableDefinitions(options?: CaseGetVariableDefinitionsOptions): Promise<CaseGetVariableDefinitionsResponse[]>;
}

// Combined type for case data with methods
export type CaseGetAllWithMethodsResponse = CaseGetAllResponse & CaseMethods;

/**
 * Creates methods for a case object
 *
 * @param caseData - The case data (response from API)
 * @param service - The cases service instance
 * @returns Object containing case methods
 */
function createCaseMethods(caseData: CaseGetAllResponse, service: CasesServiceModel): CaseMethods {
  return {
    getElementStats(startTime: Date, endTime: Date, packageVersion: string): Promise<ElementStats[]> {
      if (!caseData.processKey) throw new Error('Process key is undefined');
      if (!caseData.packageId) throw new Error('Package ID is undefined');

      return service.getElementStats({
        processKey: caseData.processKey,
        packageId: caseData.packageId,
        packageVersion,
        startTime,
        endTime,
      });
    },
    getInstanceStats(startTime: Date, endTime: Date, packageVersion: string): Promise<InstanceStats> {
      if (!caseData.processKey) throw new Error('Process key is undefined');
      if (!caseData.packageId) throw new Error('Package ID is undefined');

      return service.getInstanceStats({
        processKey: caseData.processKey,
        packageId: caseData.packageId,
        packageVersion,
        startTime,
        endTime,
      });
    },
    getInstanceStatusTimeline(startTime: Date, endTime: Date, options?: Omit<TimelineOptions, 'processKeys'>): Promise<InstanceStatusTimelineResponse[]> {
      if (!caseData.processKey) throw new Error('Process key is undefined');

      return service.getInstanceStatusTimeline(startTime, endTime, { ...options, processKeys: [caseData.processKey] });
    },
    getIncidentsTimeline(startTime: Date, endTime: Date, options?: Omit<TimelineOptions, 'processKeys'>): Promise<IncidentTimelineResponse[]> {
      if (!caseData.processKey) throw new Error('Process key is undefined');

      return service.getIncidentsTimeline(startTime, endTime, { ...options, processKeys: [caseData.processKey] });
    },
    getVariableDefinitions(options?: CaseGetVariableDefinitionsOptions): Promise<CaseGetVariableDefinitionsResponse[]> {
      if (!caseData.processKey) throw new Error('Process key is undefined');

      return service.getVariableDefinitions(caseData.processKey, options);
    }
  };
}

/**
 * Creates an actionable case by combining API case data with operational methods.
 *
 * @param caseData - The case data from API
 * @param service - The cases service instance
 * @returns A case object with added methods
 */
export function createCaseWithMethods(
  caseData: CaseGetAllResponse,
  service: CasesServiceModel
): CaseGetAllWithMethodsResponse {
  const methods = createCaseMethods(caseData, service);
  return Object.assign({}, caseData, methods) as CaseGetAllWithMethodsResponse;
}
