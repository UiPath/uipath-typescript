/**
 * UiPath TypeScript SDK
 *
 * A TypeScript SDK that enables programmatic interaction with UiPath Platform services.
 */

// Export core functionality
export { UiPath } from './uipath';
export type { UiPathSDKConfig, PartialUiPathConfig, BaseConfig, OAuthFields } from './core/config/sdk-config';
export { loadFromMetaTags } from './core/config/runtime';
export { env } from './core/env';
export type { UiPathEnvironment } from './core/env';

// Export all models
export * from './models/common';
export * from './models/data-fabric';
export * from './models/maestro';
export * from './models/orchestrator';
export * from './models/action-center';
export * from './models/conversational-agent';
export type { ResolveOptions, ResolveCreateRequest, ResolveSendRequest, ResolveWaitOptions, ResolveReceipt, ResolveMessage, ResolveSource, ResolveCitation, ResolveTurn } from './models/resolve/resolve.types';
export * from './models/resolve/resolve.models';
export * from './models/agents';
export * as DuFramework from './models/document-understanding/framework';
export * from './models/document-understanding/validation.types';
export * from './models/document-understanding/validation.models';
export * from './models/governance';
export * from './models/platform';
export * from './models/integration-service';
export * from './models/observability';
export * from './models/ontology';

// Export error handling functionality (public API only)
export * from './core/errors';
// Export utilities
export * from './utils/pagination';
export * from './utils/runtime';
export { httpRequest } from './utils/http/http-request';
export { wait } from './utils/http/fetch-with-retry';
export { trace } from './utils/tracing/trace';
export { execute } from './services/integration-service/execution/execution';
export { executeActivity } from './services/integration-service/execution/activity';
export { executeHttp } from './services/integration-service/execution/http-request';

// Export telemetry
export * from './core/telemetry';


