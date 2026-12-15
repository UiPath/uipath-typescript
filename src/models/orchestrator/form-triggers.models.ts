import type { FormTriggerGetSchemaResponse } from './form-triggers.types';

/**
 * Service for reading published UiPath Form Triggers.
 *
 * A Form Trigger starts a process from a form that the process author designed.
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { FormTriggers } from '@uipath/uipath-typescript/triggers';
 *
 * const formTriggers = new FormTriggers(sdk);
 * const result = await formTriggers.getSchemaByKey('<formTriggerKey>');
 * ```
 *
 * @internal
 */
export interface FormTriggerServiceModel {
  /**
   * Gets the form of a published Form Trigger and the process it starts
   *
   * Returns the form as its author designed it, together with the process key, folder ID,
   * entry point and input arguments needed to start the process once the form is filled in.
   * No folder is needed for the call. A Form Trigger that is disabled or does not exist fails
   * with a not found error.
   *
   * @internal The endpoint is being rolled out and is not available in every environment yet.
   *
   * @param key - Key of the Form Trigger (GUID), as carried by its published form link
   * @returns Promise resolving to a {@link FormTriggerGetSchemaResponse} with the form and the process it starts
   * @example
   * ```typescript
   * // Get the form of a published Form Trigger
   * const result = await formTriggers.getSchemaByKey('<formTriggerKey>');
   *
   * console.log(result.name, result.formDefinition);
   * ```
   *
   * @example
   * ```typescript
   * // Start the process the form belongs to with the submitted values
   * import { Processes } from '@uipath/uipath-typescript/processes';
   *
   * // Values the user filled in, keyed by form field
   * const submittedValues = { Amount: 120 };
   *
   * const result = await formTriggers.getSchemaByKey('<formTriggerKey>');
   * const processes = new Processes(sdk);
   *
   * await processes.start(
   *   { key: result.processKey },
   *   {
   *     folderId: result.folderId,
   *     entryPointPath: result.entryPointPath,
   *     inputArguments: JSON.stringify({ ...JSON.parse(result.inputArguments ?? '{}'), ...submittedValues }),
   *   },
   * );
   * ```
   */
  getSchemaByKey(key: string): Promise<FormTriggerGetSchemaResponse>;
}
