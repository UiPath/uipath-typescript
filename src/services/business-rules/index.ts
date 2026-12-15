/**
 * Business Rules Module
 *
 * Evaluates UiPath Business Rules (DMN decision models) and validates DMN models.
 *
 * @example
 * ```typescript
 * import { UiPath } from '@uipath/uipath-typescript/core';
 * import { BusinessRules } from '@uipath/uipath-typescript/business-rules';
 *
 * const sdk = new UiPath(config);
 * const businessRules = new BusinessRules(sdk);
 * const evaluation = await businessRules.evaluate('<businessRuleName>', { creditScore: 720 }, { folderKey: '<folderKey>' });
 * ```
 *
 * @module
 * @experimental
 */

export { BusinessRuleService as BusinessRules } from './business-rules';

export * from '@/models/business-rules/business-rules.types';
export * from '@/models/business-rules/business-rules.models';
