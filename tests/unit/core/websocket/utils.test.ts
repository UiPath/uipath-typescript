import { describe, it, expect } from 'vitest';
import { parseWebSocketUrl, DEFAULT_WEBSOCKET_CONFIG } from '@/core/websocket/utils';
import { LogLevel } from '@/core/websocket/types';
import { TEST_CONSTANTS } from '@tests/utils/constants';

const CLOUD_PATH = '/autopilotforeveryone_/websocket_/socket.io';
const LOCAL_PATH = '/socket.io';
const CUSTOM_PATH = '/custom/socket.io';
const LOCALHOST_URL = 'http://localhost:3000';
const LOOPBACK_URL = 'http://127.0.0.1:3000';

describe('parseWebSocketUrl', () => {
  it('should convert https to wss and use the cloud path for non-localhost hosts', () => {
    const result = parseWebSocketUrl(TEST_CONSTANTS.BASE_URL);

    expect(result).toEqual({ host: 'wss://test.uipath.com', path: CLOUD_PATH });
  });

  it('should convert http to ws and use the default socket.io path for localhost', () => {
    const result = parseWebSocketUrl(LOCALHOST_URL);

    expect(result).toEqual({ host: 'ws://localhost:3000', path: LOCAL_PATH });
  });

  it('should use the default socket.io path for 127.0.0.1', () => {
    const result = parseWebSocketUrl(LOOPBACK_URL);

    expect(result).toEqual({ host: 'ws://127.0.0.1:3000', path: LOCAL_PATH });
  });

  it('should use the custom path when provided, regardless of host', () => {
    expect(parseWebSocketUrl(TEST_CONSTANTS.BASE_URL, CUSTOM_PATH)).toEqual({ host: 'wss://test.uipath.com', path: CUSTOM_PATH });
    expect(parseWebSocketUrl(LOCALHOST_URL, CUSTOM_PATH)).toEqual({ host: 'ws://localhost:3000', path: CUSTOM_PATH });
  });

  it('should drop any path segments of the base URL from the host', () => {
    const result = parseWebSocketUrl(TEST_CONSTANTS.BASE_URL_WITH_PATH);

    expect(result.host).toBe('wss://test.uipath.com');
  });

  it('should throw for an invalid base URL', () => {
    expect(() => parseWebSocketUrl('not-a-url')).toThrow();
  });
});

describe('DEFAULT_WEBSOCKET_CONFIG', () => {
  it('should define exponential backoff reconnection with infinite retries', () => {
    expect(DEFAULT_WEBSOCKET_CONFIG).toEqual({
      logLevel: LogLevel.Info,
      timeout: 5000,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 200,
      reconnectionDelayMax: 30000
    });
  });
});
