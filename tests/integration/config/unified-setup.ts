import { UiPath } from '../../../src/core';
import {
  ChoiceSets,
  DataFabricDirectoryService,
  DataFabricRoleService,
  Entities,
} from '../../../src/services/data-fabric';
import { Tasks, TaskCatalogs } from '../../../src/services/action-center';
import { Assets, Buckets, Jobs, Queues, Processes } from '../../../src/services/orchestrator';
import { AttachmentService as Attachments } from '../../../src/services/orchestrator/attachments';
import {
  MaestroProcessesService,
  ProcessInstancesService,
  ProcessIncidentsService,
  CasesService,
  CaseInstancesService,
} from '../../../src/services/maestro';
import { Feedback } from '../../../src/services/agents/feedback';
import { Agents } from '../../../src/services/agents';
import { AgentMemory } from '../../../src/services/agents/memory';
import { AgentHub } from '../../../src/services/agenthub';
import { AgentTraces } from '../../../src/services/observability/traces/agent';
import { Traces } from '../../../src/services/observability/traces';
import { Decisions } from '../../../src/services/observability/traces/decisions';
import { Governance } from '../../../src/services/governance';
import { Notifications, Subscriptions } from '../../../src/services/notification';
import { ConversationalAgentService } from '../../../src/services/conversational-agent';
import { ConnectorsService } from '../../../src/services/integration-service/connectors/connectors';
import { ConnectionsService } from '../../../src/services/integration-service/connections/connections';
import { ElementsService } from '../../../src/services/integration-service/elements/elements';
import { Functions } from '../../../src/services/orchestrator/functions';
import { Folders } from '../../../src/services/orchestrator/folders';
import { FormTriggers } from '../../../src/services/orchestrator/triggers';
import { OrchestratorUsers } from '../../../src/services/orchestrator/users';
import { Settings } from '../../../src/services/platform/settings';
import { Directory } from '../../../src/services/platform/directory';
import { Groups } from '../../../src/services/platform/groups';
import { Roles } from '../../../src/services/platform/roles';
import { Users } from '../../../src/services/platform/users';
import { BusinessApps } from '../../../src/services/maestro/business-apps';
import { loadIntegrationConfig, IntegrationConfig, resolveAuthModes, AuthRequirement, AuthMode,
  resolveBaseUrl,
} from './test-config';
export { resolveAuthModes } from './test-config';
export type { AuthRequirement, AuthMode } from './test-config';
import { OntologyService } from '@/services/ontology/ontology';
import { BusinessRuleService } from '@/services/business-rules/business-rules';
import { UiPath as LegacyUiPath } from '../../../src/uipath';
import { afterAll, beforeAll, describe } from 'vitest';

// Re-export cleanup functions from cleanup.ts for convenience
export {
  cleanupTestTask,
  cleanupTestEntityRecords,
  cleanupTestProcessInstance,
  cleanupTestCaseInstance,
  cleanupTestBucketFile,
  cleanupAllTestResources,
  registerResource,
} from '../utils/cleanup';

/**
 * Unified services interface - same shape for both v1 and v2
 */
export interface TestServices {
  sdk: UiPath;
  entities: Entities;
  choiceSets: ChoiceSets;
  dataFabricRoles: DataFabricRoleService;
  dataFabricDirectory: DataFabricDirectoryService;
  tasks: Tasks;
  taskCatalogs?: TaskCatalogs;
  assets: Assets;
  buckets: Buckets;
  queues: Queues;
  jobs?: Jobs;
  attachments?: Attachments;
  processes: Processes;
  maestroProcesses: MaestroProcessesService;
  processInstances: ProcessInstancesService;
  processIncidents: ProcessIncidentsService;
  cases: CasesService;
  caseInstances: CaseInstancesService;
  feedback?: Feedback;
  memory?: AgentMemory;
  agentTraces?: AgentTraces;
  traces?: Traces;
  decisions?: Decisions;
  agents?: Agents;
  agentHub?: AgentHub;
  governance?: Governance;
  notifications?: Notifications;
  subscriptions?: Subscriptions;
  conversationalAgent?: ConversationalAgentService;
  integrationServiceConnectors?: ConnectorsService;
  integrationServiceConnections?: ConnectionsService;
  integrationServiceElements?: ElementsService;
  functions?: Functions;
  folders?: Folders;
  formTriggers?: FormTriggers;
  orchestratorUsers?: OrchestratorUsers;
  settings?: Settings;
  businessApps?: BusinessApps;
  platformUsers?: Users;
  platformRoles?: Roles;
  platformGroups?: Groups;
  platformDirectory?: Directory;
  ontologies?: OntologyService;
  businessRules?: BusinessRuleService;
}

/**
 * SDK initialization modes:
 * - 'v0': Legacy SDK (1.0-preview) - services accessed via SDK properties (sdk.tasks, sdk.entities, etc.)
 * - 'v1': Modular SDK (1.0 GA) - services instantiated directly with SDK (new Tasks(sdk), new Entities(sdk), etc.)
 */
