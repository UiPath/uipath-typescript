// ===== IMPORTS =====
import { describe, it, expect } from 'vitest';
import { ErrorFactory } from '@/core/errors/error-factory';
import {
  AuthenticationError,
  AuthorizationError,
  ValidationError,
  NotFoundError,
  RateLimitError,
  ServerError,
  NetworkError,
} from '@/core/errors';
import { ErrorMessages, ErrorNames, HttpStatus } from '@/core/errors/constants';
import type { ParsedErrorInfo } from '@/core/errors/types';
import { ERROR_PARSER_TEST_CONSTANTS } from '../../../utils/constants/errors';

// ===== TEST SUITE =====
describe('ErrorFactory', () => {
  const errorInfo: ParsedErrorInfo = {
    message: ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE,
    requestId: ERROR_PARSER_TEST_CONSTANTS.FACTORY_REQUEST_ID,
    details: {},
  };

  describe('createFromHttpStatus', () => {
    it.each([
      [HttpStatus.BAD_REQUEST, ValidationError],
      [HttpStatus.UNAUTHORIZED, AuthenticationError],
      [HttpStatus.FORBIDDEN, AuthorizationError],
      [HttpStatus.NOT_FOUND, NotFoundError],
      [HttpStatus.TOO_MANY_REQUESTS, RateLimitError],
      [HttpStatus.INTERNAL_SERVER_ERROR, ServerError],
      [HttpStatus.SERVICE_UNAVAILABLE, ServerError],
    ])('should map HTTP %s to the matching error class', (status, ErrorClass) => {
      const error = ErrorFactory.createFromHttpStatus(status, errorInfo);

      expect(error).toBeInstanceOf(ErrorClass);
      expect(error.message).toBe(errorInfo.message);
      expect(error.statusCode).toBe(status);
      expect(error.requestId).toBe(errorInfo.requestId);
    });

    it('should map an unrecognised client status to a ValidationError that names the status', () => {
      const error = ErrorFactory.createFromHttpStatus(ERROR_PARSER_TEST_CONSTANTS.UNKNOWN_CLIENT_STATUS, errorInfo);

      expect(error).toBeInstanceOf(ValidationError);
      expect(error.message).toBe(
        `${errorInfo.message} (HTTP ${ERROR_PARSER_TEST_CONSTANTS.UNKNOWN_CLIENT_STATUS})`
      );
      expect(error.statusCode).toBe(ERROR_PARSER_TEST_CONSTANTS.UNKNOWN_CLIENT_STATUS);
    });
  });

  describe('createNetworkError', () => {
    it('should report an aborted request for an AbortError', () => {
      const abort = new Error('aborted');
      abort.name = ErrorNames.ABORT_ERROR;

      const error = ErrorFactory.createNetworkError(abort);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error.message).toBe(ErrorMessages.REQUEST_ABORTED);
    });

    it('should report a timeout when the error message mentions a timeout', () => {
      const error = ErrorFactory.createNetworkError(new Error('connection timeout'));

      expect(error.message).toBe(ErrorMessages.REQUEST_TIMEOUT);
    });

    it('should pass through the message of any other Error', () => {
      const error = ErrorFactory.createNetworkError(new Error(ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE));

      expect(error.message).toBe(ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE);
    });

    it('should use the default network message for a non-Error value', () => {
      const error = ErrorFactory.createNetworkError(ERROR_PARSER_TEST_CONSTANTS.FACTORY_MESSAGE);

      expect(error.message).toBe(ErrorMessages.NETWORK_ERROR);
    });
  });
});
