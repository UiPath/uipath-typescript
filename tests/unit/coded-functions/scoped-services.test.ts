import { describe, expect, it } from 'vitest';
import { invocationScoped } from '@/coded-functions';
import type { IUiPath } from '@/core/types';
import { UiPath } from '@/core/uipath';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { TaskCatalogService } from '@/services/action-center/task-catalogs';
import { TaskService } from '@/services/action-center/tasks';
import { AgentHubService } from '@/services/agenthub/agenthub';
import { AgentService } from '@/services/agents/agents';
import { FeedbackService } from '@/services/agents/feedback/feedback';
import { MemoryService } from '@/services/agents/memory/memory';
import { ExchangeService } from '@/services/conversational-agent/conversations/exchanges';
import { MessageService } from '@/services/conversational-agent/conversations/messages';
import { UserSettingsService } from '@/services/conversational-agent/user/user';
import { ChoiceSetService } from '@/services/data-fabric/choicesets';
import { DataFabricDirectoryService } from '@/services/data-fabric/directory';
import { EntityService } from '@/services/data-fabric/entities';
import { DataFabricRoleService } from '@/services/data-fabric/roles';
import { DocumentUnderstanding } from '@/services/document-understanding/validation';
import { GovernanceService } from '@/services/governance/governance';
import { ConnectionsService } from '@/services/integration-service/connections/connections';
import { ConnectorsService } from '@/services/integration-service/connectors/connectors';
import { ElementsService } from '@/services/integration-service/elements/elements';
import { BusinessAppsService } from '@/services/maestro/business-apps/business-apps';
import { CaseInstancesService } from '@/services/maestro/cases/case-instances';
import { CasesService } from '@/services/maestro/cases/cases';
import { ProcessIncidentsService } from '@/services/maestro/processes/process-incidents';
import { ProcessInstancesService } from '@/services/maestro/processes/process-instances';
import { MaestroProcessesService } from '@/services/maestro/processes/processes';
import { NotificationService } from '@/services/notification/notifications';
import { SubscriptionService } from '@/services/notification/subscriptions';
import { AgentTracesService } from '@/services/observability/traces/agent/agent';
import { DecisionsService } from '@/services/observability/traces/decisions/decisions';
import { TracesService } from '@/services/observability/traces/traces';
import { OntologyService } from '@/services/ontology/ontology';
import { AssetService } from '@/services/orchestrator/assets/assets';
import { AttachmentService } from '@/services/orchestrator/attachments/attachments';
import { BucketService } from '@/services/orchestrator/buckets/buckets';
import { OrchestratorDuModuleService } from '@/services/orchestrator/du-module/orchestrator-du-module';
import { FolderService } from '@/services/orchestrator/folders/folders';
import { FunctionService } from '@/services/orchestrator/functions/functions';
import { JobService } from '@/services/orchestrator/jobs/jobs';
import { ProcessService } from '@/services/orchestrator/processes/processes';
import { QueueService } from '@/services/orchestrator/queues/queues';
import { OrchestratorUserService } from '@/services/orchestrator/users/users';
import { PlatformDirectoryService } from '@/services/platform/directory/directory';
import { PlatformGroupService } from '@/services/platform/groups/groups';
import { PlatformRoleService } from '@/services/platform/roles/roles';
import { PlatformSettingService } from '@/services/platform/settings/settings';
import { PlatformUserService } from '@/services/platform/users/users';

// Each service must also scope at runtime: no member invocationScoped refuses, and no public field
// holding a function, which the type allows but the scoped service lacks.

const SERVICES: ReadonlyArray<new (client: IUiPath) => object> = [
  TaskCatalogService,
  TaskService,
  AgentHubService,
  AgentService,
  FeedbackService,
  MemoryService,
  ExchangeService,
  MessageService,
  UserSettingsService,
  ChoiceSetService,
  DataFabricDirectoryService,
  EntityService,
  DataFabricRoleService,
  DocumentUnderstanding,
  GovernanceService,
  ConnectionsService,
  ConnectorsService,
  ElementsService,
  BusinessAppsService,
  CaseInstancesService,
  CasesService,
  ProcessIncidentsService,
  ProcessInstancesService,
  MaestroProcessesService,
  NotificationService,
  SubscriptionService,
  AgentTracesService,
  DecisionsService,
  TracesService,
  OntologyService,
  AssetService,
  AttachmentService,
  BucketService,
  OrchestratorDuModuleService,
  FolderService,
  FunctionService,
  JobService,
  ProcessService,
  QueueService,
  OrchestratorUserService,
  PlatformDirectoryService,
  PlatformGroupService,
  PlatformRoleService,
  PlatformSettingService,
  PlatformUserService,
];

// Private, so no caller reaches them through a scoped service; each call runs on the invocation's own service.
const PRIVATE_FUNCTION_FIELDS: Readonly<Record<string, readonly string[]>> = {
  TaskService: ['processTaskParameters'],
};

describe('invocationScoped on the SDK services', () => {
  const client = new UiPath({
    baseUrl: TEST_CONSTANTS.BASE_URL,
    orgName: TEST_CONSTANTS.ORGANIZATION_ID,
    tenantName: TEST_CONSTANTS.TENANT_ID,
    secret: TEST_CONSTANTS.DEFAULT_ACCESS_TOKEN,
  });

  it.each(SERVICES.map((Service) => [Service.name, Service] as const))('should scope %s', (_name, Service) => {
    expect(invocationScoped(Service)).toBeInstanceOf(Service);
  });

  it.each(SERVICES.map((Service) => [Service.name, Service] as const))('should find no public field holding a function on %s', (name, Service) => {
    const fields = Object.entries(new Service(client))
      .filter(([field, value]) => typeof value === 'function' && !PRIVATE_FUNCTION_FIELDS[name]?.includes(field));

    expect(fields.map(([field]) => field)).toEqual([]);
  });
});
