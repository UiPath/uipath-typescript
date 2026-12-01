import { UiPathError } from './base';
import type { AuthenticationError } from './authentication';
import type { AuthorizationError } from './authorization';
import type { ValidationError } from './validation';
import type { NotFoundError } from './not-found';
import type { RateLimitError } from './rate-limit';
import type { ServerError } from './server';
import type { NetworkError } from './network';
import { ErrorType } from './constants';

/**
 * Type guard to check if an error is a UiPathError, thrown by any entry point of the SDK
 *
 * @param error - The value to check
 * @returns True if the value is a UiPathError
 */
export function isUiPathError(error: unknown): error is UiPathError {
  return error instanceof UiPathError;
}

/**
 * Type guard to check if an error is an AuthenticationError
 *
 * @param error - The value to check
 * @returns True if the value is an AuthenticationError
 */
export function isAuthenticationError(error: unknown): error is AuthenticationError {
  return isUiPathError(error) && error.type === ErrorType.AUTHENTICATION;
}

/**
 * Type guard to check if an error is an AuthorizationError
 *
 * @param error - The value to check
 * @returns True if the value is an AuthorizationError
 */
export function isAuthorizationError(error: unknown): error is AuthorizationError {
  return isUiPathError(error) && error.type === ErrorType.AUTHORIZATION;
}

/**
 * Type guard to check if an error is a ValidationError
 *
 * @param error - The value to check
 * @returns True if the value is a ValidationError
 */
export function isValidationError(error: unknown): error is ValidationError {
  return isUiPathError(error) && error.type === ErrorType.VALIDATION;
}

/**
 * Type guard to check if an error is a NotFoundError
 *
 * @param error - The value to check
 * @returns True if the value is a NotFoundError
 */
export function isNotFoundError(error: unknown): error is NotFoundError {
  return isUiPathError(error) && error.type === ErrorType.NOT_FOUND;
}

/**
 * Type guard to check if an error is a RateLimitError
 *
 * @param error - The value to check
 * @returns True if the value is a RateLimitError
 */
export function isRateLimitError(error: unknown): error is RateLimitError {
  return isUiPathError(error) && error.type === ErrorType.RATE_LIMIT;
}

/**
 * Type guard to check if an error is a ServerError
 *
 * @param error - The value to check
 * @returns True if the value is a ServerError
 */
export function isServerError(error: unknown): error is ServerError {
  return isUiPathError(error) && error.type === ErrorType.SERVER;
}

/**
 * Type guard to check if an error is a NetworkError
 *
 * @param error - The value to check
 * @returns True if the value is a NetworkError
 */
export function isNetworkError(error: unknown): error is NetworkError {
  return isUiPathError(error) && error.type === ErrorType.NETWORK;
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