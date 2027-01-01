/**
 * Base path constants for different services
 */

export const ORCHESTRATOR_BASE = 'orchestrator_';
export const PIMS_BASE = 'pims_';
export const DATAFABRIC_BASE = 'datafabric_';
export const ONTOLOGY_BASE = 'ontology_';
export const IDENTITY_BASE = 'identity_';
/**
 * Identity API base for requests routed through {@link ApiClient}.
 *
 * The Identity API is routed at the **organization** level — its URLs do not include a
 * tenant segment (unlike most UiPath services). Compare {@link IDENTITY_BASE}, which is
 * used for the `connect/*` OAuth endpoints called directly against `baseUrl`.
 *
 * The `../` prefix relies on `URL` path normalization to collapse the tenant segment
 * that {@link ApiClient} unconditionally inserts (`{orgName}/{tenantName}/{path}`). Concretely,
 * `{orgName}/{tenantName}/../identity_/api/Setting` resolves to `{orgName}/identity_/api/Setting`.
 *
 * Do NOT remove the leading `../`.
 */
export const IDENTITY_API_BASE = `../${IDENTITY_BASE}`;
/**
 * Authorization service (platform roles) base. Routed at the **organization**
 * level — its URLs do not include a tenant segment (unlike most UiPath services).
 *
 * The `../` prefix relies on `URL` path normalization to collapse the tenant segment
 * that {@link ApiClient} unconditionally inserts (`{orgName}/{tenantName}/{path}`). Concretely,
 * `{orgName}/{tenantName}/../pap_/api/roles` resolves to `{orgName}/pap_/api/roles`.
 *
 * Do NOT remove the leading `../`.
 */
export const AUTHORIZATION_BASE = '../pap_';
/**
 * Organization management base. Routed at the **organization** level, so the `../` prefix drops
 * the tenant segment {@link ApiClient} inserts; see {@link IDENTITY_API_BASE}. Do NOT remove it.
 */
export const ORGANIZATION_BASE = '../organization_';
export const AUTOPILOT_BASE = 'autopilotforeveryone_';
export const LLMOPS_BASE = 'llmopstenant_';
export const INSIGHTS_RTM_BASE = 'insightsrtm_';
/**
 * AgentHub LLM gateway base. Chat completions are addressed relative to the
 * caller's Automation Cloud host (`agenthub_/llm/api/...`).
 */
export const AGENTHUB_LLM_BASE = 'agenthub_/llm/api';
/**
 * Document Understanding framework base. The validation-framework API is addressed
 * relative to the caller's Automation Cloud host (`du_/api/framework/...`).
 */
export const DU_FRAMEWORK_BASE = 'du_/api/framework';
/**
 * Notification service base. The notification service is routed at the **organization**
 * level — its URLs do not include a tenant segment (unlike most UiPath services).
 *
 * The `../` prefix relies on `URL` path normalization to collapse the tenant segment
 * that {@link ApiClient} unconditionally inserts (`{orgName}/{tenantName}/{path}`). Concretely,
 * `{orgName}/{tenantName}/../notificationservice_/...` resolves to `{orgName}/notificationservice_/...`.
 *
 * Do NOT remove the leading `../`. See real-API curl confirmation in the PR description.
 */
export const NOTIFICATION_BASE = '../notificationservice_';
export const CONNECTIONS_BASE = 'connections_';
export const ELEMENTS_BASE = 'elements_/v3/element';
export const ELEMENTS_V4_BASE = 'elements_/v4';
