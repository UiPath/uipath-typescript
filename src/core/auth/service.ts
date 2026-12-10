import { Config } from '../config/config';
import { ExecutionContext } from '../context/execution';
import { TokenManager } from './token-manager';
import { AuthToken, TokenInfo, OAuthContext, LogoutOptions } from './types';
import { AUTH_STORAGE_KEYS } from './constants';
import { hasOAuthConfig } from '../config/sdk-config';
import { isBrowser } from '../../utils/platform';
import { SessionStore } from '../../utils/storage/session-store';
import { NO_OP_STORE } from '../../utils/storage/no-op-store';
import type { KeyValueStore } from '../../utils/storage/key-value-store';
import { IDENTITY_ENDPOINTS } from '../../utils/constants/endpoints';
import { GUID_REGEX } from '../../utils/validation/guid';

const store: KeyValueStore = SessionStore.open() ?? NO_OP_STORE;
const TRAILING_SLASHES_REGEX = /\/+$/;
/** Query parameters Identity adds to the redirect URI when it returns from sign-in. */
const OAUTH_RESPONSE_PARAMS = ['code', 'state', 'scope', 'session_state', 'iss'] as const;

export class AuthService {
  private config: Config;
  private tokenManager: TokenManager;
  // Set when the sign-in callback changed the address bar and routers have not been told yet.
  private addressBarRestored = false;

  constructor(config: Config, executionContext: ExecutionContext) {
    // Only use stored OAuth context when completing an active callback (URL has ?code=).
    // If stored context exists but we're NOT in a callback, it's stale from a
    // failed/abandoned flow (e.g. scope mismatch, invalid redirect URI) and must
    // be cleared so the fresh config takes effect.
    const isCallback = AuthService.isInOAuthCallback();
    const storedContext = isCallback ? AuthService.getStoredOAuthContext() : null;

    if (!isCallback) {
      AuthService._clearStoredOAuthContext();
    }

    const effectiveConfig = storedContext ? AuthService._mergeConfigWithContext(config, storedContext) : config;

    this.config = effectiveConfig;
    const isOAuth = hasOAuthConfig(effectiveConfig);
    this.tokenManager = new TokenManager(executionContext, effectiveConfig, isOAuth);

    // Auto-load token from storage on initialization
    // This ensures isAuthenticated() returns true after page refresh if a valid token exists
    this.tokenManager.loadFromStorage();
  }

  /**
   * Check if we're in an OAuth callback state
   */
  public static isInOAuthCallback(): boolean {
    if (!isBrowser) return false;
    
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const hasCodeVerifier = AuthService._readCodeVerifier();
    
    return !!(code && hasCodeVerifier);
  }

