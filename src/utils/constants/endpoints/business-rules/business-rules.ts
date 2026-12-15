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
    /** GET lists the rules in a folder; POST uploads a `.uirule` archive, creating the rule or adding a version. */
    COLLECTION: `${BUSINESS_RULES_BASE}/api/v1/rules`,
    /** POST uploads a DMN model, creating the rule or adding a version. */
    UPLOAD_FROM_DMN: `${BUSINESS_RULES_BASE}/api/v1/rules/from-dmn`,
    /** GET reads, PUT updates and DELETE deletes one rule. */
    BY_KEY: (ruleKey: string) => `${BUSINESS_RULES_BASE}/api/v1/rules/${encodeURIComponent(ruleKey)}`,
    /** GET lists one rule's versions. */
    VERSIONS: (ruleKey: string) => `${BUSINESS_RULES_BASE}/api/v1/rules/${encodeURIComponent(ruleKey)}/versions`,
    /** GET returns a link to download one rule's archive. */
    DOWNLOAD: (ruleKey: string) => `${BUSINESS_RULES_BASE}/api/v1/rules/${encodeURIComponent(ruleKey)}/download`,
    /** GET returns a link to download a rule's archive, found by name. */
    DOWNLOAD_BY_NAME: `${BUSINESS_RULES_BASE}/api/v1/rules/download`,
  },
} as const;
