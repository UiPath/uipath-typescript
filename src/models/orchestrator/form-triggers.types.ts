/**
 * A published Form Trigger: the form its author designed, and what is needed
 * to start the process the form belongs to.
 *
 * @internal
 */
export interface FormTriggerGetSchemaResponse {
  /** Key of the Form Trigger. */
  triggerKey: string;
  /** Name of the Form Trigger. */
  name: string;
  /** The form as its author designed it (fields, layout, validation, outcomes). */
  formDefinition: Record<string, unknown>;
  /** Key of the process the form starts. */
  processKey: string;
  /** Id of the folder the process is in. */
  folderId: number;
  /** Entry point of the process that the form starts; null when the trigger names none. */
  entryPointPath: string | null;
  /** Input arguments configured on the trigger, as JSON text; null when it has none. */
  inputArguments: string | null;
}
