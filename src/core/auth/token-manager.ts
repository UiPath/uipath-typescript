import { ExecutionContext } from '../context/execution';
import { isInActionCenter } from '../../utils/platform';
import { SessionStore } from '../../utils/storage/session-store';
import { NO_OP_STORE } from '../../utils/storage/no-op-store';
import type { KeyValueStore } from '../../utils/storage/key-value-store';
import { IDENTITY_ENDPOINTS } from '@/utils/constants/endpoints';
import { AuthToken, TokenInfo } from './types';
import { AUTH_STORAGE_KEYS, NO_TOKEN_MESSAGE, OAUTH_REFRESH_TOKEN, TOKEN_EXPIRY_BUFFER_MS } from './constants';
import { getExpiryMs } from './token-expiry';
import { getStorageKeyForPage } from './storage-keys';
import { hasOAuthConfig } from '../config/sdk-config';
import { Config } from '../config/config';
import { AuthenticationError, HttpStatus, UiPathError } from '@/core/errors';
import { ActionCenterTokenManager } from './action-center-token-manager';
import { EmbeddedTokenManager } from './embedded-token-manager';
import { hostEmbeddingOrigin } from './host-token-request';
import { telemetryClient } from '../telemetry';
import { extractUserIdFromToken } from '../../utils/encoding';

/** Where a secret that can change comes from, such as a coded function's token. */
export interface SecretSource {
  /** The secret as it stands now, for callers that cannot wait. */
  current(): string | undefined;
  /** The secret for the next request, which may wait for a renewed one. */
  next(): Promise<string | undefined>;
}

/**
 * TokenManager is responsible for managing authentication tokens.
 * It provides token operations for a specific client ID.
 * - For OAuth tokens: Uses session storage with client ID-based keys
 * - For Secret tokens: Stores only in memory, allowing multiple instances
 */
export class TokenManager {
  private currentToken?: TokenInfo;
  private secretSource?: SecretSource;
  private missingSecretMessage?: string;
  private refreshPromise: Promise<AuthToken> | null = null;
  private readonly actionCenterTokenManager: ActionCenterTokenManager | null = null;
  private readonly embeddedTokenManager: EmbeddedTokenManager | null = null;
  private readonly tokenChangeListeners: Array<(tokenInfo: TokenInfo | undefined) => void> = [];
  private readonly debugJobKeyListeners: Array<(jobKey: string) => void> = [];
  private readonly store: KeyValueStore = SessionStore.open() ?? NO_OP_STORE;

  /**
   * Creates a new TokenManager instance
   * @param executionContext The execution context
   * @param config The SDK configuration
   * @param isOAuth Whether this is an OAuth-based authentication
   */
  constructor(
    private executionContext: ExecutionContext,
    private config: Config,
    private isOAuth: boolean = false
  ) {
    if (isInActionCenter) {
      this.actionCenterTokenManager = new ActionCenterTokenManager(
        config,
        (tokenInfo) => this.setToken(tokenInfo),
        (jobKey) => this.debugJobKeyListeners.forEach(listener => listener(jobKey))
      );
      this.isOAuth = false;
    } else if (hostEmbeddingOrigin) {
      this.embeddedTokenManager = new EmbeddedTokenManager(hostEmbeddingOrigin, config, tokenInfo => this.setToken(tokenInfo));
      this.isOAuth = false;
    }
  }

  /**
   * Checks if a token is expired
   * @param tokenInfo The token info to check
   * @param bufferMs Safety margin: the token is reported expired this many
   *   milliseconds before its actual expiry. Defaults to 0 (exact expiry).
   * @returns true if the token is expired, false otherwise
   */
  public isTokenExpired(tokenInfo?: TokenInfo, bufferMs: number = 0): boolean {
    // If no token info or no expiration date, token is not expired
    if (!tokenInfo?.expiresAt) {
      return false;
    }

    return Date.now() >= getExpiryMs(tokenInfo.expiresAt) - bufferMs;
  }

  /**
   * Gets a valid authentication token, refreshing if necessary.
   * This is the single source of truth for token validation and refresh logic.
   *
   * @returns The valid token string
   * @throws AuthenticationError if no token available or refresh fails
   */
  public async getValidToken(): Promise<string> {
    const tokenInfo = this.executionContext.get('tokenInfo') as TokenInfo | undefined;

    if (!tokenInfo) {
      throw new AuthenticationError({
        message: NO_TOKEN_MESSAGE
      });
    }

    if (this.actionCenterTokenManager) {
      return await this.actionCenterTokenManager.refreshAccessToken(tokenInfo);
    }

    // Generic embedded path — active whenever the app is embedded in a UiPath host page
    if (this.embeddedTokenManager) {
      return await this.embeddedTokenManager.refreshAccessToken(tokenInfo);
    }

    // For secret-based tokens, they never expire
    if (tokenInfo.type === 'secret') {
      const token = this.secretSource ? await nextSecret(this.secretSource) : tokenInfo.token;
      if (token === undefined) {
        throw new AuthenticationError({ message: this.missingSecretMessage ?? NO_TOKEN_MESSAGE });
      }
      return token;
    }

    // Renew a minute early only when the SDK can refresh; otherwise use the token until it actually expires.
    const expiryBuffer = hasOAuthConfig(this.config) && tokenInfo.refreshToken ? TOKEN_EXPIRY_BUFFER_MS : 0;

    // If token is not expired, return it
    if (!this.isTokenExpired(tokenInfo, expiryBuffer)) {
      return tokenInfo.token;
    }

    // Token is expired, refresh it
    try {
      const newToken = await this.refreshAccessToken();
      return newToken.access_token;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      throw new AuthenticationError({
        message: `Token refresh failed: ${message}. Please re-authenticate.`,
        statusCode: HttpStatus.UNAUTHORIZED
      });
    }
  }

