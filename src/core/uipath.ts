import { UiPathConfig } from './config/config';
import { DEBUG_CONTEXT_KEY, ExecutionContext } from './context/execution';
import { TRACE_CONTEXT_KEY } from './context/trace';
import { createSessionTrace, type SessionTrace } from './context/session-trace';
import { AuthService } from './auth/service';
import { TokenInfo, LogoutOptions } from './auth/types';
import type { SecretSource } from './auth/token-manager';
import { NO_TOKEN_MESSAGE } from './auth/constants';
import { AuthenticationError } from './errors';
import type { DebugContext } from '../models/common/types';
import { PartialUiPathConfig, BaseConfig, TracingFields, hasOAuthConfig, hasSecretConfig, isPublicMode } from './config/sdk-config';
import { nonBlank, normalizeBaseUrl, isCompleteConfig, compactConfig, contextTokenGap, missingConfigMessage, conflictingAuthMessage, hasRequiredBaseFields, type ResolvedConfig } from './config/config-utils';
import { APPS_API_BASE, PublicAppClient } from './http/public-app-client';
import { BrowserSessionTracer, SESSION_TRACER_KEY } from './tracing';
import { SDK_VERSION } from './telemetry/constants';
import { telemetryClient, trackEvent } from './telemetry';
import { SDKInternalsRegistry } from './internals';
import { loadFromMetaTags } from './config/runtime';
import { loadFromEnvironment } from './config/environment';
import {
  accessTokenFromFunctionContext,
  configFromFunctionContext,
  environmentTokenServesContext,
  folderKeyFromFunctionContext,
  isFunctionContext,
  robotKeyFromFunctionContext,
  type CodedFunctionContext,
} from './config/function-context';
import type { IUiPath } from './types';
import { isBrowser, isInActionCenter } from '../utils/platform';
import { GUID_REGEX } from '../utils/validation/guid';
import { DEBUG_JOB_KEY_QUERY_PARAM } from '../utils/runtime/constants';
import { SessionLicense } from './licensing/session-license';
import { ApiClient } from './http/api-client';
import { SessionStore } from '../utils/storage/session-store';
import { decodeJwtClaims } from '../utils/encoding/jwt';
import { MemoryStore } from '../utils/storage/memory-store';
import { hostEmbeddingOrigin } from './auth/host-token-request';

/**
 * UiPath - Core SDK class for authentication and configuration management.
 *
 * Handles authentication, configuration, and provides access to SDK internals
 * for service instantiation in the modular pattern.
 *
 * Configuration is resolved from three sources, in precedence order:
 * 1. The constructor argument — either an explicit config or a coded function's
 *    `ctx`, which the SDK maps onto the config fields itself
 * 2. Meta tags injected by the @uipath/coded-apps-dev plugin — browser only
 * 3. The environment contract — `UIPATH_BASE_URL`, `UIPATH_ORG_NAME`,
 *    `UIPATH_TENANT_NAME`, `UIPATH_ACCESS_TOKEN` — outside the browser
 *
 * @example
 * ```typescript
 * // Explicit config
 * const sdk = new UiPath({
 *   baseUrl: 'https://cloud.uipath.com',
 *   orgName: 'myorg',
 *   tenantName: 'mytenant',
 *   clientId: 'xxx',
 *   redirectUri: 'http://localhost:3000/callback',
 *   scope: 'OR.Users OR.Robots'
 * });
 * await sdk.initialize();
 * ```
 *
 * @example
 * ```typescript
 * // No arguments: meta tags in a coded app, the environment contract elsewhere
 * const sdk = new UiPath();
 * await sdk.initialize();
 * ```
 *
 * @example
 * ```typescript
 * // Coded function: pass the handler's context, ready to use straight away
 * import { defineFunction } from '@uipath/coded-functions-js-sdk';
 * import { UiPath } from '@uipath/uipath-typescript/core';
 * import { Entities } from '@uipath/uipath-typescript/entities';
 *
 * export default defineFunction({
 *   name: 'list-entities',
 *   handler: async (_input, ctx) => {
 *     const sdk = new UiPath(ctx);
 *     const entities = await new Entities(sdk).getAll();
 *     return { count: entities.length };
 *   },
 * });
 * ```
 *
 * @example
 * ```typescript
 * // Explicit ids and a bearer token — org and tenant accept either an id or a
 * // name, and `secret` takes any bearer token
 * const sdk = new UiPath({
 *   baseUrl: 'https://cloud.uipath.com',
 *   orgName: '<organizationId>',
 *   tenantName: '<tenantId>',
 *   secret: '<accessToken>'
 * });
 * ```
 */