export type InitMode = 'v0' | 'v1';


let servicesInstance: TestServices | null = null;
let testConfig: IntegrationConfig | null = null;
let currentMode: InitMode | null = null;
let currentAuthMode: AuthMode | null = null;

/**
 * Picks the bearer token for the requested auth mode.
 *
 * @throws {Error} If user-token auth is requested but no token is configured
 */
function resolveToken(config: IntegrationConfig, authMode: AuthMode): string {
  if (authMode === 'pat') {
    return config.secret;
  }

  if (!config.userToken) {
    throw new Error(
      'User-token auth was requested but UIPATH_USER_TOKEN is not set. Suites that ' +
      'require it must be declared with `describeIntegration(name, requirement, ...)` so they skip ' +
      'instead of failing when the token is unavailable.'
    );
  }

  return config.userToken;
}

/**
 * Creates services using V0 pattern (legacy SDK property access)
 */
function createV0Services(config: IntegrationConfig, token: string, baseUrl: string): TestServices {
  const sdk = new LegacyUiPath({
    baseUrl,
    orgName: config.orgName,
    tenantName: config.tenantName,
    secret: token,
  });

  if (!sdk.isAuthenticated()) {
    throw new Error('V0 SDK initialization failed: Authentication unsuccessful.');
  }

  // V0 pattern: services accessed via SDK properties
  // We wrap them to match the unified interface
  return {
    sdk: sdk as unknown as UiPath,
    entities: sdk.entities as unknown as Entities,
    choiceSets: sdk.entities.choicesets as unknown as ChoiceSets,
    dataFabricRoles: sdk.entities.roles as unknown as DataFabricRoleService,
    dataFabricDirectory: sdk.entities.directory as unknown as DataFabricDirectoryService,
    tasks: sdk.tasks as unknown as Tasks,
    assets: sdk.assets as unknown as Assets,
    buckets: sdk.buckets as unknown as Buckets,
    queues: sdk.queues as unknown as Queues,
    processes: sdk.processes as unknown as Processes,
    maestroProcesses: sdk.maestro.processes as unknown as MaestroProcessesService,
    processInstances: sdk.maestro.processes.instances as unknown as ProcessInstancesService,
    processIncidents: sdk.maestro.processes.incidents as unknown as ProcessIncidentsService,
    cases: sdk.maestro.cases as unknown as CasesService,
    caseInstances: sdk.maestro.cases.instances as unknown as CaseInstancesService,
  };
}

/**
 * Creates services using V1 pattern (modular instantiation)
 */
function createV1Services(config: IntegrationConfig, token: string, baseUrl: string): TestServices {
  const sdk = new UiPath({
    baseUrl,
    orgName: config.orgName,
    tenantName: config.tenantName,
    secret: token,
  });

  if (!sdk.isAuthenticated()) {
    throw new Error('V1 SDK initialization failed: Authentication unsuccessful.');
  }

  // V1 pattern: services instantiated directly with SDK
  return {
    sdk,
    entities: new Entities(sdk),
    choiceSets: new ChoiceSets(sdk),
    dataFabricRoles: new DataFabricRoleService(sdk),
    dataFabricDirectory: new DataFabricDirectoryService(sdk),
    tasks: new Tasks(sdk),
    taskCatalogs: new TaskCatalogs(sdk),
    assets: new Assets(sdk),
    buckets: new Buckets(sdk),
    queues: new Queues(sdk),
    jobs: new Jobs(sdk),
    attachments: new Attachments(sdk),
    processes: new Processes(sdk),
    maestroProcesses: new MaestroProcessesService(sdk),
    processInstances: new ProcessInstancesService(sdk),
    processIncidents: new ProcessIncidentsService(sdk),
    cases: new CasesService(sdk),
    caseInstances: new CaseInstancesService(sdk),
    feedback: new Feedback(sdk),
    memory: new AgentMemory(sdk),
    agentTraces: new AgentTraces(sdk),
    traces: new Traces(sdk),
    decisions: new Decisions(sdk),
    agents: new Agents(sdk),
    agentHub: new AgentHub(sdk),
    governance: new Governance(sdk),
    notifications: new Notifications(sdk),
    subscriptions: new Subscriptions(sdk),
    conversationalAgent: new ConversationalAgentService(sdk),
    integrationServiceConnectors: new ConnectorsService(sdk),
    integrationServiceConnections: new ConnectionsService(sdk),
    integrationServiceElements: new ElementsService(sdk),
    functions: new Functions(sdk),
    folders: new Folders(sdk),
    formTriggers: new FormTriggers(sdk),
    orchestratorUsers: new OrchestratorUsers(sdk),
    settings: new Settings(sdk),
    businessApps: new BusinessApps(sdk),
    platformUsers: new Users(sdk),
    platformRoles: new Roles(sdk),
    platformGroups: new Groups(sdk),
    platformDirectory: new Directory(sdk),
    ontologies: new OntologyService(sdk),
    businessRules: new BusinessRuleService(sdk),
  };
}

