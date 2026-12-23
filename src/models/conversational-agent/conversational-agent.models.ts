import type {
  AgentGetResponse,
  AgentGetByIdResponse
} from './agents';
import type { CitationSourceMedia, ConversationServiceModel } from './conversations';
import type { AvailableConnectionsResponse, ConnectionAuthResponse, ConnectionSessionStatusResponse, UpdateConnectionSelectionsRequest } from './connections';
import type { FeatureFlags } from './feature-flags.types';
import type { UserSettingsServiceModel } from './user';
import type { ConnectionStatus } from '@/core/websocket';

/**
 * Service for managing UiPath Conversational Agents — AI-powered chat interfaces that enable
 * natural language interactions with UiPath automation. Discover agents, create conversations,
 * and stream real-time responses over WebSocket. [UiPath Conversational Agents Guide](https://docs.uipath.com/agents/automation-cloud/latest/user-guide/conversational-agents)
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ## How It Works
 *
 * ### Lifecycle
 *
 * ```mermaid
 * graph TD
 *     A["Agent"] -->|conversations.create| B["Conversation"]
 *     B -->|startSession| C["Session"]
 *     B -->|exchanges.getAll| F(["History"])
 *     C -->|onSessionStarted| D["Ready"]
 *     D -->|startExchange| E["Exchange"]
 *     E -->|sendMessage| G["Message"]
 * ```
 *
 * ### Real-Time Event Flow
 *
 * Once a session is started, events flow through a nested stream hierarchy:
 *
 * ```mermaid
 * graph TD
 *     S["SessionStream"]
 *     S -->|onExchangeStart| E["ExchangeStream"]
 *     S -->|onSessionEnd| SE(["session closed"])
 *     E -->|onMessageStart| M["MessageStream"]
 *     E -->|sendExchangeEnd| STOP(["stop response"])
 *     E -->|onExchangeEnd| EE(["exchange complete"])
 *     M -->|onContentPartStart| CP["ContentPartStream"]
 *     M -->|onToolCallStart| TC["ToolCallStream"]
 *     M -->|onInterruptStart| IR(["awaiting approval"])
 *     CP -->|onChunk| CH(["streaming data"])
 *     TC -->|onToolCallEnd| TCE(["tool result"])
 * ```
 *
 * ## Usage
 *
 * ```typescript
 * import { ConversationalAgent } from '@uipath/uipath-typescript/conversational-agent';
 *
 * const conversationalAgent = new ConversationalAgent(sdk);
 *
 * // 1. Discover agents
 * const agents = await conversationalAgent.getAll();
 * const agent = agents[0];
 *
 * // 2. Create a conversation
 * const conversation = await agent.conversations.create({ label: 'My Chat' });
 *
 * // 3. Start real-time session and listen for responses
 * const session = conversation.startSession();
 *
 * session.onExchangeStart((exchange) => {
 *   exchange.onMessageStart((message) => {
 *     if (message.isAssistant) {
 *       message.onContentPartStart((part) => {
 *         if (part.isMarkdown) {
 *           part.onChunk((chunk) => process.stdout.write(chunk.data ?? ''));
 *         }
 *       });
 *     }
 *   });
 * });
 *
 * // 4. Wait for session to be ready, then send a message
 * session.onSessionStarted(() => {
 *   const exchange = session.startExchange();
 *   exchange.sendMessageWithContentPart({ data: 'Hello!' });
 * });
 *
 * // 5. Stop a response mid-stream
 * // Use sendExchangeEnd() on any active exchange to stop the agent
 * session.onSessionStarted(() => {
 *   const exchange = session.startExchange();
 *   exchange.sendMessageWithContentPart({ data: 'Tell me a long story' });
 *
 *   // Stop after 5 seconds
 *   setTimeout(() => exchange.sendExchangeEnd(), 5000);
 * });
 *
 * // 6. End session when done
 * conversation.endSession();
 *
 * // 7. Retrieve conversation history (offline)
 * const exchanges = await conversation.exchanges.getAll();
 * ```
 *
 * ## Client-side tools
 *
 * Agents can define tools that execute locally in the client rather than on the server.
 * When starting an exchange, pass `clientSideTools` to declare which tools this client
 * supports. The names must match tools defined in the agent's design-time configuration.
 * Only the declared subset is routed to the client — omitting a tool means the server
 * handles it (or skips it). This lets each client advertise only the tools it can run.
 *
 * When the agent invokes a client-side tool, the SDK fires `onExecutingToolCall` with
 * the final input. The client executes the tool locally and returns the result via
 * `sendToolCallEnd`.
 *
 * ```typescript
 * import { ConversationalAgent } from '@uipath/uipath-typescript/conversational-agent';
 *
 * const conversationalAgent = new ConversationalAgent(sdk);
 * const agents = await conversationalAgent.getAll();
 * const conversation = await agents[0].conversations.create({ label: 'Client Tools Demo' });
 * const session = conversation.startSession();
 *
 * // 1. Listen for tool calls and handle client-side tools
 * session.onExchangeStart((exchange) => {
 *   exchange.onMessageStart((message) => {
 *     message.onToolCallStart((toolCall) => {
 *       const { isClientSideTool, toolName } = toolCall.startEvent;
 *       if (!isClientSideTool) return;
 *
 *       // 2. Execute when the server signals the tool is ready
 *       toolCall.onExecutingToolCall(async (event) => {
 *         const result = await runClientTool(toolName, event.input);
 *         toolCall.sendToolCallEnd({ output: JSON.stringify(result) });
 *       });
 *     });
 *   });
 * });
 *
 * session.onSessionStarted(() => {
 *   // 3. Declare the subset of client-side tools this client supports
 *   //    The agent may define more tools, but only these will be routed here
 *   const exchange = session.startExchange({
 *     clientSideTools: [
 *       { name: 'get_user_location' },
 *       { name: 'get_clipboard_contents' },
 *     ],
 *   });
 *
 *   exchange.sendMessageWithContentPart({ data: 'What is the weather near me?' });
 * });
 * ```
 *
 * ## Local robot tool calls
 *
 * An agent's RPA process tools can run on the user's own machine, on their local robot
 * (UiPath Assistant), instead of on a server robot. Agents that have such tools return
 * `hasLocalRobotTools: true` from `getById()`.
 *
 * Local robot tool calls use the client-side tool events and are identified by
 * `localExecution` on the tool call start event, which names the process to run. The server
 * sends them only in exchanges started with `localRobotAvailable: true`, which a client sends
 * after confirming Assistant is running. The client runs the process when it receives
 * `onExecutingToolCall` and ends the tool call with the result. When it can't start the
 * process locally (Assistant closed, the user didn't allow the site, or the process isn't on
 * the robot), it ends the tool call with `localExecutionUnavailable: true`; the agent then runs the process
 * on the server in a new, ordinary server-side tool call. A process that starts and then fails
 * ends with the error and is not retried on the server.
 *
 * Most browser apps should use `enableLocalRobot` from
 * `@uipath/uipath-typescript/local-robot` (see {@link LocalRobot}), which does all of the
 * above through Robot.js. Client-side tool handlers of your own should skip tool calls that
 * have `localExecution`. In sessions without `echo: true`, pass `onToolCallEnd` to learn when
 * the helper ends a tool call, since the server does not send a client its own events back.
 *
 * ```typescript
 * import { enableLocalRobot } from '@uipath/uipath-typescript/local-robot';
 *
 * const agent = await conversationalAgent.getById(<agentId>, <folderId>);
 * const conversation = await agent.conversations.create({ label: 'Local Robot Demo' });
 * const session = conversation.startSession();
 *
 * // 1. Run the agent's local robot tool calls on the user's UiPath Assistant
 * const robot = enableLocalRobot(session, { hasLocalRobotTools: agent.hasLocalRobotTools });
 *
 * session.onSessionStarted(async () => {
 *   // 2. Start exchanges through the helper: it sets localRobotAvailable when Assistant runs
 *   const exchange = await robot.startExchange();
 *   await exchange.sendMessageWithContentPart({ data: 'Create the invoice for ACME' });
 *
 *   // 3. To stop the response, end the exchange through the helper: it cancels open
 *   //    local robot tool calls first, so the server records them
 *   stopButton.onclick = () => robot.endExchange(exchange);
 * });
 * ```
 *
 * ## App-scoped authentication (anonymous, sign-in-free chat)
 *
 * Conversational Agents can be driven with an **app-scoped token** — one issued to an
 * External App via the client-credentials grant, which carries no end-user identity.
 * This lets an application offer chat without requiring each of its users to sign in to UiPath.
 * For more information on creating External Apps, see the official UiPath documentation on
 * [managing external OAuth applications](https://docs.uipath.com/automation-cloud/automation-cloud/latest/admin-guide/managing-external-applications);
 * for details on how to request client-credentials tokens, see the official UiPath documentation on
 * [the OAuth bearer token types](https://docs.uipath.com/automation-cloud/automation-cloud/latest/api-guide/accessing-uipath-resources-using-external-applications)
 * issued to an External App.
 *
 * To use it, pass an `externalUserId` — your application's own identifier for the end user —
 * when constructing the service:
 *
 * ```typescript
 * import { ConversationalAgent } from '@uipath/uipath-typescript/conversational-agent';
 *
 * const conversationalAgent = new ConversationalAgent(sdk, {
 *   externalUserId: 'app-user-42'
 * });
 * ```
 *
 * The SDK forwards this identifier on every HTTP request and real-time WebSocket session. Each distinct
 * `externalUserId` — scoped to the client ID of the External App the token was issued for — gets its own
 * conversation history and user settings, and the same value always maps back to the same user.
 *
 * ### Limitations
 *
 * - **App-scoped tokens only.** `externalUserId` takes effect only when the SDK is authenticated
 *   with an app-scoped External App token. With a standard UiPath user token the server ignores it
 *   and uses the token's own user identity — so omit it in that case.
 * - **Required with an app-scoped token.** When the token is app-scoped, `externalUserId` is
 *   mandatory; requests without it are rejected with a `401`. It is set once at construction and
 *   applies to all calls made through that service instance (including `conversations`, `exchanges`,
 *   `messages`, `user`, and WebSocket sessions).
 * - **Value constraints.** May contain only letters, digits, dot (`.`), underscore (`_`), and
 *   hyphen (`-`), and must be at most 255 characters. Other characters are rejected with a `400`.
 * - **Identity scope.** The derived identity is scoped per application: the same `externalUserId`
 *   under a different app is a different user.
 */
