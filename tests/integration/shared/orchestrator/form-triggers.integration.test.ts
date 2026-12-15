import { describe, it, expect, beforeAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import { isNotFoundError } from '@/core/errors';
import { FormTriggers } from '@/services/orchestrator/form-triggers';

const modes: InitMode[] = ['v1'];

describeIntegration('Orchestrator Form Triggers - Integration Tests', 'both', modes, () => {
  let formTriggers!: FormTriggers;

  beforeAll(() => {
    const service = getServices().formTriggers;
    if (!service) {
      throw new Error('FormTriggers service is not registered for this init mode');
    }
    formTriggers = service;
  });

  describe('getSchemaByKey', () => {
    it('should retrieve the form and the process it starts, with fields mapped to SDK names', async () => {
      const formTriggerKey = getTestConfig().formTriggerKey;
      if (!formTriggerKey) {
        throw new Error('INTEGRATION_TEST_FORM_TRIGGER_KEY must be configured for getSchemaByKey');
      }

      const result = await formTriggers.getSchemaByKey(formTriggerKey);

      expect(result.triggerKey.toLowerCase()).toBe(formTriggerKey.toLowerCase());
      expect(typeof result.name).toBe('string');
      expect(typeof result.processKey).toBe('string');
      expect(typeof result.folderId).toBe('number');
      expect(typeof result.formDefinition).toBe('object');
      expect(result.entryPointPath === null || typeof result.entryPointPath === 'string').toBe(true);
      expect(result.inputArguments === null || typeof result.inputArguments === 'string').toBe(true);

      expect(result).not.toHaveProperty('TriggerId');
      expect(result).not.toHaveProperty('triggerId');
      expect(result).not.toHaveProperty('ReleaseKey');
      expect(result).not.toHaveProperty('releaseKey');
      expect(result).not.toHaveProperty('FormDefinition');
      expect(result).not.toHaveProperty('@odata.context');
    });

    it('should fail with a not found error for an unknown form trigger', async () => {
      await expect(formTriggers.getSchemaByKey(crypto.randomUUID())).rejects.toSatisfy(isNotFoundError);
    });
  });
});
