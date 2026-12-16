import { UiPath as CoreUiPath } from '@/core';
import type { IUiPath } from '@/core/types';
import { TaskCatalogs, Tasks } from '@/services/action-center';
import { AgentHub } from '@/services/agenthub';
import { Agents } from '@/services/agents';
import { Feedback } from '@/services/agents/feedback';
import { AgentMemory } from '@/services/agents/memory';
import { ConversationalAgent, Exchanges, Messages, UserSettings } from '@/services/conversational-agent';
import { ChoiceSets, Entities } from '@/services/data-fabric';
import { DocumentUnderstanding } from '@/services/document-understanding';
import { Governance } from '@/services/governance';
import { Connections, Connectors, Elements } from '@/services/integration-service';
import { CaseInstances, Cases } from '@/services/maestro/cases';
import { MaestroProcesses, ProcessIncidents, ProcessInstances } from '@/services/maestro/processes';
import { Notifications, Subscriptions } from '@/services/notification';
import { AgentTraces, Decisions, Traces } from '@/services/observability/traces';
import { Ontologies } from '@/services/ontology';
import { Assets } from '@/services/orchestrator/assets';
import { Attachments } from '@/services/orchestrator/attachments';
import { Buckets } from '@/services/orchestrator/buckets';
import { OrchestratorDuModule } from '@/services/orchestrator/du-module';
import { Folders } from '@/services/orchestrator/folders';
import { Functions } from '@/services/orchestrator/functions';
import { Jobs } from '@/services/orchestrator/jobs';
import { Processes } from '@/services/orchestrator/processes';
import { Queues } from '@/services/orchestrator/queues';
import { OrchestratorUsers } from '@/services/orchestrator/users';
import { Directory } from '@/services/platform/directory';
import { Groups } from '@/services/platform/groups';
import { Roles } from '@/services/platform/roles';
import { Settings } from '@/services/platform/settings';
import { Users } from '@/services/platform/users';
import type { BaseService } from './base';

type ServiceConstructor<T extends BaseService> = new (client: IUiPath) => T;

/**
 * A UiPath client with a property for each service. The first read creates the
 * default instance for this client. Use a service constructor for custom options.
 *
 * In a coded function, create the client inside the handler and pass it to helpers
 * so each invocation uses its own credentials.
 *
 * @example
 * ```typescript
 * import { UiPath } from '@uipath/uipath-typescript/services';
 *
 * const sdk = new UiPath();
 * await sdk.initialize();
 * const connections = await sdk.connections.getAll();
 * ```
 */
export class UiPath extends CoreUiPath {
  readonly #services = new Map<ServiceConstructor<BaseService>, BaseService>();

  /**
   * AgentHub chat completions.
   * @internal
   */
  get agentHub(): AgentHub { return this.#service(AgentHub); }

  /**
   * Agent memory usage.
   * @experimental
   */
  get agentMemory(): AgentMemory { return this.#service(AgentMemory); }

  /** Agent runs and usage. */
  get agents(): Agents { return this.#service(Agents); }

  /** Agent traces and metrics. */
  get agentTraces(): AgentTraces { return this.#service(AgentTraces); }

  /** Orchestrator assets. */
  get assets(): Assets { return this.#service(Assets); }

  /** Orchestrator attachments. */
  get attachments(): Attachments { return this.#service(Attachments); }

  /** Orchestrator storage buckets. */
  get buckets(): Buckets { return this.#service(Buckets); }

  /** Maestro case instances. */
  get caseInstances(): CaseInstances { return this.#service(CaseInstances); }

  /** Maestro case definitions. */
  get cases(): Cases { return this.#service(Cases); }

  /** Data Fabric choice sets. */
  get choiceSets(): ChoiceSets { return this.#service(ChoiceSets); }

  /**
   * Integration Service connections.
   * @experimental
   */
  get connections(): Connections { return this.#service(Connections); }

  /**
   * Integration Service connectors.
   * @experimental
   */
  get connectors(): Connectors { return this.#service(Connectors); }

  /** Conversational agents, conversations and sessions. */
  get conversationalAgent(): ConversationalAgent { return this.#service(ConversationalAgent); }

  /** Decision traces. */
  get decisions(): Decisions { return this.#service(Decisions); }

  /** Platform directory. */
  get directory(): Directory { return this.#service(Directory); }

  /** Document Understanding validation tasks. */
  get documentUnderstanding(): DocumentUnderstanding { return this.#service(DocumentUnderstanding); }

  /**
   * Integration Service connector elements.
   * @experimental
   */
  get elements(): Elements { return this.#service(Elements); }

  /** Data Fabric entities and records. */
  get entities(): Entities { return this.#service(Entities); }

  /** Conversation exchanges. */
  get exchanges(): Exchanges { return this.#service(Exchanges); }

  /** Agent feedback. */
  get feedback(): Feedback { return this.#service(Feedback); }

  /** Orchestrator folders. */
  get folders(): Folders { return this.#service(Folders); }

  /**
   * Coded Functions.
   * @experimental
   */
  get functions(): Functions { return this.#service(Functions); }

  /**
   * Governance policies.
   * @experimental
   */
  get governance(): Governance { return this.#service(Governance); }

  /** Platform groups. */
  get groups(): Groups { return this.#service(Groups); }

  /** Orchestrator jobs. */
  get jobs(): Jobs { return this.#service(Jobs); }

  /** Maestro process definitions. */
  get maestroProcesses(): MaestroProcesses { return this.#service(MaestroProcesses); }

  /** Conversation messages. */
  get messages(): Messages { return this.#service(Messages); }

  /**
   * The current user’s notification inbox.
   * @internal
   */
  get notifications(): Notifications { return this.#service(Notifications); }

  /**
   * Ontologies.
   * @experimental
   */
  get ontologies(): Ontologies { return this.#service(Ontologies); }

  /**
   * Document Understanding operations in Orchestrator.
   * @internal
   */
  get orchestratorDuModule(): OrchestratorDuModule { return this.#service(OrchestratorDuModule); }

  /** Users in the Orchestrator tenant. */
  get orchestratorUsers(): OrchestratorUsers { return this.#service(OrchestratorUsers); }

  /** Orchestrator processes. */
  get processes(): Processes { return this.#service(Processes); }

  /** Maestro process incidents. */
  get processIncidents(): ProcessIncidents { return this.#service(ProcessIncidents); }

  /** Maestro process instances. */
  get processInstances(): ProcessInstances { return this.#service(ProcessInstances); }

  /** Orchestrator queues and queue items. */
  get queues(): Queues { return this.#service(Queues); }

  /** Platform roles. */
  get roles(): Roles { return this.#service(Roles); }

  /** Platform settings. */
  get settings(): Settings { return this.#service(Settings); }

  /**
   * Notification subscriptions.
   * @internal
   */
  get subscriptions(): Subscriptions { return this.#service(Subscriptions); }

  /** Action Center task catalogs. */
  get taskCatalogs(): TaskCatalogs { return this.#service(TaskCatalogs); }

  /** Action Center tasks. */
  get tasks(): Tasks { return this.#service(Tasks); }

  /** Execution traces and spans. */
  get traces(): Traces { return this.#service(Traces); }

  /** Platform users. */
  get users(): Users { return this.#service(Users); }

  /** Conversational Agent user settings. */
  get userSettings(): UserSettings { return this.#service(UserSettings); }

  #service<T extends BaseService>(Service: ServiceConstructor<T>): T {
    const cached = this.#services.get(Service);
    if (cached instanceof Service) return cached;

    const service = new Service(this);
    this.#services.set(Service, service);
    return service;
  }
}
