import { BaseService } from '../../base';
import { camelToPascalCaseKeys, pascalToCamelCaseKeys } from '../../../utils/transform';
import { createHeaders } from '@/utils/http/headers';
import { FOLDER_KEY, UIPATH_TRACE_TOKENS } from '@/utils/constants/headers';
import { PaginationHelpers } from '@/utils/pagination/helpers';
import { PaginationManager } from '@/utils/pagination/pagination-manager';
import { PaginationType } from '@/utils/pagination/internal-types';
import type { PaginatedResponse } from '@/utils/pagination';
import {
  SpanGetResponse,
  SpanStatus,
  SpanAttachmentProvider,
  SpanAttachmentDirection,
  TracesGetByIdOptions,
  TracesGetProcessSpansOptions,
} from '../../../models/observability/traces/traces.types';
import { TracesServiceModel } from '../../../models/observability/traces/traces.models';
import {
  SpanStatusMap,
  SpanSourceMap,
  SpanVerbosityLevelMap,
  SpanExecutionTypeMap,
  SpanPermissionStatusMap,
  SpanAttachmentProviderMap,
  SpanAttachmentDirectionMap,
  LAST_TRACE_PAGE_TOKEN,
  MAX_ATTRIBUTE_ENCODINGS,
  PROCESS_SPANS_PAGE_SIZE,
} from '../../../models/observability/traces/traces.constants';
import {
  RawSpanOtelResponse,
  RawSpanOtelPageResponse,
  RawProcessSpan,
  RawProcessSpanPageResponse,
} from '../../../models/observability/traces/traces.internal-types';
import { TRACES_ENDPOINTS } from '../../../utils/constants/endpoints';
import type { QueryParams } from '../../../models/common/request-spec';
import { track } from '../../../core/telemetry';
import { ValidationError } from '../../../core/errors';

const DASH_REGEX = /-/g;

/** Span attributes as an object. Text that is not JSON has no attributes to offer. */
function decodeAttributes(value: unknown): Record<string, unknown> {
  let decoded = value;
  try {
    for (let pass = 0; typeof decoded === 'string' && pass < MAX_ATTRIBUTE_ENCODINGS; pass++) {
      decoded = JSON.parse(decoded);
    }
  } catch (error) {
    console.warn(error);
    return {};
  }
  return typeof decoded === 'object' && decoded !== null ? { ...decoded } : {};
}

export class TracesService extends BaseService implements TracesServiceModel {

  private transformOtelSpan(raw: RawSpanOtelResponse): SpanGetResponse {
    const { Attributes, ExpiryTimeUtc, Attachments, ...rest } = raw;
    const base = pascalToCamelCaseKeys(rest);

    return {
      ...base,
      attributes: Attributes,
      expiredTime: ExpiryTimeUtc,
      status: SpanStatusMap[raw.Status] ?? SpanStatus.Unset,
      source: raw.Source == null ? null : (SpanSourceMap[raw.Source] ?? null),
      verbosityLevel: raw.VerbosityLevel == null ? null : (SpanVerbosityLevelMap[raw.VerbosityLevel] ?? null),
      executionType: raw.ExecutionType == null ? null : (SpanExecutionTypeMap[raw.ExecutionType] ?? null),
      permissionStatus: raw.PermissionStatus == null ? null : (SpanPermissionStatusMap[raw.PermissionStatus] ?? null),
      attachments: Attachments ? Attachments.map(a => ({
        provider: SpanAttachmentProviderMap[a.Provider] ?? SpanAttachmentProvider.Orchestrator,
        id: a.Id,
        fileName: a.FileName,
        mimeType: a.MimeType,
        direction: SpanAttachmentDirectionMap[a.Direction] ?? SpanAttachmentDirection.None,
      })) : null,
    };
  }

  @track('Traces.GetById')
  async getById(traceId: string, options?: TracesGetByIdOptions): Promise<SpanGetResponse[]> {
    if (!traceId) throw new ValidationError({ message: 'traceId is required for getById' });

    const { pageSize = 1000, agentId, includeExpiredSpans } = options ?? {};
    const params: QueryParams = { traceId, pageSize };
    if (agentId !== undefined) params.agentId = agentId;
    if (includeExpiredSpans !== undefined) params.isHistorical = includeExpiredSpans;

    const response = await this.get<RawSpanOtelPageResponse>(
      TRACES_ENDPOINTS.GET_BY_TRACE_ID,
      { params }
    );

    const spans = response.data?.Spans ?? [];
    return spans.map(span => this.transformOtelSpan(span));
  }

  @track('Traces.GetSpansByIds')
  async getSpansByIds(traceId: string, spanIds: string[]): Promise<SpanGetResponse[]> {
    if (!traceId) throw new ValidationError({ message: 'traceId is required for getSpansByIds' });

    const response = await this.post<RawSpanOtelResponse[]>(
      TRACES_ENDPOINTS.POST_BY_IDS,
      spanIds,
      { params: { traceId } },
    );

    const spans = response.data ?? [];
    return spans.map(span => this.transformOtelSpan(span));
  }

  @track('Traces.GetProcessSpans')
  async getProcessSpans(traceId: string, options?: TracesGetProcessSpansOptions): Promise<PaginatedResponse<SpanGetResponse>> {
    if (!traceId) throw new ValidationError({ message: 'traceId is required for getProcessSpans' });

    const { folderKey, ...paginationOptions } = options ?? {};
    const { pageSize = PROCESS_SPANS_PAGE_SIZE, continuationToken: token } =
      PaginationHelpers.validatePaginationOptions(paginationOptions, PaginationType.TOKEN);

    let nextToken: string | null | undefined;
    const response = await this.get<RawProcessSpanPageResponse>(TRACES_ENDPOINTS.GET_PROCESS_SPANS, {
      // This route takes trace ids in the OTEL form, without dashes
      params: { traceId: traceId.replace(DASH_REGEX, ''), pageSize: Math.min(pageSize, PROCESS_SPANS_PAGE_SIZE) },
      headers: createHeaders({ [FOLDER_KEY]: folderKey, [UIPATH_TRACE_TOKENS]: token }),
      onResponseHeaders: headers => { nextToken = headers.get(UIPATH_TRACE_TOKENS); },
    });
    const { Spans, spans, Tokens } = response.data ?? {};
    // Browsers hide a header the API does not expose, so the older copy in the body is the fallback
    nextToken ??= Tokens;
    // A token that does not advance would only fetch the same page again
    const hasMore = !!nextToken && nextToken !== LAST_TRACE_PAGE_TOKEN && nextToken !== token;

    return PaginationManager.createPaginatedResponse(
      { pageInfo: { hasMore, pageSize, continuationToken: nextToken ?? undefined }, type: PaginationType.TOKEN },
      (Spans ?? spans ?? []).map(span => this.transformOtelSpan(this.toOtelSpan(span)))
    );
  }

  /** Brings a process span to the OTEL route's shape: PascalCase keys and decoded attributes. */
  private toOtelSpan({ Attributes, attributes, ...rest }: RawProcessSpan): RawSpanOtelResponse {
    return { ...camelToPascalCaseKeys(rest), Attributes: decodeAttributes(Attributes ?? attributes) };
  }
}
