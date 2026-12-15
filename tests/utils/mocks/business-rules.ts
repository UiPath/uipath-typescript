import {
  BusinessRuleResultErrorCode,
  type RawBusinessRuleGetResponse,
  BusinessRuleUploadChange,
  BusinessRuleValidationIssueCode,
  type BusinessRuleEvaluationResult,
  type BusinessRuleValidateResponse,
} from '@/models/business-rules/business-rules.types';
import type {
  BusinessRuleEvaluateApiResponse,
  BusinessRuleApiResponse,
  BusinessRuleDownloadApiResponse,
  BusinessRuleUploadApiResponse,
  BusinessRuleVersionApiResponse,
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
  overrides: Partial<BusinessRuleEvaluateApiResponse> = {}
): BusinessRuleEvaluateApiResponse => ({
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

/** A rule version as the API sends it, with the wire field `creationTime`. */
export const createMockRawRuleVersion = (overrides: Partial<BusinessRuleVersionApiResponse> = {}): BusinessRuleVersionApiResponse => ({
  key: C.VERSION_KEY,
  ruleKey: C.RULE_KEY,
  version: C.RULE_VERSION,
  isDefault: true,
  isActive: true,
  isProductionPatch: false,
  fileName: C.UIRULE_FILE_NAME,
  sizeBytes: C.ARCHIVE_SIZE_BYTES,
  creationTime: C.CREATED_TIME,
  creatorUserKey: C.USER_KEY,
  ...overrides,
});

/** A rule as the API sends it, with the wire fields `creationTime` and `lastModificationTime`. */
export const createMockRawRule = (overrides: Partial<BusinessRuleApiResponse> = {}): BusinessRuleApiResponse => ({
  key: C.RULE_KEY,
  name: C.RULE_NAME,
  description: C.RULE_DESCRIPTION,
  type: C.RULE_TYPE,
  folderKey: C.FOLDER_KEY,
  solutionContext: null,
  defaultVersion: createMockRawRuleVersion(),
  changedInProduction: false,
  tags: [],
  creationTime: C.CREATED_TIME,
  creatorUserKey: C.USER_KEY,
  lastModificationTime: C.MODIFIED_TIME,
  lastModifierUserKey: C.USER_KEY,
  ...overrides,
});

export const createMockRawUploadResponse = (
  overrides: Partial<BusinessRuleUploadApiResponse> = {}
): BusinessRuleUploadApiResponse => ({
  ...createMockRawRule(),
  change: BusinessRuleUploadChange.Created,
  ...overrides,
});

/** A download link as the API sends it, with the wire field `expiresAt`. */
export const createMockDownloadApiResponse = (
  overrides: Partial<BusinessRuleDownloadApiResponse> = {}
): BusinessRuleDownloadApiResponse => ({
  ruleKey: C.RULE_KEY,
  name: C.RULE_NAME,
  version: C.RULE_VERSION,
  downloadUri: C.DOWNLOAD_URI,
  expiresAt: C.DOWNLOAD_EXPIRES_TIME,
  requiresAuth: false,
  ...overrides,
});

/** A rule as the SDK returns it before methods are attached, with SDK field names. */
export const createMockRule = (overrides: Partial<RawBusinessRuleGetResponse> = {}): RawBusinessRuleGetResponse => ({
  key: C.RULE_KEY,
  name: C.RULE_NAME,
  description: C.RULE_DESCRIPTION,
  type: C.RULE_TYPE,
  folderKey: C.FOLDER_KEY,
  solutionContext: null,
  defaultVersion: {
    key: C.VERSION_KEY,
    ruleKey: C.RULE_KEY,
    version: C.RULE_VERSION,
    isDefault: true,
    isActive: true,
    isProductionPatch: false,
    fileName: C.UIRULE_FILE_NAME,
    sizeBytes: C.ARCHIVE_SIZE_BYTES,
    createdTime: C.CREATED_TIME,
    creatorUserKey: C.USER_KEY,
  },
  changedInProduction: false,
  tags: [],
  createdTime: C.CREATED_TIME,
  creatorUserKey: C.USER_KEY,
  lastModifiedTime: C.MODIFIED_TIME,
  lastModifierUserKey: C.USER_KEY,
  ...overrides,
});
