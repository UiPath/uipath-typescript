import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BusinessRuleService } from '@/services/business-rules/business-rules';
import { BusinessRuleResultErrorCode, BusinessRuleValidationIssueCode } from '@/models/business-rules/business-rules.types';
import { ApiClient } from '@/core/http/api-client';
import { NotFoundError, ValidationError } from '@/core/errors';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';
import {
  createMockRawEvaluateResponse,
  createMockPartialEvaluationResult,
  createMockValidateResponse,
} from '@tests/utils/mocks/business-rules';
import { BUSINESS_RULES_TEST_CONSTANTS as C } from '@tests/utils/constants/business-rules';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { BUSINESS_RULES_ENDPOINTS } from '@/utils/constants/endpoints';
import { FOLDER_KEY } from '@/utils/constants/headers';

vi.mock('@/core/http/api-client');

const INPUT = { creditScore: 720, annualIncome: 60000 };

describe('BusinessRuleService Unit Tests', () => {
  let service: BusinessRuleService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  const createService = (folderKey?: string) => {
    const { instance } = createServiceTestDependencies({ folderKey });
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    service = new BusinessRuleService(instance);
  };

  beforeEach(() => {
    createService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('evaluate', () => {
    it('should POST the rule name, input and options to the evaluate endpoint with the folder key header', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT, {
        folderKey: C.FOLDER_KEY,
        version: C.RULE_VERSION,
        decisionNames: [C.DECISION_NAME],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.EVALUATE,
        { businessRuleName: C.RULE_NAME, input: INPUT, version: C.RULE_VERSION, decisionNames: [C.DECISION_NAME] },
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
    });

    it('should return the evaluation without the response metadata', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      const result = await service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY });

      expect(result).toEqual({
        businessRuleName: C.RULE_NAME,
        version: C.RULE_VERSION,
        executionId: C.EXECUTION_ID,
        ruleKey: C.RULE_KEY,
        result: { decisions: [{ decisionName: C.DECISION_NAME, outputs: { [C.DECISION_NAME]: C.DECISION_OUTPUT } }] },
      });
      expect(result).not.toHaveProperty('meta');
    });

    it('should resolve with decision errors on a partial success', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse({
        result: createMockPartialEvaluationResult(),
        error: { code: BusinessRuleResultErrorCode.PartialSuccess, message: C.PARTIAL_SUCCESS_MESSAGE },
      }));

      const result = await service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY });

      expect(result.error?.code).toBe(BusinessRuleResultErrorCode.PartialSuccess);
      expect(result.result.decisions[1].error?.code).toBe(BusinessRuleResultErrorCode.DecisionFailed);
      expect(result.result.decisions[1]).not.toHaveProperty('outputs');
    });

    it('should fall back to the configured folder key when none is given', async () => {
      createService(C.CONFIG_FOLDER_KEY);
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT);

      expect(mockApiClient.post.mock.calls[0][2]?.headers).toEqual({ [FOLDER_KEY]: C.CONFIG_FOLDER_KEY });
    });

    it('should send a padded folder key trimmed', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT, { folderKey: ` ${C.FOLDER_KEY} ` });

      expect(mockApiClient.post.mock.calls[0][2]?.headers).toEqual({ [FOLDER_KEY]: C.FOLDER_KEY });
    });

    it('should reject with ValidationError on a blank folder key even when one is configured', async () => {
      createService(C.CONFIG_FOLDER_KEY);

      await expect(service.evaluate(C.RULE_NAME, INPUT, { folderKey: '   ' })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError when no folder key is given or configured', async () => {
      await expect(service.evaluate(C.RULE_NAME, INPUT)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when the rule does not exist', async () => {
      mockApiClient.post.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('validate', () => {
    it('should POST the DMN XML to the validate endpoint and return the issues', async () => {
      mockApiClient.post.mockResolvedValue(createMockValidateResponse());

      const result = await service.validate(C.DMN_XML);

      expect(mockApiClient.post).toHaveBeenCalledWith(BUSINESS_RULES_ENDPOINTS.VALIDATE, { dmnXml: C.DMN_XML }, expect.anything());
      expect(result.isValid).toBe(false);
      expect(result.issues[0]).toEqual({
        code: BusinessRuleValidationIssueCode.DmnError,
        message: C.VALIDATION_ISSUE_MESSAGE,
        elementId: C.VALIDATION_ELEMENT_ID,
      });
    });

    it('should not send a folder header', async () => {
      createService(C.CONFIG_FOLDER_KEY);
      mockApiClient.post.mockResolvedValue(createMockValidateResponse({ isValid: true, issues: [] }));

      await service.validate(C.DMN_XML);

      expect(mockApiClient.post.mock.calls[0][2]?.headers?.[FOLDER_KEY]).toBeUndefined();
    });

    it('should reject with ValidationError when the server rejects the request', async () => {
      mockApiClient.post.mockRejectedValue(new ValidationError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(service.validate(C.DMN_XML)).rejects.toBeInstanceOf(ValidationError);
    });
  });
});
