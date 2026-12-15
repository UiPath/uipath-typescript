// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock socket.io-client BEFORE any imports that use it
let mockSocketInstance: any;

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocketInstance)
}));

import { io } from 'socket.io-client';
import { BaseWebSocket } from '@/core/websocket/base';
import { ConnectionStatus, LogLevel } from '@/core/websocket/types';
import type {
  BaseWebSocketConfig,
} from '@/core/websocket/types';
import { NetworkError } from '@/core/errors/network';
import { TEST_CONSTANTS } from '@tests/utils/mocks';
import { WEBSOCKET_TEST_CONSTANTS } from '@tests/utils/constants/websocket';

// ===== MOCKING =====

// Subclass that keeps the default onDisconnectedWhileWaiting behaviour
class NonOverridingWebSocket extends BaseWebSocket {}

// Concrete subclass for testing the abstract BaseWebSocket
class TestWebSocket extends BaseWebSocket {
  connect(): void {
    this.connectWithOptions({ query: { test: 'value' } });
  }

  protected override onDisconnectedWhileWaiting(): void {
    this.connect();
  }
}

// ===== TEST SETUP =====
const mockConfig: BaseWebSocketConfig = {
  baseUrl: TEST_CONSTANTS.BASE_URL,
  logLevel: LogLevel.Error // suppress logs in tests
};

const mockExecutionContext = {} as any;

let mockTokenManager: any;

function createTestWebSocket(): TestWebSocket {
  return new TestWebSocket(mockConfig, mockExecutionContext, mockTokenManager, 'Test');
}

/**
 * Helper: find a registered socket.on handler by event name
 */
function getSocketHandler(eventName: string): ((...args: any[]) => void) | undefined {
  const call = mockSocketInstance.on.mock.calls.find(
    (c: any[]) => c[0] === eventName
  );
  return call?.[1];
}

/**
 * Helper: simulate a successful socket connection
 */
function simulateConnect(): void {
  const connectHandler = getSocketHandler('connect');
  mockSocketInstance.connected = true;
  connectHandler?.();
}

/**
 * Helper: simulate a connection error
 */
function simulateConnectError(message = 'Connection failed'): void {
  const errorHandler = getSocketHandler('connect_error');
  errorHandler?.(new Error(message));
}

