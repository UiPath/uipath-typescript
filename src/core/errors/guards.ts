import { UiPathError } from './base';
import type { AuthenticationError } from './authentication';
import type { AuthorizationError } from './authorization';
import type { ValidationError } from './validation';
import type { NotFoundError } from './not-found';
import type { RateLimitError } from './rate-limit';
import type { ServerError } from './server';
import type { NetworkError } from './network';
import type { PayloadTooLargeError } from './payload-too-large';
import { ErrorType } from './constants';

const ERROR_TYPES: readonly string[] = Object.values(ErrorType);

// Matches on `type` and not `instanceof`: every subpath bundle ships its own copy of the error classes
function getErrorType(error: unknown): string | undefined {
  if (error instanceof Error && 'type' in error && typeof error.type === 'string') {
    return error.type;
  }
  return undefined;
}

/**
 * Type guard to check if an error is a UiPathError
 *
 * @param error - The value to check
 * @returns True if the value is a UiPathError
 */
export function isUiPathError(error: unknown): error is UiPathError {
  if (error instanceof UiPathError) {
    return true;
  }
  const type = getErrorType(error);
  return type !== undefined && ERROR_TYPES.includes(type);
}

/**
 * Type guard to check if an error is an AuthenticationError
 *
 * @param error - The value to check
 * @returns True if the value is an AuthenticationError
 */
export function isAuthenticationError(error: unknown): error is AuthenticationError {
  return getErrorType(error) === ErrorType.AUTHENTICATION;
}

/**
 * Type guard to check if an error is an AuthorizationError
 *
 * @param error - The value to check
 * @returns True if the value is an AuthorizationError
 */
export function isAuthorizationError(error: unknown): error is AuthorizationError {
  return getErrorType(error) === ErrorType.AUTHORIZATION;
}

/**
 * Type guard to check if an error is a ValidationError
 *
 * @param error - The value to check
 * @returns True if the value is a ValidationError
 */
export function isValidationError(error: unknown): error is ValidationError {
  return getErrorType(error) === ErrorType.VALIDATION;
}

/**
 * Type guard to check if an error is a NotFoundError
 *
 * @param error - The value to check
 * @returns True if the value is a NotFoundError
 */
export function isNotFoundError(error: unknown): error is NotFoundError {
  return getErrorType(error) === ErrorType.NOT_FOUND;
}

/**
 * Type guard to check if an error is a RateLimitError
 *
 * @param error - The value to check
 * @returns True if the value is a RateLimitError
 */
export function isRateLimitError(error: unknown): error is RateLimitError {
  return getErrorType(error) === ErrorType.RATE_LIMIT;
}

/**
 * Type guard to check if an error is a ServerError
 *
 * @param error - The value to check
 * @returns True if the value is a ServerError
 */
export function isServerError(error: unknown): error is ServerError {
  return getErrorType(error) === ErrorType.SERVER;
}

/**
 * Type guard to check if an error is a NetworkError
 *
 * @param error - The value to check
 * @returns True if the value is a NetworkError
 */
export function isNetworkError(error: unknown): error is NetworkError {
  return getErrorType(error) === ErrorType.NETWORK;
}

/**
 * Type guard to check if an error is a PayloadTooLargeError
 *
 * @param error - The value to check
 * @returns True if the value is a PayloadTooLargeError
 */
export function isPayloadTooLargeError(error: unknown): error is PayloadTooLargeError {
  return getErrorType(error) === ErrorType.PAYLOAD_TOO_LARGE;
}

/**
 * Helper to get error details in a safe way
 *
 * @param error - The error to extract details from
 * @returns The error message and, when available, the HTTP status code
 */
export function getErrorDetails(error: unknown): { message: string; statusCode?: number } {
  if (isUiPathError(error)) {
    return {
      message: error.message,
      statusCode: error.statusCode
    };
  }

  if (error instanceof Error) {
    return {
      message: error.message
    };
  }

  return {
    message: String(error)
  };
}
