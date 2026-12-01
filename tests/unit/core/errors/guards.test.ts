// ===== IMPORTS =====
import { describe, it, expect, vi } from 'vitest';
import {
  AuthenticationError,
  AuthorizationError,
  ErrorType,
  NetworkError,
  NotFoundError,
  RateLimitError,
  ServerError,
  ValidationError,
  getErrorDetails,
  isAuthenticationError,
  isAuthorizationError,
  isNetworkError,
  isNotFoundError,
  isRateLimitError,
  isServerError,
  isUiPathError,
  isValidationError,
} from '@/core/errors';
import { ERROR_GUARD_TEST_CONSTANTS } from '@tests/utils/constants/errors';

type ErrorsModule = typeof import('@/core/errors');
// Each error class is named after its error type
type ErrorClassName = (typeof ErrorType)[keyof typeof ErrorType];

// errorClass is the copy the guards were imported with
const GUARDS: { className: ErrorClassName; errorClass: ErrorsModule[ErrorClassName]; guard: (error: unknown) => boolean }[] = [
  { className: 'AuthenticationError', errorClass: AuthenticationError, guard: isAuthenticationError },
  { className: 'AuthorizationError', errorClass: AuthorizationError, guard: isAuthorizationError },
  { className: 'ValidationError', errorClass: ValidationError, guard: isValidationError },
  { className: 'NotFoundError', errorClass: NotFoundError, guard: isNotFoundError },
  { className: 'RateLimitError', errorClass: RateLimitError, guard: isRateLimitError },
  { className: 'ServerError', errorClass: ServerError, guard: isServerError },
  { className: 'NetworkError', errorClass: NetworkError, guard: isNetworkError },
];

// A fresh module instance holds its own copy of the error classes, as each subpath bundle does
async function loadOtherCopy(): Promise<ErrorsModule> {
  vi.resetModules();
  return import('@/core/errors');
}

// ===== TEST SUITE =====
describe('Error Type Guards Unit Tests', () => {
  describe('isUiPathError', () => {
    it('should recognise an error from another copy of the classes', async () => {
      const other = await loadOtherCopy();

      expect(isUiPathError(new other.NotFoundError({ message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE }))).toBe(true);
    });

    it('should reject errors and values the SDK did not create', () => {
      expect(isUiPathError(new Error(ERROR_GUARD_TEST_CONSTANTS.MESSAGE))).toBe(false);
      expect(isUiPathError({ ...ERROR_GUARD_TEST_CONSTANTS.LOOKALIKE_ERROR })).toBe(false);
      expect(isUiPathError(undefined)).toBe(false);
      expect(isUiPathError(ERROR_GUARD_TEST_CONSTANTS.MESSAGE)).toBe(false);
    });
  });

  describe.each(GUARDS)('$guard.name', ({ className, errorClass, guard }) => {
    it('should recognise its error type from the same copy of the classes', () => {
      expect(guard(new errorClass())).toBe(true);
    });

    it('should recognise its error type from another copy of the classes', async () => {
      const other = await loadOtherCopy();

      expect(guard(new other[className]())).toBe(true);
    });

    it('should reject every other error type', async () => {
      const other = await loadOtherCopy();

      for (const { className: otherClassName } of GUARDS.filter((entry) => entry.className !== className)) {
        expect(guard(new other[otherClassName]())).toBe(false);
      }
    });

    it('should reject an object that only copies the fields', () => {
      expect(guard({ ...ERROR_GUARD_TEST_CONSTANTS.LOOKALIKE_ERROR, type: className, name: className })).toBe(false);
    });
  });

  describe('getErrorDetails', () => {
    it('should return the status code of an error from another copy of the classes', async () => {
      const other = await loadOtherCopy();

      const details = getErrorDetails(
        new other.NotFoundError({
          message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE,
          statusCode: ERROR_GUARD_TEST_CONSTANTS.STATUS_CODE,
        })
      );

      expect(details).toEqual({
        message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE,
        statusCode: ERROR_GUARD_TEST_CONSTANTS.STATUS_CODE,
      });
    });

    it('should return only the message of an error the SDK did not create', () => {
      expect(getErrorDetails(new Error(ERROR_GUARD_TEST_CONSTANTS.MESSAGE))).toEqual({
        message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE,
      });
    });

    it('should convert a value that is not an error to a string', () => {
      expect(getErrorDetails(ERROR_GUARD_TEST_CONSTANTS.STATUS_CODE)).toEqual({
        message: String(ERROR_GUARD_TEST_CONSTANTS.STATUS_CODE),
      });
    });
  });
});