  /**
   * Get stored OAuth context
   */
  public static getStoredOAuthContext(): OAuthContext | null {
    const context = store.read<OAuthContext>(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
    
    // Validate required fields
    if (!context?.codeVerifier || !context.clientId || !context.redirectUri || 
        !context.baseUrl || !context.orgName) {
      store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
      return null;
    }
    
    return context;
  }

  /**
   * Clear stale OAuth context from session storage.
   * Called when there is no active OAuth callback, meaning any stored context
   * is left over from a failed or abandoned flow.
   */
  private static _clearStoredOAuthContext(): void {
    store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
  }

  private static _readCodeVerifier(): string | undefined {
    return store.read<OAuthContext>(AUTH_STORAGE_KEYS.OAUTH_CONTEXT)?.codeVerifier;
  }

  /** Leaves the callback behind without exchanging its code: forgets the sign-in state and cleans the URL. */
  private static _discardCallback(): void {
    const context = store.read<OAuthContext>(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
    store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
    window.history.replaceState({}, '', AuthService._postSignInUrl(context?.returnTo));
  }

  /**
   * Merges provided config with stored OAuth context, prioritizing stored values
   */
  private static _mergeConfigWithContext(config: Config, context: OAuthContext): Config {
    return {
      ...config,
      baseUrl: context.baseUrl,
      orgName: context.orgName,
      tenantName: context.tenantName,
      clientId: context.clientId,
      redirectUri: context.redirectUri,
      scope: context.scope
    };
  }

  /**
   * Get the token manager instance
   */
  public getTokenManager(): TokenManager {
    return this.tokenManager;
  }

  /**
   * Authenticates the user based on the provided SDK configuration.
   * This method handles OAuth 2.0 authentication flow only.
   * For secret-based authentication, see authenticateWithSecret().
   * @param config The SDK configuration object.
   * @returns A promise that resolves to true if authentication is successful, otherwise false.
   * In an OAuth flow, this method will trigger a page redirect and the promise will not resolve.
   */
  public async authenticate(config: Config): Promise<boolean> {
    if (!isBrowser) {
      return false;
    }
    
    // First priority: Complete OAuth callback if we detect it
    if (AuthService.isInOAuthCallback()) {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');
      
      if (!code) {
        throw new Error('Authorization code missing in OAuth callback');
      }
      // A session is already there: a tab sharing the store signed in first, or this callback was
      // handled before. The code is not needed then, but the callback still has to be wound up, or
      // its spent code would be tried again on a later load.
      if (this.tokenManager.hasValidToken()) {
        AuthService._discardCallback();
        return true;
      }
      
      // Ensure we have OAuth config for callback completion
      if (!hasOAuthConfig(config)) {
        throw new Error('OAuth configuration incomplete: clientId, redirectUri, and scope are required for OAuth callback');
      }
      
      const result = await this._authenticateWithOAuth(config.clientId, config.redirectUri, config.scope);
      return result;
    }
    
    // Secondly: Try to load existing valid token from storage
    const loadedFromStorage = this.tokenManager.loadFromStorage();
    
    // If we have a valid token from storage, return true
    if (loadedFromStorage && this.tokenManager.hasValidToken()) {
      return true;
    }

    // An expired stored token is renewed with its refresh token before falling back to a new sign-in
    if (await this._renewExpiredToken()) {
      return true;
    }

    // Start new OAuth flow if config has OAuth fields
    if (hasOAuthConfig(config)) {
      return await this._authenticateWithOAuth(config.clientId, config.redirectUri, config.scope);
    }

    return false;
  }
  

  /**
   * Authenticate using OAuth flow
   */
  private async _authenticateWithOAuth(clientId: string, redirectUri: string, scope: string): Promise<boolean> {
    if (!isBrowser) {
      throw new Error('OAuth flow is only supported in browser environments');
    }

    // Check if we have a stored code verifier indicating we're in an OAuth flow
    const codeVerifier = AuthService._readCodeVerifier();
    const isInOAuthFlow = codeVerifier !== undefined;

    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');

    // If we're in an OAuth flow (server-controlled code verifier exists), handle the callback
    if (isInOAuthFlow) {
      // We're expecting a callback - validate parameters
      if (!code) {
        // Clear stored state on error
        store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
        throw new Error('Authorization code missing in OAuth callback');
      }
      
      // Validate the authorization code format before using it
      // OAuth authorization codes should be alphanumeric with some special characters
      const codePattern = /^[A-Za-z0-9\-._~+/]+=*$/;
      if (!codePattern.test(code)) {
        // Clear stored state on error
        store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);
        throw new Error('Invalid authorization code format');
      }
      
      // Authorization code is present and validated, so we can exchange it for a token.
      await this._handleOAuthCallback(code, clientId, redirectUri);
      return this.hasValidToken();
    } else {
      // Not in an OAuth flow - initiate one
      // Ignore any URL parameters that might be present
      await this._initiateOAuthFlow(clientId, redirectUri, scope);
      // This line is not expected to be reached due to redirect
      return false;
    }
  }

  /**
   * Authenticate using API secret
   */
  public authenticateWithSecret(secret: string): boolean {
    try {
      this.updateToken({ token: secret, type: 'secret' });
      return true;
    } catch (error) {
      console.error('Failed to authenticate with secret', error);
      return false;
    }
  }

  /**
   * Updates the access token used for API requests
   * @param tokenInfo The token information containing the access token, type, expiration, and optional refresh/ID tokens
   */
  public updateToken(tokenInfo: TokenInfo): void {
    this.tokenManager.setToken(tokenInfo);
  }

  /**
   * Checks if the current token is valid
   */
  public hasValidToken(): boolean {
    return this.tokenManager.hasValidToken();
  }

  /**
   * Clears all authentication state and asks Identity to revoke the refresh
   * token. With `endSession: true`, also redirects the browser to end the
   * UiPath platform session (skipped with a warning when the session has no
   * OIDC ID token).
   */
  public logout(options?: LogoutOptions): void {
    // Capture the tokens before clearToken() wipes them.
    const idTokenHint = options?.endSession ? this.tokenManager.getIdToken() : undefined;
    const refreshToken = this.tokenManager.getTokenInfo()?.refreshToken;

    // End-session is an unauthenticated Identity endpoint — id_token_hint is
    // what proves the request, so without an ID token there is nothing to send.
    if (options?.endSession && isBrowser && !idTokenHint) {
      console.warn(
        'endSession skipped — no OIDC ID token is available for this ' +
        'session. Sign in again to enable it; the user was signed out of ' +
        'the app only.'
      );
    }

    this.tokenManager.clearToken();

    // Clear stored OAuth context — it would be left behind if logout() is
    // called mid-OAuth-flow (before the callback completes the cleanup).
    store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);

    // Started before the end-session redirect below, which would otherwise leave no page to send it from.
    if (refreshToken) {
      void this.tokenManager.revokeRefreshToken(refreshToken);
    }

    if (options?.endSession && isBrowser && idTokenHint) {
      window.location.href = this._buildEndSessionUrl({
        idTokenHint,
        // The configured redirectUri is registered with Identity by
        // definition, so it passes the exact-match validation.
        postLogoutRedirectUri: this.config.redirectUri
      });
    }
  }

