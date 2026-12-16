// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FormTriggerService } from '@/services/orchestrator/triggers/form-triggers';
import { ApiClient } from '@/core/http/api-client';
import { FORM_TRIGGER_ENDPOINTS } from '@/utils/constants/endpoints';
import { NotFoundError, ServerError, ValidationError } from '@/core/errors';
import { FORM_TRIGGER_TEST_CONSTANTS } from '@tests/utils/constants/form-triggers';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';

// ===== MOCKING =====
vi.mock('@/core/http/api-client');

// ===== TEST SUITE =====
describe('FormTriggerService Unit Tests', () => {
  let formTriggerService: FormTriggerService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient as ApiClient; });

    formTriggerService = new FormTriggerService(instance);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getSchemaByKey', () => {
    it('should get the schema with fields mapped to SDK names', async () => {
      mockApiClient.get.mockResolvedValue(FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA);

      const result = await formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY);

      expect(result.triggerKey).toBe(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY);
      expect(result.name).toBe('Expense request');
      expect(result.processKey).toBe(FORM_TRIGGER_TEST_CONSTANTS.PROCESS_KEY);
      expect(result.folderId).toBe(456);
      expect(result.entryPointPath).toBe(FORM_TRIGGER_TEST_CONSTANTS.ENTRY_POINT_PATH);
      expect(result.inputArguments).toBe(FORM_TRIGGER_TEST_CONSTANTS.INPUT_ARGUMENTS);
      expect(result).not.toHaveProperty('TriggerId');
      expect(result).not.toHaveProperty('triggerId');
      expect(result).not.toHaveProperty('ReleaseKey');
      expect(result).not.toHaveProperty('releaseKey');
      expect(result).not.toHaveProperty('FormDefinition');
      expect(result).not.toHaveProperty('Name');
      expect(result).not.toHaveProperty('FolderId');
      expect(result).not.toHaveProperty('EntryPointPath');
      expect(result).not.toHaveProperty('InputArguments');
      expect(result).not.toHaveProperty('@odata.context');
    });

    it('should parse the form definition without changing its keys', async () => {
      mockApiClient.get.mockResolvedValue({
        ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA,
        FormDefinition: JSON.stringify({ Fields: [{ Id: 'Amount' }] }),
      });

      const result = await formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY);

      expect(result.formDefinition).toEqual({ Fields: [{ Id: 'Amount' }] });
    });

    it('should return null for an entry point and input arguments the trigger does not set', async () => {
      const { EntryPointPath: _entryPointPath, InputArguments: _inputArguments, ...rawSchema } =
        FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA;
      mockApiClient.get.mockResolvedValue(rawSchema);

      const result = await formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY);

      expect(result.entryPointPath).toBeNull();
      expect(result.inputArguments).toBeNull();
    });

    it('should call the schema endpoint with the trimmed key and no folder headers', async () => {
      mockApiClient.get.mockResolvedValue(FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA);

      await formTriggerService.getSchemaByKey(`  ${FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY} `);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        FORM_TRIGGER_ENDPOINTS.GET_SCHEMA(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY),
        {},
      );
    });

    it('should reject a non-GUID key', async () => {
      await expect(formTriggerService.getSchemaByKey('not-a-guid')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject an empty key', async () => {
      await expect(formTriggerService.getSchemaByKey('')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject a whitespace-only key', async () => {
      await expect(formTriggerService.getSchemaByKey('   ')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should throw ServerError when the form definition is not valid JSON', async () => {
      mockApiClient.get.mockResolvedValue({ ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA, FormDefinition: '{not json' });

      await expect(formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY)).rejects.toBeInstanceOf(
        ServerError,
      );
    });

    it('should throw ServerError when the form definition is not a JSON object', async () => {
      mockApiClient.get.mockResolvedValue({ ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA, FormDefinition: '[]' });

      await expect(formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY)).rejects.toBeInstanceOf(
        ServerError,
      );
    });

    it('should throw NotFoundError when the form trigger is missing or disabled', async () => {
      mockApiClient.get.mockRejectedValue(
        new NotFoundError({ message: FORM_TRIGGER_TEST_CONSTANTS.ERROR_FORM_TRIGGER_NOT_FOUND }),
      );

      await expect(formTriggerService.getSchemaByKey(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_KEY)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });
});
