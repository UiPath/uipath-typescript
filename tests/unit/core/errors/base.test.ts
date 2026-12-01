// ===== IMPORTS =====
import { describe, it, expect, vi } from 'vitest';
import { UiPathError, NotFoundError, ValidationError, isNotFoundError } from '@/core/errors';
import { ERROR_GUARD_TEST_CONSTANTS } from '@tests/utils/constants/errors';

type ErrorsModule = typeof import('@/core/errors');

// A fresh module instance holds its own copy of the error classes, as each subpath bundle does
async function loadOtherCopy(): Promise<ErrorsModule> {
  vi.resetModules();
  return import('@/core/errors');
}

// ===== TEST SUITE =====
describe('UiPathError Unit Tests', () => {
  describe('instanceof', () => {
    it('should use a separate copy of the classes in the simulated bundle', async () => {
      const other = await loadOtherCopy();

      expect(other.UiPathError).not.toBe(UiPathError);
    });

    it('should match an error from the same copy of the classes', () => {
      const error = new NotFoundError({ message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE });

      expect(error instanceof UiPathError).toBe(true);
      expect(error instanceof NotFoundError).toBe(true);
      expect(error instanceof Error).toBe(true);
    });

    it('should match UiPathError for an error from another copy of the classes', async () => {
      const other = await loadOtherCopy();

      const error = new other.NotFoundError({ message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE });

      expect(error instanceof UiPathError).toBe(true);
    });

    it('should keep the default check for a subclass, so another copy is matched by its type guard', async () => {
      const other = await loadOtherCopy();

      const error = new other.NotFoundError({ message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE });

      expect(error instanceof NotFoundError).toBe(false);
      expect(isNotFoundError(error)).toBe(true);
    });

    it('should not match a different error class', async () => {
      const other = await loadOtherCopy();

      expect(new NotFoundError() instanceof ValidationError).toBe(false);
      expect(new other.NotFoundError() instanceof ValidationError).toBe(false);
    });

    it('should not match an error the SDK did not create', () => {
      const values: unknown[] = [
        new Error(ERROR_GUARD_TEST_CONSTANTS.MESSAGE),
        { ...ERROR_GUARD_TEST_CONSTANTS.LOOKALIKE_ERROR },
        null,
        ERROR_GUARD_TEST_CONSTANTS.MESSAGE,
      ];

      for (const value of values) {
        expect(value instanceof UiPathError).toBe(false);
      }
    });
  });

  describe('brand', () => {
    it('should add the brand as a non-enumerable property that spreads do not copy', () => {
      const error = new NotFoundError({ message: ERROR_GUARD_TEST_CONSTANTS.MESSAGE });
      const brand = Symbol.for(ERROR_GUARD_TEST_CONSTANTS.BRAND_KEY);

      expect(Object.getOwnPropertyDescriptor(error, brand)).toMatchObject({ value: true, enumerable: false });
      expect(Object.getOwnPropertySymbols({ ...error })).not.toContain(brand);
    });
  });
});