  /**
   * Get the current token
   */
  public getToken(): string | undefined {
    if (!this.tokenManager.hasValidToken()) {
      return undefined;
    }
    return this.tokenManager.getToken();
  }

  /**
   * Tells client-side routers that the sign-in callback changed the address bar. A router created
   * before the sign-in completed only re-reads the address bar on popstate. Kept apart from the
   * restore itself, so the caller can first make the SDK ready for the code routers run in response.
   */
  public announceRestoredUrl(): void {
    if (!this.addressBarRestored) {
      return;
    }
    this.addressBarRestored = false;

    try {
      // The event carries no state, which is what makes Vue Router rebuild its bookkeeping for the restored URL.
      window.dispatchEvent(new window.PopStateEvent('popstate'));
    } catch (error) {
      console.warn('[UiPath SDK] Could not announce the restored page URL', error);
    }
  }

  /**
   * Generates a random code verifier for PKCE
   */
  generateCodeVerifier(): string {
    if (isBrowser) {
      const array = new Uint8Array(32);
      crypto.getRandomValues(array);
      return this._base64URLEncode(array);
    } else {
      // In Node.js environment
      try {
      const crypto = require('crypto');
      return crypto.randomBytes(32)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
      } catch {
        throw new Error("crypto not available in browser")
      }
    }
  }

  /**
   * Generates a code challenge from the code verifier
   */
  async generateCodeChallenge(codeVerifier: string): Promise<string> {
    if (isBrowser) {
      const encoder = new TextEncoder();
      const data = encoder.encode(codeVerifier);
      const hash = await crypto.subtle.digest('SHA-256', data);
      return this._base64URLEncode(new Uint8Array(hash));
    } else {
      // In Node.js environment
      try {
      const crypto = require('crypto');
      return crypto.createHash('sha256')
        .update(codeVerifier)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
      } catch {
        throw new Error("crypto not available in browser")
      }
    }
  }