export interface ConversationalAgentServiceModel {
  /**
   * Gets all available conversational agents
   *
   * @param folderId - Optional folder ID to filter agents
   * @returns Promise resolving to an array of agents
   * {@link AgentGetResponse}
   *
   * @example Basic usage
   * ```typescript
   * const agents = await conversationalAgent.getAll();
   * const agent = agents[0];
   *
   * // Create conversation directly from agent (agentId and folderId are auto-filled)
   * const conversation = await agent.conversations.create({ label: 'My Chat' });
   * ```
   *
   * @example Filter agents by folder
   * ```typescript
   * const agents = await conversationalAgent.getAll(folderId);
   * ```
   */
  getAll(folderId?: number): Promise<AgentGetResponse[]>;

  /**
   * Gets a specific agent by ID
   *
   * @param id - ID of the agent release
   * @param folderId - ID of the folder containing the agent
   * @returns Promise resolving to the agent
   * {@link AgentGetByIdResponse}
   *
   * @example Basic usage
   * ```typescript
   * const agent = await conversationalAgent.getById(agentId, folderId);
   *
   * // Create conversation directly from agent (agentId and folderId are auto-filled)
   * const conversation = await agent.conversations.create({ label: 'My Chat' });
   * ```
   */
  getById(id: number, folderId: number): Promise<AgentGetByIdResponse>;

