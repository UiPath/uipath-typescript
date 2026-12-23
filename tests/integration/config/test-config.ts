import { config } from 'dotenv';
import path from 'path';

// Load environment variables from .env.integration
config({ path: path.resolve(__dirname, '../../.env.integration') });

export interface IntegrationConfig {
  baseUrl: string;
  /**
   * Base URL for suites authenticating with a user token. The CORS proxy in
   * front of `baseUrl` whitelists paths per service, which suites reaching
   * newer services would have to be added to; user-token suites therefore
   * talk to the platform host directly. Falls back to `baseUrl` when unset.
   */
  minterBaseUrl?: string;
  orgName: string;
  tenantName: string;
  tenantId?: string;
  secret: string;
  /**
   * User access token, minted by a browser login (Minter) rather than issued to
   * an external application. Required by services that reject PAT and
   * client-credentials tokens outright: everything under `insightsrtm_` (Agents,
   * Agent Memory, Agent Traces, Governance), `agenthub_` (LLM gateway), and the
   * notification service.
   * Unset by default — suites that need it skip rather than fail.
   */
  userToken?: string;
  timeout: number;
  skipCleanup: boolean;
  folderId?: string;
  folderKey?: string;
  folderPath?: string;
  maestroTestProcessKey?: string;
  /** Key of a published, enabled Form Trigger the test identity can read. */
  formTriggerKey?: string;
  /**
   * Process key of a statically-faulted Maestro process (faulted once ever, never run by
   * the suite). The incident read tests target it instead of the actively-faulting retry
   * fixture, so their reads never race an incident write — the first incidents read after
   * a write triggers a server-side re-aggregation that can exceed the test timeout.
   */
  maestroIncidentsProcessKey?: string;
  /**
   * Release key of a deployed case-management process used to self-seed a running case
   * instance via Orchestrator jobs. Must be a case process that stays Running after start
   * (e.g. one with a human task). The release key doubles as the Maestro processKey.
   */
  maestroCaseProcessKey?: string;
  /**
   * Release key of a deployed case-management process that runs to Completed without
   * human interaction (e.g. timer-driven). Used to seed reopenable instances — reopen
   * requires Completed status. Reopened instances do not re-complete on their own, so
   * tests must close them afterwards.
   */
  maestroCompletedCaseProcessKey?: string;
  orchestratorTestProcessKey?: string;
  dataFabricTestEntityId?: string;
  dataFabricTestFolderEntityId?: string;
  dataFabricTestChoiceSetId?: string;
  dataFabricTestAttachmentField?: string;
  // Cross-entity join fixture for the queryRecordsById join tests. All three
  // are required (the tests throw when any is missing); the join's base entity
  // is read from the queried entity itself, so it needs no config of its own.
  dataFabricTestJoinFieldName?: string;
  dataFabricTestJoinRelatedEntityName?: string;
  dataFabricTestJoinRelatedFieldName?: string;
  // Parent/child fixture for the upsert tests. Both are required, and the child must have
  // a foreign key to the parent.
  dataFabricTestTreeEntityName?: string;
  dataFabricTestTreeChildEntityName?: string;
  orchestratorAttachmentId?: string;
  /**
   * Name of a dedicated queue used by the queue item / transaction
   * integration tests (items are inserted into it). The write tests throw
   * when it is not configured, so they never mutate arbitrary queues.
   */
  queuesTestQueueName?: string;
  jobsTestFolderId?: string;
  tasksTestUserGroupId?: string;
  tasksTestUserId?: string;
  casTestAgentId?: string;
  casTestFolderId?: string;
  /**
   * Integration Service fixtures, all pointing at resources in the test tenant.
   * The connector key is required by Connectors and Execute; the connection id
   * by Connections, Connectors and Execute; the object name by Execute.
   */
  integrationServiceTestConnectorKey?: string;
  integrationServiceTestConnectionId?: string;
  integrationServiceTestObjectName?: string;
  /**
   * A connection on a connector that has events, for the Elements suite; it may be the
   * connection above. The object name is optional: Elements takes the first object listed
   * when it is unset.
   */
  integrationServiceTestElementsConnectorKey?: string;
  integrationServiceTestElementsConnectionId?: string;
  integrationServiceTestElementsObjectName?: string;
  integrationServiceTestElementsEventOperation?: string;
  /**
   * A connection on a connector that runs on the version 4 engine, and one of that connector's
   * activities to run. Required by the version 4 Execute tests.
   */
  integrationServiceTestV4ConnectorKey?: string;
  integrationServiceTestV4ConnectionId?: string;
  integrationServiceTestV4ScriptRef?: string;
  /**
   * Trace GUID used by the Agent Traces span tests. The trace must exist in the
   * test tenant and have at least one span; suites guard on it and throw when unset.
   */
  tracesTestTraceId?: string;
  functionsTestFolderId?: string;
  functionsTestFunctionName?: string;
  /** Name of a business rule deployed to the Business Rules service in `folderKey`. */
  businessRulesTestRuleName?: string;
  /**
   * GUID of the user whose platform settings the Platform suite reads and round-trips.
   * Required: settings are scoped to (organization, user), the user must belong to the
   * organization the test PAT authenticates against, and the SDK cannot derive the calling
   * user from a PAT.
   *
   * Named for `IDENTITY_TEST_USER_ID` / the `UIPATH_IDENTITY_TEST_USER_ID` repository secret,
   * which are already provisioned under that name and are not developer-facing.
   */
  identityTestUserId?: string;
  /**
   * GUID of a user account the Users suite MAY mutate — it is added to and removed
   * from throwaway test groups and has profile fields round-tripped (snapshot +
   * restore). Must be a non-critical account. `identityTestUserId` stays read-only.
   */
  identityMutableTestUserId?: string;
}