  /**
   * Gets the authorization URL for the OAuth flow
   */
  getAuthorizationUrl(params: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string;
    state?: string;
  }): string {
    const queryParams = new URLSearchParams({
      response_type: 'code',
      client_id: params.clientId,
      redirect_uri: params.redirectUri,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
      // `offline_access` (refresh token) and `openid` (ID token for
      // endSession) are required by the SDK itself.
      scope: params.scope + ' offline_access openid',
      state: params.state || this.generateCodeVerifier().slice(0, 16)
    });

    // acr_values is omitted by default: Identity resolves the target org from
    // client_id, and sending acr_values routes directly to the org's SAML IdP,
    // which blocks Basic Auth users in mixed-auth orgs. `enforceSso` opts back in.
    const authorizeUrl = `${this.config.baseUrl}/${IDENTITY_ENDPOINTS.AUTHORIZE}?${queryParams.toString()}`;
    if (!this.config.enforceSso) {
      return authorizeUrl;
    }

    // Routing rewrites tenantName to tenant:<guid> only on the org-less authorize path.
    const orgName = this.config.orgName;
    const acrKey = GUID_REGEX.test(orgName) ? 'tenant' : 'tenantName';
    return `${authorizeUrl}&acr_values=${encodeURIComponent(`${acrKey}:${orgName}`)}`;
  }

  /**
   * Builds the Identity end-session URL (OIDC RP-initiated logout).
   */
  private _buildEndSessionUrl(params: { idTokenHint: string; postLogoutRedirectUri?: string }): string {
    const queryParams = new URLSearchParams();
    queryParams.set('id_token_hint', params.idTokenHint);
    if (params.postLogoutRedirectUri) {
      queryParams.set('post_logout_redirect_uri', params.postLogoutRedirectUri);
    }
    return `${this.config.baseUrl}/${IDENTITY_ENDPOINTS.END_SESSION}?${queryParams.toString()}`;
  }

  /**
   * Exchanges the authorization code for an access token and automatically updates the current token
   */
  private async _getAccessToken(params: {
    clientId: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
  }): Promise<AuthToken> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: params.clientId,
      code: params.code,
      redirect_uri: params.redirectUri,
      code_verifier: params.codeVerifier
    });

    const response = await fetch(`${this.config.baseUrl}/${IDENTITY_ENDPOINTS.TOKEN}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: response.statusText }));
      console.error("OAuth error:", errorData);
      throw new Error(`Failed to get access token: ${JSON.stringify(errorData)}`);
    }

    const token = await response.json() as AuthToken;
    this.updateToken({
      token: token.access_token,
      type: 'oauth',
      expiresAt: token.expires_in ? new Date(Date.now() + token.expires_in * 1000) : undefined,
      refreshToken: token.refresh_token,
      idToken: token.id_token
    });

    return token;
  }

  /**
   * Base64URL encodes an array buffer
   */
  private _base64URLEncode(buffer: Uint8Array): string {
    const base64 = btoa(String.fromCharCode(...buffer));
    return base64
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  private async _initiateOAuthFlow(clientId: string, redirectUri: string, scope: string): Promise<void> {
    const codeVerifier = this.generateCodeVerifier();
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);

    // Store complete OAuth context for callback completion
    const oauthContext: OAuthContext = {
      codeVerifier,
      clientId,
      redirectUri,
      baseUrl: this.config.baseUrl,
      orgName: this.config.orgName,
      tenantName: this.config.tenantName,
      scope,
      returnTo: window.location.href
    };
    
    // The callback cannot complete without this state, so do not redirect when it was not stored.
    if (!store.write(AUTH_STORAGE_KEYS.OAUTH_CONTEXT, oauthContext)) {
      throw new Error('Could not store the OAuth sign-in state in session storage');
    }

    const authUrl = this.getAuthorizationUrl({
      clientId,
      redirectUri,
      codeChallenge,
      scope
    });
    
    window.location.href = authUrl;
  }

  private async _handleOAuthCallback(code: string, clientId: string, redirectUri: string): Promise<void> {
    const context = AuthService.getStoredOAuthContext();
    if (!context) {
      throw new Error('Code verifier not found in session storage. Authentication may have been interrupted.');
    }

    await this._getAccessToken({
      clientId,
      redirectUri,
      code,
      codeVerifier: context.codeVerifier
    });

    // Clear OAuth context after successful token exchange
    store.remove(AUTH_STORAGE_KEYS.OAUTH_CONTEXT);

    this.addressBarRestored = AuthService._restoreAddressBar(context.returnTo);
  }

  /**
   * Puts the page the sign-in started from back in the address bar, without a reload. The history
   * state is kept because routers store their bookkeeping in it. Never fails the sign-in: by now the
   * token is stored, and this step is cosmetic.
   * @returns Whether the address bar was updated
   */
  private static _restoreAddressBar(returnTo: string | undefined): boolean {
    try {
      window.history.replaceState(window.history.state, '', AuthService._postSignInUrl(returnTo));
      return true;
    } catch (error) {
      console.warn('[UiPath SDK] Could not restore the page URL after sign-in', error);
      return false;
    }
  }

  private static _postSignInUrl(returnTo: string | undefined): string {
    const callbackUrl = new URL(window.location.href);
    const startUrl = AuthService._parseReturnTo(returnTo, callbackUrl);

    // Built on the callback URL, so that nothing but path, query and hash can come from returnTo.
    const url = new URL(callbackUrl.href);
    if (startUrl) {
      url.pathname = startUrl.pathname;
      url.search = startUrl.search;
      url.hash = startUrl.hash;
    }

    // Identity's parameters sit on the callback URL, and on a returnTo that is itself a leftover callback
    // URL. Any other page is restored exactly as it was left, so its own query string survives.
    const isLeftoverCallback = startUrl !== undefined
      && startUrl.searchParams.has('code')
      && startUrl.pathname.replace(TRAILING_SLASHES_REGEX, '') === callbackUrl.pathname.replace(TRAILING_SLASHES_REGEX, '');
    if (!startUrl || isLeftoverCallback) {
      OAUTH_RESPONSE_PARAMS.forEach((param) => url.searchParams.delete(param));
    }
    return url.toString();
  }

  // returnTo is read back from sessionStorage, which page scripts can tamper with: only a URL of this
  // page's own scheme and host is restored.
  private static _parseReturnTo(returnTo: string | undefined, callbackUrl: URL): URL | undefined {
    if (!returnTo) return undefined;
    try {
      const url = new URL(returnTo);
      return url.protocol === callbackUrl.protocol && url.host === callbackUrl.host ? url : undefined;
    } catch (error) {
      console.warn(error);
      return undefined;
    }
  }

  /** Renews an expired stored access token with its refresh token; false means a new sign-in is needed. */
  private async _renewExpiredToken(): Promise<boolean> {
    const tokenInfo = this.tokenManager.getTokenInfo();
    if (!tokenInfo?.refreshToken || !this.tokenManager.isTokenExpired(tokenInfo)) {
      return false;
    }

    try {
      await this.tokenManager.refreshAccessToken();
      return this.tokenManager.hasValidToken();
    } catch (error) {
      console.warn('[UiPath SDK] Could not renew the stored session, signing in again', error);
      return false;
    }
  }
}
