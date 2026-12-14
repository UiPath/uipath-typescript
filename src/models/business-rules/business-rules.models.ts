import type {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleFolderOptions,
  BusinessRuleGetResponse,
  BusinessRuleUpdateOptions,
  BusinessRuleUploadOptions,
  BusinessRuleUploadResponse,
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
 * Evaluates deployed UiPath Business Rules (DMN decision models), validates DMN models before
 * deployment, and uploads, updates and deletes rules.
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

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Uploads a `.uirule` archive as a business rule. When no rule in the folder has this name, the
   * rule is created; otherwise the archive is added as the rule's new default version, or, when an
   * existing version holds the same content, nothing changes. `change` in the response says which.
   *
   * Returns the rule with its default version and tags.
   *
   * @param name - Name of the rule, unique in its folder (up to 100 characters)
   * @param file - The `.uirule` archive (up to 20 MB), e.g. a `File` from an `<input type="file">`
   * @param options - Optional folder key, description, and whether to fail when the name is taken
   * @returns Promise resolving to the uploaded {@link BusinessRuleUploadResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * // file: a File from an <input type="file">, or new Blob([buffer]) in Node.js
   * const rule = await businessRules.upload('LoanApproval', file);
   * console.log(rule.key, rule.change, rule.defaultVersion.version);
   * ```
   *
   * @example
   * ```typescript
   * // Create only, with a description, in a specific folder
   * const rule = await businessRules.upload('LoanApproval', file, {
   *   folderKey: '<folderKey>',
   *   description: 'Approves or rejects loan applications',
   *   failIfExists: true,
   * });
   * ```
   */
  upload(name: string, file: Blob, options?: BusinessRuleUploadOptions): Promise<BusinessRuleUploadResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Uploads a DMN model as a business rule. When no rule in the folder has this name, the rule is
   * created; otherwise the model is added as the rule's new default version, or, when an existing
   * version holds the same content, nothing changes. `change` in the response says which.
   *
   * Returns the rule with its default version and tags.
   *
   * @param name - Name of the rule, unique in its folder (up to 100 characters)
   * @param dmnXml - The DMN model as XML
   * @param options - Optional folder key, description, and whether to fail when the name is taken
   * @returns Promise resolving to the uploaded {@link BusinessRuleUploadResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const rule = await businessRules.uploadFromDmn('LoanApproval', '<dmnXml>');
   * console.log(rule.key, rule.change, rule.defaultVersion.version);
   * ```
   *
   * @example
   * ```typescript
   * import { BusinessRuleUploadChange } from '@uipath/uipath-typescript/business-rules';
   *
   * // Check the model first, then upload it to a specific folder
   * const validation = await businessRules.validate('<dmnXml>');
   * if (validation.isValid) {
   *   const rule = await businessRules.uploadFromDmn('LoanApproval', '<dmnXml>', {
   *     folderKey: '<folderKey>',
   *     description: 'Approves or rejects loan applications',
   *   });
   *   if (rule.change === BusinessRuleUploadChange.ExistingVersion) {
   *     console.log('Unchanged; already version', rule.existingVersion?.version);
   *   }
   * }
   * ```
   */
  uploadFromDmn(name: string, dmnXml: string, options?: BusinessRuleUploadOptions): Promise<BusinessRuleUploadResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Updates a business rule's name, description or tags. Fields left out keep their current values.
   *
   * Returns the updated rule.
   *
   * @param ruleKey - Key of the rule, e.g. the `key` returned by `upload()` or `uploadFromDmn()`
   * @param options - Optional folder key and the fields to change
   * @returns Promise resolving to the updated {@link BusinessRuleGetResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const rule = await businessRules.updateById('<ruleKey>', { description: 'Updated description' });
   * ```
   *
   * @example
   * ```typescript
   * // Rename and replace the tags, in a specific folder
   * const rule = await businessRules.updateById('<ruleKey>', {
   *   folderKey: '<folderKey>',
   *   name: 'LoanApprovalV2',
   *   tags: [{ name: 'team', value: 'Lending' }, { name: 'reviewed' }],
   * });
   * ```
   */
  updateById(ruleKey: string, options?: BusinessRuleUpdateOptions): Promise<BusinessRuleGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Deletes a business rule and all its versions.
   *
   * @param ruleKey - Key of the rule, e.g. the `key` returned by `upload()` or `uploadFromDmn()`
   * @param options - Optional folder key
   * @returns Promise that resolves when the rule is deleted
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * await businessRules.deleteById('<ruleKey>');
   * ```
   *
   * @example
   * ```typescript
   * // In a specific folder
   * await businessRules.deleteById('<ruleKey>', { folderKey: '<folderKey>' });
   * ```
   */
  deleteById(ruleKey: string, options?: BusinessRuleFolderOptions): Promise<void>;
}
