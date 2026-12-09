// Base configuration with common required fields
export interface BaseConfig {
  /**
   * Platform origin, such as `https://cloud.uipath.com` — scheme, host and port. The organization
   * and tenant are appended to it, so a URL that already carries a path addresses the wrong tenant.
   */
  baseUrl: string;
  orgName: string;
  tenantName: string;
  /**
   * Organization (partition) GUID. Optional — the SDK derives it from the access token
   * or looks it up from `orgName`; set it to skip that lookup or to override the result.
   */
  organizationId?: string;
}

// OAuth specific fields
export interface OAuthFields {
  clientId: string;
  redirectUri: string;
  scope: string;
}

// Opt-in login behaviour.
export interface LoginFields {
  enforceSso?: boolean;
}

export interface PublicModeFields {
  appKey?: string;
}

// Opt-in tracing behaviour.
export interface TracingFields {
  /**
   * Gives the page one session trace: every SDK request carries its trace id, and every job the
   * app starts is linked to it. Off by default, and ignored outside a browser.
   *
   * In an app whose users sign in, the session is also recorded: page open and close, clicks and
   * form submits (the element's tag and id, never its text), the SDK's requests (method, route
   * and status, never ids or bodies) and job starts. The records go to UiPath under the
   * signed-in user.
   *
   * @experimental Session tracing is in preview — what is recorded and what a job start carries
   * may still change.
   */
  sessionTracing?: boolean;
  /**
   * Names of query parameters to keep on the page paths that session tracing records, such as
   * `['tab', 'view']`. By default the query string is dropped, since it can hold what a user
   * typed. A listed parameter is kept only when its value is a short plain word; an id, a number
   * or anything else is recorded as `{id}`. Parameters that are not listed are never recorded.
   * Has no effect unless `sessionTracing` is on.
   *
   * @experimental Session tracing is in preview — what is recorded may still change.
   */
  sessionTracingQueryParams?: string[];
}

// Configuration type that enforces either secret or complete OAuth fields
export type UiPathSDKConfig = BaseConfig & LoginFields & TracingFields & (
  | { secret: string; clientId?: never; redirectUri?: never; scope?: never }
  | ({ secret?: never } & OAuthFields)
);

// Flexible partial type for constructor input (allows any combination of fields)
// The isCompleteConfig function validates the final merged config
export type PartialUiPathConfig = Partial<BaseConfig & OAuthFields & { secret: string } & LoginFields & PublicModeFields & TracingFields>;

export function isPublicMode(config: { appKey?: string }): config is { appKey: string } {
  return Boolean(config.appKey);
}

// Type guard to check if config has OAuth credentials
export function hasOAuthConfig(config: { clientId?: string; redirectUri?: string; scope?: string }): config is { clientId: string; redirectUri: string; scope: string } {
  return Boolean(config.clientId && config.redirectUri && config.scope);
}

// Type guard to check if config has secret
export function hasSecretConfig(config: { secret?: string }): config is { secret: string } {
  return Boolean(config.secret);
}
