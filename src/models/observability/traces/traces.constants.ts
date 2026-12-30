import {
  SpanAttachmentDirection,
  SpanAttachmentProvider,
  SpanExecutionType,
  SpanPermissionStatus,
  SpanSource,
  SpanStatus,
  SpanVerbosityLevel,
} from './traces.types';

/** Maps integer Status values from the otel API to {@link SpanStatus} enum values. */
export const SpanStatusMap: Record<number, SpanStatus> = {
  0: SpanStatus.Unset,
  1: SpanStatus.Ok,
  2: SpanStatus.Error,
  3: SpanStatus.Running,
  4: SpanStatus.Restricted,
  5: SpanStatus.Cancelled,
};

/** Maps integer Source values from the otel API to {@link SpanSource} enum values. */
export const SpanSourceMap: Record<number, SpanSource> = {
  0: SpanSource.Testing,
  1: SpanSource.Agents,
  2: SpanSource.ProcessOrchestration,
  3: SpanSource.ApiWorkflows,
  4: SpanSource.Robots,
  5: SpanSource.ConversationalAgentsService,
  6: SpanSource.IntegrationServiceTrigger,
  7: SpanSource.Playground,
  8: SpanSource.Governance,
  9: SpanSource.IXPUnstructuredAndComplexDocuments,
  10: SpanSource.CodedAgents,
  11: SpanSource.IXPCommunicationsMining,
  12: SpanSource.EnterpriseContextService,
  13: SpanSource.MCP,
  14: SpanSource.A2A,
  15: SpanSource.Serverless,
  16: SpanSource.DocumentUnderstanding,
  17: SpanSource.ActionCenter,
  18: SpanSource.LLMGateway,
  19: SpanSource.IntegrationService,
  20: SpanSource.CXAgents,
  21: SpanSource.BusinessRules,
  22: SpanSource.Case,
  23: SpanSource.Bpmn,
  24: SpanSource.Flow,
  26: SpanSource.ExternalAgents,
  27: SpanSource.Delegate,
  28: SpanSource.Apps,
};

/** Maps integer VerbosityLevel values from the otel API to {@link SpanVerbosityLevel} enum values. */
export const SpanVerbosityLevelMap: Record<number, SpanVerbosityLevel> = {
  0: SpanVerbosityLevel.Verbose,
  1: SpanVerbosityLevel.Trace,
  2: SpanVerbosityLevel.Information,
  3: SpanVerbosityLevel.Warning,
  4: SpanVerbosityLevel.Error,
  5: SpanVerbosityLevel.Critical,
  6: SpanVerbosityLevel.Off,
};

/** Maps integer ExecutionType values from the otel API to {@link SpanExecutionType} enum values. */
export const SpanExecutionTypeMap: Record<number, SpanExecutionType> = {
  0: SpanExecutionType.Debug,
  1: SpanExecutionType.Runtime,
};

/** Maps integer PermissionStatus values from the otel API to {@link SpanPermissionStatus} enum values. */
export const SpanPermissionStatusMap: Record<number, SpanPermissionStatus> = {
  0: SpanPermissionStatus.Allow,
  1: SpanPermissionStatus.PartialBlock,
  2: SpanPermissionStatus.Block,
};

/** Maps integer Provider values from the otel API to {@link SpanAttachmentProvider} enum values. */
export const SpanAttachmentProviderMap: Record<number, SpanAttachmentProvider> = {
  0: SpanAttachmentProvider.Orchestrator,
  1: SpanAttachmentProvider.LLMOps,
  2: SpanAttachmentProvider.IDP,
};

/** Maps integer Direction values from the otel API to {@link SpanAttachmentDirection} enum values. */
export const SpanAttachmentDirectionMap: Record<number, SpanAttachmentDirection> = {
  0: SpanAttachmentDirection.None,
  1: SpanAttachmentDirection.In,
  2: SpanAttachmentDirection.Out,
};

/** Spans per page of a process trace, and the most the API returns in one. */
export const PROCESS_SPANS_PAGE_SIZE = 500;

/** The continuation token the API sends with a trace's last page: base64 of `{}`. */
export const LAST_TRACE_PAGE_TOKEN = 'e30=';

/** Times span attributes may be JSON-encoded over: some sources encode them twice. */
export const MAX_ATTRIBUTE_ENCODINGS = 2;

/** The folder key the process trace route sends for a span that has no folder. */
export const NO_FOLDER_KEY = '00000000-0000-0000-0000-000000000000';
