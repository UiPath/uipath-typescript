import { CaseGetAllResponse, CaseGetAllOptions, CaseGetTopRunCountResponse, CaseGetTopFaultedCountResponse, CaseGetTopDurationResponse, GetTopRunCountResponse, GetTopDurationResponse, ElementGetTopFailedCountResponse, IncidentTimelineResponse, InstanceStatusTimelineResponse, ElementStats, InstanceStats } from '../../../models/maestro';
import type { RawElementGetTopFailedCountResponse, RawInstanceStats } from '../../../models/maestro/insights.internal-types';
import { InstanceStatsMap } from '../../../models/maestro/insights.constants';
import { transformData } from '../../../utils/transform';
import type { CaseGetVariableDefinitionsOptions, CaseGetVariableDefinitionsResponse, MaestroProcessStatsRequest, TimelineOptions, TopQueryOptions } from '../../../models/maestro';
import { ProcessType } from '../../../models/maestro/cases.internal-types';
import type { RawCaseGetVariableDefinitionsResponse } from '@/models/maestro/cases.internal-types';
import { MAESTRO_ENDPOINTS } from '../../../utils/constants/endpoints';
import type { CasesServiceModel } from '../../../models/maestro/cases.models';
import { createCaseWithMethods, CaseGetAllWithMethodsResponse } from '../../../models/maestro/cases.models';
import { buildInsightsTopBody, buildInsightsTimelineBody, buildInsightsCommonBody } from '../insights';
import { BaseService } from '../../base';
import { track } from '../../../core/telemetry';
import { createParams } from '../../../utils/http/params';
import type { CaseExploreQuery, CaseExploreResponse } from '@/models/maestro/case-explore.types';
import type { RawCaseExploreColumns, RawCaseExplorePagedResponse } from '@/models/maestro/case-explore.internal-types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions, PaginationOptions, getLimitedPageSize } from '@/utils/pagination';
import { PaginationHelpers } from '@/utils/pagination/helpers';
import { PaginationManager } from '@/utils/pagination/pagination-manager';
import { PaginationType } from '@/utils/pagination/internal-types';
import { toWireExploreQuery, toExploreRows, isPagedExploreResponse } from './explore-helpers';
import { ServerError } from '@/core/errors';

/**
 * Service for interacting with UiPath Maestro Cases
 */
export class CasesService extends BaseService implements CasesServiceModel {
  @track('Cases.GetAll')
  async getAll(options?: CaseGetAllOptions): Promise<CaseGetAllWithMethodsResponse[]> {
    const params = createParams({
      processType: ProcessType.CaseManagement,
      processKey: options?.processKey,
      packageId: options?.packageId,
      startedTimeUtcStart: options?.startTime?.toISOString(),
      startedTimeUtcEnd: options?.endTime?.toISOString(),
    });

    const response = await this.get<{ processes: Omit<CaseGetAllResponse, 'name'>[] }>(
      MAESTRO_ENDPOINTS.PROCESSES.GET_ALL,
      { params }
    );

    // Extract processes array from response data and add name field
    const cases = response.data?.processes || [];
    return cases.map(caseItem => createCaseWithMethods({
      ...caseItem,
      name: this.extractCaseName(caseItem.packageId)
    }, this));
  }

  @track('Cases.GetTopRunCount')
  async getTopRunCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopRunCountResponse[]> {
    const { data } = await this.post<GetTopRunCountResponse[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_BY_RUN_COUNT,
      buildInsightsTopBody(startTime, endTime, true, options)
    );
    return (data ?? []).map(process => ({ ...process, name: this.extractCaseName(process.packageId) }));
  }

  @track('Cases.GetTopElementFailedCount')
  async getTopElementFailedCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<ElementGetTopFailedCountResponse[]> {
    const { data } = await this.post<RawElementGetTopFailedCountResponse[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.TOP_ELEMENTS_WITH_FAILURE,
      buildInsightsTopBody(startTime, endTime, true, options)
    );
    return (data ?? []).map(item => ({
      elementName: item.elementName,
      elementType: item.elementType,
      processKey: item.processKey,
      failedCount: item.count,
    }));
  }

  @track('Cases.GetInstanceStatusTimeline')
  async getInstanceStatusTimeline(
    startTime: Date,
    endTime: Date,
    options?: TimelineOptions,
  ): Promise<InstanceStatusTimelineResponse[]> {
    const { data } = await this.post<InstanceStatusTimelineResponse[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_STATUS_BY_DATE,
      buildInsightsTimelineBody(startTime, endTime, true, options),
    );
    return data ?? [];
  }

  @track('Cases.GetIncidentsTimeline')
  async getIncidentsTimeline(
    startTime: Date,
    endTime: Date,
    options?: TimelineOptions,
  ): Promise<IncidentTimelineResponse[]> {
    const { data } = await this.post<{ dataPoints?: IncidentTimelineResponse[] }>(
      MAESTRO_ENDPOINTS.INSIGHTS.INCIDENTS_BY_TIME_WINDOW,
      buildInsightsTimelineBody(startTime, endTime, true, options),
    );
    return data?.dataPoints ?? [];
  }

