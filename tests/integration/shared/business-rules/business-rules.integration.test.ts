import { describe, it, expect, beforeAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import type { BusinessRuleService } from '@/services/business-rules/business-rules';
import { BusinessRuleValidationIssueCode } from '@/models/business-rules/business-rules.types';
import { NotFoundError } from '@/core/errors';
import { generateRandomString } from '@tests/integration/utils/helpers';

const modes: InitMode[] = ['v1'];

// Smallest model the engine accepts: one decision with a literal expression and no inputs.
const VALID_DMN_XML =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="sdk_it" name="SdkIntegration" namespace="https://uipath.com/sdk/it">' +
  '<decision id="d_greeting" name="Greeting"><variable name="Greeting" typeRef="string"/>' +
  '<literalExpression><text>"hello"</text></literalExpression></decision>' +
  '</definitions>';

describeIntegration('BusinessRules - Integration Tests', 'both', modes, () => {
  let businessRules!: BusinessRuleService;
  let folderKey!: string;

  beforeAll(() => {
    const service = getServices().businessRules;
    if (!service) {
      throw new Error('BusinessRules service is not registered for this init mode');
    }
    const config = getTestConfig();
    if (!config.folderKey) {
      throw new Error('INTEGRATION_TEST_FOLDER_KEY must be configured to run BusinessRules integration tests');
    }
    businessRules = service;
    folderKey = config.folderKey;
  });

  describe('evaluate', () => {
    let ruleName!: string;

    beforeAll(() => {
      const { businessRulesTestRuleName } = getTestConfig();
      if (!businessRulesTestRuleName) {
        throw new Error('BUSINESS_RULES_TEST_RULE_NAME must name a business rule deployed in INTEGRATION_TEST_FOLDER_KEY');
      }
      ruleName = businessRulesTestRuleName;
    });

    it('should evaluate a deployed rule and return its decisions without response metadata', async () => {
      const evaluation = await businessRules.evaluate(ruleName, {}, { folderKey });

      expect(evaluation.businessRuleName).toBe(ruleName);
      expect(evaluation.version).toBeTruthy();
      expect(evaluation.executionId).toBeTruthy();
      expect(evaluation.ruleKey).toBeTruthy();
      expect(evaluation.result.decisions.length).toBeGreaterThan(0);
      expect(evaluation).not.toHaveProperty('meta');
    });

    it('should evaluate only the requested decisions', async () => {
      const { result } = await businessRules.evaluate(ruleName, {}, { folderKey });
      const [first] = result.decisions;
      if (!first) {
        throw new Error('BUSINESS_RULES_TEST_RULE_NAME must name a rule with at least one decision');
      }

      const scoped = await businessRules.evaluate(ruleName, {}, { folderKey, decisionNames: [first.decisionName] });

      expect(scoped.result.decisions.map(d => d.decisionName)).toEqual([first.decisionName]);
    });

    it('should reject with NotFoundError for a rule that does not exist', async () => {
      await expect(
        businessRules.evaluate(`sdk-missing-${generateRandomString(8)}`, {}, { folderKey })
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('validate', () => {
    it('should report a valid model as valid with no issues', async () => {
      const validation = await businessRules.validate(VALID_DMN_XML);

      expect(validation).toEqual({ isValid: true, issues: [] });
    });

    it('should report an unreadable model with an issue', async () => {
      const validation = await businessRules.validate('<definitions>');

      expect(validation.isValid).toBe(false);
      expect(validation.issues[0].code).toBe(BusinessRuleValidationIssueCode.Unreadable);
      expect(validation.issues[0].message).toBeTruthy();
    });
  });
});

