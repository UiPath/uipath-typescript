import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getServices, getTestConfig, describeIntegration, InitMode } from '@tests/integration/config/unified-setup';
import type { BusinessRuleService } from '@/services/business-rules/business-rules';
import { BusinessRuleUploadChange, BusinessRuleValidationIssueCode } from '@/models/business-rules/business-rules.types';
import { NotFoundError, ValidationError } from '@/core/errors';
import { generateRandomString } from '@tests/integration/utils/helpers';

const modes: InitMode[] = ['v1'];

// A .uirule archive holding the same one-decision model as VALID_DMN_XML.
const UIRULE_FIXTURE = new URL('./fixtures/sdk-integration.uirule', import.meta.url);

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

  describe('upload, update and delete', () => {
    const createdRuleKeys: string[] = [];
    const ruleName = `sdk-it-${generateRandomString(8)}`;

    afterAll(async () => {
      for (const ruleKey of createdRuleKeys) {
        await businessRules.deleteById(ruleKey, { folderKey });
      }
    });

    it('should create a rule from a DMN model with SDK field names', async () => {
      const rule = await businessRules.uploadFromDmn(ruleName, VALID_DMN_XML, { folderKey, description: 'SDK integration test' });
      createdRuleKeys.push(rule.key);

      expect(rule.change).toBe(BusinessRuleUploadChange.Created);
      expect(rule.name).toBe(ruleName);
      expect(rule.description).toBe('SDK integration test');
      expect(rule.folderKey.toLowerCase()).toBe(folderKey.toLowerCase());
      expect(rule.createdTime).toBeTruthy();
      expect(rule.defaultVersion.createdTime).toBeTruthy();
      expect(rule).not.toHaveProperty('creationTime');
      expect(rule).not.toHaveProperty('lastModificationTime');
      expect(rule.defaultVersion).not.toHaveProperty('creationTime');
    });

    it('should report the existing version when the same model is uploaded again', async () => {
      const rule = await businessRules.uploadFromDmn(ruleName, VALID_DMN_XML, { folderKey });

      expect(rule.change).toBe(BusinessRuleUploadChange.ExistingVersion);
      expect(rule.existingVersion?.version).toBe(rule.defaultVersion.version);
    });

    it('should add a new version when a changed model is uploaded', async () => {
      const rule = await businessRules.uploadFromDmn(ruleName, VALID_DMN_XML.replace('"hello"', '"hello again"'), { folderKey });

      expect(rule.change).toBe(BusinessRuleUploadChange.NewVersion);
      expect(rule.defaultVersion.version).not.toBe('1.0.0');
    });

    it('should reject with ValidationError when failIfExists is set and the name is taken', async () => {
      await expect(
        businessRules.uploadFromDmn(ruleName, VALID_DMN_XML, { folderKey, failIfExists: true })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('should create a rule from a .uirule archive', async () => {
      const file = new Blob([readFileSync(UIRULE_FIXTURE)]);

      const rule = await businessRules.upload(`${ruleName}-archive`, file, { folderKey });
      createdRuleKeys.push(rule.key);

      expect(rule.change).toBe(BusinessRuleUploadChange.Created);
      expect(rule.name).toBe(`${ruleName}-archive`);
      expect(rule.defaultVersion.fileName).toMatch(/\.uirule$/);
    });

    it('should update the description and tags and keep the name', async () => {
      const [ruleKey] = createdRuleKeys;
      if (!ruleKey) {
        throw new Error('No rule was created by the uploadFromDmn test');
      }

      const rule = await businessRules.updateById(ruleKey, {
        folderKey,
        description: 'Updated by the SDK integration test',
        tags: [{ name: 'sdk' }, { name: 'suite', value: 'Integration' }],
      });

      expect(rule.name).toBe(ruleName);
      expect(rule.description).toBe('Updated by the SDK integration test');
      expect(rule.tags.map(t => t.displayName).sort()).toEqual(['sdk', 'suite']);
      expect(rule.lastModifiedTime).toBeTruthy();
      expect(rule).not.toHaveProperty('lastModificationTime');
    });

    it('should keep the description when only the name changes', async () => {
      const [ruleKey] = createdRuleKeys;
      if (!ruleKey) {
        throw new Error('No rule was created by the uploadFromDmn test');
      }

      const rule = await businessRules.updateById(ruleKey, { folderKey, name: `${ruleName}-renamed` });

      expect(rule.name).toBe(`${ruleName}-renamed`);
      expect(rule.description).toBe('Updated by the SDK integration test');
    });

    it('should delete a rule', async () => {
      const ruleKey = createdRuleKeys[createdRuleKeys.length - 1];
      if (!ruleKey) {
        throw new Error('No rule was created by the upload tests');
      }

      await businessRules.deleteById(ruleKey, { folderKey });
      createdRuleKeys.splice(createdRuleKeys.indexOf(ruleKey), 1);

      await expect(businessRules.deleteById(ruleKey, { folderKey })).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
