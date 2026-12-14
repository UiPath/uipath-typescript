import { describe, expectTypeOf, it } from 'vitest';
import { invocationScoped } from '@/coded-functions';
import type { IUiPath } from '@/core/types';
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

// A service fits invocationScoped only while every public member returns a promise; a field holding
// an async function fits too, so scoped-services.test.ts catches that one.

describe('invocationScoped', () => {
  it('scopes every service a coded function can use without a client', () => {
    expectTypeOf(invocationScoped(TaskCatalogService)).toEqualTypeOf<TaskCatalogService>();
    expectTypeOf(invocationScoped(TaskService)).toEqualTypeOf<TaskService>();
    expectTypeOf(invocationScoped(AgentHubService)).toEqualTypeOf<AgentHubService>();
    expectTypeOf(invocationScoped(AgentService)).toEqualTypeOf<AgentService>();
    expectTypeOf(invocationScoped(FeedbackService)).toEqualTypeOf<FeedbackService>();
    expectTypeOf(invocationScoped(MemoryService)).toEqualTypeOf<MemoryService>();
    expectTypeOf(invocationScoped(ExchangeService)).toEqualTypeOf<ExchangeService>();
    expectTypeOf(invocationScoped(MessageService)).toEqualTypeOf<MessageService>();
    expectTypeOf(invocationScoped(UserSettingsService)).toEqualTypeOf<UserSettingsService>();
    expectTypeOf(invocationScoped(ChoiceSetService)).toEqualTypeOf<ChoiceSetService>();
    expectTypeOf(invocationScoped(DataFabricDirectoryService)).toEqualTypeOf<DataFabricDirectoryService>();
    expectTypeOf(invocationScoped(EntityService)).toEqualTypeOf<EntityService>();
    expectTypeOf(invocationScoped(DataFabricRoleService)).toEqualTypeOf<DataFabricRoleService>();
    expectTypeOf(invocationScoped(DocumentUnderstanding)).toEqualTypeOf<DocumentUnderstanding>();
    expectTypeOf(invocationScoped(GovernanceService)).toEqualTypeOf<GovernanceService>();
    expectTypeOf(invocationScoped(ConnectionsService)).toEqualTypeOf<ConnectionsService>();
    expectTypeOf(invocationScoped(ConnectorsService)).toEqualTypeOf<ConnectorsService>();
    expectTypeOf(invocationScoped(ElementsService)).toEqualTypeOf<ElementsService>();
    expectTypeOf(invocationScoped(BusinessAppsService)).toEqualTypeOf<BusinessAppsService>();
    expectTypeOf(invocationScoped(CaseInstancesService)).toEqualTypeOf<CaseInstancesService>();
    expectTypeOf(invocationScoped(CasesService)).toEqualTypeOf<CasesService>();
    expectTypeOf(invocationScoped(ProcessIncidentsService)).toEqualTypeOf<ProcessIncidentsService>();
    expectTypeOf(invocationScoped(ProcessInstancesService)).toEqualTypeOf<ProcessInstancesService>();
    expectTypeOf(invocationScoped(MaestroProcessesService)).toEqualTypeOf<MaestroProcessesService>();
    expectTypeOf(invocationScoped(NotificationService)).toEqualTypeOf<NotificationService>();
    expectTypeOf(invocationScoped(SubscriptionService)).toEqualTypeOf<SubscriptionService>();
    expectTypeOf(invocationScoped(AgentTracesService)).toEqualTypeOf<AgentTracesService>();
    expectTypeOf(invocationScoped(DecisionsService)).toEqualTypeOf<DecisionsService>();
    expectTypeOf(invocationScoped(TracesService)).toEqualTypeOf<TracesService>();
    expectTypeOf(invocationScoped(OntologyService)).toEqualTypeOf<OntologyService>();
    expectTypeOf(invocationScoped(AssetService)).toEqualTypeOf<AssetService>();
    expectTypeOf(invocationScoped(AttachmentService)).toEqualTypeOf<AttachmentService>();
    expectTypeOf(invocationScoped(BucketService)).toEqualTypeOf<BucketService>();
    expectTypeOf(invocationScoped(OrchestratorDuModuleService)).toEqualTypeOf<OrchestratorDuModuleService>();
    expectTypeOf(invocationScoped(FolderService)).toEqualTypeOf<FolderService>();
    expectTypeOf(invocationScoped(FunctionService)).toEqualTypeOf<FunctionService>();
    expectTypeOf(invocationScoped(JobService)).toEqualTypeOf<JobService>();
    expectTypeOf(invocationScoped(ProcessService)).toEqualTypeOf<ProcessService>();
    expectTypeOf(invocationScoped(QueueService)).toEqualTypeOf<QueueService>();
    expectTypeOf(invocationScoped(OrchestratorUserService)).toEqualTypeOf<OrchestratorUserService>();
    expectTypeOf(invocationScoped(PlatformDirectoryService)).toEqualTypeOf<PlatformDirectoryService>();
    expectTypeOf(invocationScoped(PlatformGroupService)).toEqualTypeOf<PlatformGroupService>();
    expectTypeOf(invocationScoped(PlatformRoleService)).toEqualTypeOf<PlatformRoleService>();
    expectTypeOf(invocationScoped(PlatformSettingService)).toEqualTypeOf<PlatformSettingService>();
    expectTypeOf(invocationScoped(PlatformUserService)).toEqualTypeOf<PlatformUserService>();
  });

  it('rejects a service with a member that answers without waiting', () => {
    class WithField {
      readonly folder = 'shared';
      constructor(private readonly client: IUiPath) {}
      async get(): Promise<string> { return this.folder; }
    }
    class WithSyncMethod {
      constructor(private readonly client: IUiPath) {}
      name(): string { return 'service'; }
    }
    class WithGetter {
      constructor(private readonly client: IUiPath) {}
      get folder(): string { return 'shared'; }
    }

    // @ts-expect-error a public field cannot wait for the invocation's client
    invocationScoped(WithField);
    // @ts-expect-error a synchronous method cannot wait for the invocation's client
    invocationScoped(WithSyncMethod);
    // @ts-expect-error a getter cannot wait for the invocation's client
    invocationScoped(WithGetter);
  });
});
