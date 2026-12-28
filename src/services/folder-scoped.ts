import { BaseService } from './base';
import { CollectionResponse, FolderScopedOptions } from '../models/common/types';
import { createHeaders } from '../utils/http/headers';
import { FOLDER_ID, FOLDER_KEY } from '../utils/constants/headers';
import { ODATA_PREFIX } from '../utils/constants/common';
import { addPrefixToKeys, transformOptions, FieldMapping } from '../utils/transform';
import { NotFoundError, ValidationError } from '../core/errors';
import { validateName } from '../utils/validation/name-validator';
import { GUID_REGEX } from '../utils/validation/guid';
import { resolveFolderHeaders } from '../utils/folder/folder-headers';
import { resolveOverride } from '../utils/overrides/resolve-override';
import type { OverrideScope } from '@/utils/overrides/handles';
import type { EffectiveFolder } from '../utils/validation/resolve-ref';

/** Matches single-quote characters in OData string literals, escaped to `''` by `escapeODataString`. */
const SINGLE_QUOTE_RE = /'/g;

/** Escapes a value for use inside a single-quoted OData string literal. */
export function escapeODataString(value: string): string {
  return value.replace(SINGLE_QUOTE_RE, "''");
}

/**
 * The resolved inputs of a name lookup, before a filter is built from them.
 * Returned by {@link FolderScopedService.resolveNameLookup} for services whose
 * name match is not a plain `Name eq '…'`.
 */
export interface NameLookupContext {
  /** The name to match, after validation and any admin-configured override. */
  name: string;
  /** Folder headers for the lookup request. */
  headers: Record<string, string>;
  /** The caller's query options, `$`-prefixed and rewritten to API field names. */
  params: Record<string, unknown>;
  /** The folder the lookup runs against, for forwarding to a follow-up call. */
  effectiveFolder: EffectiveFolder;
  /** Folder description for not-found messages, e.g. ` in folder 'Shared'`. Empty when unknown. */
  folderHint: string;
}

/**
 * Base service for services that need folder-specific functionality.
 *
 * Extends BaseService with additional methods for working with folder-scoped resources
 * in UiPath Orchestrator. Services that work with folders (Assets, Queues) extend this class.
 *
 * @remarks
 * This class provides helper methods for making folder-scoped API calls, handling folder IDs
 * in request headers, and managing cross-folder queries.
 */
export class FolderScopedService extends BaseService {
  /**
   * Gets resources in a folder with optional query parameters
   *
   * @param endpoint - API endpoint to call
   * @param folderId - required folder ID
   * @param options - Query options
   * @param transformFn - Optional function to transform the response data
   * @returns Promise resolving to an array of resources
   */
  protected async _getByFolder<T, R = T>(
    endpoint: string,
    folderId: number,
    options: Record<string, any> = {},
    transformFn?: (item: T) => R
  ): Promise<R[]> {
    const headers = createHeaders({ [FOLDER_ID]: folderId });

    const keysToPrefix = Object.keys(options);
    const apiOptions = addPrefixToKeys(options, ODATA_PREFIX, keysToPrefix);

    const response = await this.get<CollectionResponse<T>>(
      endpoint,
      {
        params: apiOptions,
        headers
      }
    );

    if (transformFn) {
      return response.data?.value.map(transformFn);
    }

    return response.data?.value as unknown as R[];
  }

