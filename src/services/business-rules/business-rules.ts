import { track } from '@/core/telemetry';
import { BusinessRuleServiceModel } from '@/models/business-rules/business-rules.models';
import {
  BusinessRuleEvaluateOptions,
  BusinessRuleEvaluateResponse,
  BusinessRuleValidateResponse,
} from '@/models/business-rules/business-rules.types';
import { RawBusinessRuleEvaluateResponse } from '@/models/business-rules/business-rules.internal-types';
import { BUSINESS_RULES_ENDPOINTS } from '@/utils/constants/endpoints';
import { resolveFolderHeaders } from '@/utils/folder/folder-headers';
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
    const response = await this.post<RawBusinessRuleEvaluateResponse>(
      BUSINESS_RULES_ENDPOINTS.EVALUATE,
      { businessRuleName, input, ...body },
      { headers: this.folderHeaders(folderKey, 'BusinessRules.evaluate') }
    );
    const { meta: _meta, ...evaluation } = response.data;
    return evaluation;
  }

  @track('BusinessRules.Validate')
  async validate(dmnXml: string): Promise<BusinessRuleValidateResponse> {
    const response = await this.post<BusinessRuleValidateResponse>(BUSINESS_RULES_ENDPOINTS.VALIDATE, { dmnXml });
    return response.data;
  }

  /** The service reads the folder only from `X-UIPATH-FolderKey`; falls back to the configured folder key. */
  private folderHeaders(folderKey: string | undefined, resourceType: string): Record<string, string> {
    return resolveFolderHeaders({ folderKey, resourceType, fallbackFolderKey: this.config.folderKey });
  }
}