/**
 * Initialize services in the specified init mode and auth mode.
 *
 * The cached instance is keyed on both — a suite running under one credential
 * must never be handed the SDK built for the other.
 */
export async function initializeServices(
  mode: InitMode,
  authMode: AuthMode,
): Promise<TestServices> {
  if (servicesInstance && currentMode === mode && currentAuthMode === authMode) {
    return servicesInstance;
  }

  testConfig = loadIntegrationConfig();
  currentMode = mode;
  currentAuthMode = authMode;

  const token = resolveToken(testConfig, authMode);
  const baseUrl = resolveBaseUrl(testConfig, authMode);

  if (mode === 'v0') {
    servicesInstance = createV0Services(testConfig, token, baseUrl);
  } else {
    servicesInstance = createV1Services(testConfig, token, baseUrl);
  }

  return servicesInstance;
}

/**
 * Get the current services instance
 */
export function getServices(): TestServices {
  if (!servicesInstance) {
    throw new Error(
      'Services not initialized. Call initializeServices() or use setupUnifiedTests() first.'
    );
  }
  return servicesInstance;
}

/**
 * Get the test configuration
 */
export function getTestConfig(): IntegrationConfig {
  if (!testConfig) {
    testConfig = loadIntegrationConfig();
  }
  return testConfig;
}

/**
 * Get the current initialization mode
 */
export function getCurrentMode(): InitMode | null {
  return currentMode;
}

/**
 * Get the credential the current services instance authenticates with
 */
export function getCurrentAuthMode(): AuthMode | null {
  return currentAuthMode;
}

/**
 * Credential and host for the running cell, for tests that bypass the SDK and
 * use a raw `fetch`. Reading `config` directly picks what is *configured* rather
 * than what this cell is *using*, which sends the wrong token once a suite runs
 * under both. Safe from a suite's `afterAll` — `cleanupServices()` runs last.
 */
export function getActiveAuth(): { token: string; baseUrl: string } {
  const authMode = getCurrentAuthMode();
  if (!authMode) {
    throw new Error(
      'No active credential. getActiveAuth() runs inside a cell, after the harness ' +
      'beforeAll has initialised services.'
    );
  }
  const config = getTestConfig();
  return { token: resolveToken(config, authMode), baseUrl: resolveBaseUrl(config, authMode) };
}

/**
 * Cleanup services
 */
export function cleanupServices(): void {
  servicesInstance = null;
  currentMode = null;
  currentAuthMode = null;
}

/**
 * Setup hooks for one cell: one init mode, one credential. Takes the resolved
 * credential so only `describeIntegration` decides it — resolving again here
 * would let the skip guard and the setup disagree.
 */
export function setupUnifiedTests(mode: InitMode, authMode: AuthMode): void {
  beforeAll(async () => {
    await initializeServices(mode, authMode);
  });

  afterAll(() => {
    cleanupServices();
  });
}

/** Extra knobs for {@link describeIntegration}. */
export interface DescribeIntegrationOptions {
  /** Skip regardless of credentials — disabled on purpose, or fixture-gated. */
  skip?: boolean;
  /** Per-suite timeout in ms, passed through to vitest. Applies to every cell. */
  timeout?: number;
}

/**
 * Declares a suite and expands it over init modes x credentials, naming cells
 * `[initMode][authMode]` so a failure says which credential failed. The
 * requirement drives the credentials, the host, and whether the suite is
 * collected; when nothing satisfies it the suite reports as skipped.
 *
 * @example
 * describeIntegration('Orchestrator Assets - Integration Tests', 'both', modes, () => { ... });
 * describeIntegration('Notifications - Integration Tests', 'user', modes, () => { ... });
 */
export function describeIntegration(
  name: string,
  requirement: AuthRequirement,
  modes: InitMode[],
  body: (mode: InitMode, authMode: AuthMode) => void,
  options: DescribeIntegrationOptions = {},
): void {
  const authModes = resolveAuthModes(requirement);
  const skip = options.skip === true || authModes.length === 0;

  // `describe.each([])` emits nothing, hiding the suite instead of marking it
  // skipped, so a skipped suite still needs a cell. Never used to authenticate.
  const placeholder: AuthMode = requirement === 'both' ? 'pat' : requirement;
  const effectiveAuthModes: AuthMode[] = authModes.length > 0 ? authModes : [placeholder];
  const cells: [InitMode, AuthMode][] = modes.flatMap(
    (mode) => effectiveAuthModes.map((authMode): [InitMode, AuthMode] => [mode, authMode]),
  );

  describe.skipIf(skip).each(cells)(
    `${name} [%s][%s]`,
    (mode, authMode) => {
      setupUnifiedTests(mode, authMode);
      body(mode, authMode);
    },
    options.timeout,
  );
}
