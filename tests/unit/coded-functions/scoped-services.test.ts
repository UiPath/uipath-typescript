import { describe, expect, it } from 'vitest';
import { invocationScoped } from '@/coded-functions';
import { TaskCatalogService } from '@/services/action-center/task-catalogs';
import { TaskService } from '@/services/action-center/tasks';
import { AgentHubService } from '@/services/agenthub/agenthub';
import { AgentService } from '@/services/agents/agents';
import { FeedbackService } from '@/services/agents/feedback/feedback';
import { MemoryService } from '@/services/agents/memory/memory';
import { ChoiceSetService } from '@/services/data-fabric/choicesets';
import { EntityService } from '@/services/data-fabric/entities';
import { DocumentUnderstanding } from '@/services/document-understanding/validation';
import { GovernanceService } from '@/services/governance/governance';
import { ConnectionsService } from '@/services/integration-service/connections/connections';
import { ConnectorsService } from '@/services/integration-service/connectors/connectors';
import { ElementsService } from '@/services/integration-service/elements/elements';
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

// The type test proves these services fit invocationScoped; this proves none of them holds a member
// that invocationScoped refuses when it builds the scoped service.

const SERVICES = [
  TaskCatalogService,
  TaskService,
  AgentHubService,
  AgentService,
  FeedbackService,
  MemoryService,
  ChoiceSetService,
  EntityService,
  DocumentUnderstanding,
  GovernanceService,
  ConnectionsService,
  ConnectorsService,
  ElementsService,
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

describe('invocationScoped on the SDK services', () => {
  it.each(SERVICES.map((Service) => [Service.name, Service] as const))('should scope %s', (_name, Service) => {
    expect(invocationScoped(Service)).toBeInstanceOf(Service);
  });
});
