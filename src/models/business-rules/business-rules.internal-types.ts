import type {
  BusinessRuleEvaluationResult,
  BusinessRuleError,
  BusinessRuleTagInput,
  BusinessRuleUploadChange,
} from './business-rules.types';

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

/** Wire shape of a rule's tag. */
interface RawBusinessRuleTag {
  name: string;
  displayName: string;
  value: string;
  displayValue: string | null;
}

/** Wire shape of the Solutions deployment that installed a rule. */
interface RawBusinessRuleSolutionContext {
  deploymentKey: string;
  resourceKey: string;
}

/** Wire shape of one rule version. */
export interface RawBusinessRuleVersion {
  key: string;
  ruleKey: string;
  version: string;
  isDefault: boolean;
  isActive: boolean;
  isProductionPatch: boolean;
  fileName: string;
  sizeBytes: number;
  creationTime: string;
  creatorUserKey: string;
}

/** Wire shape of `GET /api/v1/rules/{ruleKey}` and the rule the write routes return. */
export interface RawBusinessRuleGetResponse {
  key: string;
  name: string;
  description: string | null;
  type: string;
  folderKey: string;
  solutionContext: RawBusinessRuleSolutionContext | null;
  defaultVersion: RawBusinessRuleVersion;
  changedInProduction: boolean;
  tags: RawBusinessRuleTag[];
  creationTime: string;
  creatorUserKey: string;
  lastModificationTime: string | null;
  lastModifierUserKey: string | null;
}

/** Wire shape of the upload routes' response. */
export interface RawBusinessRuleUploadResponse extends RawBusinessRuleGetResponse {
  change: BusinessRuleUploadChange;
  existingVersion?: RawBusinessRuleVersion;
}

/** Body of `PUT /api/v1/rules/{ruleKey}`: a full replace of name and description. */
export interface BusinessRuleUpdateRequestBody {
  name: string;
  description: string | null;
  tags?: BusinessRuleTagInput[];
}