export class UiPath implements IUiPath {
  // Private fields - true runtime privacy, not visible via Object.keys()
  #config?: UiPathConfig;
  #authService?: AuthService;
  #initialized: boolean = false;
  #partialConfig?: PartialUiPathConfig;
  // Folder key from `<meta name="uipath:folder-key">` (coded-app deployments).
  // Not a configuration field; lives here so the SDK can flow it through to
  // BaseService.config without polluting BaseConfig.
  #metaFolderKey?: string;
  #metaAppSystemName?: string;
  // `<meta name="uipath:debug-source">`, present only on pages Studio Web stages for a
  // debug run; without it a `?jobKey=` on a production app must not become a debug header.
  #metaDebugSource?: string;
  // Set before initialize() configured the instance; applied once the execution context exists.
  #pendingDebugContext?: DebugContext | null;
  #debugContextSetByApp = false;
  /** Records the session; resolves once the span SDK has loaded. */
  #sessionTracer?: Promise<BrowserSessionTracer>;
  // Folder key off a coded function's `ctx.platform`; its own field because
  // #loadConfig rewrites the meta one from a re-read. Beats the meta tag, as
  // constructor input beats meta tags everywhere else — except as Integration
  // Service's fallback, which stays the meta tag's alone.
  #contextFolderKey?: string;
  // The context the instance was built from, so a configuration that comes up
  // incomplete can be reported by the coordinate the context lacks.
  #functionContext?: CodedFunctionContext;
  #environmentToken?: string;
  #missingTokenMessage?: string;
  // Org/tenant ids captured from the meta tags before the constructor config
  // is merged in. Deployments inject the organization GUID as `uipath:org-id`
  // (`uipath:org-name` is the logical name) and the tenant GUID as
  // `uipath:tenant-name`; a constructor-supplied `orgName`/`tenantName` may be
  // actual names — so the telemetry ids must be read from the meta tags. The
  // `org-name` fallback covers deployments that predate the dedicated id tag.
  #metaOrgId?: string;
  #metaTenantId?: string;

  /** Read-only config for user convenience */
  public readonly config!: Readonly<BaseConfig>;

