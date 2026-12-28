// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { io } from 'socket.io-client';
import { WebSocketSession } from '@/services/conversational-agent/conversations/session/websocket-session';
import { SDKInternalsRegistry } from '@/core/internals/registry';
import { ConnectionStatus, LogLevel } from '@/core/websocket/types';
import { WEBSOCKET_QUERY_PARAMS } from '@/utils/constants/headers';
import { ValidationError } from '@/core/errors';
import { TEST_CONSTANTS } from '@tests/utils/mocks';
import { WEBSOCKET_TEST_CONSTANTS } from '@tests/utils/constants';
import { WEBSOCKET_EVENTS } from '@/services/conversational-agent/constants';

// ===== MOCKING =====

// Mock socket.io-client
let mockSocketInstance: any;

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocketInstance)
}));

// ===== TEST SETUP =====
const mockConfig = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  orgName: TEST_CONSTANTS.ORGANIZATION_ID,
  tenantName: TEST_CONSTANTS.TENANT_ID
};

const mockContext = {};

const stopTokenSync = vi.fn();
let tokenChangeListener: (() => void) | undefined;

const mockTokenManager = {
  getValidToken: vi.fn().mockResolvedValue(WEBSOCKET_TEST_CONSTANTS.TOKEN),
  getToken: vi.fn().mockReturnValue(WEBSOCKET_TEST_CONSTANTS.TOKEN),
  onTokenChange: vi.fn((listener: () => void) => {
    tokenChangeListener = listener;
    listener();
    return stopTokenSync;
  })
};

let mockInstance: any;

