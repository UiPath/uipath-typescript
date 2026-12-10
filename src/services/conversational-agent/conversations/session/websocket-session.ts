/**
 * WebSocketSession - WebSocket connection for Conversational Agent
 */

import type { Socket } from 'socket.io-client';
import type { IUiPath } from '@/core/types';
import { assertTenant } from '@/core/http/request-path';
import { BaseWebSocket } from '@/core/websocket';
import type { ConversationalAgentOptions } from '@/models/conversational-agent';
import { SDKInternalsRegistry } from '@/core/internals';

import { WEBSOCKET_QUERY_PARAMS } from '@/utils/constants/headers';
import { WEBSOCKET_LOGGER_PREFIX } from '../../constants';

/**
 * WebSocket session for Conversational Agent
 */
export class WebSocketSession extends BaseWebSocket {
  private _externalUserId?: string;
  private _surfaceName?: string;
  private _surfaceVersion?: string;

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
   * Auto-connects when getConnectedSocket is called while disconnected
   */
  protected override onDisconnectedWhileWaiting(): void {
    this.connect();
  }
}
