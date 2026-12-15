import type { PaginationOptions } from '@/utils/pagination/types';

/**
 * Codes on the `error` of an evaluation, a decision, or an input. A non-2xx response throws instead.
 */
export enum BusinessRuleResultErrorCode {
  /** Some decisions failed; the rest have outputs. Returned with HTTP 207. */
  PartialSuccess = 'PARTIAL_SUCCESS',
  /** No decision could be evaluated. Returned with HTTP 207. */
  AllInputsFailed = 'ALL_INPUTS_FAILED',
  /** The evaluation ran out of time before every decision was evaluated. Returned with HTTP 207. */
  BatchTimeout = 'BATCH_TIMEOUT',
  /** One decision failed, for example on a FEEL expression error. */
  DecisionFailed = 'DECISION_FAILED',
  /** The input as a whole could not be evaluated. */
  InputFailed = 'INPUT_FAILED',
  /** An input value does not match the type the model declares for it. */
  InputValidationFailed = 'INPUT_VALIDATION_FAILED',
}

/**
 * Codes of the issues found when validating a DMN model.
 */
export enum BusinessRuleValidationIssueCode {
  /** The XML could not be read or the model could not be compiled. */
  Unreadable = 'UNREADABLE',
  /** The XML uses constructs that are not allowed, such as external entities. */
  UnsafeXml = 'UNSAFE_XML',
  /** The model exceeds a size limit. */
  SizeLimitExceeded = 'SIZE_LIMIT_EXCEEDED',
  /** The model contains code that is not allowed to run. */
  UnsafeCode = 'UNSAFE_CODE',
  /** The model has a DMN error, such as an invalid cell or expression. */
  DmnError = 'DMN_ERROR',
}

/**
 * Why an evaluation, a decision, or an input did not fully succeed.
 */
export interface BusinessRuleError {
  /** Machine-readable error code */
  code: BusinessRuleResultErrorCode;
  /** Human-readable error message */
  message: string;
}

/**
 * The outcome of one decision in the model.
 */
export interface BusinessRuleDecisionResult {
  /** Name of the decision */
  decisionName: string;
  /** The decision's output values, keyed by output name. Absent when the decision failed. */
  outputs?: Record<string, unknown>;
  /** Why the decision failed. Absent when it succeeded. */
  error?: BusinessRuleError;
}

/**
 * The outcome of evaluating the input.
 */
export interface BusinessRuleEvaluationResult {
  /** One entry per evaluated decision */
  decisions: BusinessRuleDecisionResult[];
  /** Errors that failed the input as a whole */
  errors?: BusinessRuleError[];
}

/**
 * The folder a business rule call acts in.
 */
export interface BusinessRuleFolderOptions {
  /** Key (GUID) of the folder the rule is deployed to. Defaults to the folder key the SDK was configured with; required when none is configured. */
  folderKey?: string;
}

/**
 * Options for evaluating a deployed business rule.
 */
export interface BusinessRuleEvaluateOptions extends BusinessRuleFolderOptions {
  /** Version of the rule to evaluate. Defaults to the active version. */
  version?: string;
  /** Names of the decisions to evaluate. Defaults to every decision in the model. */
  decisionNames?: string[];
}

/**
 * Response from evaluating a deployed business rule.
 */
export interface BusinessRuleEvaluateResponse {
  /** Name of the evaluated rule */
  businessRuleName: string;
  /** Version of the rule that was evaluated */
  version: string;
  /** Unique ID of this evaluation */
  executionId: string;
  /** Key of the evaluated rule */
  ruleKey: string;
  /** The decisions' outputs and errors */
  result: BusinessRuleEvaluationResult;
  /** Why the evaluation was not a full success. Absent when every decision succeeded. */
  error?: BusinessRuleError;
}

/**
 * A problem found when validating a DMN model.
 */
export interface BusinessRuleValidationIssue {
  /** Machine-readable issue code */
  code: BusinessRuleValidationIssueCode;
  /** Human-readable description of the issue */
  message: string;
  /** ID of the model element the issue is about. Absent when the issue is not about one element. */
  elementId?: string;
}

/**
 * Response from validating a DMN model.
 */
export interface BusinessRuleValidateResponse {
  /** Whether the model can be evaluated */
  isValid: boolean;
  /** Problems found in the model; empty when it is valid */
  issues: BusinessRuleValidationIssue[];
}

/**
 * What an upload did to the rule.
 */
export enum BusinessRuleUploadChange {
  /** A new rule was created. */
  Created = 'CREATED',
  /** The rule existed; the upload was added as a new version and made the default. */
  NewVersion = 'NEW_VERSION',
  /** A version with the same content already existed; nothing changed. */
  ExistingVersion = 'EXISTING_VERSION',
}

/**
 * A label or property on a business rule.
 */
export interface BusinessRuleTag {
  /** Tag name, normalized for matching */
  name: string;
  /** Tag name as typed */
  displayName: string;
  /** Property value, normalized for matching; empty for a label */
  value: string;
  /** Property value as typed; null for a label */
  displayValue: string | null;
}

/**
 * A label or property to set on a business rule.
 */
export interface BusinessRuleTagInput {
  /** Tag name (up to 256 characters, none of `< > % & \\ ? / :`) */
  name: string;
  /** Property value (up to 256 characters). Omit for a label. */
  value?: string;
}

/**
 * One deployed version of a business rule.
 */
