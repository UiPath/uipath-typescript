/**
 * Triggers Module
 *
 * Provides access to UiPath triggers, one service per trigger type. Form Triggers
 * expose the form its author designed and the process the form starts.
 *
 * @example
 * ```typescript
 * import { UiPath } from '@uipath/uipath-typescript/core';
 * import { FormTriggers } from '@uipath/uipath-typescript/triggers';
 *
 * const sdk = new UiPath(config);
 * await sdk.initialize();
 *
 * const formTriggers = new FormTriggers(sdk);
 * const result = await formTriggers.getSchemaByKey('<formTriggerKey>');
 * ```
 *
 * @module
 */

export { FormTriggerService as FormTriggers } from './form-triggers';

export * from '@/models/orchestrator/form-triggers.types';
export * from '@/models/orchestrator/form-triggers.models';
