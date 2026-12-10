import { readyMadeService } from '@/services/ready-made-service';
import { BaseService } from '../../base';
import { pascalToCamelCaseKeys } from '../../../utils/transform';
import {
  SpanGetResponse,
  SpanStatus,
  SpanAttachmentProvider,
  SpanAttachmentDirection,
  TracesGetByIdOptions,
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
} from '../../../models/observability/traces/traces.constants';
import {
  RawSpanOtelResponse,
  RawSpanOtelPageResponse,
} from '../../../models/observability/traces/traces.internal-types';
import { TRACES_ENDPOINTS } from '../../../utils/constants/endpoints';
import type { QueryParams } from '../../../models/common/request-spec';
import { track } from '../../../core/telemetry';
import { ValidationError } from '../../../core/errors';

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

}

/**
 * Ready-made Traces service. In a UiPath coded function, each call acts for the invocation
 * that makes it; elsewhere, it uses the configuration that `new UiPath()` loads.
 */
export const traces = /*#__PURE__*/ readyMadeService(TracesService);