  /**
   * Look up a single resource by name on a folder-scoped OData collection.
   *
   * Shared by `getByName` implementations across services (Assets, Processes, etc).
   * Handles:
   * - Name validation via `validateName`
   * - Folder header resolution via `resolveFolderHeaders` (folderId → ID/key
   *   header by type, folderPath → encoded path header, falls back to the
   *   init-time `config.folderKey` — a coded function's invocation folder or
   *   the `uipath:folder-key` meta tag)
   * - OData `$filter=Name eq '…'` with single-quote escaping + `$top=1`
   * - Empty-result → `NotFoundError` with folder context in the message
   *
   * The transform step is caller-provided because each resource has its own
   * PascalCase → camelCase field mapping.
   *
   * Returns `{ result, effectiveFolder }` — `effectiveFolder` carries the folder the lookup
   * actually ran against so ref-based mutations can forward it to their follow-up call without
   * duplicating the override resolution. `folderPath` reflects an override redirect if one
   * applied; `folderId`/`folderKey` are echoed back unchanged.
   *
   * @param resourceType - Resource label used in validation + error messages (e.g. 'Asset', 'Process')
   * @param endpoint - Folder-scoped OData collection endpoint
   * @param name - Resource name to search for
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`) + OData query options (`expand`, `select`)
   * @param transform - Maps a raw OData item to the typed response (e.g. PascalCase → camelCase via field map)
   * @param responseFieldMap - Optional response field map (API → SDK), reversed internally by
   *   `transformOptions` to rewrite SDK field names back to API names in user-supplied
   *   `expand` / `select` (symmetric counterpart to `transform`)
   * @param callerLabel - Optional `ServiceName.methodName` label surfaced in `ValidationError`
   *   messages when the folder context is missing. Defaults to `${resourceType}.getByName`;
   *   ref-based mutations pass their own method label so the error blames the actual caller.
   * @param overrideScope - For a resource handle, the folder it was declared in, which keys its
   *   override whatever folder the call is scoped to. Omitted for a plain name.
   * @throws ValidationError when inputs are malformed; NotFoundError when no match
   */
  protected async getByNameLookup<TRaw extends object, T>(
    resourceType: string,
    endpoint: string,
    name: string,
    options: FolderScopedOptions,
    transform: (raw: TRaw) => T,
    responseFieldMap?: FieldMapping,
    callerLabel?: string,
    overrideScope?: OverrideScope,
  ): Promise<{ result: T; effectiveFolder: EffectiveFolder }> {
    const lookup = this.resolveNameLookup(resourceType, name, options, responseFieldMap, callerLabel, overrideScope);

    const response = await this.get<CollectionResponse<TRaw>>(endpoint, {
      headers: lookup.headers,
      params: {
        ...lookup.params,
        '$filter': `Name eq '${escapeODataString(lookup.name)}'`,
        '$top': '1',
      },
    });

    const items = response.data?.value;
    if (!items?.length) {
      throw new NotFoundError({
        message: `${resourceType} '${lookup.name}' not found${lookup.folderHint}.`,
      });
    }

    return {
      result: transform(items[0]),
      effectiveFolder: lookup.effectiveFolder,
    };
  }

