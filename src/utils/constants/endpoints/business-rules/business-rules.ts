/**
 * Business Rules Service Endpoints
 */

import { BUSINESS_RULES_BASE } from '@/utils/constants/endpoints/base';

export const BUSINESS_RULES_ENDPOINTS = {
  /** Evaluates a deployed business rule. */
  EVALUATE: `${BUSINESS_RULES_BASE}/v1/business-rules/evaluate`,
  /** Validates a DMN model without deploying it. */
  VALIDATE: `${BUSINESS_RULES_BASE}/v1/business-rules/validate`,
} as const;