// ===== TEST SUITE =====
describe('WebSocketSession Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockSocketInstance = {
      id: 'socket-123',
      connected: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      onAny: vi.fn(),
      onAnyOutgoing: vi.fn()
    };

    mockInstance = {};
    SDKInternalsRegistry.set(mockInstance, {
      config: mockConfig as any,
      context: mockContext as any,
      tokenManager: mockTokenManager as any
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==================== Constructor ====================
  describe('constructor', () => {
    it('should create instance from SDKInternalsRegistry', () => {
      const session = new WebSocketSession(mockInstance);

      expect(session).toBeInstanceOf(WebSocketSession);
      expect(session.connectionStatus).toBe(ConnectionStatus.Disconnected);
      expect(session.isConnected).toBe(false);
    });

    it('should use WEBSOCKET_LOGGER_PREFIX and merge logLevel from options', () => {
      const session = new WebSocketSession(mockInstance, {
        logLevel: LogLevel.Debug
      });

      expect(session).toBeInstanceOf(WebSocketSession);
      expect(session.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== connect() - Query Parameters ====================
  describe('connect()', () => {
    it('should pass orgName and tenantName as query params', () => {
      const session = new WebSocketSession(mockInstance);

      session.connect();

      expect(io).toHaveBeenCalledTimes(1);
      const ioCall = (io as any).mock.calls[0];
      const options = ioCall[1];

      expect(options.query).toEqual({
        [WEBSOCKET_QUERY_PARAMS.ORGANIZATION_ID]: TEST_CONSTANTS.ORGANIZATION_ID,
        [WEBSOCKET_QUERY_PARAMS.TENANT_ID]: TEST_CONSTANTS.TENANT_ID
      });
    });

    it('should include externalUserId when provided in options', () => {
      const session = new WebSocketSession(mockInstance, {
        externalUserId: 'user-123'
      });

      session.connect();

      expect(io).toHaveBeenCalledTimes(1);
      const ioCall = (io as any).mock.calls[0];
      const options = ioCall[1];

      expect(options.query).toEqual({
        [WEBSOCKET_QUERY_PARAMS.ORGANIZATION_ID]: TEST_CONSTANTS.ORGANIZATION_ID,
        [WEBSOCKET_QUERY_PARAMS.TENANT_ID]: TEST_CONSTANTS.TENANT_ID,
        [WEBSOCKET_QUERY_PARAMS.EXTERNAL_USER_ID]: 'user-123'
      });
    });

    it('should include surfaceName and surfaceVersion when provided in options', () => {
      const session = new WebSocketSession(mockInstance, {
        surfaceName: 'agent_builder_frontend',
        surfaceVersion: '2.0.0'
      });

      session.connect();

      expect(io).toHaveBeenCalledTimes(1);
      const ioCall = (io as any).mock.calls[0];
      const options = ioCall[1];

      expect(options.query).toEqual({
        [WEBSOCKET_QUERY_PARAMS.ORGANIZATION_ID]: TEST_CONSTANTS.ORGANIZATION_ID,
        [WEBSOCKET_QUERY_PARAMS.TENANT_ID]: TEST_CONSTANTS.TENANT_ID,
        [WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_NAME]: 'agent_builder_frontend',
        [WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_VERSION]: '2.0.0'
      });
    });

    it('should include only surfaceName when surfaceVersion is omitted', () => {
      const session = new WebSocketSession(mockInstance, {
        surfaceName: 'standalone_chat'
      });

      session.connect();

      const ioCall = (io as any).mock.calls[0];
      const options = ioCall[1];

      expect(options.query).toEqual({
        [WEBSOCKET_QUERY_PARAMS.ORGANIZATION_ID]: TEST_CONSTANTS.ORGANIZATION_ID,
        [WEBSOCKET_QUERY_PARAMS.TENANT_ID]: TEST_CONSTANTS.TENANT_ID,
        [WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_NAME]: 'standalone_chat'
      });
    });

    it('should omit surface query params entirely when neither is set', () => {
      const session = new WebSocketSession(mockInstance);

      session.connect();

      const ioCall = (io as any).mock.calls[0];
      const options = ioCall[1];

      expect(options.query).not.toHaveProperty(WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_NAME);
      expect(options.query).not.toHaveProperty(WEBSOCKET_QUERY_PARAMS.CONVERSATIONAL_SURFACE_VERSION);
    });
  });

  // ==================== Without a tenant ====================
  describe('without a tenant', () => {
    let tenantlessInstance: object;

    beforeEach(() => {
      tenantlessInstance = {};
      SDKInternalsRegistry.set(tenantlessInstance, {
        config: { baseUrl: TEST_CONSTANTS.BASE_URL, orgName: TEST_CONSTANTS.ORGANIZATION_ID } as any,
        context: mockContext as any,
        tokenManager: mockTokenManager as any
      });
    });

    it('should throw a ValidationError from connect() without opening a socket', () => {
      const session = new WebSocketSession(tenantlessInstance as any);

      expect(() => session.connect()).toThrow(ValidationError);
      expect(io).not.toHaveBeenCalled();
    });

    it('should reject getConnectedSocket() with a ValidationError without opening a socket', async () => {
      const session = new WebSocketSession(tenantlessInstance as any);

      await expect(session.getConnectedSocket()).rejects.toBeInstanceOf(ValidationError);
      expect(io).not.toHaveBeenCalled();
      expect(session.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== onDisconnectedWhileWaiting ====================
  describe('onDisconnectedWhileWaiting', () => {
    it('should auto-connect when getConnectedSocket is called while disconnected', async () => {
      const session = new WebSocketSession(mockInstance);

      const socketPromise = session.getConnectedSocket();

      expect(io).toHaveBeenCalledTimes(1);
      expect(mockSocketInstance.connect).toHaveBeenCalled();

      // Clean up: disconnect to reject the pending promise
      session.disconnect();

      await expect(socketPromise).rejects.toThrow();
    });

    it('should resolve getConnectedSocket after auto-connect succeeds', async () => {
      const session = new WebSocketSession(mockInstance);

      const socketPromise = session.getConnectedSocket();

      expect(io).toHaveBeenCalledTimes(1);

      // Simulate successful connection
      const onHandlers: Record<string, Function> = {};
      mockSocketInstance.on.mock.calls.forEach(([event, handler]: [string, Function]) => {
        onHandlers[event] = handler;
      });

      mockSocketInstance.connected = true;

      if (onHandlers['connect']) {
        onHandlers['connect']();
      }

      const socket = await socketPromise;
      expect(socket).toBe(mockSocketInstance);
      expect(session.connectionStatus).toBe(ConnectionStatus.Connected);
    });
  });

  // ==================== reauthorizeIfStale() ====================
  describe('reauthorizeIfStale()', () => {
    type AuthCallback = (cb: (data: { token: string }) => void) => void;

    /** Connects and completes the socket's auth with the token manager's token. */
    async function connectAndAuthenticate(session: WebSocketSession): Promise<void> {
      session.connect();
      const { auth } = vi.mocked(io).mock.calls[0][1] as { auth: AuthCallback };
      await new Promise<void>((resolve) => auth(() => resolve()));
      mockSocketInstance.connected = true;
    }

    beforeEach(() => {
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.TOKEN);
    });

    it('should not reauthorize while the socket has the current token', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectAndAuthenticate(session);

      session.reauthorizeIfStale(mockSocketInstance);

      expect(mockSocketInstance.emit).not.toHaveBeenCalled();
    });

    it('should send the refreshed token once after the token changes', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectAndAuthenticate(session);
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);

      session.reauthorizeIfStale(mockSocketInstance);
      session.reauthorizeIfStale(mockSocketInstance);

      expect(mockSocketInstance.emit).toHaveBeenCalledTimes(1);
      expect(mockSocketInstance.emit).toHaveBeenCalledWith(WEBSOCKET_EVENTS.REAUTHORIZE, {
        token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN
      });
    });

    it('should not reauthorize a socket that is not connected', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectAndAuthenticate(session);
      mockSocketInstance.connected = false;
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);

      session.reauthorizeIfStale(mockSocketInstance);

      expect(mockSocketInstance.emit).not.toHaveBeenCalled();
    });

    it('should not reauthorize when there is no token', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectAndAuthenticate(session);
      mockTokenManager.getToken.mockReturnValue(undefined);

      session.reauthorizeIfStale(mockSocketInstance);

      expect(mockSocketInstance.emit).not.toHaveBeenCalled();
    });
  });

  // ==================== token sync while connected ====================
  describe('token sync while connected', () => {
    type AuthCallback = (cb: (data: { token: string }) => void) => void;

    /** Connects, completes auth and fires the socket's connect event. */
    async function connectSocket(session: WebSocketSession): Promise<void> {
      session.connect();
      const { auth } = vi.mocked(io).mock.calls[0][1] as { auth: AuthCallback };
      await new Promise<void>((resolve) => auth(() => resolve()));
      mockSocketInstance.connected = true;
      const onConnect = mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'connect')[1];
      onConnect();
    }

    beforeEach(() => {
      tokenChangeListener = undefined;
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.TOKEN);
    });

    it('should send the refreshed token as soon as it changes', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      expect(mockSocketInstance.emit).not.toHaveBeenCalled();

      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      tokenChangeListener!();

      expect(mockSocketInstance.emit).toHaveBeenCalledWith(WEBSOCKET_EVENTS.REAUTHORIZE, {
        token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN
      });
    });

    it('should not send the token while the socket is reconnecting', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      mockSocketInstance.connected = false;

      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      tokenChangeListener!();

      expect(mockSocketInstance.emit).not.toHaveBeenCalled();
    });

    it('should stop following token changes once disconnected', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);

      session.disconnect();

      expect(stopTokenSync).toHaveBeenCalledTimes(1);
    });

    it('should not throw into the token update when sending fails', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      mockSocketInstance.emit.mockImplementation(() => {
        throw new Error(WEBSOCKET_TEST_CONSTANTS.SYNC_HANDLER_FAILURE);
      });

      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);

      expect(() => tokenChangeListener!()).not.toThrow();
      expect(mockSocketInstance.emit).toHaveBeenCalled();
    });

    it('should stop following token changes when the server closes the socket, and resume on reconnect', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      const onDisconnect = mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'disconnect')[1];

      mockSocketInstance.connected = false;
      onDisconnect(WEBSOCKET_TEST_CONSTANTS.DISCONNECT_REASON);
      expect(stopTokenSync).toHaveBeenCalledTimes(1);

      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      mockSocketInstance.connected = true;
      mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'connect')[1]();

      expect(mockTokenManager.onTokenChange).toHaveBeenCalledTimes(2);
      expect(mockSocketInstance.emit).toHaveBeenCalledWith(WEBSOCKET_EVENTS.REAUTHORIZE, {
        token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN
      });
    });

    it('should keep following token changes when a winding-down socket disconnects', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      const oldSocket = mockSocketInstance;
      session.deprecateSocket(oldSocket);
      stopTokenSync.mockClear();

      mockSocketInstance = { ...oldSocket, id: 'socket-456', connected: false, on: vi.fn(), emit: vi.fn() };
      session.connect();
      mockSocketInstance.connected = true;
      mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'connect')[1]();
      oldSocket.on.mock.calls.find(([event]: [string]) => event === 'disconnect')[1](WEBSOCKET_TEST_CONSTANTS.DISCONNECT_REASON);

      expect(stopTokenSync).not.toHaveBeenCalled();
    });

    it('should keep the token out of the debug log of outgoing events', () => {
      const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
      const session = new WebSocketSession(mockInstance, { logLevel: LogLevel.Debug });
      session.connect();
      const logOutgoing = mockSocketInstance.onAnyOutgoing.mock.calls[0][0];

      logOutgoing(WEBSOCKET_EVENTS.REAUTHORIZE, { token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN });

      expect(debugSpy).toHaveBeenCalledWith(expect.any(String), 'Outgoing:', expect.objectContaining({ data: '[REDACTED]' }));
      expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
    });

    it('should send a token that changed during a reconnect once connected again', async () => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      mockSocketInstance.connected = false;
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      tokenChangeListener!();
      expect(mockSocketInstance.emit).not.toHaveBeenCalled();

      mockSocketInstance.connected = true;
      const onConnect = mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'connect')[1];
      onConnect();

      expect(mockTokenManager.onTokenChange).toHaveBeenCalledTimes(1);
      expect(mockSocketInstance.emit).toHaveBeenCalledWith(WEBSOCKET_EVENTS.REAUTHORIZE, {
        token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN
      });
    });

    it.each([
      { recovered: true, reauthorizes: true },
      { recovered: false, reauthorizes: false }
    ])('should reauthorize after reconnecting only if the session was recovered ($recovered)', async ({ recovered, reauthorizes }) => {
      const session = new WebSocketSession(mockInstance);
      await connectSocket(session);
      mockSocketInstance.connected = false;
      mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'disconnect')[1](WEBSOCKET_TEST_CONSTANTS.DISCONNECT_REASON);

      // The reconnect handshake sends the refreshed token.
      mockTokenManager.getToken.mockReturnValue(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      mockTokenManager.getValidToken.mockResolvedValueOnce(WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN);
      const { auth } = vi.mocked(io).mock.calls[0][1] as { auth: AuthCallback };
      await new Promise<void>((resolve) => auth(() => resolve()));
      mockSocketInstance.recovered = recovered;
      mockSocketInstance.connected = true;
      mockSocketInstance.on.mock.calls.find(([event]: [string]) => event === 'connect')[1]();

      if (reauthorizes) {
        expect(mockSocketInstance.emit).toHaveBeenCalledWith(WEBSOCKET_EVENTS.REAUTHORIZE, {
          token: WEBSOCKET_TEST_CONSTANTS.REFRESHED_TOKEN
        });
      } else {
        expect(mockSocketInstance.emit).not.toHaveBeenCalled();
      }
    });
  });
});