  /**
   * Gets the storage key for this TokenManager instance
   */
  private _getStorageKey(): string {
    return getStorageKeyForPage(`${AUTH_STORAGE_KEYS.TOKEN_PREFIX}${this.config.clientId}`);
  }
  
  /**
   * Loads token from session storage if available.
   * An expired access token is still loaded while it has a refresh token, so it can be renewed instead of signing in again.
   * @returns true if a token that has not expired was loaded, false otherwise
   */
  public loadFromStorage(): boolean {
    // Only OAuth tokens are stored in session storage
    if (!this.isOAuth) {
      return false;
    }

    const tokenInfo = this._parseTokenInfo(this.store.read(this._getStorageKey()));
    const isExpired = this.isTokenExpired(tokenInfo);
    if (!tokenInfo || (isExpired && !tokenInfo.refreshToken)) {
      this.store.remove(this._getStorageKey());
      return false;
    }

    this.currentToken = tokenInfo;
    this._updateExecutionContext(tokenInfo);
    return !isExpired;
  }

  /**
   * Parse and validate token info from storage
   * @param stored Value read from storage
   * @returns Valid TokenInfo or undefined if invalid
   */
  private _parseTokenInfo(stored: unknown): TokenInfo | undefined {
    // Basic validation
    if (typeof stored !== 'object' || !stored) {
      return undefined;
    }
    
    const parsed = stored as TokenInfo;
    
    if (typeof parsed.token !== 'string' || !parsed.token) {
      return undefined;
    }
    
    if (parsed.type !== 'secret' && parsed.type !== 'oauth') {
      return undefined;
    }
    
    // Convert string date back to Date object
    if (parsed.expiresAt) {
      parsed.expiresAt = new Date(parsed.expiresAt);
      
      // Verify it's a valid date
      if (isNaN(parsed.expiresAt.getTime())) {
        return undefined;
      }
    }
    
    return parsed;
  }

  /**
   * Sets a new token and updates all necessary contexts
   */
  setToken(tokenInfo: TokenInfo, secretSource?: SecretSource, missingSecretMessage?: string): void {
    this.secretSource = secretSource;
    this.missingSecretMessage = missingSecretMessage;
    this.currentToken = tokenInfo;
    
    // Store token in execution context
    this._updateExecutionContext(tokenInfo);
    
    if (this.isOAuth) {
      this.store.write(this._getStorageKey(), tokenInfo);
    }
  }

  /**
   * Gets the current token information
   */
  getTokenInfo(): TokenInfo | undefined {
    return this.currentToken;
  }

  /**
   * Gets just the token string
   */
  getToken(): string | undefined {
    if (this.currentToken?.type === 'secret' && this.secretSource) {
      return this.secretSource.current();
    }

    return this.currentToken?.token;
  }

  /**
   * Gets the OIDC ID token from the current token, if present.
   * Used as `id_token_hint` for RP-initiated logout.
   */
  getIdToken(): string | undefined {
    return this.currentToken?.idToken;
  }

  /**
   * Checks if we have a valid token
   */
  hasValidToken(): boolean {
    if (!this.currentToken) {
      return false;
    }

    if (this.isTokenExpired(this.currentToken)) {
      return false;
    }

    return !this.secretSource || this.getToken() !== undefined;
  }

  /**
   * Releases resources held by this instance.
   * Must be called when the TokenManager is no longer needed to prevent listener leaks.
   */
  destroy(): void {
    this.embeddedTokenManager?.destroy();
  }

  /**
   * Registers a listener called with the current token, then whenever the
   * token is set, loaded or cleared (with `undefined`).
   *
   * @returns A function that removes the listener
   */
  onTokenChange(listener: (tokenInfo: TokenInfo | undefined) => void): () => void {
    this.tokenChangeListeners.push(listener);
    listener(this.currentToken);
    return () => {
      const index = this.tokenChangeListeners.indexOf(listener);
      if (index !== -1) {
        this.tokenChangeListeners.splice(index, 1);
      }
    };
  }

  /** Registers a listener for the debug job key an Action Center host sends with the token of a debug task. */
  onDebugJobKey(listener: (jobKey: string) => void): void {
    this.debugJobKeyListeners.push(listener);
  }