  /**
   * Resolves everything a name lookup needs except the filter itself: validates
   * the name, applies any admin-configured override, and builds the folder
   * headers and query options. {@link getByNameLookup} uses it for an exact
   * `Name` match; services whose resources are stored under a derived name
   * build their own filter from the result.
   *
   * @param resourceType - Resource label used in validation + error messages (e.g. 'Asset', 'Function')
   * @param name - Resource name to search for
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`) + OData query options (`expand`, `select`)
   * @param responseFieldMap - Optional response field map (API → SDK), used to rewrite SDK field
   *   names back to API names in `expand` / `select`
   * @param callerLabel - Optional `ServiceName.methodName` label for missing-folder
   *   `ValidationError` messages. Defaults to `${resourceType}.getByName`.
   * @param overrideScope - For a resource handle, the folder it was declared in, which keys its
   *   override whatever folder the call is scoped to. Omitted for a plain name, whose override is
   *   keyed by `options.folderPath`.
   * @throws ValidationError when the name is empty or no folder context is available
   */
  protected resolveNameLookup(
    resourceType: string,
    name: string,
    options: FolderScopedOptions,
    responseFieldMap?: FieldMapping,
    callerLabel?: string,
    overrideScope?: OverrideScope,
  ): NameLookupContext {
    const validatedName = validateName(resourceType, name);
    const { folderId, folderKey, folderPath, ...queryOptions } = options;

    // Admin-configured override redirects the design-time identity before header resolution. A
    // handle's folder is the one it was declared in; a plain name's is the one the call names.
    const override = overrideScope
      ? resolveOverride(resourceType, validatedName, overrideScope.folderPath)
      : resolveOverride(resourceType, validatedName, folderPath, { folderId, folderKey, folderPath });
    const resolvedName = override?.name ?? validatedName;
    // Override's folderPath supersedes; folderId/folderKey ride along — server picks path first.
    const resolvedFolderPath = override?.folderPath ?? folderPath;

    const headers = resolveFolderHeaders({
      folderId,
      folderKey,
      folderPath: resolvedFolderPath,
      resourceType: callerLabel ?? `${resourceType}.getByName`,
      fallbackFolderKey: this.config.folderKey,
    });

    const apiFieldOptions = responseFieldMap
      ? transformOptions(queryOptions, responseFieldMap)
      : queryOptions;

    return {
      name: resolvedName,
      headers,
      params: addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions)),
      effectiveFolder: { folderId, folderKey, folderPath: resolvedFolderPath },
      // The sent key header, not `folderKey`: it carries the init-time fallback when the call named no folder.
      folderHint: describeFolderForError(folderId, headers[FOLDER_KEY], resolvedFolderPath),
    };
  }

  /**
   * Look up a single resource by GUID key on a folder-scoped OData collection. Parallel to
   * {@link getByNameLookup} — same folder-scoping / transform / effectiveFolder contract.
   *
   * Overrides don't apply to keys (they're stable IDs, not user-facing names), so `effectiveFolder`
   * just echoes the caller's folder options back for symmetry with the name variant.
   *
   * @param resourceType - Resource label used in error messages (e.g. 'Asset', 'Bucket')
   * @param endpoint - Folder-scoped OData collection endpoint
   * @param key - GUID key to search for
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`) + OData query options (`expand`, `select`)
   * @param transform - Maps a raw OData item to the typed response (e.g. PascalCase → camelCase via field map)
   * @param responseFieldMap - Optional response field map (API → SDK); used by `transformOptions` to
   *   rewrite SDK field names back to API names in `expand` / `select`
   * @param callerLabel - Optional `ServiceName.methodName` label surfaced in `ValidationError`
   *   messages. Defaults to `${resourceType}.getByKey`.
   * @throws ValidationError when `key` is missing or not a GUID; NotFoundError when no match
   */
  protected async getByKeyLookup<TRaw extends object, T>(
    resourceType: string,
    endpoint: string,
    key: string,
    options: FolderScopedOptions,
    transform: (raw: TRaw) => T,
    responseFieldMap?: FieldMapping,
    callerLabel?: string,
  ): Promise<{ result: T; effectiveFolder: EffectiveFolder }> {
    const label = callerLabel ?? `${resourceType}.getByKey`;
    const trimmedKey = key?.trim();
    if (!trimmedKey || !GUID_REGEX.test(trimmedKey)) {
      throw new ValidationError({ message: `${label}: key must be a GUID.` });
    }

    const { folderId, folderKey, folderPath, ...queryOptions } = options;
    const headers = resolveFolderHeaders({
      folderId,
      folderKey,
      folderPath,
      resourceType: label,
      fallbackFolderKey: this.config.folderKey,
    });

    const apiFieldOptions = responseFieldMap
      ? transformOptions(queryOptions, responseFieldMap)
      : queryOptions;

    const apiOptions = {
      ...addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions)),
      '$filter': `Key eq ${trimmedKey}`,
      '$top': '1',
    };

    const response = await this.get<CollectionResponse<TRaw>>(endpoint, {
      headers,
      params: apiOptions,
    });

    const items = response.data?.value;
    if (!items?.length) {
      throw new NotFoundError({ message: `${resourceType} with key '${trimmedKey}' not found.` });
    }

    return {
      result: transform(items[0]),
      effectiveFolder: { folderId, folderKey, folderPath },
    };
  }
}

/** Renders the supplied folder for a NotFoundError message. */
function describeFolderForError(
  folderId: number | undefined,
  folderKey: string | undefined,
  folderPath: string | undefined,
): string {
  const path = folderPath?.trim();
  if (path) return ` in folder '${path}'`;
  const key = folderKey?.trim();
  if (key) return ` in folder (key: ${key})`;
  if (typeof folderId === 'number') return ` in folder (id: ${folderId})`;
  return '';
}