// ===== TEST SUITE =====
describe('BaseWebSocket Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    mockSocketInstance = {
      id: WEBSOCKET_TEST_CONSTANTS.SOCKET_ID,
      connected: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      onAny: vi.fn(),
      onAnyOutgoing: vi.fn()
    };

    mockTokenManager = {
      getValidToken: vi.fn().mockResolvedValue(WEBSOCKET_TEST_CONSTANTS.TOKEN)
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==================== Connection Status Management ====================
  describe('Connection Status Management', () => {
    it('should have initial status as Disconnected', () => {
      const ws = createTestWebSocket();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });

    it('should change status to Connecting when connect is called', () => {
      const ws = createTestWebSocket();
      ws.connect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);
    });

    it('should change status to Connected when connection succeeds', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);
    });

    it('should change status to Disconnected when disconnect is called', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);

      ws.disconnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== Connection Status Change Handlers ====================
  describe('Connection Status Change Handlers', () => {
    it('should register and call status change handlers', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.onConnectionStatusChanged(handler);

      ws.connect();
      expect(handler).toHaveBeenCalledWith(ConnectionStatus.Connecting, null);

      simulateConnect();
      expect(handler).toHaveBeenCalledWith(ConnectionStatus.Connected, null);
    });

    it('should support multiple handlers', () => {
      const ws = createTestWebSocket();
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      ws.onConnectionStatusChanged(handler1);
      ws.onConnectionStatusChanged(handler2);

      ws.connect();
      simulateConnect();

      expect(handler1).toHaveBeenCalledWith(ConnectionStatus.Connected, null);
      expect(handler2).toHaveBeenCalledWith(ConnectionStatus.Connected, null);
    });

    it('should remove handler when unregister function is called', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      const unregister = ws.onConnectionStatusChanged(handler);

      ws.connect();
      const callCountAfterConnect = handler.mock.calls.length;

      unregister();

      simulateConnect();
      expect(handler.mock.calls.length).toBe(callCountAfterConnect);
    });
  });

  // ==================== getConnectedSocket Method ====================
  describe('getConnectedSocket Method', () => {
    it('should return existing socket when already connected', async () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();

      const socket = await ws.getConnectedSocket();
      expect(socket).toBe(mockSocketInstance);
    });

    it('should initiate connection when disconnected (calls onDisconnectedWhileWaiting)', async () => {
      const ws = createTestWebSocket();

      const promise = ws.getConnectedSocket();

      await new Promise(resolve => setTimeout(resolve, 0));

      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);

      simulateConnect();

      const socket = await promise;
      expect(socket).toBe(mockSocketInstance);
    });

    it('should reject when disconnected while waiting', async () => {
      const ws = createTestWebSocket();
      ws.connect();

      const promise = ws.getConnectedSocket();

      ws.disconnect();

      await expect(promise).rejects.toThrow(NetworkError);
      await expect(promise).rejects.toThrow('WebSocket closed while waiting for connection');
    });

    it('should NOT reject on connection error (stays pending, resolves when eventually connected)', async () => {
      const ws = createTestWebSocket();
      ws.connect();

      const promise = ws.getConnectedSocket();
      let resolved = false;
      let rejected = false;

      promise.then(() => { resolved = true; }).catch(() => { rejected = true; });

      simulateConnectError('Temporary failure');
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(resolved).toBe(false);
      expect(rejected).toBe(false);
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);

      simulateConnect();
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(resolved).toBe(true);
      expect(rejected).toBe(false);
    });
  });

  // ==================== WebSocket Listener Management ====================
  describe('WebSocket Listener Management', () => {
    it('should add event listeners and dispatch events via onAny', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();

      ws.addEventListeners({ 'test-event': handler });
      ws.connect();
      simulateConnect();

      const onAnyCallback = mockSocketInstance.onAny.mock.calls[0]?.[1]
        ?? mockSocketInstance.onAny.mock.calls[0]?.[0];

      onAnyCallback('test-event', { message: 'hello' });

      expect(handler).toHaveBeenCalledWith({ message: 'hello' });
    });

    it('should handle multiple listeners for same event', () => {
      const ws = createTestWebSocket();
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      ws.addEventListeners({ 'test-event': [handler1, handler2] });
      ws.connect();
      simulateConnect();

      const onAnyCallback = mockSocketInstance.onAny.mock.calls[0]?.[1]
        ?? mockSocketInstance.onAny.mock.calls[0]?.[0];

      onAnyCallback('test-event', { data: 'payload' });

      expect(handler1).toHaveBeenCalledWith({ data: 'payload' });
      expect(handler2).toHaveBeenCalledWith({ data: 'payload' });
    });

    it('should remove event listeners', () => {
      const ws = createTestWebSocket();
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      ws.addEventListeners({ 'test-event': [handler1, handler2] });
      ws.removeEventListeners({ 'test-event': handler1 });

      ws.connect();
      simulateConnect();

      const onAnyCallback = mockSocketInstance.onAny.mock.calls[0]?.[1]
        ?? mockSocketInstance.onAny.mock.calls[0]?.[0];

      onAnyCallback('test-event', { data: 'payload' });

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).toHaveBeenCalledWith({ data: 'payload' });
    });

    it('should clear all event listeners', () => {
      const ws = createTestWebSocket();
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      ws.addEventListeners({
        'event-a': handler1,
        'event-b': handler2
      });

      ws.clearEventListeners();

      ws.connect();
      simulateConnect();

      const onAnyCallback = mockSocketInstance.onAny.mock.calls[0]?.[1]
        ?? mockSocketInstance.onAny.mock.calls[0]?.[0];

      onAnyCallback('event-a', {});
      onAnyCallback('event-b', {});

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).not.toHaveBeenCalled();
    });
  });

  // ==================== Connection Error Handling ====================
  describe('Connection Error Handling', () => {
    it('should set connection error when connect_error occurs (NetworkError, status stays Connecting)', () => {
      const ws = createTestWebSocket();
      ws.connect();

      simulateConnectError('Connection failed');

      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);
      expect(ws.connectionError).toBeInstanceOf(NetworkError);
      expect(ws.connectionError?.message).toContain('Connection failed');
    });

    it('should pass error to status change handlers', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.onConnectionStatusChanged(handler);

      ws.connect();
      handler.mockClear();

      simulateConnectError('Auth failed');

      expect(handler).toHaveBeenCalledWith(
        ConnectionStatus.Connecting,
        expect.any(NetworkError)
      );
      const errorArg = handler.mock.calls[0][1] as NetworkError;
      expect(errorArg.message).toContain('Auth failed');
    });

    it('should clear error when connection succeeds', () => {
      const ws = createTestWebSocket();
      ws.connect();

      simulateConnectError('Temporary failure');
      expect(ws.connectionError).toBeInstanceOf(NetworkError);

      simulateConnect();
      expect(ws.connectionError).toBeNull();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);
    });

    it('should abandon connection when disconnected during connect attempt (connect event fires after disconnect)', () => {
      const ws = createTestWebSocket();
      ws.connect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);

      ws.disconnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);

      simulateConnect();

      expect(mockSocketInstance.disconnect).toHaveBeenCalled();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });

    it('should abandon connection when disconnected during error (connect_error fires after disconnect)', () => {
      const ws = createTestWebSocket();
      ws.connect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connecting);

      ws.disconnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);

      simulateConnectError('Late error');

      expect(mockSocketInstance.disconnect).toHaveBeenCalled();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== deprecateSocket ====================
  describe('deprecateSocket', () => {
    it('should deprecate matching socket (nulls _socket, sets Disconnected, does NOT call socket.disconnect())', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);

      mockSocketInstance.disconnect.mockClear();

      ws.deprecateSocket(mockSocketInstance);

      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
      expect(mockSocketInstance.disconnect).not.toHaveBeenCalled();
      expect(ws.isConnected).toBe(false);
    });

    it('should ignore non-matching socket', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);

      const differentSocket = { id: 'different-socket' } as any;
      ws.deprecateSocket(differentSocket);

      expect(ws.connectionStatus).toBe(ConnectionStatus.Connected);
    });
  });

  // ==================== isConnected property ====================
  describe('isConnected property', () => {
    it('should return true only when Connected and socket.connected is true', () => {
      const ws = createTestWebSocket();

      expect(ws.isConnected).toBe(false);

      ws.connect();
      expect(ws.isConnected).toBe(false);

      simulateConnect();
      expect(ws.isConnected).toBe(true);

      mockSocketInstance.connected = false;
      expect(ws.isConnected).toBe(false);

      mockSocketInstance.connected = true;
      ws.disconnect();
      expect(ws.isConnected).toBe(false);
    });
  });

  // ==================== setLogLevel ====================
  describe('setLogLevel', () => {
    it('should set log level on config and logger', () => {
      const ws = createTestWebSocket();

      expect(() => ws.setLogLevel(LogLevel.Debug)).not.toThrow();
      expect(() => ws.setLogLevel(LogLevel.Warn)).not.toThrow();
      expect(() => ws.setLogLevel(LogLevel.Info)).not.toThrow();
      expect(() => ws.setLogLevel(LogLevel.Error)).not.toThrow();
    });
  });

  // ==================== Authentication ====================
  describe('Authentication', () => {
    type AuthCallback = (cb: (data: { token: string }) => void) => void;

    function getAuthFn(): AuthCallback {
      const options = vi.mocked(io).mock.calls[0][1] as { auth: AuthCallback };
      return options.auth;
    }

    it('should return the token from the token manager via getValidToken', async () => {
      const ws = createTestWebSocket();

      await expect(ws.getValidToken()).resolves.toBe(WEBSOCKET_TEST_CONSTANTS.TOKEN);
      expect(mockTokenManager.getValidToken).toHaveBeenCalledTimes(1);
    });

    it('should pass a fresh token to the socket auth callback on each attempt', async () => {
      const ws = createTestWebSocket();
      ws.connect();
      const auth = getAuthFn();
      const cb = vi.fn();

      auth(cb);
      await vi.waitFor(() => expect(cb).toHaveBeenCalledWith({ token: WEBSOCKET_TEST_CONSTANTS.TOKEN }));
      auth(cb);
      await vi.waitFor(() => expect(cb).toHaveBeenCalledTimes(2));
      expect(mockTokenManager.getValidToken).toHaveBeenCalledTimes(2);
    });

    it('should pass an empty token and log the error when token retrieval fails', async () => {
      const tokenError = new Error(WEBSOCKET_TEST_CONSTANTS.TOKEN_REFRESH_FAILED);
      mockTokenManager.getValidToken.mockRejectedValue(tokenError);
      const ws = createTestWebSocket();
      ws.connect();
      const cb = vi.fn();

      getAuthFn()(cb);

      await vi.waitFor(() => expect(cb).toHaveBeenCalledWith({ token: '' }));
      expect(console.error).toHaveBeenCalledWith(
        '[Test]',
        'Failed to get token for WebSocket auth:',
        tokenError
      );
    });
  });

  // ==================== Event Dispatch Error Handling ====================
  describe('Event Dispatch Error Handling', () => {
    function getOnAnyCallback(): (event: string, data: unknown) => void {
      return mockSocketInstance.onAny.mock.calls[0][0];
    }

    it('should log a synchronous handler error and still invoke remaining handlers', () => {
      const ws = createTestWebSocket();
      const handlerError = new Error(WEBSOCKET_TEST_CONSTANTS.SYNC_HANDLER_FAILURE);
      const failing = vi.fn(() => { throw handlerError; });
      const healthy = vi.fn();
      ws.addEventListeners({ 'test-event': [failing, healthy] });
      ws.connect();

      getOnAnyCallback()('test-event', { id: 1 });

      expect(healthy).toHaveBeenCalledWith({ id: 1 });
      expect(console.error).toHaveBeenCalledWith('[Test]', 'Error in test-event callback:', handlerError);
    });

    it('should log a rejected async handler error without throwing', async () => {
      const ws = createTestWebSocket();
      const asyncError = new Error(WEBSOCKET_TEST_CONSTANTS.ASYNC_HANDLER_FAILURE);
      ws.addEventListeners({ 'test-event': vi.fn().mockRejectedValue(asyncError) });
      ws.connect();

      getOnAnyCallback()('test-event', {});

      await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith(
        '[Test]',
        'Error in async test-event callback:',
        asyncError
      ));
    });

    it('should ignore events that have no registered handlers', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.addEventListeners({ 'other-event': handler });
      ws.connect();

      expect(() => getOnAnyCallback()('unregistered-event', {})).not.toThrow();
      expect(handler).not.toHaveBeenCalled();
    });

    it('should log outgoing, incoming and disconnect events at debug level', () => {
      const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
      const ws = createTestWebSocket();
      ws.setLogLevel(LogLevel.Debug);
      ws.connect();

      mockSocketInstance.onAnyOutgoing.mock.calls[0][0]('out-event', { a: 1 });
      getOnAnyCallback()('in-event', { b: 2 });
      getSocketHandler('disconnect')!(WEBSOCKET_TEST_CONSTANTS.DISCONNECT_REASON);

      expect(debugSpy).toHaveBeenCalledWith('[Test]', 'Outgoing:', { socketId: WEBSOCKET_TEST_CONSTANTS.SOCKET_ID, event: 'out-event', data: { a: 1 } });
      expect(debugSpy).toHaveBeenCalledWith('[Test]', 'Incoming:', { socketId: WEBSOCKET_TEST_CONSTANTS.SOCKET_ID, event: 'in-event', data: { b: 2 } });
      expect(debugSpy).toHaveBeenCalledWith('[Test]', 'Disconnected:', { socketId: WEBSOCKET_TEST_CONSTANTS.SOCKET_ID, reason: WEBSOCKET_TEST_CONSTANTS.DISCONNECT_REASON });
    });
  });

  // ==================== disconnect ====================
  describe('disconnect', () => {
    it('should disconnect the underlying socket when connected', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();

      ws.disconnect();

      expect(mockSocketInstance.disconnect).toHaveBeenCalledTimes(1);
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });

    it('should not disconnect the socket when the status is Connected but the socket already dropped', () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      mockSocketInstance.connected = false;

      ws.disconnect();

      expect(mockSocketInstance.disconnect).not.toHaveBeenCalled();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });

    it('should be a no-op and not notify handlers when already disconnected', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.onConnectionStatusChanged(handler);

      ws.disconnect();

      expect(handler).not.toHaveBeenCalled();
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== getConnectedSocket Edge Cases ====================
  describe('getConnectedSocket edge cases', () => {
    it('should reject when status is Connected but the socket is no longer connected', async () => {
      const ws = createTestWebSocket();
      ws.connect();
      simulateConnect();
      mockSocketInstance.connected = false;

      await expect(ws.getConnectedSocket()).rejects.toBeInstanceOf(NetworkError);
      await expect(ws.getConnectedSocket()).rejects.toThrow('Connection status is Connected but socket is not connected');
    });

    it('should reject a pending wait when Connected is reported but the socket is not connected', async () => {
      const ws = createTestWebSocket();
      ws.connect();
      const promise = ws.getConnectedSocket();

      // Connect event fires while the socket flag reports not connected
      getSocketHandler('connect')!();

      await expect(promise).rejects.toBeInstanceOf(NetworkError);
      await expect(promise).rejects.toThrow('Connection status is Connected but socket is not connected');
    });

    it('should warn when the subclass does not override onDisconnectedWhileWaiting', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const ws = new NonOverridingWebSocket(
        { ...mockConfig, logLevel: LogLevel.Warn },
        mockExecutionContext,
        mockTokenManager,
        'Test'
      );

      // Stays pending: no connection is initiated by the base class
      void ws.getConnectedSocket();

      expect(warnSpy).toHaveBeenCalledWith(
        '[Test]',
        'getConnectedSocket called while disconnected. Subclass should override onDisconnectedWhileWaiting.'
      );
      expect(ws.connectionStatus).toBe(ConnectionStatus.Disconnected);
    });
  });

  // ==================== Handler Registration Edge Cases ====================
  describe('Handler registration edge cases', () => {
    it('should keep other status handlers when an already removed handler is unregistered again', () => {
      const ws = createTestWebSocket();
      const removed = vi.fn();
      const kept = vi.fn();
      const unregister = ws.onConnectionStatusChanged(removed);
      ws.onConnectionStatusChanged(kept);

      unregister();
      unregister();
      ws.connect();

      expect(removed).not.toHaveBeenCalled();
      expect(kept).toHaveBeenCalledWith(ConnectionStatus.Connecting, null);
    });

    it('should log and continue when a status handler throws', () => {
      const ws = createTestWebSocket();
      const handlerError = new Error(WEBSOCKET_TEST_CONSTANTS.STATUS_HANDLER_FAILURE);
      const second = vi.fn();
      ws.onConnectionStatusChanged(() => { throw handlerError; });
      ws.onConnectionStatusChanged(second);

      ws.connect();

      expect(second).toHaveBeenCalledWith(ConnectionStatus.Connecting, null);
      expect(console.error).toHaveBeenCalledWith('[Test]', 'Error in connection status handler:', handlerError);
    });

    it('should append handlers when adding listeners for an event that already has some', () => {
      const ws = createTestWebSocket();
      const first = vi.fn();
      const second = vi.fn();
      ws.addEventListeners({ 'test-event': first });
      ws.addEventListeners({ 'test-event': second });
      ws.connect();

      mockSocketInstance.onAny.mock.calls[0][0]('test-event', 'payload');

      expect(first).toHaveBeenCalledWith('payload');
      expect(second).toHaveBeenCalledWith('payload');
    });

    it('should ignore removal of listeners for an event with no registered handlers', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.addEventListeners({ 'test-event': handler });

      expect(() => ws.removeEventListeners({ 'unknown-event': vi.fn() })).not.toThrow();
      ws.connect();
      mockSocketInstance.onAny.mock.calls[0][0]('test-event', 1);

      expect(handler).toHaveBeenCalledWith(1);
    });

    it('should drop the event entry when its last handler is removed', () => {
      const ws = createTestWebSocket();
      const handler = vi.fn();
      ws.addEventListeners({ 'test-event': handler });
      ws.removeEventListeners({ 'test-event': [handler] });
      ws.connect();

      mockSocketInstance.onAny.mock.calls[0][0]('test-event', 1);

      expect(handler).not.toHaveBeenCalled();
    });
  });
});
