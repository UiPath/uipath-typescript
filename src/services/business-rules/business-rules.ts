import { track } from '@/core/telemetry';
import { BusinessRuleServiceModel } from '@/models/business-rules/business-rules.models';
import {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleValidateResponse,
} from '@/models/business-rules/business-rules.types';
import { RawBusinessRuleEvaluateResponse } from '@/models/business-rules/business-rules.internal-types';
import { BUSINESS_RULES_ENDPOINTS } from '@/utils/constants/endpoints';
import { ValidationError } from '@/core/errors';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { createHeaders } from '@/utils/http/headers';
import { BaseService } from '@/services/base';

/**
 * Service for evaluating UiPath Business Rules.
 *
 * @experimental
 *
 * Method documentation lives on {@link BusinessRuleServiceModel}, which this class implements.
 */
export class BusinessRuleService extends BaseService implements BusinessRuleServiceModel {
  @track('BusinessRules.Evaluate')
  async evaluate(businessRuleName: string, input: Record<string, unknown>, options?: BusinessRuleEvaluateOptions): Promise<BusinessRuleEvaluateResponse> {
    const { folderKey, ...body } = options ?? {};
    // The service reads the folder only from X-UIPATH-FolderKey.
    const trimmedFolderKey = folderKey?.trim();
    if (folderKey !== undefined && !trimmedFolderKey) {
      throw new ValidationError({ message: 'BusinessRules.evaluate: folderKey must not be empty' });
    }
    const resolvedFolderKey = trimmedFolderKey ?? this.config.folderKey;
    if (!resolvedFolderKey) {
      throw new ValidationError({ message: 'BusinessRules.evaluate requires a folderKey option or a folder key configured on the SDK' });
    }
    const response = await this.post<RawBusinessRuleEvaluateResponse>(
      BUSINESS_RULES_ENDPOINTS.EVALUATE,
      { businessRuleName, input, ...body },
      { headers: createHeaders({ [FOLDER_KEY]: resolvedFolderKey }) }
    );
    const { meta: _meta, ...evaluation } = response.data;
    return evaluation;
  }

  @track('BusinessRules.Validate')
  async validate(dmnXml: string): Promise<BusinessRuleValidateResponse> {
    const response = await this.post<BusinessRuleValidateResponse>(BUSINESS_RULES_ENDPOINTS.VALIDATE, { dmnXml });
    return response.data;
  }
}
