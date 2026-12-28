import { ValidationError } from '../../core/errors';
import { hasFolderOption } from '../folder/folder-headers';
import { pageOverrides } from './page-overrides';
import type { ConnectionOverride, ResourceOverride, ResourceOverrides } from './overrides.types';

const RESOURCE_OVERWRITES_KEY = Symbol.for('uipath.resourceOverwrites.v1');

/**
 * Reads the override table from the ambient channel — a host-installed accessor on
 * `globalThis[RESOURCE_OVERWRITES_KEY]` when one is present, otherwise the page's
 * `<script id="uipath-overrides">`. Asked per lookup, so a host that answers each caller from its
 * own state (per-request table, per-tenant table) shows through. Errors degrade to no overrides.
 */
function readOverrides(): ResourceOverrides | undefined {
  const slot = (globalThis as Record<symbol, unknown>)[RESOURCE_OVERWRITES_KEY];
  const source =
    typeof slot === 'function' ? (slot as () => ResourceOverrides | undefined) : pageOverrides;
  try {
    return source();
  } catch (error) {
    console.warn('[UiPath SDK] Override source threw — proceeding without overrides:', error);
    return undefined;
  }
}

/** The folder a lookup names, as its caller gave it. */
export interface LookupFolder {
  folderId?: unknown;
  folderKey?: string;
  folderPath?: string;
}

/** The folder Solutions tooling places a Solution's own resources in before deploy. */
const SOLUTION_FOLDER = 'solution_folder';

/**
 * The override for a name-addressed lookup, or undefined when none applies.
 *
 * `lookupFolder` is the folder the caller named in any form, by id, key or path; it defaults to
 * `folderPath`. A lookup that names no folder, or the Solution's own (`solution_folder`), asks for
 * a resource of the app's Solution, so an `unavailable` entry stops it here, before any request,
 * with a {@link ValidationError}. A lookup that names another folder asks for a tenant resource
 * and passes the entry by.
 */
export function resolveOverride(
  resourceType: string,
  name: string,
  folderPath?: string,
  lookupFolder?: LookupFolder,
): ResourceOverride | undefined {
  const table = readOverrides();
  if (!table) return undefined;

  // Publisher writes lowercase prefixes (Orchestrator's `ResourceTypeRaw`); SDK labels are
  // PascalCase — normalize once here so callers pass the SDK's label verbatim.
  const bindingType = resourceType.toLowerCase();

  // Scoped `type.name.folderPath` first, unscoped `type.name` as fallback — solution-inline
  // bindings the admin scoped without a folder still match when the caller names one.
  const scopedKey = folderPath ? `${bindingType}.${name}.${folderPath}` : undefined;
  const unscopedKey = `${bindingType}.${name}`;
  const entry = (scopedKey && table[scopedKey]) ?? table[unscopedKey];
  if (!entry) return undefined;

  if (entry.unavailable && !namesOtherFolder(lookupFolder ?? { folderPath })) {
    throw new ValidationError({ message: unavailableMessage(resourceType, name, entry.unavailable) });
  }

  return {
    name: entry.name,
    folderPath: entry.folderPath,
  };
}

function namesOtherFolder({ folderId, folderKey, folderPath }: LookupFolder): boolean {
  return hasFolderOption({ folderId, folderKey, folderPath: folderPath?.trim() === SOLUTION_FOLDER ? undefined : folderPath });
}

function unavailableMessage(resourceType: string, name: string, reason: string): string {
  // Handles pass their lowercase kind (`process`), services their label (`Process`).
  const label = `${resourceType.charAt(0).toUpperCase()}${resourceType.slice(1)} "${name}"`;
  return reason === 'preview'
    ? `${label} is part of this solution and is not available in preview. Debug or deploy the solution to use it.`
    : `${label} is not available where this app runs.`;
}

const CONNECTION_PREFIX = 'connection.';

/**
 * The override published for a connection binding, keyed `connection.<id>` by the id it
 * was designed against. The target id is `ConnectionId`, as Orchestrator spells it, or
 * `connectionId`. A GUID's case carries no meaning, so a key differing only in case still
 * matches when no exact key does.
 */
export function resolveConnectionOverride(connectionId: string): ConnectionOverride | undefined {
  const table = readOverrides();
  if (!table) return undefined;

  const key = `${CONNECTION_PREFIX}${connectionId}`;
  const lowerKey = key.toLowerCase();
  const entry = table[key] ?? Object.entries(table).find(([candidate]) => candidate.toLowerCase() === lowerKey)?.[1];
  if (!entry) return undefined;

  return {
    connectionId: entry.ConnectionId || entry.connectionId || undefined,
    folderKey: entry.folderKey || undefined,
  };
}
