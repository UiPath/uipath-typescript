// ===== IMPORTS =====
import { describe, it, expect } from 'vitest';
import { ServerError } from '@/core/errors/server';
import { ErrorMessages, HttpStatus } from '@/core/errors/constants';
import { ERROR_PARSER_TEST_CONSTANTS } from '../../../utils/constants/errors';

// ===== TEST SUITE =====
describe('ServerError', () => {
  it('should default to an internal server error with status 500', () => {
    const error = new ServerError();

    expect(error.message).toBe(ErrorMessages.INTERNAL_SERVER_ERROR);
    expect(error.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  });

  it('should keep the provided message, status and request id', () => {
    const error = new ServerError({
      message: ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE,
      statusCode: HttpStatus.BAD_GATEWAY,
      requestId: ERROR_PARSER_TEST_CONSTANTS.FACTORY_REQUEST_ID,
    });

    expect(error.message).toBe(ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE);
    expect(error.statusCode).toBe(HttpStatus.BAD_GATEWAY);
    expect(error.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.FACTORY_REQUEST_ID);
  });

  describe('isRetryable', () => {
    it.each([HttpStatus.BAD_GATEWAY, HttpStatus.SERVICE_UNAVAILABLE, HttpStatus.GATEWAY_TIMEOUT])(
      'should be retryable for HTTP %s',
      (statusCode) => {
        expect(new ServerError({ statusCode }).isRetryable).toBe(true);
      }
    );

    it('should not be retryable for HTTP 500', () => {
      expect(new ServerError({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR }).isRetryable).toBe(false);
    });
  });
});
