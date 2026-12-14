import {
  BusinessRuleResultErrorCode,
  BusinessRuleValidationIssueCode,
  type BusinessRuleEvaluationResult,
  type BusinessRuleValidateResponse,
} from '@/models/business-rules/business-rules.types';
import type {
  RawBusinessRuleEvaluateResponse,
} from '@/models/business-rules/business-rules.internal-types';
import { BUSINESS_RULES_TEST_CONSTANTS } from '@tests/utils/constants/business-rules';

const C = BUSINESS_RULES_TEST_CONSTANTS;

/** A result with one decision that succeeded. */
export const createMockEvaluationResult = (): BusinessRuleEvaluationResult => ({
  decisions: [{ decisionName: C.DECISION_NAME, outputs: { [C.DECISION_NAME]: C.DECISION_OUTPUT } }],
});

/** A result with one decision that succeeded and one that failed, as returned with HTTP 207. */
export const createMockPartialEvaluationResult = (): BusinessRuleEvaluationResult => ({
  decisions: [
    { decisionName: C.DECISION_NAME, outputs: { [C.DECISION_NAME]: C.DECISION_OUTPUT } },
    {
      decisionName: C.FAILED_DECISION_NAME,
      error: { code: BusinessRuleResultErrorCode.DecisionFailed, message: C.DECISION_ERROR_MESSAGE },
    },
  ],
});

export const createMockRawEvaluateResponse = (
  overrides: Partial<RawBusinessRuleEvaluateResponse> = {}
): RawBusinessRuleEvaluateResponse => ({
  businessRuleName: C.RULE_NAME,
  version: C.RULE_VERSION,
  executionId: C.EXECUTION_ID,
  ruleKey: C.RULE_KEY,
  result: createMockEvaluationResult(),
  meta: { timestamp: C.TIMESTAMP },
  ...overrides,
});

export const createMockValidateResponse = (
  overrides: Partial<BusinessRuleValidateResponse> = {}
): BusinessRuleValidateResponse => ({
  isValid: false,
  issues: [
    {
      code: BusinessRuleValidationIssueCode.DmnError,
      message: C.VALIDATION_ISSUE_MESSAGE,
      elementId: C.VALIDATION_ELEMENT_ID,
    },
  ],
  ...overrides,
});