function isValidUrl(value: string): boolean {
  try {
    void new URL(value);
    return true;
  } catch {
    return false;
  }
}

function validateConfig(rawConfig: Record<string, unknown>): IntegrationConfig {
  const errors: string[] = [];

  if (typeof rawConfig.baseUrl !== 'string' || !isValidUrl(rawConfig.baseUrl)) {
    errors.push('  - baseUrl: UIPATH_BASE_URL must be a valid URL');
  }
  if (rawConfig.minterBaseUrl !== undefined &&
      (typeof rawConfig.minterBaseUrl !== 'string' || !isValidUrl(rawConfig.minterBaseUrl))) {
    errors.push('  - minterBaseUrl: MINTER_BASE_URL must be a valid URL when set');
  }
  if (typeof rawConfig.orgName !== 'string' || rawConfig.orgName.length === 0) {
    errors.push('  - orgName: UIPATH_ORG_NAME is required');
  }
  if (typeof rawConfig.tenantName !== 'string' || rawConfig.tenantName.length === 0) {
    errors.push('  - tenantName: UIPATH_TENANT_NAME is required');
  }
  if (typeof rawConfig.secret !== 'string' || rawConfig.secret.length === 0) {
    errors.push('  - secret: UIPATH_SECRET is required');
  }

  if (errors.length > 0) {
    throw new Error(
      `Integration test configuration is invalid:\n${errors.join('\n')}\n\n` +
      `Please ensure you have created a .env.integration file based on .env.integration.example ` +
      `and filled in all required values.`
    );
  }

  return {
    baseUrl: rawConfig.baseUrl as string,
    minterBaseUrl: typeof rawConfig.minterBaseUrl === 'string' ? rawConfig.minterBaseUrl : undefined,
    orgName: rawConfig.orgName as string,
    tenantName: rawConfig.tenantName as string,
    tenantId: typeof rawConfig.tenantId === 'string' ? rawConfig.tenantId : undefined,
    secret: rawConfig.secret as string,
    userToken: typeof rawConfig.userToken === 'string' && rawConfig.userToken.length > 0
      ? rawConfig.userToken
      : undefined,
    timeout: typeof rawConfig.timeout === 'number' && rawConfig.timeout > 0 ? rawConfig.timeout : 30000,
    skipCleanup: typeof rawConfig.skipCleanup === 'boolean' ? rawConfig.skipCleanup : false,
    folderId: typeof rawConfig.folderId === 'string' ? rawConfig.folderId : undefined,
    folderKey: typeof rawConfig.folderKey === 'string' ? rawConfig.folderKey : undefined,
    folderPath: typeof rawConfig.folderPath === 'string' ? rawConfig.folderPath : undefined,
    maestroTestProcessKey: typeof rawConfig.maestroTestProcessKey === 'string' ? rawConfig.maestroTestProcessKey : undefined,
    formTriggerKey: typeof rawConfig.formTriggerKey === 'string' ? rawConfig.formTriggerKey : undefined,
    maestroIncidentsProcessKey: typeof rawConfig.maestroIncidentsProcessKey === 'string' ? rawConfig.maestroIncidentsProcessKey : undefined,
    maestroCaseProcessKey: typeof rawConfig.maestroCaseProcessKey === 'string' ? rawConfig.maestroCaseProcessKey : undefined,
    maestroCompletedCaseProcessKey: typeof rawConfig.maestroCompletedCaseProcessKey === 'string' ? rawConfig.maestroCompletedCaseProcessKey : undefined,
    orchestratorTestProcessKey: typeof rawConfig.orchestratorTestProcessKey === 'string' ? rawConfig.orchestratorTestProcessKey : undefined,
    dataFabricTestEntityId: typeof rawConfig.dataFabricTestEntityId === 'string' ? rawConfig.dataFabricTestEntityId : undefined,
    dataFabricTestFolderEntityId: typeof rawConfig.dataFabricTestFolderEntityId === 'string' ? rawConfig.dataFabricTestFolderEntityId : undefined,
    dataFabricTestChoiceSetId: typeof rawConfig.dataFabricTestChoiceSetId === 'string' ? rawConfig.dataFabricTestChoiceSetId : undefined,
    dataFabricTestAttachmentField: typeof rawConfig.dataFabricTestAttachmentField === 'string' ? rawConfig.dataFabricTestAttachmentField : undefined,
    dataFabricTestJoinFieldName: typeof rawConfig.dataFabricTestJoinFieldName === 'string' ? rawConfig.dataFabricTestJoinFieldName : undefined,
    dataFabricTestJoinRelatedEntityName: typeof rawConfig.dataFabricTestJoinRelatedEntityName === 'string' ? rawConfig.dataFabricTestJoinRelatedEntityName : undefined,
    dataFabricTestJoinRelatedFieldName: typeof rawConfig.dataFabricTestJoinRelatedFieldName === 'string' ? rawConfig.dataFabricTestJoinRelatedFieldName : undefined,
    dataFabricTestTreeEntityName: typeof rawConfig.dataFabricTestTreeEntityName === 'string' ? rawConfig.dataFabricTestTreeEntityName : undefined,
    dataFabricTestTreeChildEntityName: typeof rawConfig.dataFabricTestTreeChildEntityName === 'string' ? rawConfig.dataFabricTestTreeChildEntityName : undefined,
    orchestratorAttachmentId: typeof rawConfig.orchestratorAttachmentId === 'string' ? rawConfig.orchestratorAttachmentId : undefined,
    queuesTestQueueName: typeof rawConfig.queuesTestQueueName === 'string' ? rawConfig.queuesTestQueueName : undefined,
    jobsTestFolderId: typeof rawConfig.jobsTestFolderId === 'string' ? rawConfig.jobsTestFolderId : undefined,
    tasksTestUserGroupId: typeof rawConfig.tasksTestUserGroupId === 'string' ? rawConfig.tasksTestUserGroupId : undefined,
    tasksTestUserId: typeof rawConfig.tasksTestUserId === 'string' ? rawConfig.tasksTestUserId : undefined,
    casTestAgentId: typeof rawConfig.casTestAgentId === 'string' ? rawConfig.casTestAgentId : undefined,
    casTestFolderId: typeof rawConfig.casTestFolderId === 'string' ? rawConfig.casTestFolderId : undefined,
    integrationServiceTestConnectorKey: typeof rawConfig.integrationServiceTestConnectorKey === 'string' ? rawConfig.integrationServiceTestConnectorKey : undefined,
    integrationServiceTestConnectionId: typeof rawConfig.integrationServiceTestConnectionId === 'string' ? rawConfig.integrationServiceTestConnectionId : undefined,
    integrationServiceTestObjectName: typeof rawConfig.integrationServiceTestObjectName === 'string' ? rawConfig.integrationServiceTestObjectName : undefined,
    integrationServiceTestElementsConnectorKey: typeof rawConfig.integrationServiceTestElementsConnectorKey === 'string' ? rawConfig.integrationServiceTestElementsConnectorKey : undefined,
    integrationServiceTestElementsConnectionId: typeof rawConfig.integrationServiceTestElementsConnectionId === 'string' ? rawConfig.integrationServiceTestElementsConnectionId : undefined,
    integrationServiceTestElementsObjectName: typeof rawConfig.integrationServiceTestElementsObjectName === 'string' ? rawConfig.integrationServiceTestElementsObjectName : undefined,
    integrationServiceTestElementsEventOperation: typeof rawConfig.integrationServiceTestElementsEventOperation === 'string' ? rawConfig.integrationServiceTestElementsEventOperation : undefined,
    integrationServiceTestV4ConnectorKey: typeof rawConfig.integrationServiceTestV4ConnectorKey === 'string' ? rawConfig.integrationServiceTestV4ConnectorKey : undefined,
    integrationServiceTestV4ConnectionId: typeof rawConfig.integrationServiceTestV4ConnectionId === 'string' ? rawConfig.integrationServiceTestV4ConnectionId : undefined,
    integrationServiceTestV4ScriptRef: typeof rawConfig.integrationServiceTestV4ScriptRef === 'string' ? rawConfig.integrationServiceTestV4ScriptRef : undefined,
    tracesTestTraceId: typeof rawConfig.tracesTestTraceId === 'string' ? rawConfig.tracesTestTraceId : undefined,
    functionsTestFolderId: typeof rawConfig.functionsTestFolderId === 'string' ? rawConfig.functionsTestFolderId : undefined,
    functionsTestFunctionName: typeof rawConfig.functionsTestFunctionName === 'string' ? rawConfig.functionsTestFunctionName : undefined,
    businessRulesTestRuleName: typeof rawConfig.businessRulesTestRuleName === 'string' ? rawConfig.businessRulesTestRuleName : undefined,
    identityTestUserId: typeof rawConfig.identityTestUserId === 'string' ? rawConfig.identityTestUserId : undefined,
    identityMutableTestUserId: typeof rawConfig.identityMutableTestUserId === 'string' ? rawConfig.identityMutableTestUserId : undefined,
  };
}