  /**
   * Downloads the document behind a media citation as an authenticated `Blob`,
   * fetching the source's `downloadUrl` with the SDK's access token. Use
   * `source.title` as the file name.
   *
   * The `Blob` type is resolved from the source `mimeType`, falling back to the
   * response Content-Type then the title's file extension. HTML is returned as
   * `application/octet-stream` so previewing it inline can't execute citation
   * markup in your app's origin. The token is only sent to the tenant's
   * configured origin; a missing, unparseable, or off-origin `downloadUrl` is
   * rejected before any request is made.
   *
   * @param source - A media citation source (`CitationSourceMedia`) with a `downloadUrl`
   * @returns Promise resolving to the document as a `Blob`
   *
   * @example
   * ```typescript
   * import { isCitationSourceMedia } from '@uipath/uipath-typescript/conversational-agent';
   *
   * if (isCitationSourceMedia(source)) {
   *   const blob = await conversationalAgent.downloadCitationSource(source);
   *   const url = URL.createObjectURL(blob);
   *   window.open(url, '_blank');
   * }
   * ```
   */
  downloadCitationSource(source: CitationSourceMedia): Promise<Blob>;

  /**
   * Registers a handler that is called whenever the WebSocket connection status changes.
   *
   * @param handler - Callback receiving a {@link ConnectionStatus} (`'Disconnected'` | `'Connecting'` | `'Connected'`) and an optional `Error`
   * @returns Cleanup function to remove the handler
   *
   * @example
   * ```typescript
   * const cleanup = conversationalAgent.onConnectionStatusChanged((status, error) => {
   *   console.log('Connection status:', status);
   *   if (error) {
   *     console.error('Connection error:', error.message);
   *   }
   * });
   *
   * // Later, remove the handler
   * cleanup();
   * ```
   */
  onConnectionStatusChanged(handler: (status: ConnectionStatus, error: Error | null) => void): () => void;

  /** Service for creating and managing conversations. See {@link ConversationServiceModel}. */
  readonly conversations: ConversationServiceModel;

  /** Service for reading and updating the current user's profile/context settings. See {@link UserSettingsServiceModel}. */
  readonly user: UserSettingsServiceModel;

