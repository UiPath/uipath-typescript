import type {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleValidateResponse,
} from './business-rules.types';

/**
 *
 * @experimental
 *
 * /// warning
 * Preview: This service is experimental and may change or be removed in future releases.
 * ///
 *
 * Evaluates deployed UiPath Business Rules (DMN decision models) and validates DMN models
 * before deployment.
 */
export interface BusinessRuleServiceModel {
  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Evaluates a deployed business rule against one set of input values.
   *
   * Returns each decision's outputs. When some decisions fail, the call still resolves: the
   * failed decisions carry an `error`, and the response's `error` says whether some or all failed.
   *
   * @param businessRuleName - Name of the deployed business rule (up to 256 characters)
   * @param input - Input values, keyed by the model's input names
   * @param options - Optional folder key, rule version and decisions to evaluate
   * @returns Promise resolving to the {@link BusinessRuleEvaluateResponse} with each decision's outputs
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const evaluation = await businessRules.evaluate('<businessRuleName>', { creditScore: 720, annualIncome: 60000 });
   *
   * for (const decision of evaluation.result.decisions) {
   *   console.log(decision.decisionName, decision.outputs ?? decision.error);
   * }
   * ```
   *
   * @example
   * ```typescript
   * // Evaluate one decision of a specific version, in a specific folder
   * const evaluation = await businessRules.evaluate(
   *   '<businessRuleName>',
   *   { creditScore: 720 },
   *   { folderKey: '<folderKey>', version: '1.0.0', decisionNames: ['LoanApproval'] }
   * );
   * ```
   */
  evaluate(businessRuleName: string, input: Record<string, unknown>, options?: BusinessRuleEvaluateOptions): Promise<BusinessRuleEvaluateResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Checks whether a DMN model can be evaluated, without deploying it.
   *
   * Returns whether the model is valid and the issues found; an issue names the model element it is
   * about when it concerns one.
   *
   * @param dmnXml - The DMN model as XML
   * @returns Promise resolving to the {@link BusinessRuleValidateResponse} with the issues found
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const validation = await businessRules.validate('<dmnXml>');
   * if (!validation.isValid) {
   *   validation.issues.forEach(issue => console.log(issue.code, issue.message));
   * }
   * ```
   */
  validate(dmnXml: string): Promise<BusinessRuleValidateResponse>;
}
