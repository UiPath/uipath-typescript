import { LLMOPS_BASE } from '../base';

/**
 * Traces Service Endpoints
 */
export const TRACES_ENDPOINTS = {
  /** GET spans for a trace (OTEL format). Query params: traceId, pageSize, agentId, isHistorical */
  GET_BY_TRACE_ID: `${LLMOPS_BASE}/api/Traces/v2/spans/otel`,

  /** POST specific spans by ID. traceId in query via params, spanIds array in body */
  POST_BY_IDS: `${LLMOPS_BASE}/api/Traces/v2/spans/otel/byIds`,

  /** GET the spans of a process trace the caller may view. Query params: traceId, pageSize */
  GET_PROCESS_SPANS: `${LLMOPS_BASE}/api/Traces/v3/spans/process`,
} as const;