  /**
   * Gets available connections for each configurable connector binding of an agent.
   * Only returns bindings that are "configurable by users" (not admin-fixed).
   *
   * @param agentId - ID of the agent release
   * @param folderId - ID of the folder containing the agent
   * @returns Promise resolving to an array of connector items with their available connections
   * {@link AvailableConnectionsResponse}
   *
   * @example
   * ```typescript
   * const connections = await conversationalAgent.getAvailableConnections(agentId, folderId);
   * for (const item of connections) {
   *   console.log(`${item.connectorName}: ${item.connections.length} available`);
   * }
   * ```
   */
  getAvailableConnections(agentId: number, folderId: number): Promise<AvailableConnectionsResponse>;

  /**
   * Updates the current user's connection selections for an agent.
   * Only configurable bindings (not admin-fixed) can be updated.
   *
   * **Not supported with External App tokens.**
   *
   * @param agentId - ID of the agent release
   * @param folderId - ID of the folder containing the agent
   * @param request - The connection selections to apply
   * @returns Promise resolving to the updated available connections
   * {@link AvailableConnectionsResponse}
   *
   * @example
   * ```typescript
   * const updated = await conversationalAgent.updateConnectionSelections(agentId, folderId, {
   *   selections: [{ connectorKey: 'jira', connectionId: 'conn-123' }]
   * });
   * ```
   * @internal
   */
  updateConnectionSelections(
    agentId: number,
    folderId: number,
    request: UpdateConnectionSelectionsRequest
  ): Promise<AvailableConnectionsResponse>;

  /**
   * Returns the best URL for adding a new connection for a given connector.
   *
   * Tries to generate a connector-specific auth URL (works when running inside
   * the UiPath platform). If that fails, falls back to the Orchestrator
   * connections page or the connector configuration page.
   *
   * @param item - The connector item from {@link getAvailableConnections}
   * @returns The URL to open, or `null` if no URL is available
   *
   * @example
   * ```typescript
   * const connections = await conversationalAgent.getAvailableConnections(agentId, folderId);
   * const url = await conversationalAgent.getAddConnectionUrl(connections[0]);
   * if (url) window.open(url, '_blank');
   * ```
   * @internal
   */
  getAddConnectionUrl(item: { connectorKey: string; connectionsUrl?: string; configurationUrl?: string }): Promise<string | null>;

  /**
   * Generates a connector-specific auth URL for adding a new connection.
   * Only works when running inside the UiPath platform (Studio Web / portal shell).
   * For a method that handles fallbacks automatically, use {@link getAddConnectionUrl}.
   *
   * The response includes a `sessionId` that can be passed to
   * {@link getConnectionSessionStatus} to poll for OAuth completion.
   *
   * **Not supported with External App tokens.**
   *
   * @param connectorKey - The connector key (e.g. 'uipath-microsoft-outlook365')
   * @returns Promise resolving to the {@link ConnectionAuthResponse} containing the auth URL, session ID, and expiration
   * @internal
   */
  getConnectionAuthUrl(connectorKey: string): Promise<ConnectionAuthResponse>;

  /**
   * Polls the status of a connection auth session started by {@link getConnectionAuthUrl}.
   *
   * After opening the auth URL in a new tab, call this method on an interval
   * until the returned `status` is `ConnectionSessionStatus.Success` (the user completed OAuth and
   * a connection was created) or `ConnectionSessionStatus.Failed`. When `status` is `Success`,
   * `connectionId` contains the ID of the newly created connection.
   *
   * **Not supported with External App tokens.**
   *
   * @param sessionId - The session ID returned by {@link getConnectionAuthUrl}
   * @returns Promise resolving to the current {@link ConnectionSessionStatusResponse}
   *
   * @example
   * ```typescript
   * import { ConnectionSessionStatus } from '@uipath/uipath-typescript/conversational-agent';
   *
   * const { authUrl, sessionId, expiresTime } = await conversationalAgent.getConnectionAuthUrl('<connectorKey>');
   * window.open(authUrl, '_blank');
   *
   * async function poll(): Promise<void> {
   *   if (Date.now() > expiresTime) return;
   *   try {
   *     const session = await conversationalAgent.getConnectionSessionStatus(sessionId);
   *     if (session.status === ConnectionSessionStatus.Success) {
   *       console.log('Connection created:', session.connectionId);
   *     } else if (session.status === ConnectionSessionStatus.Failed) {
   *       console.log('Connection failed');
   *     } else {
   *       setTimeout(poll, 500);
   *     }
   *   } catch (error) {
   *     console.warn('Poll error, retrying:', error);
   *     setTimeout(poll, 500);
   *   }
   * }
   * poll();
   * ```
   * @internal
   */
  getConnectionSessionStatus(sessionId: string): Promise<ConnectionSessionStatusResponse>;

  /**
   * Gets feature flags for the current tenant
   *
   * @internal
   */
  getFeatureFlags(): Promise<FeatureFlags>;

}
