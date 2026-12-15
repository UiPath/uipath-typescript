import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebSocketLogger } from '@/core/websocket/logger';
import { LogLevel } from '@/core/websocket/types';
import { WEBSOCKET_LOGGER_TEST_CONSTANTS } from '@tests/utils/constants';

type ConsoleMethod = 'debug' | 'info' | 'warn' | 'error';

const PREFIX_TAG = `[${WEBSOCKET_LOGGER_TEST_CONSTANTS.PREFIX}]`;
const METHODS: ConsoleMethod[] = ['debug', 'info', 'warn', 'error'];

describe('WebSocketLogger', () => {
  let spies: Record<ConsoleMethod, ReturnType<typeof vi.spyOn>>;

  beforeEach(() => {
    spies = {
      debug: vi.spyOn(console, 'debug').mockImplementation(() => {}),
      info: vi.spyOn(console, 'info').mockImplementation(() => {}),
      warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
      error: vi.spyOn(console, 'error').mockImplementation(() => {}),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function logAtEveryLevel(logger: WebSocketLogger): void {
    for (const method of METHODS) {
      logger[method](WEBSOCKET_LOGGER_TEST_CONSTANTS.MESSAGE, WEBSOCKET_LOGGER_TEST_CONSTANTS.DETAILS);
    }
  }

  it('should default to the info level', () => {
    const logger = new WebSocketLogger(WEBSOCKET_LOGGER_TEST_CONSTANTS.PREFIX);

    expect(logger.getLevel()).toBe(LogLevel.Info);
  });

  it.each([
    [LogLevel.Debug, ['debug', 'info', 'warn', 'error']],
    [LogLevel.Info, ['info', 'warn', 'error']],
    [LogLevel.Warn, ['warn', 'error']],
    [LogLevel.Error, ['error']],
  ] as const)('should log only messages at or above the %s level', (level, expected) => {
    const logger = new WebSocketLogger(WEBSOCKET_LOGGER_TEST_CONSTANTS.PREFIX, level);

    logAtEveryLevel(logger);

    for (const method of METHODS) {
      if ((expected as readonly ConsoleMethod[]).includes(method)) {
        expect(spies[method]).toHaveBeenCalledWith(
          PREFIX_TAG,
          WEBSOCKET_LOGGER_TEST_CONSTANTS.MESSAGE,
          WEBSOCKET_LOGGER_TEST_CONSTANTS.DETAILS,
        );
      } else {
        expect(spies[method]).not.toHaveBeenCalled();
      }
    }
  });

  it('should apply a level changed with setLevel to later messages', () => {
    const logger = new WebSocketLogger(WEBSOCKET_LOGGER_TEST_CONSTANTS.PREFIX, LogLevel.Error);

    logger.setLevel(LogLevel.Debug);
    logger.debug(WEBSOCKET_LOGGER_TEST_CONSTANTS.MESSAGE);

    expect(logger.getLevel()).toBe(LogLevel.Debug);
    expect(spies.debug).toHaveBeenCalledWith(PREFIX_TAG, WEBSOCKET_LOGGER_TEST_CONSTANTS.MESSAGE);
  });
});