  /**
   * Creates a UiPath SDK instance.
   *
   * Precedence is per field: the constructor argument wins, then meta tags, then
   * the environment. Naming one authentication method drops the other's inherited
   * fields; `secret` beside a complete OAuth set is a fatal configuration error.
   *
   * @param config - Optional SDK configuration, or the execution context a coded function receives; when omitted, configuration is loaded from meta tags or the environment
   */
  constructor(config?: PartialUiPathConfig | CodedFunctionContext) {
    // A coded function passes its ctx here. A context with no coordinates (the
    // local case) resolves to undefined and falls through to the other sources.
    let resolved: PartialUiPathConfig | undefined;
    if (config && isFunctionContext(config)) {
      this.#functionContext = config;
      this.#contextFolderKey = folderKeyFromFunctionContext(config);
      resolved = configFromFunctionContext(config) ?? undefined;
    } else {
      resolved = config;
    }

    // Load configuration from meta tags
    const configFromMetaTags = loadFromMetaTags();
    this.#metaFolderKey = configFromMetaTags?.folderKey;
    this.#metaAppSystemName = configFromMetaTags?.appSystemName;
    this.#metaDebugSource = configFromMetaTags?.debugSource;
    this.#metaOrgId = configFromMetaTags?.organizationId ?? configFromMetaTags?.orgName;
    this.#metaTenantId = configFromMetaTags?.tenantName;

    // Merge configuration: constructor config overrides meta tags, which
    // override the ambient execution-context environment contract.
    const mergedConfig = this.#mergeConfigSources(configFromMetaTags, resolved);

    if (mergedConfig && (isCompleteConfig(mergedConfig) || (isPublicMode(mergedConfig) && hasRequiredBaseFields(mergedConfig)))) {
      this.#initializeWithConfig(mergedConfig);
    } else {
      if (resolved) {
        this.#partialConfig = resolved;
      }
      // Coded functions never call initialize(), so the service constructor is where they learn
      // what is missing; recording it here gives that path the same message initialize() throws.
      SDKInternalsRegistry.setUnconfigured(this, missingConfigMessage(mergedConfig, this.#functionContext));
    }
  }

  #functionTokenSource(): SecretSource | undefined {
    const context = this.#functionContext;
    if (!context) return undefined;

    const fallbackSecret = this.#environmentToken;
    let answered: string | undefined;
    let warnedOfFailure = false;
    return {
      current: () => {
        const own = accessTokenFromFunctionContext(context);
        if (own === undefined) return fallbackSecret;
        return typeof context.robot?.getAccessToken === 'function' ? answered ?? own : own;
      },
      next: async () => {
        const own = accessTokenFromFunctionContext(context);
        if (own === undefined) return fallbackSecret;
        const robot = context.robot;
        if (typeof robot?.getAccessToken !== 'function') return own;
        try {
          const answer: unknown = await robot.getAccessToken();
          const token = typeof answer === 'string' ? nonBlank(answer) : undefined;
          if (token === undefined) {
            throw new Error('ctx.robot.getAccessToken() answered with no token.');
          }
          answered = token;
          warnedOfFailure = false;
          return token;
        } catch (error) {
          const last = answered ?? own;
          if (!isUnexpiredJwt(last)) throw error;
          if (!warnedOfFailure) {
            warnedOfFailure = true;
            console.warn('[UiPath SDK] ctx.robot.getAccessToken() failed; calls send the last token until it expires or the getter answers again:', error);
          }
          return last;
        }
      },
    };
  }

  #initializeWithConfig(config: ResolvedConfig): void {
    const publicMode = isPublicMode(config);
    const hasSecretAuth = hasSecretConfig(config);
    const hasOAuthAuth = !publicMode && hasOAuthConfig(config);

    // Initialize core components
    const internalConfig = new UiPathConfig({
      baseUrl: normalizeBaseUrl(config.baseUrl),
      orgName: config.orgName,
      tenantName: config.tenantName,
      organizationId: config.organizationId,
      secret: hasSecretAuth ? config.secret : undefined,
      clientId: hasOAuthAuth ? config.clientId : undefined,
      redirectUri: hasOAuthAuth ? config.redirectUri : undefined,
      scope: hasOAuthAuth ? config.scope : undefined,
      enforceSso: config.enforceSso,
      appKey: config.appKey,
    });

    const executionContext = new ExecutionContext();
    this.#authService = new AuthService(internalConfig, executionContext);
    this.#config = internalConfig;

    const tokenManager = this.#authService.getTokenManager();
    const sessionLicense = hasSecretAuth || publicMode ? undefined : new SessionLicense(
      internalConfig,
      new ApiClient(internalConfig, executionContext, tokenManager),
      SessionStore.open() ?? new MemoryStore(),
    );
    if (sessionLicense) tokenManager.onTokenChange((tokenInfo) => sessionLicense.onTokenChange(tokenInfo));
    // Action Center sends the debug job key with the token of a debug task; a context the app set itself wins.
    tokenManager.onDebugJobKey((jobKey) => {
      if (!this.#debugContextSetByApp) executionContext.set(DEBUG_CONTEXT_KEY, { jobKey });
    });

    const publicAppClient = publicMode
      ? new PublicAppClient(internalConfig.baseUrl, internalConfig.orgName, internalConfig.appKey!)
      : undefined;

    // Store internals in SDKInternalsRegistry (not visible on instance).
    // The folder keys are kept off `UiPathConfig` (which mirrors user-passed
    // values) and live here on the runtime registry instead.
    SDKInternalsRegistry.set(this, {
      config: internalConfig,
      context: executionContext,
      tokenManager: tokenManager,
      folderKey: this.#contextFolderKey ?? this.#metaFolderKey,
      metaFolderKey: this.#metaFolderKey,
      robotKey: this.#functionContext && robotKeyFromFunctionContext(this.#functionContext),
      sessionLicense,
      publicAppClient,
      sessionTrace: this.#sessionTraceFor(config, executionContext),
    });
    this.#recordSession(internalConfig, executionContext, config.sessionTracingQueryParams);

    if (this.#pendingDebugContext !== undefined) {
      executionContext.set(DEBUG_CONTEXT_KEY, this.#pendingDebugContext ?? undefined);
      this.#pendingDebugContext = undefined;
    }

    // Expose read-only config for user convenience. Empty tenant, not undefined: the released type is `string`.
    (this as any).config = {
      baseUrl: internalConfig.baseUrl,
      orgName: internalConfig.orgName,
      tenantName: internalConfig.tenantName ?? ''
    };

    // Initialize telemetry with SDK configuration.
    telemetryClient.initialize({
      baseUrl: config.baseUrl,
      orgId: this.#metaOrgId,
      tenantId: this.#metaTenantId,
      orgName: config.orgName,
      tenantName: config.tenantName,
      clientId: hasOAuthAuth ? config.clientId : undefined,
      redirectUri: hasOAuthAuth ? config.redirectUri : undefined
    });

    // Track SDK initialization
    trackEvent('Sdk.Auth');

    /** Auto-initialize for secret-based auth, Action Center, and generic host-embedded apps.
     * When viewed in Action Center or embedded in a UiPath host frame via the UIP protocol,
     * initialize tokenInfo with an empty token so getValidToken() can bootstrap via postMessage.
     * When an sdk call is made, the host passes the token to the sdk.
     */
    if (hasSecretAuth || isInActionCenter || hostEmbeddingOrigin) {
      this.#authService.authenticateWithSecret(config.secret ?? '', this.#functionTokenSource(), this.#missingTokenMessage);
      this.#markInitialized();
    }
  }

  /**
   * Merge every configuration source in precedence order: constructor config,
   * then meta tags, then the environment contract.
   *
   * Each layer is compacted before merging so a sparse layer never blanks out
   * values from the layer beneath it.
   */
  #mergeConfigSources(
    metaConfig?: PartialUiPathConfig | null,
    config?: PartialUiPathConfig | null,
  ): PartialUiPathConfig | undefined {
    const loaded = loadFromEnvironment();
    let environment = loaded;
    if (this.#functionContext !== undefined) {
      const tokenServesContext = environmentTokenServesContext(config, loaded);
      this.#environmentToken = tokenServesContext ? nonBlank(loaded?.secret) : undefined;
      this.#missingTokenMessage = `UiPath SDK has no access token for this call: ${contextTokenGap(loaded, config?.baseUrl)}.`;
      if (loaded && !tokenServesContext) environment = { ...loaded, secret: undefined };
    }
    const layers = [environment, metaConfig, config]
      .filter((layer): layer is PartialUiPathConfig => Boolean(layer))
      .map((layer) => compactConfig(layer));

    if (layers.length === 0) return undefined;

    const merged = layers.reduce<PartialUiPathConfig>((acc, layer) => ({ ...acc, ...layer }), {});

    // Auth is `secret` or OAuth, never both, and merging can end up with both.
    // Whichever the caller named here wins; the other's fields are dropped.
    // A caller naming both contradicts themselves: nothing is dropped; the guard below rejects it.
    const namesSecret = config ? hasSecretConfig(config) : false;
    // Any OAuth field, not all three: a half-filled OAuth config should error,
    // not quietly fall back to a `secret` from a lower layer.
    const namesOAuth = Boolean(config?.clientId || config?.redirectUri || config?.scope);

    if (namesSecret !== namesOAuth) {
      if (namesSecret) {
        delete merged.clientId;
        delete merged.redirectUri;
        delete merged.scope;
      } else {
        delete merged.secret;
      }
    }

    // Both methods present is the caller's own contradiction, which no precedence rule
    // can resolve. Fail here rather than deferring — a deferred instance registers no
    // internals, so the caller would otherwise hear about it from a service constructor.
    // Read both before the branch: chaining the predicates leaves the second nothing to test.
    const mergedHasSecret = hasSecretConfig(merged);
    const mergedHasOAuth = hasOAuthConfig(merged);

    if (mergedHasSecret && mergedHasOAuth) {
      throw new Error(conflictingAuthMessage({ config, metaConfig, environment }));
    }

    return merged;
  }

  #loadConfig(): ResolvedConfig {
    // Re-reads every source rather than reusing the constructor's merge: meta
    // tags can be injected after construction, and recovering that is why this
    // runs at all.
    const metaConfig = loadFromMetaTags();
    this.#metaFolderKey = metaConfig?.folderKey;
    this.#metaAppSystemName = metaConfig?.appSystemName;
    this.#metaDebugSource = metaConfig?.debugSource;
    this.#metaOrgId = metaConfig?.organizationId ?? metaConfig?.orgName;
    this.#metaTenantId = metaConfig?.tenantName;

    // Constructor config overrides meta tags, which override the environment.
    const merged = this.#mergeConfigSources(metaConfig, this.#partialConfig);

    if (!merged || !isCompleteConfig(merged)) {
      throw new Error(missingConfigMessage(merged, this.#functionContext));
    }

    return merged;
  }

  /**
   * Initialize the SDK based on the provided configuration.
   * This method handles both OAuth flow initiation and completion automatically.
   * For secret-based authentication, initialization is automatic and this returns immediately.
   * If no config was provided in constructor, loads from meta tags in the browser,
   * or from the execution-context environment contract outside it.
   */
  public async initialize(): Promise<void> {
    // Load config from meta tags if not provided in constructor
    if (!this.#config) {
      const loadedConfig = this.#loadConfig();
      this.#initializeWithConfig(loadedConfig);
    }

    // For secret-based auth, it's already initialized in constructor
    if (hasSecretConfig(this.#config!)) {
      return;
    }

    if (isPublicMode(this.#config!)) {
      await SDKInternalsRegistry.get(this).publicAppClient?.ensureSession().catch((error) => console.warn('[UiPath SDK] Could not open the public app session; the first call opens it instead:', error));
      this.#initialized = true;
      return;
    }

    try {
      // Check for OAuth callback first
      if (AuthService.isInOAuthCallback()) {
        if (await this.completeOAuth()) {
          return;
        }
      }

      // Check if already authenticated
      if (this.isAuthenticated()) {
        this.#markInitialized();
        return;
      }

      // Start new OAuth flow
      await this.#authService!.authenticate(this.#config!);

      if (this.isAuthenticated()) {
        this.#markInitialized();
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
      throw new Error(`Failed to initialize UiPath SDK: ${errorMessage}`);
    }
  }

  /**
   * Check if the SDK has been initialized
   */
  public isInitialized(): boolean {
    return this.#initialized;
  }

  /**
   * Check if we're in an OAuth callback state
   */
  public isInOAuthCallback(): boolean {
    return AuthService.isInOAuthCallback();
  }

  /**
   * Complete OAuth authentication flow (only call if isInOAuthCallback() is true)
   */
  public async completeOAuth(): Promise<boolean> {
    if (!AuthService.isInOAuthCallback()) {
      throw new Error('Not in OAuth callback state. Call initialize() first to start OAuth flow.');
    }

    // Load config if not yet initialized
    if (!this.#config) {
      const loadedConfig = this.#loadConfig();
      this.#initializeWithConfig(loadedConfig);
    }

    try {
      const success = await this.#authService!.authenticate(this.#config!);
      if (success && this.isAuthenticated()) {
        this.#markInitialized();
        return true;
      }
      return false;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
      throw new Error(`Failed to complete OAuth: ${errorMessage}`);
    }
  }

  /**
   * Check if the user is authenticated (has valid token)
   */
  public isAuthenticated(): boolean {
    return this.#authService?.hasValidToken() ?? false;
  }

  /**
   * Get the current authentication token
   */
  public getToken(): string | undefined {
    return this.#authService?.getToken();
  }

  public async getValidToken(): Promise<string> {
    // An instance that never resolved a configuration has no session either.
    if (!this.#authService) {
      throw new AuthenticationError({ message: NO_TOKEN_MESSAGE });
    }
    return this.#authService.getTokenManager().getValidToken();
  }

  /**
   * Releases resources held by this SDK instance.
   * Cancels any in-flight token-refresh request. Call this when the coded app is unmounted.
   */
  public destroy(): void {
    this.#authService?.getTokenManager()?.destroy();
  }

  /**
   * Signs the user out of the app: local state is cleared and UiPath is asked
   * to revoke the refresh token, so it can no longer be used to get access
   * tokens. The revocation is best effort: this method does not wait for the
   * answer, and a failure is only logged as a warning. An access token issued
   * earlier stays valid until it expires.
   *
   * By default the UiPath session (Automation
   * Cloud or Automation Suite) stays active, so the next sign-in completes
   * silently. Pass `endSession: true` (browser-only) to also sign the user
   * out of the UiPath session: the browser is redirected and returns to the
   * configured `redirectUri`. The redirect is asynchronous — the page keeps rendering
   * until the browser navigates; handle that interim state to prevent your
   * login screen appearing twice.
   *
   * @param options - Logout behavior options
   *
   * @example
   * ```typescript
   * // Sign out of the app only (default)
   * sdk.logout();
   *
   * // Also end the UiPath session
   * sdk.logout({ endSession: true });
   * ```
   */
  public logout(options?: LogoutOptions): void {
    // Secret-based auth has no session to end — skip silently
    if (this.#config && hasSecretConfig(this.#config)) {
      return;
    }
    this.#authService?.logout(options);
    this.#initialized = false;
  }

  /**
   * Updates the access token used for API requests.
   * Use this to inject or refresh a token externally.
   *
   * @param tokenInfo - The token information containing the access token, type, expiration, and optional refresh/ID tokens
   */
  public updateToken(tokenInfo: TokenInfo): void {
    this.#authService?.updateToken(tokenInfo);
  }

  public setDebugContext(context: DebugContext | null): void {
    this.#debugContextSetByApp = true;
    if (!this.#config) {
      this.#pendingDebugContext = context;
      return;
    }
    SDKInternalsRegistry.get(this).context.set(DEBUG_CONTEXT_KEY, context ?? undefined);
  }

  /** Registers the session trace as the trace context of every call, when the app opted in. */
  #sessionTraceFor(config: TracingFields, executionContext: ExecutionContext): SessionTrace | undefined {
    if (!config.sessionTracing || !isBrowser) return undefined;
    const sessionTrace = createSessionTrace();
    executionContext.set(TRACE_CONTEXT_KEY, sessionTrace.provider);
    return sessionTrace;
  }

  /**
   * Records the session when the app opted in: clicks, requests and job starts go to the Apps
   * server under the signed-in user. Only for apps whose users sign in; a secret has no user to
   * record, and a public app has no user token.
   */
  #recordSession(config: UiPathConfig, executionContext: ExecutionContext, keptQueryParams?: string[]): void {
    const session = SDKInternalsRegistry.get(this).sessionTrace;
    if (!session || !config.clientId) return;
    // The span SDK is loaded here, on demand: the CLI and coded functions never load tracing code,
    // and an app that does not record its session does not download it.
    this.#sessionTracer = import('@opentelemetry/sdk-trace').then(
      (sdk) =>
        new BrowserSessionTracer({
          sdk,
          session,
          appsBaseUrl: `${config.baseUrl.replace(/\/$/, '')}/${config.orgName}/${APPS_API_BASE}`,
          // Read on every send: the token can be refreshed, or arrive after sign-in, while the session runs.
          getToken: () => this.#authService!.getTokenManager().getValidToken(),
          folderKey: this.#metaFolderKey,
          appSystemName: this.#metaAppSystemName,
          keptQueryParams,
          sdkVersion: SDK_VERSION,
        })
    );
    const tokenManager = this.#authService!.getTokenManager();
    this.#sessionTracer
      .then((tracer) => {
        executionContext.set(TRACE_CONTEXT_KEY, tracer.traceContext);
        executionContext.set(SESSION_TRACER_KEY, tracer);
        tokenManager.onTokenChange((tokenInfo) => {
          if (tokenInfo) tracer.onTokenAvailable();
        });
        tracer.start();
      })
      // Tracing never fails the app: without the span SDK, calls keep the session trace id alone.
      .catch((error: unknown) => console.warn('[UiPath SDK] Session tracing could not start; calls still carry the session trace id:', error));
  }

  #markInitialized(): void {
    this.#initialized = true;
    this.#applyDebugContextFromPage();
  }

  #applyDebugContextFromPage(): void {
    if (!this.#metaDebugSource || !isBrowser) return;
    // A context the app set itself, even one cleared with null, wins over the page's query parameter,
    // and so does a key the host has already delivered.
    if (this.#debugContextSetByApp) return;
    const context = SDKInternalsRegistry.get(this).context;
    if (context.get(DEBUG_CONTEXT_KEY) !== undefined) return;
    const jobKey = new URLSearchParams(window.location.search).get(DEBUG_JOB_KEY_QUERY_PARAM);
    if (jobKey && GUID_REGEX.test(jobKey)) {
      context.set(DEBUG_CONTEXT_KEY, { jobKey });
    }
  }
}

function isUnexpiredJwt(token: string): boolean {
  const exp = decodeJwtClaims(token)?.['exp'];
  return typeof exp === 'number' && exp * 1000 > Date.now();
}
