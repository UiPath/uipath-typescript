import type {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleFolderOptions,
  BusinessRuleGetAllOptions,
  BusinessRuleGetDownloadUrlOptions,
  BusinessRuleGetDownloadUrlResponse,
  BusinessRuleGetVersionsOptions,
  BusinessRuleUpdateOptions,
  BusinessRuleVersionListOptions,
  BusinessRuleUploadOptions,
  BusinessRuleValidateResponse,
  BusinessRuleVersion,
  RawBusinessRuleGetResponse,
  RawBusinessRuleUploadResponse,
} from './business-rules.types';
import type { HasPaginationOptions, NonPaginatedResponse, PaginatedResponse } from '@/utils/pagination/types';
import { ValidationError } from '@/core/errors';

/** A business rule, with methods that act on it. */
export type BusinessRuleGetResponse = RawBusinessRuleGetResponse & BusinessRuleMethods;

/** An uploaded business rule, with what the upload did and methods that act on the rule. */
export type BusinessRuleUploadResponse = RawBusinessRuleUploadResponse & BusinessRuleMethods;

/**
 *
 * @experimental
 *
 * /// warning
 * Preview: This service is experimental and may change or be removed in future releases.
 * ///
 *
 * Evaluates deployed UiPath Business Rules (DMN decision models), validates DMN models before
 * deployment, and lists, reads, uploads, updates, deletes and downloads rules.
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
   * Lists the business rules deployed to a folder, with optional search, sorting and pagination.
   * Without pagination options, the first page of up to 25 rules is returned.
   *
   * Each rule includes its default version, tags and audit fields, and has methods to update,
   * delete, list versions of and download it.
   *
   * @param options - Optional folder key, search, label or property filter, sorting and pagination
   * @returns Promise resolving to the {@link BusinessRuleGetResponse} list, or a paginated response when pagination options are provided
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const { items, totalCount } = await businessRules.getAll();
   * ```
   *
   * @example
   * ```typescript
   * import { BusinessRuleOrderBy, BusinessRuleSortOrder } from '@uipath/uipath-typescript/business-rules';
   *
   * // Search a folder, newest first, 10 per page
   * const page = await businessRules.getAll({
   *   folderKey: '<folderKey>',
   *   search: 'loan',
   *   orderBy: BusinessRuleOrderBy.CreatedTime,
   *   order: BusinessRuleSortOrder.Descending,
   *   pageSize: 10,
   * });
   * if (page.hasNextPage) {
   *   const next = await businessRules.getAll({ folderKey: '<folderKey>', cursor: page.nextCursor });
   * }
   * ```
   */
  getAll<T extends BusinessRuleGetAllOptions = BusinessRuleGetAllOptions>(options?: T): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<BusinessRuleGetResponse> : NonPaginatedResponse<BusinessRuleGetResponse>>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a business rule by its key.
   *
   * Returns the rule with its default version, tags and audit fields, and methods to update,
   * delete, list versions of and download it.
   *
   * @param ruleKey - Key of the rule. First, get rules with `businessRules.getAll()`.
   * @param options - Optional folder key
   * @returns Promise resolving to the {@link BusinessRuleGetResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const rule = await businessRules.getById('<ruleKey>');
   * console.log(rule.name, rule.defaultVersion.version);
   * ```
   *
   * @example
   * ```typescript
   * // In a specific folder, then update it through its own method
   * const rule = await businessRules.getById('<ruleKey>', { folderKey: '<folderKey>' });
   * await rule.update({ description: 'Reviewed' });
   * ```
   */
  getById(ruleKey: string, options?: BusinessRuleFolderOptions): Promise<BusinessRuleGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Lists the versions of a business rule, newest first, with optional filtering and pagination.
   * Without pagination options, the first page of up to 25 versions is returned.
   *
   * @param ruleKey - Key of the rule. First, get rules with `businessRules.getAll()`.
   * @param options - Optional folder key, default-version filter, sorting and pagination
   * @returns Promise resolving to the {@link BusinessRuleVersion} list, or a paginated response when pagination options are provided
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const { items } = await businessRules.getVersions('<ruleKey>');
   * items.forEach(v => console.log(v.version, v.isDefault));
   * ```
   *
   * @example
   * ```typescript
   * // Every version except the default one, 10 per page
   * const page = await businessRules.getVersions('<ruleKey>', { folderKey: '<folderKey>', isDefault: false, pageSize: 10 });
   * ```
   */
  getVersions<T extends BusinessRuleGetVersionsOptions = BusinessRuleGetVersionsOptions>(ruleKey: string, options?: T): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<BusinessRuleVersion> : NonPaginatedResponse<BusinessRuleVersion>>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a time-limited link to download a business rule as a `.uirule` archive.
   *
   * Returns the link, the version it downloads and when it expires. Treat the link as a secret:
   * do not log or forward it. When `requiresAuth` is false, fetch it without an `Authorization` header.
   * In a browser, the storage host may refuse cross-origin requests, so open the link (for example as
   * the `href` of an `<a download>`) instead of fetching it.
   *
   * @param ruleKey - Key of the rule. First, get rules with `businessRules.getAll()`.
   * @param options - Optional folder key and version
   * @returns Promise resolving to the {@link BusinessRuleGetDownloadUrlResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const link = await businessRules.getDownloadUrl('<ruleKey>');
   * // Node.js: fetch the archive (add your bearer token when link.requiresAuth is true).
   * // In a browser, open link.downloadUri instead.
   * const archive = await (await fetch(link.downloadUri)).blob();
   * ```
   *
   * @example
   * ```typescript
   * // A specific version, in a specific folder
   * const link = await businessRules.getDownloadUrl('<ruleKey>', { folderKey: '<folderKey>', version: '1.0.0' });
   * ```
   */
  getDownloadUrl(ruleKey: string, options?: BusinessRuleGetDownloadUrlOptions): Promise<BusinessRuleGetDownloadUrlResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a time-limited link to download a business rule, found by name, as a `.uirule` archive.
   *
   * Returns the link, the version it downloads and when it expires. Treat the link as a secret:
   * do not log or forward it. When `requiresAuth` is false, fetch it without an `Authorization` header.
   * In a browser, the storage host may refuse cross-origin requests, so open the link (for example as
   * the `href` of an `<a download>`) instead of fetching it.
   *
   * @param name - Name of the rule; matched without regard to case
   * @param options - Optional folder key and version
   * @returns Promise resolving to the {@link BusinessRuleGetDownloadUrlResponse}
   *
   * @example
   * ```typescript
   * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
   *
   * const businessRules = new BusinessRules(sdk);
   *
   * const link = await businessRules.getDownloadUrlByName('LoanApproval');
   * // Node.js: fetch the archive (add your bearer token when link.requiresAuth is true).
   * // In a browser, open link.downloadUri instead.
   * const archive = await (await fetch(link.downloadUri)).blob();
   * ```
   *
   * @example
   * ```typescript
   * // A specific version, in a specific folder
   * const link = await businessRules.getDownloadUrlByName('LoanApproval', { folderKey: '<folderKey>', version: '1.0.0' });
   * ```
   */
  getDownloadUrlByName(name: string, options?: BusinessRuleGetDownloadUrlOptions): Promise<BusinessRuleGetDownloadUrlResponse>;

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

/**
 * Methods available on a business rule returned by the service.
 *
 * @experimental
 */
export interface BusinessRuleMethods {
  /**
   * Updates the rule's name, description or tags. Fields left out keep their current values.
   *
   * @param options - The fields to change
   * @returns Promise resolving to the updated {@link BusinessRuleGetResponse}
   */
  update(options?: Omit<BusinessRuleUpdateOptions, 'folderKey'>): Promise<BusinessRuleGetResponse>;

  /**
   * Deletes the rule and all its versions.
   *
   * @returns Promise that resolves when the rule is deleted
   */
  delete(): Promise<void>;

  /**
   * Lists the rule's versions, newest first. Without pagination options, the first page of up to 25 versions is returned.
   *
   * @param options - Optional default-version filter, sorting and pagination
   * @returns Promise resolving to the {@link BusinessRuleVersion} list, or a paginated response when pagination options are provided
   */
  getVersions<T extends BusinessRuleVersionListOptions = BusinessRuleVersionListOptions>(options?: T): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<BusinessRuleVersion> : NonPaginatedResponse<BusinessRuleVersion>>;

  /**
   * Gets a time-limited link to download the rule as a `.uirule` archive. Treat the link as a
   * secret: do not log or forward it. When `requiresAuth` is false, fetch it without an
   * `Authorization` header. In a browser, the storage host may refuse cross-origin requests, so
   * open the link (for example as the `href` of an `<a download>`) instead of fetching it.
   *
   * @param options - Optional version; defaults to the default version
   * @returns Promise resolving to the {@link BusinessRuleGetDownloadUrlResponse}
   */
  getDownloadUrl(options?: Omit<BusinessRuleGetDownloadUrlOptions, 'folderKey'>): Promise<BusinessRuleGetDownloadUrlResponse>;
}

function createBusinessRuleMethods(ruleData: RawBusinessRuleGetResponse, service: BusinessRuleServiceModel): BusinessRuleMethods {
  const context = () => {
    if (!ruleData.key) throw new ValidationError({ message: 'Business rule key is undefined' });
    if (!ruleData.folderKey) throw new ValidationError({ message: 'Business rule folder key is undefined' });
    return { ruleKey: ruleData.key, folderKey: ruleData.folderKey };
  };

  return {
    async update(options) {
      const { ruleKey, folderKey } = context();
      return service.updateById(ruleKey, { ...options, folderKey });
    },

    async delete() {
      const { ruleKey, folderKey } = context();
      return service.deleteById(ruleKey, { folderKey });
    },

    async getVersions<T extends BusinessRuleVersionListOptions = BusinessRuleVersionListOptions>(options?: T): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<BusinessRuleVersion> : NonPaginatedResponse<BusinessRuleVersion>> {
      const { ruleKey, folderKey } = context();
      return service.getVersions(ruleKey, { ...options, folderKey } as BusinessRuleGetVersionsOptions) as Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<BusinessRuleVersion> : NonPaginatedResponse<BusinessRuleVersion>>;
    },

    async getDownloadUrl(options) {
      const { ruleKey, folderKey } = context();
      return service.getDownloadUrl(ruleKey, { ...options, folderKey });
    },
  };
}

/**
 * Attaches business rule methods to a rule's data.
 *
 * @param ruleData - The rule data, or an upload's response
 * @param service - The business rule service
 * @returns The rule data with methods attached
 */
export function createBusinessRuleWithMethods<T extends RawBusinessRuleGetResponse>(ruleData: T, service: BusinessRuleServiceModel): T & BusinessRuleMethods {
  return Object.assign({}, ruleData, createBusinessRuleMethods(ruleData, service));
}
