/** Value type of a template input. */
export enum TemplateInputType {
  String = 'string',
  Number = 'number',
  Integer = 'integer',
  Boolean = 'boolean',
  Array = 'array',
}

/** How the page was reached. */
export enum TemplateMode {
  /** Opened on the org's templates host. */
  Template = 'template',
  /** Deployed as the org's own coded app. */
  Deployed = 'deployed',
}

/** The parts of one input declared in `template.json` that the package reads. */
export interface TemplateInputSchema {
  /** A {@link TemplateInputType} value. Typed as string so an imported `template.json` is accepted. */
  type: string;
  /** Used when the link carries no value. */
  default?: unknown;
  /** The values allowed. */
  enum?: unknown[];
  /** For an array input, the type of each element, string by default, and the values allowed for it. */
  items?: { type?: string; enum?: unknown[] };
}

/** The inputs a template declares in `template.json`: a JSON Schema object. */
export interface TemplateInputsSchema {
  /** Names of the inputs that must have a value. */
  required?: string[];
  /** The declared inputs by name. */
  properties: Record<string, TemplateInputSchema>;
}

/** The parts of `template.json` the package reads. */
export interface TemplateManifest {
  id: string;
  version: string;
  /** Defaults to true. */
  requiresTenant?: boolean;
  inputs?: TemplateInputsSchema;
}

/** What a link to the template carries. A tenant or inputs left out are the current ones. */
export interface TemplateLinkOptions {
  /** Null for a link with no tenant. */
  tenant?: string | null;
  inputs?: Record<string, unknown>;
  /** Pins the link to a template version. Left out, the link opens the newest version. */
  version?: string;
}

export interface TemplateContext {
  mode: TemplateMode;
  /** Tenant the SDK will use, if any. */
  tenant: string | null;
  /** Validated input values. */
  inputs: Readonly<Record<string, unknown>>;
  /** Required inputs with no value. */
  missing: readonly string[];
  /** Inputs whose value failed validation. */
  rejected: readonly string[];
  /** Link to this template with the given values, the current ones by default. */
  getLink(options?: TemplateLinkOptions): string;
}