  @track('Cases.GetTopFaultedCount')
  async getTopFaultedCount(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopFaultedCountResponse[]> {
    const { data } = await this.post<GetTopRunCountResponse[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_WITH_FAILURE,
      buildInsightsTopBody(startTime, endTime, true, options)
    );
    return (data ?? []).map(item => ({
      packageId: item.packageId,
      processKey: item.processKey,
      faultedCount: item.runCount,
      name: this.extractCaseName(item.packageId),
    }));
  }

  @track('Cases.GetTopExecutionDuration')
  async getTopExecutionDuration(startTime: Date, endTime: Date, options?: TopQueryOptions): Promise<CaseGetTopDurationResponse[]> {
    const { data } = await this.post<GetTopDurationResponse[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.TOP_PROCESSES_BY_DURATION,
      buildInsightsTopBody(startTime, endTime, true, options)
    );
    return (data ?? []).map(process => ({ ...process, name: this.extractCaseName(process.packageId) }));
  }

  @track('Cases.GetElementStats')
  async getElementStats(request: MaestroProcessStatsRequest): Promise<ElementStats[]> {
    const { data } = await this.post<ElementStats[]>(
      MAESTRO_ENDPOINTS.INSIGHTS.ELEMENT_COUNT_BY_STATUS,
      buildInsightsCommonBody(request)
    );
    return data ?? [];
  }

  @track('Cases.GetInstanceStats')
  async getInstanceStats(request: MaestroProcessStatsRequest): Promise<InstanceStats> {
    const { data } = await this.post<RawInstanceStats>(
      MAESTRO_ENDPOINTS.INSIGHTS.INSTANCE_COUNT_BY_STATUS,
      buildInsightsCommonBody(request)
    );
    return transformData(data, InstanceStatsMap) as unknown as InstanceStats;
  }

  @track('Cases.GetVariableDefinitions')
  async getVariableDefinitions(
    processKey: string,
    options?: CaseGetVariableDefinitionsOptions
  ): Promise<CaseGetVariableDefinitionsResponse[]> {
    const { data } = await this.get<RawCaseGetVariableDefinitionsResponse>(
      MAESTRO_ENDPOINTS.INSIGHTS.CUSTOM_VARIABLE_LIST,
      { params: createParams({ processKey, packageVersion: options?.packageVersion }) }
    );
    return (data?.processes ?? []).map(({ eventTimeUtc, variables, ...definition }) => ({
      ...definition,
      eventTime: eventTimeUtc,
      variables: variables ?? {},
    }));
  }

  @track('Cases.Explore')
  async explore<T extends PaginationOptions = PaginationOptions>(
    query: CaseExploreQuery,
    options?: T
  ): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<CaseExploreResponse> : NonPaginatedResponse<CaseExploreResponse>> {
    type ExploreResult = T extends HasPaginationOptions<T> ? PaginatedResponse<CaseExploreResponse> : NonPaginatedResponse<CaseExploreResponse>;

    if (!PaginationHelpers.hasPaginationParameters(options)) {
      const { data } = await this.post<RawCaseExploreColumns>(MAESTRO_ENDPOINTS.INSIGHTS.CASE_EXPLORE, toWireExploreQuery(query));
      const result: NonPaginatedResponse<CaseExploreResponse> = { items: toExploreRows(data ?? {}) };
      return result as ExploreResult;
    }

    const { pageNumber, pageSize } = PaginationHelpers.validatePaginationOptions(options ?? {}, PaginationType.OFFSET);
    const page = pageNumber ?? 1;
    const limitedPageSize = getLimitedPageSize(pageSize);
    const { data } = await this.post<RawCaseExploreColumns | RawCaseExplorePagedResponse>(
      MAESTRO_ENDPOINTS.INSIGHTS.CASE_EXPLORE,
      toWireExploreQuery(query, limitedPageSize),
      { params: createParams({ page, pageSize: limitedPageSize }) }
    );

    // The engine answers a bare {} when the caller can view no case process. Any other answer without the page
    // wrapper cannot be paged, so it is an error rather than a page that silently drops rows.
    if (!isPagedExploreResponse(data) && Object.keys(data ?? {}).length > 0) {
      throw new ServerError({ message: 'The explore query answered a paginated request without page information' });
    }
    const paged = isPagedExploreResponse(data)
      ? data
      : { data: {}, pagination: { page, pageSize: limitedPageSize, hasNextPage: false } };

    const result = PaginationManager.createPaginatedResponse(
      {
        pageInfo: { hasMore: paged.pagination.hasNextPage, currentPage: page, pageSize: paged.pagination.pageSize },
        type: PaginationType.OFFSET,
      },
      toExploreRows(paged.data)
    );
    return result as ExploreResult;
  }

  /**
   * Extract a readable case name from the packageId
   * @param packageId - The full package identifier
   * @returns A human-readable case name
   * @private
   */
  private extractCaseName(packageId: string): string {
    // Check if packageId contains "CaseManagement."
    const caseManagementIndex = packageId.indexOf('CaseManagement.');

    if (caseManagementIndex !== -1) {
      // Extract everything after "CaseManagement."
      const afterCaseManagement = packageId.substring(caseManagementIndex + 'CaseManagement.'.length);

      // Replace hyphens with spaces for better readability
      return afterCaseManagement.replace(/-/g, ' ');
    }

    // If no "CaseManagement.", return the whole packageId
    return packageId;
  }
}
