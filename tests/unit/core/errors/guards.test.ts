// ===== IMPORTS =====
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as guards from '@/core/errors/guards';
import { UiPathError } from '@/core/errors/base';

type Errors = typeof import('@/core/errors');

const CASES = [
  ['AuthenticationError', 'isAuthenticationError'],
  ['AuthorizationError', 'isAuthorizationError'],
  ['ValidationError', 'isValidationError'],
  ['NotFoundError', 'isNotFoundError'],
  ['RateLimitError', 'isRateLimitError'],
  ['ServerError', 'isServerError'],
  ['NetworkError', 'isNetworkError'],
  ['PayloadTooLargeError', 'isPayloadTooLargeError'],
] as const;

// ===== TEST SUITE =====
describe('error type guards', () => {
  // Every subpath bundle ships its own copy of the error classes. A fresh module
  // registry gives the same situation: equal classes that fail `instanceof`.
  let otherCopy!: Errors;

  beforeAll(async () => {
    vi.resetModules();
    otherCopy = await import('@/core/errors');
  });

  it.each(CASES)('should recognize a %s from another copy of the SDK', (errorName, guardName) => {
    const error = new otherCopy[errorName]();

    expect(guards[guardName](error)).toBe(true);
    expect(guards.isUiPathError(error)).toBe(true);
  });

  it.each(CASES)('should not match %s against the other guards', (errorName, guardName) => {
    const error = new otherCopy[errorName]();
    const matching = CASES.map(([, name]) => name).filter((name) => guards[name](error));

    expect(matching).toEqual([guardName]);
  });

  it.each([
    ['a plain Error', new Error('boom')],
    ['an Error with an unrelated type', Object.assign(new Error('boom'), { type: 'OtherError' })],
    ['a plain object with a matching type', { type: 'ServerError' }],
    ['null', null],
    ['undefined', undefined],
  ])('should reject %s', (_case, value) => {
    expect(guards.isUiPathError(value)).toBe(false);
    expect(guards.isServerError(value)).toBe(false);
  });

  it('should recognize a subclass of UiPathError with its own type', () => {
    class CustomError extends UiPathError {
      constructor() {
        super('CustomError', { message: 'boom' });
      }
    }

    expect(guards.isUiPathError(new CustomError())).toBe(true);
  });

  it('should read the status code from another copy of the SDK', () => {
    const error = new otherCopy.ServerError({ message: 'boom', statusCode: 503 });

    expect(guards.getErrorDetails(error)).toEqual({ message: 'boom', statusCode: 503 });
  });
});
