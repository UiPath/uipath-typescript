import { BaseService } from '../../base';
import { pascalToCamelCaseKeys } from '@/utils/transform';
import { createHeaders } from '@/utils/http/headers';
import { UIPATH_TRACE_TOKENS } from '@/utils/constants/headers';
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
} from '@/models/observability/traces/traces.types';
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
  NO_FOLDER_KEY,
  PROCESS_SPANS_PAGE_SIZE,
} from '@/models/observability/traces/traces.constants';
import {
  RawSpanOtelResponse,
  RawSpanOtelPageResponse,
  NormalizedProcessSpan,
  RawProcessSpan,
  RawProcessSpanPageResponse,
} from '@/models/observability/traces/traces.internal-types';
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

/** The enum value the API sent, as an integer code or by name. Undefined when the SDK does not know it. */
function toEnum<T extends string>(codes: Record<number, T>, value: number | string): T | undefined {
  return typeof value === 'number' ? codes[value] : Object.values(codes).find(name => name === value);
}

export class TracesService extends BaseService implements TracesServiceModel {

  private transformSpan(raw: RawSpanOtelResponse | NormalizedProcessSpan): SpanGetResponse {
    const { Attributes, ExpiryTimeUtc, Attachments, ...rest } = raw;
    const base = pascalToCamelCaseKeys(rest);

    return {
      ...base,
      attributes: Attributes,
      expiredTime: ExpiryTimeUtc,
      status: toEnum(SpanStatusMap, raw.Status ?? SpanStatus.Unset) ?? SpanStatus.Unset,
      source: raw.Source == null ? null : (toEnum(SpanSourceMap, raw.Source) ?? null),
      verbosityLevel: raw.VerbosityLevel == null ? null : (toEnum(SpanVerbosityLevelMap, raw.VerbosityLevel) ?? null),
      executionType: raw.ExecutionType == null ? null : (toEnum(SpanExecutionTypeMap, raw.ExecutionType) ?? null),
      permissionStatus: raw.PermissionStatus == null ? null : (toEnum(SpanPermissionStatusMap, raw.PermissionStatus) ?? null),
      attachments: Attachments ? Attachments.map(a => ({
        provider: toEnum(SpanAttachmentProviderMap, a.Provider) ?? SpanAttachmentProvider.Orchestrator,
        id: a.Id,
        fileName: a.FileName,
        mimeType: a.MimeType,
        direction: toEnum(SpanAttachmentDirectionMap, a.Direction) ?? SpanAttachmentDirection.None,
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
    return spans.map(span => this.transformSpan(span));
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
    return spans.map(span => this.transformSpan(span));
  }

  @track('Traces.GetProcessSpans')
  async getProcessSpans(traceId: string, options?: TracesGetProcessSpansOptions): Promise<PaginatedResponse<SpanGetResponse>> {
    if (!traceId) throw new ValidationError({ message: 'traceId is required for getProcessSpans' });

    const { pageSize = PROCESS_SPANS_PAGE_SIZE, continuationToken: token } =
      PaginationHelpers.validatePaginationOptions(options ?? {}, PaginationType.TOKEN);

    let nextToken: string | null = null;
    const response = await this.get<RawProcessSpanPageResponse>(TRACES_ENDPOINTS.GET_PROCESS_SPANS, {
      // This route takes trace ids in the OTEL form, without dashes
      params: { traceId: traceId.replace(DASH_REGEX, ''), pageSize: Math.min(pageSize, PROCESS_SPANS_PAGE_SIZE) },
      headers: createHeaders({ [UIPATH_TRACE_TOKENS]: token }),
      onResponseHeaders: headers => { nextToken = headers.get(UIPATH_TRACE_TOKENS); },
    });
    // A token that does not advance would only fetch the same page again
    const hasMore = !!nextToken && nextToken !== LAST_TRACE_PAGE_TOKEN && nextToken !== token;

    return PaginationManager.createPaginatedResponse(
      { pageInfo: { hasMore, pageSize, continuationToken: nextToken ?? undefined }, type: PaginationType.TOKEN },
      (response.data?.Spans ?? []).map(span => this.transformSpan(this.normalizeProcessSpan(span)))
    );
  }

  /** Fills the gaps between a process span and the OTEL route's: encoded attributes and fields it does not send. */
  private normalizeProcessSpan(span: RawProcessSpan): NormalizedProcessSpan {
    return {
      ...span,
      Attributes: decodeAttributes(span.Attributes),
      FolderKey: span.FolderKey === NO_FOLDER_KEY ? null : span.FolderKey,
      AgentVersion: null,
      ExpiryTimeUtc: null,
    };
  }
}
