import type { BusinessRuleEvaluationResult, BusinessRuleError } from './business-rules.types';

/** Wire shape of `POST /v1/business-rules/evaluate` for a request that sent `input`. */
export interface RawBusinessRuleEvaluateResponse {
  businessRuleName: string;
  version: string;
  executionId: string;
  ruleKey: string;
  result: BusinessRuleEvaluationResult;
  error?: BusinessRuleError;
  /** Response metadata the SDK drops. */
  meta: { timestamp: string };
}
