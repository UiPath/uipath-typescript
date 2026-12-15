import { describe, it, expect } from 'vitest';
import { createHeaders, createHeadersLegacy } from '@/utils/http/headers';
import { FOLDER_ID, FOLDER_KEY } from '@/utils/constants/headers';
import { MAESTRO_TEST_CONSTANTS, TEST_CONSTANTS } from '@tests/utils/constants';

describe('headers helpers', () => {
  describe('createHeaders', () => {
    it('should convert every defined value to a string', () => {
      const result = createHeaders({
        [FOLDER_KEY]: MAESTRO_TEST_CONSTANTS.FOLDER_KEY,
        [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID,
      });

      expect(result).toEqual({
        [FOLDER_KEY]: MAESTRO_TEST_CONSTANTS.FOLDER_KEY,
        [FOLDER_ID]: String(TEST_CONSTANTS.FOLDER_ID),
      });
    });

    it('should omit undefined values', () => {
      const result = createHeaders({ [FOLDER_KEY]: undefined, [FOLDER_ID]: TEST_CONSTANTS.FOLDER_ID });

      expect(result).toEqual({ [FOLDER_ID]: String(TEST_CONSTANTS.FOLDER_ID) });
    });
  });

  describe('createHeadersLegacy', () => {
    it('should return the folder ID header when a folder ID is given', () => {
      expect(createHeadersLegacy(TEST_CONSTANTS.FOLDER_ID)).toEqual({ [FOLDER_ID]: String(TEST_CONSTANTS.FOLDER_ID) });
    });

    it('should return no headers when the folder ID is undefined', () => {
      expect(createHeadersLegacy()).toEqual({});
    });
  });
});