let cachedConfig: IntegrationConfig | null = null;

/**
 * Loads and validates integration test configuration from environment variables.
 * Configuration is cached after first load.
 *
 * @throws {Error} If required environment variables are missing or invalid
 * @returns {IntegrationConfig} Validated configuration object
 */
export function loadIntegrationConfig(): IntegrationConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const rawConfig = {
    baseUrl: process.env.UIPATH_BASE_URL,
    minterBaseUrl: process.env.MINTER_BASE_URL || undefined,
    orgName: process.env.UIPATH_ORG_NAME,
    tenantName: process.env.UIPATH_TENANT_NAME,
    tenantId: process.env.UIPATH_TENANT_ID || undefined,
    secret: process.env.UIPATH_SECRET,
    userToken: process.env.UIPATH_USER_TOKEN || undefined,
    timeout: process.env.INTEGRATION_TEST_TIMEOUT
      ? parseInt(process.env.INTEGRATION_TEST_TIMEOUT, 10)
      : 30000,
    skipCleanup: process.env.INTEGRATION_TEST_SKIP_CLEANUP === 'true',
    folderId: process.env.INTEGRATION_TEST_FOLDER_ID || undefined,
    folderKey: process.env.INTEGRATION_TEST_FOLDER_KEY || undefined,
    folderPath: process.env.INTEGRATION_TEST_FOLDER_PATH || undefined,
    maestroTestProcessKey: process.env.MAESTRO_TEST_PROCESS_KEY || undefined,
    formTriggerKey: process.env.INTEGRATION_TEST_FORM_TRIGGER_KEY || undefined,
    maestroIncidentsProcessKey: process.env.MAESTRO_TEST_INCIDENTS_PROCESS_KEY || undefined,
    maestroCaseProcessKey: process.env.MAESTRO_TEST_CASE_PROCESS_KEY || undefined,
    maestroCompletedCaseProcessKey: process.env.MAESTRO_TEST_COMPLETED_CASE_PROCESS_KEY || undefined,
    orchestratorTestProcessKey: process.env.ORCHESTRATOR_TEST_PROCESS_KEY || undefined,
    dataFabricTestEntityId: process.env.DATA_FABRIC_TEST_ENTITY_ID || undefined,
    dataFabricTestFolderEntityId: process.env.DATA_FABRIC_TEST_FOLDER_ENTITY_ID || undefined,
    dataFabricTestChoiceSetId: process.env.DATA_FABRIC_TEST_CHOICESET_ID || undefined,
    dataFabricTestAttachmentField: process.env.DATA_FABRIC_TEST_ATTACHMENT_FIELD || undefined,
    dataFabricTestJoinFieldName: process.env.DATA_FABRIC_TEST_JOIN_FIELD_NAME || undefined,
    dataFabricTestJoinRelatedEntityName: process.env.DATA_FABRIC_TEST_JOIN_RELATED_ENTITY_NAME || undefined,
    dataFabricTestJoinRelatedFieldName: process.env.DATA_FABRIC_TEST_JOIN_RELATED_FIELD_NAME || undefined,
    dataFabricTestTreeEntityName: process.env.DATA_FABRIC_TEST_TREE_ENTITY_NAME || undefined,
    dataFabricTestTreeChildEntityName: process.env.DATA_FABRIC_TEST_TREE_CHILD_ENTITY_NAME || undefined,
    orchestratorAttachmentId: process.env.ORCHESTRATOR_ATTACHMENT_ID || undefined,
    queuesTestQueueName: process.env.QUEUES_TEST_QUEUE_NAME || undefined,
    jobsTestFolderId: process.env.JOBS_TEST_FOLDER_ID || undefined,
    tasksTestUserGroupId: process.env.TASKS_TEST_USER_GROUP_ID || undefined,
    tasksTestUserId: process.env.TASKS_TEST_USER_ID || undefined,
    casTestAgentId: process.env.CAS_TEST_AGENT_ID || undefined,
    casTestFolderId: process.env.CAS_TEST_FOLDER_ID || undefined,
    integrationServiceTestConnectorKey: process.env.INTEGRATION_SERVICE_TEST_CONNECTOR_KEY || undefined,
    integrationServiceTestConnectionId: process.env.INTEGRATION_SERVICE_TEST_CONNECTION_ID || undefined,
    integrationServiceTestObjectName: process.env.INTEGRATION_SERVICE_TEST_OBJECT_NAME || undefined,
    integrationServiceTestElementsConnectorKey: process.env.INTEGRATION_SERVICE_TEST_ELEMENTS_CONNECTOR_KEY || undefined,
    integrationServiceTestElementsConnectionId: process.env.INTEGRATION_SERVICE_TEST_ELEMENTS_CONNECTION_ID || undefined,
    integrationServiceTestElementsObjectName: process.env.INTEGRATION_SERVICE_TEST_ELEMENTS_OBJECT_NAME || undefined,
    integrationServiceTestElementsEventOperation: process.env.INTEGRATION_SERVICE_TEST_ELEMENTS_EVENT_OPERATION || undefined,
    integrationServiceTestV4ConnectorKey: process.env.INTEGRATION_SERVICE_TEST_V4_CONNECTOR_KEY || undefined,
    integrationServiceTestV4ConnectionId: process.env.INTEGRATION_SERVICE_TEST_V4_CONNECTION_ID || undefined,
    integrationServiceTestV4ScriptRef: process.env.INTEGRATION_SERVICE_TEST_V4_SCRIPT_REF || undefined,
    tracesTestTraceId: process.env.TRACES_TEST_TRACE_ID || undefined,
    functionsTestFolderId: process.env.FUNCTIONS_TEST_FOLDER_ID || undefined,
    functionsTestFunctionName: process.env.FUNCTIONS_TEST_FUNCTION_NAME || undefined,
    businessRulesTestRuleName: process.env.BUSINESS_RULES_TEST_RULE_NAME || undefined,
    identityTestUserId: process.env.IDENTITY_TEST_USER_ID || undefined,
    identityMutableTestUserId: process.env.IDENTITY_MUTABLE_TEST_USER_ID || undefined,
  };

  cachedConfig = validateConfig(rawConfig);
  return cachedConfig;
}

