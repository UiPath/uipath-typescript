import { TemplateInputType, type TemplateInputSchema, type TemplateManifest } from './types';
import { ReservedQueryParam, type ValidatedInputs } from './types.internal';

/** Query parameters a template input can never use as its name. */
const RESERVED_QUERY_PARAMS: ReadonlySet<string> = new Set(Object.values(ReservedQueryParam));

const ENV_PREFIX = 'UIPATH_APPS_';
/** Letters and digits only, so the name is valid as a query parameter and as an environment variable. */
const INPUT_NAME_REGEX = /^[A-Za-z][A-Za-z0-9]*$/;
/** A plain decimal number. Leaves out forms such as `0x10` and `1e3`. */
const DECIMAL_REGEX = /^-?\d+(\.\d+)?$/;

/** `entityId` becomes `UIPATH_APPS_ENTITY_ID`. */
function getEnvName(inputName: string): string {
  return ENV_PREFIX + inputName.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

const INPUT_TYPES: ReadonlySet<string> = new Set(Object.values(TemplateInputType));

function isSameValue(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

/** Inputs as `env.js` carries them: strings, with non-text values as JSON. */
export function toEnvVariables(inputs: Record<string, unknown>): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [name, value] of Object.entries(inputs)) {
    if (value === undefined || value === null) continue;
    variables[getEnvName(name)] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return variables;
}

/** The declared inputs found in the environment variables. */
export function fromEnvVariables(manifest: TemplateManifest, variables: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  for (const name of Object.keys(manifest.inputs?.properties ?? {})) {
    const value = variables[getEnvName(name)];
    if (typeof value === 'string') inputs[name] = value;
  }
  return inputs;
}

/**
 * Adds the inputs to a link: `range=30d`, `agents=a&agents=b` for a list, `agents=` for an empty list.
 * A value equal to its default is left out, so the link follows the default of the version it opens.
 */
export function toQueryParams(manifest: TemplateManifest, inputs: Record<string, unknown>, params: URLSearchParams): void {
  for (const [name, schema] of Object.entries(manifest.inputs?.properties ?? {})) {
    const value = inputs[name];
    if (value === undefined || value === null || isSameValue(value, getDefault(name, schema))) continue;
    if (!Array.isArray(value)) {
      params.set(name, String(value));
    } else if (value.length === 0) {
      params.set(name, '');
    } else {
      for (const item of value) params.append(name, String(item));
    }
  }
}

/** A comma-separated value as a list, without its empty items. */
function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * The declared inputs found in a link. A list is `agents=a&agents=b` or `agents=a,b`, since a router
 * may rewrite the first form as the second. `?agents=` is an empty list.
 */
export function fromQueryParams(manifest: TemplateManifest, params: URLSearchParams): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  for (const [name, schema] of Object.entries(manifest.inputs?.properties ?? {})) {
    if (!params.has(name)) continue;
    inputs[name] = schema.type === TemplateInputType.Array ? params.getAll(name).flatMap(splitList) : params.get(name);
  }
  return inputs;
}

/** A link separates list items with commas, so an item cannot hold one. */
function isListItem(item: unknown): boolean {
  return item !== undefined && !(typeof item === 'string' && item.includes(','));
}

/** A list, or a list written in a string as JSON or as comma-separated values. Null for anything else. */
function convertList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text.startsWith('[')) return splitList(text);
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The value as the type its schema declares, or undefined when it does not fit. */
function convertValue(schema: TemplateInputSchema, value: unknown): unknown {
  const isAllowed = (candidate: unknown): boolean => !schema.enum || schema.enum.includes(candidate);
  switch (schema.type) {
    case TemplateInputType.String:
      return typeof value === 'string' && isAllowed(value) ? value : undefined;
    case TemplateInputType.Number:
    case TemplateInputType.Integer: {
      let parsed = NaN;
      if (typeof value === 'number') parsed = value;
      else if (typeof value === 'string' && DECIMAL_REGEX.test(value.trim())) parsed = Number(value);
      if (!Number.isFinite(parsed) || (schema.type === TemplateInputType.Integer && !Number.isInteger(parsed))) return undefined;
      return isAllowed(parsed) ? parsed : undefined;
    }
    case TemplateInputType.Boolean:
      if (typeof value === 'boolean') return value;
      if (value === 'true') return true;
      if (value === 'false') return false;
      return undefined;
    case TemplateInputType.Array: {
      const list = convertList(value);
      const itemType = schema.items?.type ?? TemplateInputType.String;
      if (!list || itemType === TemplateInputType.Array) return undefined;
      const items = list.map((item) => convertValue({ type: itemType, enum: schema.items?.enum }, item));
      return items.every(isListItem) ? items : undefined;
    }
    default:
      return undefined;
  }
}

/** The input's default, or undefined when it declares none. Throws when the manifest declares the input wrongly. */
function getDefault(name: string, schema: TemplateInputSchema): unknown {
  if (!INPUT_NAME_REGEX.test(name) || RESERVED_QUERY_PARAMS.has(name)) {
    throw new Error(`Template input "${name}" has a name that cannot be used.`);
  }
  if (!INPUT_TYPES.has(schema.type)) {
    throw new Error(`Template input "${name}" has the type "${schema.type}", which is not supported.`);
  }
  if (schema.default === undefined) return undefined;
  const defaultValue = convertValue(schema, schema.default);
  if (defaultValue === undefined) {
    throw new Error(`Template input "${name}" has a default that does not fit its declaration.`);
  }
  return defaultValue;
}

/**
 * Checks values against the manifest. An input with no value takes its default.
 * A value that does not fit its schema is dropped. Undeclared names are ignored.
 */
export function validateInputs(manifest: TemplateManifest, inputs: Record<string, unknown>): ValidatedInputs {
  const required = new Set(manifest.inputs?.required ?? []);
  const values: Record<string, unknown> = {};
  const missing: string[] = [];
  const rejected: string[] = [];

  for (const [name, schema] of Object.entries(manifest.inputs?.properties ?? {})) {
    const defaultValue = getDefault(name, schema);
    const input = inputs[name];
    if (input !== undefined && input !== null && input !== '') {
      const value = convertValue(schema, input);
      if (value !== undefined) {
        values[name] = value;
        continue;
      }
      rejected.push(name);
    }
    if (defaultValue !== undefined) values[name] = defaultValue;
    else if (required.has(name)) missing.push(name);
  }
  return { values, missing, rejected };
}
