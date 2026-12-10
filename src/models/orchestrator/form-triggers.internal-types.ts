/** Wire shape of a Form Trigger schema after case conversion. */
export interface RawFormTriggerSchema {
  triggerId: string;
  name: string;
  /** JSON text: the API cannot return the form as an object. */
  formDefinition: string;
  releaseKey: string;
  folderId: number;
  entryPointPath?: string | null;
  inputArguments?: string | null;
  '@odata.context'?: string;
}
