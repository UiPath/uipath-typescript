/**
 * Business Rules Service Endpoints
 */

import { BUSINESS_RULES_BASE } from '@/utils/constants/endpoints/base';

export const BUSINESS_RULES_ENDPOINTS = {
  /** Evaluates a deployed business rule. */
  EVALUATE: `${BUSINESS_RULES_BASE}/v1/business-rules/evaluate`,
  /** Validates a DMN model without deploying it. */
  VALIDATE: `${BUSINESS_RULES_BASE}/v1/business-rules/validate`,
  RULE: {
    /** POST uploads a `.uirule` archive, creating the rule or adding a version. */
    UPLOAD: `${BUSINESS_RULES_BASE}/api/v1/rules`,
    /** POST uploads a DMN model, creating the rule or adding a version. */
    UPLOAD_FROM_DMN: `${BUSINESS_RULES_BASE}/api/v1/rules/from-dmn`,
    /** GET reads, PUT updates and DELETE deletes one rule. */
    BY_KEY: (ruleKey: string) => `${BUSINESS_RULES_BASE}/api/v1/rules/${encodeURIComponent(ruleKey)}`,
  },
} as const;
