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
 * Options for evaluating a deployed business rule.
 */
export interface BusinessRuleEvaluateOptions {
  /** Key (GUID) of the folder the rule is deployed to. Defaults to the folder key the SDK was configured with; required when none is configured. */
  folderKey?: string;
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
