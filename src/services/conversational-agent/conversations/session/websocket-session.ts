/**
 * WebSocketSession - WebSocket connection for Conversational Agent
 */

import type { Socket } from 'socket.io-client';
import type { IUiPath } from '@/core/types';
import { assertTenant } from '@/core/http/request-path';
import { BaseWebSocket, ConnectionStatus } from '@/core/websocket';
import type { ConversationalAgentOptions } from '@/models/conversational-agent';
import { SDKInternalsRegistry } from '@/core/internals';

import { WEBSOCKET_QUERY_PARAMS } from '@/utils/constants/headers';
import { WEBSOCKET_EVENTS, WEBSOCKET_LOGGER_PREFIX } from '@/services/conversational-agent/constants';

/**
 * WebSocket session for Conversational Agent
 */
export class WebSocketSession extends BaseWebSocket {
  private _externalUserId?: string;
  private _surfaceName?: string;
  private _surfaceVersion?: string;
  private _stopTokenSync: (() => void) | null = null;

  /**
   * Creates an instance of the WebSocketSession.
   *
   * @param instance - UiPath SDK instance providing authentication and configuration
   * @param options - Optional configuration
   */
  constructor(instance: IUiPath, options?: ConversationalAgentOptions) {
    const { config, context, tokenManager } = SDKInternalsRegistry.get(instance);
    super(
      {
        ...config,
        logLevel: options?.logLevel
      },
      context,
      tokenManager,
      WEBSOCKET_LOGGER_PREFIX
    );

    this._externalUserId = options?.externalUserId;
    this._surfaceName = options?.surfaceName;
    this._surfaceVersion = options?.surfaceVersion;

    // Follow token changes only while connected, so a dropped session isn't kept alive by the listener.
    this.onConnectionStatusChanged((status) => {
      if (status === ConnectionStatus.Connected) {
        this._stopTokenSync ??= this._tokenManager.onTokenChange(() => this.syncSocketToken());
        // A token set during a reconnect handshake was skipped while disconnected.
        this.syncSocketToken();
      } else if (status === ConnectionStatus.Disconnected) {
        this.stopTokenSync();
      }
    });
  }

  /**
   * Connects to WebSocket with organization and tenant headers
   *
   * Token retrieval is handled automatically by BaseWebSocket on every
   * connection/reconnection.
   *
   * @throws ValidationError when the SDK started without a tenant
   */
  connect(): void {
    assertTenant(this._config);
    const query: Record<string, string> = {};

    if (this._config.orgName) {
      query[WEBSOCKET_QUERY_PARAMS.ORGANIZATION_ID] = this._config.orgName;
    }
    query[WEBSOCKET_QUERY_PARAMS.TENANT_ID] = this._config.tenantName;
    if (this._externalUserId) {
      query[WEBSOCKET_QUERY_PARAMS.EXTERNAL_USER_ID] = this._externalUserId;
    }
    if (this._surfaceName) {
      query[WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_NAME] = this._surfaceName;
    }
    if (this._surfaceVersion) {
      query[WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_VERSION] = this._surfaceVersion;
    }

    this.connectWithOptions({ query });
  }

  /**
   * Checks the tenant before the base class registers a status listener.
   */
  override async getConnectedSocket(): Promise<Socket> {
    assertTenant(this._config);
    return super.getConnectedSocket();
  }

  /**
   * Sends the current token on `socket` when it authenticated with an older one, since the
   * server keeps a socket's handshake token for the life of that socket.
   *
   * @param socket - Socket to refresh
   */
  reauthorizeIfStale(socket: Socket): void {
    // socket.io buffers emits while disconnected and replays them after the next handshake,
    // which could put an older token back on the socket.
    if (!socket.connected) {
      return;
    }
    const token = this._tokenManager.getToken();
    if (!token || token === this._socketTokens.get(socket)) {
      return;
    }
    socket.emit(WEBSOCKET_EVENTS.REAUTHORIZE, { token });
    this._socketTokens.set(socket, token);
  }

  /**
   * Stops following token changes when the current socket drops; a reconnect starts again.
   * A winding-down socket that drops leaves the current socket's listener alone.
   */
  protected override onSocketDisconnected(socket: Socket): void {
    if (socket === this._socket) {
      this.stopTokenSync();
    }
  }

  /**
   * Keeps the token in `reauthorize` events out of debug logs.
   */
  protected override outgoingLogData(event: string, data: unknown): unknown {
    return event === WEBSOCKET_EVENTS.REAUTHORIZE ? '[REDACTED]' : data;
  }

  /**
   * Auto-connects when getConnectedSocket is called while disconnected
   */
  protected override onDisconnectedWhileWaiting(): void {
    this.connect();
  }

  /**
   * Removes the token change listener, if any.
   */
  private stopTokenSync(): void {
    this._stopTokenSync?.();
    this._stopTokenSync = null;
  }

  /**
   * Pushes a changed token to the connected socket. Runs inside `updateToken()`, so it never throws.
   */
  private syncSocketToken(): void {
    if (!this._socket) {
      return;
    }
    try {
      this.reauthorizeIfStale(this._socket);
    } catch (error) {
      this._logger.warn('Failed to send the refreshed token:', error);
    }
  }
}