export interface BusinessRuleVersion {
  /** Key of the version */
  key: string;
  /** Key of the rule the version belongs to */
  ruleKey: string;
  /** Version number, e.g. `1.0.1` */
  version: string;
  /** Whether this is the version evaluations use by default */
  isDefault: boolean;
  /** Whether the version can be evaluated */
  isActive: boolean;
  /** Whether the version was changed directly in production */
  isProductionPatch: boolean;
  /** File name of the stored `.uirule` archive */
  fileName: string;
  /** Size of the stored archive in bytes */
  sizeBytes: number;
  /** When the version was created */
  createdTime: string;
  /** Key of the user who created the version */
  creatorUserKey: string;
}

/**
 * The Solutions deployment that installed a business rule.
 */
export interface BusinessRuleSolutionContext {
  /** Key of the Solutions deployment */
  deploymentKey: string;
  /** Key of the rule's resource inside the solution package */
  resourceKey: string;
}

/**
 * A deployed business rule.
 */
export interface RawBusinessRuleGetResponse {
  /** Key of the rule */
  key: string;
  /** Name of the rule, unique in its folder */
  name: string;
  /** Description of the rule; null when it has none */
  description: string | null;
  /** Artifact type of the rule, e.g. `uirule` */
  type: string;
  /** Key of the folder the rule is deployed to */
  folderKey: string;
  /** The Solutions deployment that installed the rule; null for a rule a user created */
  solutionContext: BusinessRuleSolutionContext | null;
  /** The version evaluations use by default */
  defaultVersion: BusinessRuleVersion;
  /** Whether the rule was changed directly in production */
  changedInProduction: boolean;
  /** Labels and properties on the rule; empty when it has none */
  tags: BusinessRuleTag[];
  /** When the rule was created */
  createdTime: string;
  /** Key of the user who created the rule */
  creatorUserKey: string;
  /** When the rule was last changed; null when it never was */
  lastModifiedTime: string | null;
  /** Key of the user who last changed the rule; null when it never was */
  lastModifierUserKey: string | null;
}

/**
 * Response from uploading a business rule.
 */
export interface RawBusinessRuleUploadResponse extends RawBusinessRuleGetResponse {
  /** What the upload did */
  change: BusinessRuleUploadChange;
  /** The version that already holds the uploaded content. Present only when `change` is `EXISTING_VERSION`. */
  existingVersion?: BusinessRuleVersion;
}

/**
 * Options for uploading a business rule.
 */
export interface BusinessRuleUploadOptions extends BusinessRuleFolderOptions {
  /** Description of the rule (up to 250 characters). Stored only when the upload creates the rule. */
  description?: string;
  /** When true, fail with a conflict if a rule with this name already exists, instead of adding a new version. Defaults to false. */
  failIfExists?: boolean;
}

/**
 * Options for updating a business rule. Fields left out keep their current values.
 */
export interface BusinessRuleUpdateOptions extends BusinessRuleFolderOptions {
  /** New name of the rule (up to 100 characters), unique in its folder */
  name?: string;
  /** New description of the rule (up to 250 characters). An empty string clears it. */
  description?: string;
  /** Labels and properties replacing all the rule has (up to 100). An empty array clears them. */
  tags?: BusinessRuleTagInput[];
}

/**
 * Field to sort business rules by.
 */
export enum BusinessRuleOrderBy {
  Name = 'NAME',
  CreatedTime = 'CREATION_TIME',
}

/**
 * Field to sort a business rule's versions by.
 */
export enum BusinessRuleVersionOrderBy {
  Version = 'VERSION',
  CreatedTime = 'CREATION_TIME',
}

/**
 * Sort direction for business rule lists.
 */
export enum BusinessRuleSortOrder {
  Ascending = 'ASC',
  Descending = 'DESC',
}

/**
 * Options for listing business rules.
 */
export type BusinessRuleGetAllOptions = PaginationOptions & BusinessRuleFolderOptions & {
  /** Text matched case-insensitively against the rule's name or description */
  search?: string;
  /** Field to sort by. Defaults to the name. */
  orderBy?: BusinessRuleOrderBy;
  /** Sort direction. Defaults to ascending. */
  order?: BusinessRuleSortOrder;
  /** Only rules carrying this label */
  label?: string;
  /** Only rules carrying this property, as `name:value` */
  property?: string;
};

/**
 * Filtering, sorting and pagination for a business rule's versions.
 */
export type BusinessRuleVersionListOptions = PaginationOptions & {
  /** `true` lists only the default version; `false` lists every other version. Omit for all. */
  isDefault?: boolean;
  /** Field to sort by. Defaults to the version number. */
  orderBy?: BusinessRuleVersionOrderBy;
  /** Sort direction. Defaults to descending, the newest version first. */
  order?: BusinessRuleSortOrder;
};

/**
 * Options for listing a business rule's versions.
 */
export type BusinessRuleGetVersionsOptions = BusinessRuleVersionListOptions & BusinessRuleFolderOptions;

/**
 * Options for getting a link to download a business rule.
 */
export interface BusinessRuleGetDownloadUrlOptions extends BusinessRuleFolderOptions {
  /** Version to download, e.g. `1.0.1`. Defaults to the default version. */
  version?: string;
}

/**
 * A time-limited link to download one version of a business rule as a `.uirule` archive.
 */
export interface BusinessRuleGetDownloadUrlResponse {
  /** Key of the rule; null when the source that holds the rule does not name one */
  ruleKey: string | null;
  /** Name of the rule as stored */
  name: string;
  /** Version the link downloads */
  version: string;
  /**
   * The download link. Treat it as a secret: its query string grants access, so do not log or forward it.
   */
  downloadUri: string;
  /** When the link stops working; null when the source states no lifetime, so fetch it right away */
  expiresTime: string | null;
  /**
   * Whether fetching the link needs the caller's token. When false, fetch it without an
   * `Authorization` header: the link is already signed.
   */
  requiresAuth: boolean;
}