/**
 * What a suite needs from its credential:
 * - 'pat'  — the external-application identity
 * - 'user' — a user access token (insightsrtm_, agenthub_, notification service)
 * - 'both' — either works; runs once under each configured credential
 */
export type AuthRequirement = 'pat' | 'user' | 'both';

/** The credential actually used for a run. */
export type AuthMode = 'pat' | 'user';

/**
 * Every configured credential satisfying the requirement; a suite runs once per
 * entry, and an empty array means it skips.
 *
 * Reads `process.env` directly and without side effects so it can run at
 * collection time. `INTEGRATION_AUTH_MODE=pat|user` narrows the result rather
 * than forcing it, so a suite needing the excluded credential skips.
 */
export function resolveAuthModes(requirement: AuthRequirement): AuthMode[] {
  const configured: AuthMode[] = [];
  if (process.env.UIPATH_SECRET) configured.push('pat');
  if (process.env.UIPATH_USER_TOKEN) configured.push('user');

  const wanted: AuthMode[] = requirement === 'both' ? ['pat', 'user'] : [requirement];

  const restriction = process.env.INTEGRATION_AUTH_MODE;
  const allowed = restriction === 'pat' || restriction === 'user'
    ? wanted.filter((mode) => mode === restriction)
    : wanted;

  return allowed.filter((mode) => configured.includes(mode));
}

/**
 * Host for a run. User-token cells use `MINTER_BASE_URL` when set — the default
 * host sits behind a CORS proxy that whitelists paths per service, and these
 * cells reach services missing from it.
 */
export function resolveBaseUrl(config: IntegrationConfig, authMode: AuthMode): string {
  return authMode === 'user' ? config.minterBaseUrl ?? config.baseUrl : config.baseUrl;
}

/**
 * Resets the cached configuration (useful for testing)
 */
export function resetConfigCache(): void {
  cachedConfig = null;
}
