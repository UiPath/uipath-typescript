import { track } from '@/core/telemetry';
import { BusinessRuleServiceModel } from '@/models/business-rules/business-rules.models';
import { BusinessRuleMap } from '@/models/business-rules/business-rules.constants';
import {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleFolderOptions,
  BusinessRuleGetResponse,
  BusinessRuleUpdateOptions,
  BusinessRuleUploadOptions,
  BusinessRuleUploadResponse,
  BusinessRuleValidateResponse,
  BusinessRuleVersion,
} from '@/models/business-rules/business-rules.types';
import {
  BusinessRuleUpdateRequestBody,
  RawBusinessRuleEvaluateResponse,
  RawBusinessRuleGetResponse,
  RawBusinessRuleUploadResponse,
  RawBusinessRuleVersion,
} from '@/models/business-rules/business-rules.internal-types';
import { BUSINESS_RULES_ENDPOINTS } from '@/utils/constants/endpoints';
import { ValidationError } from '@/core/errors';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { createHeaders } from '@/utils/http/headers';
import { transformData } from '@/utils/transform';
import { BaseService } from '@/services/base';

/**
 * Service for evaluating and managing UiPath Business Rules.
 *
 * @experimental
 *
 * Method documentation lives on {@link BusinessRuleServiceModel}, which this class implements.
 */
export class BusinessRuleService extends BaseService implements BusinessRuleServiceModel {
  @track('BusinessRules.Evaluate')
  async evaluate(businessRuleName: string, input: Record<string, unknown>, options?: BusinessRuleEvaluateOptions): Promise<BusinessRuleEvaluateResponse> {
    const { folderKey, ...body } = options ?? {};
    const headers = this.folderHeaders(folderKey, 'BusinessRules.evaluate');
    const response = await this.post<RawBusinessRuleEvaluateResponse>(
      BUSINESS_RULES_ENDPOINTS.EVALUATE,
      { businessRuleName, input, ...body },
      { headers }
    );
    const { meta: _meta, ...evaluation } = response.data;
    return evaluation;
  }

  @track('BusinessRules.Validate')
  async validate(dmnXml: string): Promise<BusinessRuleValidateResponse> {
    const response = await this.post<BusinessRuleValidateResponse>(BUSINESS_RULES_ENDPOINTS.VALIDATE, { dmnXml });
    return response.data;
  }

  @track('BusinessRules.Upload')
  async upload(name: string, file: Blob, options?: BusinessRuleUploadOptions): Promise<BusinessRuleUploadResponse> {
    const ruleName = requireValue(name, 'name', 'BusinessRules.upload');
    const form = new FormData();
    form.append('file', file, `${ruleName}.uirule`);
    return this.uploadRule(BUSINESS_RULES_ENDPOINTS.RULE.UPLOAD, form, ruleName, options, 'BusinessRules.upload');
  }

  @track('BusinessRules.UploadFromDmn')
  async uploadFromDmn(name: string, dmnXml: string, options?: BusinessRuleUploadOptions): Promise<BusinessRuleUploadResponse> {
    const ruleName = requireValue(name, 'name', 'BusinessRules.uploadFromDmn');
    const form = new FormData();
    // A multipart part, not a query parameter: the service keeps the model out of its access log.
    form.append('dmnXml', new Blob([dmnXml], { type: 'application/xml' }), `${ruleName}.dmn`);
    return this.uploadRule(BUSINESS_RULES_ENDPOINTS.RULE.UPLOAD_FROM_DMN, form, ruleName, options, 'BusinessRules.uploadFromDmn');
  }

  @track('BusinessRules.UpdateById')
  async updateById(ruleKey: string, options?: BusinessRuleUpdateOptions): Promise<BusinessRuleGetResponse> {
    const { folderKey, name, description, tags } = options ?? {};
    // An empty key would address the rule collection instead of one rule.
    const endpoint = BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(requireValue(ruleKey, 'ruleKey', 'BusinessRules.updateById'));
    const headers = this.folderHeaders(folderKey, 'BusinessRules.updateById');

    // The service replaces name and description, so a field left out is filled from the current rule.
    const current = name === undefined || description === undefined
      ? (await this.get<RawBusinessRuleGetResponse>(endpoint, { headers })).data
      : undefined;
    const body: BusinessRuleUpdateRequestBody = {
      name: name ?? current?.name ?? '',
      description: description ?? current?.description ?? null,
      tags,
    };

    const response = await this.put<RawBusinessRuleGetResponse>(endpoint, body, { headers });
    return this.toRule(response.data);
  }

  @track('BusinessRules.DeleteById')
  async deleteById(ruleKey: string, options?: BusinessRuleFolderOptions): Promise<void> {
    await this.delete(BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(requireValue(ruleKey, 'ruleKey', 'BusinessRules.deleteById')), {
      headers: this.folderHeaders(options?.folderKey, 'BusinessRules.deleteById'),
    });
  }

  private async uploadRule(
    endpoint: string,
    form: FormData,
    name: string,
    options: BusinessRuleUploadOptions | undefined,
    resourceType: string
  ): Promise<BusinessRuleUploadResponse> {
    const { folderKey, description, failIfExists } = options ?? {};
    const response = await this.post<RawBusinessRuleUploadResponse>(endpoint, form, {
      params: { name, description, failIfExists },
      headers: this.folderHeaders(folderKey, resourceType),
    });
    const { change, existingVersion, ...rule } = response.data;
    return {
      ...this.toRule(rule),
      change,
      ...(existingVersion && { existingVersion: this.toVersion(existingVersion) }),
    };
  }

  /** The service reads the folder only from `X-UIPATH-FolderKey`; falls back to the configured folder key. */
  private folderHeaders(folderKey: string | undefined, resourceType: string): Record<string, string> {
    const trimmedFolderKey = folderKey?.trim();
    if (folderKey !== undefined && !trimmedFolderKey) {
      throw new ValidationError({ message: `${resourceType}: folderKey must not be empty` });
    }
    const resolvedFolderKey = trimmedFolderKey ?? this.config.folderKey;
    if (!resolvedFolderKey) {
      throw new ValidationError({ message: `${resourceType} requires a folderKey option or a folder key configured on the SDK` });
    }
    return createHeaders({ [FOLDER_KEY]: resolvedFolderKey });
  }

  private toRule(raw: RawBusinessRuleGetResponse): BusinessRuleGetResponse {
    const { defaultVersion, ...rule } = raw;
    return {
      ...(transformData(rule, BusinessRuleMap) as unknown as Omit<BusinessRuleGetResponse, 'defaultVersion'>),
      defaultVersion: this.toVersion(defaultVersion),
    };
  }

  private toVersion(raw: RawBusinessRuleVersion): BusinessRuleVersion {
    return transformData(raw, BusinessRuleMap) as unknown as BusinessRuleVersion;
  }
}

/** Trims a required string argument, throwing when it is missing or blank. */
function requireValue(value: string, field: string, resourceType: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new ValidationError({ message: `${resourceType}: ${field} is required` });
  }
  return trimmed;
}
