import type { BusinessRuleEvaluationResult, BusinessRuleError } from './business-rules.types';

/** Response metadata the SDK drops. */
interface RawBusinessRuleMeta {
  meta?: { timestamp: string };
}

/** Wire shape of `POST /v1/business-rules/evaluate` for a request that sent `input`. */
export interface RawBusinessRuleEvaluateResponse extends RawBusinessRuleMeta {
  businessRuleName: string;
  version: string;
  executionId: string;
  ruleKey: string;
  result: BusinessRuleEvaluationResult;
  error?: BusinessRuleError;
}

