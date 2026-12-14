// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FormTriggerService } from '@/services/orchestrator/form-triggers/form-triggers';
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
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    formTriggerService = new FormTriggerService(instance);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getSchema', () => {
    it('should get the schema with fields mapped to SDK names', async () => {
      mockApiClient.get.mockResolvedValue(FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA);

      const result = await formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID);

      expect(result.triggerKey).toBe(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID);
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
      expect(result).not.toHaveProperty('EntryPointPath');
      expect(result).not.toHaveProperty('@odata.context');
    });

    it('should parse the form definition without changing its keys', async () => {
      mockApiClient.get.mockResolvedValue({
        ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA,
        FormDefinition: JSON.stringify({ Fields: [{ Id: 'Amount' }] }),
      });

      const result = await formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID);

      expect(result.formDefinition).toEqual({ Fields: [{ Id: 'Amount' }] });
    });

    it('should return null for an entry point and input arguments the trigger does not set', async () => {
      const { EntryPointPath: _entryPointPath, InputArguments: _inputArguments, ...rawSchema } =
        FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA;
      mockApiClient.get.mockResolvedValue(rawSchema);

      const result = await formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID);

      expect(result.entryPointPath).toBeNull();
      expect(result.inputArguments).toBeNull();
    });

    it('should call the schema endpoint with the trimmed id and no folder headers', async () => {
      mockApiClient.get.mockResolvedValue(FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA);

      await formTriggerService.getSchema(`  ${FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID} `);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        FORM_TRIGGER_ENDPOINTS.GET_SCHEMA(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID),
        {},
      );
    });

    it('should reject a non-GUID id', async () => {
      await expect(formTriggerService.getSchema('not-a-guid')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject an empty id', async () => {
      await expect(formTriggerService.getSchema('')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject a whitespace-only id', async () => {
      await expect(formTriggerService.getSchema('   ')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should throw ServerError when the form definition is not valid JSON', async () => {
      mockApiClient.get.mockResolvedValue({ ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA, FormDefinition: '{not json' });

      await expect(formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID)).rejects.toBeInstanceOf(
        ServerError,
      );
    });

    it('should throw ServerError when the form definition is not a JSON object', async () => {
      mockApiClient.get.mockResolvedValue({ ...FORM_TRIGGER_TEST_CONSTANTS.RAW_SCHEMA, FormDefinition: '[]' });

      await expect(formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID)).rejects.toBeInstanceOf(
        ServerError,
      );
    });

    it('should throw NotFoundError when the form trigger is missing or disabled', async () => {
      mockApiClient.get.mockRejectedValue(
        new NotFoundError({ message: FORM_TRIGGER_TEST_CONSTANTS.ERROR_FORM_TRIGGER_NOT_FOUND }),
      );

      await expect(formTriggerService.getSchema(FORM_TRIGGER_TEST_CONSTANTS.FORM_TRIGGER_ID)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });
});