  /**
   * Clears the current token
   */
  clearToken(): void {
    this.secretSource = undefined;
    this.missingSecretMessage = undefined;
    this.currentToken = undefined;
    this._updateExecutionContext(undefined);
    
    if (this.isOAuth) {
      this.store.remove(this._getStorageKey());
    }
  }
  
  /**
   * Updates execution context with token information
   */
  private _updateExecutionContext(tokenInfo: TokenInfo | undefined): void {
    this.executionContext.set('tokenInfo', tokenInfo);
    if (tokenInfo) telemetryClient.setUserId(extractUserIdFromToken(tokenInfo.token));
    // Copy: a listener may remove itself while being notified.
    this.tokenChangeListeners.slice().forEach((listener) => listener(tokenInfo));
  }

  /**
   * Refreshes the access token using the stored refresh token.
   * This method only works for OAuth flow.
   * Uses a lock mechanism to prevent multiple simultaneous refreshes.
   * @returns A promise that resolves to the new AuthToken
   * @throws Error if not in OAuth flow, refresh token is missing, or the request fails
   */
  public async refreshAccessToken(): Promise<AuthToken> {
    // If there's already a refresh in progress, return that promise
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    try {
      // Create new refresh promise
      this.refreshPromise = this._doRefreshToken();
      // Wait for refresh to complete
      const result = await this.refreshPromise;
      return result;
    } finally {
      // Clear the refresh promise when done (success or failure)
      this.refreshPromise = null;
    }
  }

  /**
   * Asks Identity to revoke a refresh token, so it can no longer be used to get access tokens.
   * Best effort: it never throws, and a failure is only logged.
   * @param refreshToken The refresh token to revoke
   */
  public async revokeRefreshToken(refreshToken: string): Promise<void> {
    if (!this.config.clientId) {
      return;
    }

    const body = new URLSearchParams({
      token: refreshToken,
      token_type_hint: OAUTH_REFRESH_TOKEN,
      client_id: this.config.clientId
    });

    try {
      // No tracing headers: a custom header would trigger a CORS preflight, which Identity does not
      // answer. `keepalive` lets the request outlive the page when an end-session redirect follows.
      const response = await fetch(`${this.config.baseUrl}/${IDENTITY_ENDPOINTS.REVOCATION}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: body.toString(),
        keepalive: true
      });

      if (!response.ok) {
        console.warn(`[UiPath SDK] Could not revoke the refresh token (HTTP ${response.status})`);
      }
    } catch (error) {
      console.warn('[UiPath SDK] Could not revoke the refresh token', error);
    }
  }

  /**
   * Internal method to perform the actual token refresh
   */
  private async _doRefreshToken(): Promise<AuthToken> {
    // Destructure before the type guard — hasOAuthConfig narrows this.config to
    // { clientId, redirectUri, scope } which does not include BaseConfig fields.
    const { orgName, baseUrl } = this.config;

    // Check if we're in OAuth flow
    if (!hasOAuthConfig(this.config)) {
      throw new Error('refreshAccessToken is only available in OAuth flow');
    }

    // Get current token info from token manager
    const tokenInfo = this.getTokenInfo();
    if (!tokenInfo?.refreshToken) {
      throw new Error('No refresh token available. User may need to re-authenticate.');
    }

    const body = new URLSearchParams({
      grant_type: OAUTH_REFRESH_TOKEN,
      client_id: this.config.clientId,
      refresh_token: tokenInfo.refreshToken
    });

    const response = await fetch(`${baseUrl}/${orgName}/identity_/connect/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: response.statusText }));
      console.error("Token refresh error:", errorData);
      // Clear the invalid token to prevent further failed requests
      this.clearToken();
      throw new Error(`Failed to refresh access token: ${JSON.stringify(errorData)}`);
    }

    const token = await response.json() as AuthToken;

    // The session ended or was replaced while the request was in flight, by a logout or a new sign-in.
    // The answer must not bring the old session back, and the refresh token in it is revoked: where
    // Identity issues a new one on every refresh, logout revoked only the one before it.
    if (this.currentToken?.refreshToken !== tokenInfo.refreshToken) {
      if (token.refresh_token) {
        await this.revokeRefreshToken(token.refresh_token);
      }
      throw new AuthenticationError({ message: 'The session ended while its token was being renewed' });
    }

    this.setToken({
      token: token.access_token,
      type: 'oauth',
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
      refreshToken: token.refresh_token,
      // A refresh response may omit id_token — keep the one from initial login.
      idToken: token.id_token ?? tokenInfo.idToken
    });
    return token;
  }
}

async function nextSecret(source: SecretSource): Promise<string | undefined> {
  try {
    return await source.next();
  } catch (error) {
    if (error instanceof UiPathError) {
      throw error;
    }
    const failure = new AuthenticationError({
      message: `Could not get an access token for this call: ${error instanceof Error ? error.message : String(error)}`,
    });
    Object.defineProperty(failure, 'cause', { value: error, writable: true, configurable: true });
    throw failure;
  }
}
