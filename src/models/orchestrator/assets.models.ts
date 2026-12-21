import { AssetGetAllOptions, AssetGetResponse, AssetGetByIdOptions, AssetGetByKeyOptions, AssetGetByNameOptions, AssetGetSecretValueOptions, AssetNewValue, AssetRef, AssetUpdateValueByIdOptions, AssetUpdateValueOptions } from './assets.types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../utils/pagination';
import type { AssetResource, AssetValueOf } from '@/resources';

/**
 * Service for managing UiPath Assets.
 *
 * Assets are key-value pairs that can be used to store configuration data, credentials, and other settings used by automation processes. [UiPath Assets Guide](https://docs.uipath.com/orchestrator/automation-cloud/latest/user-guide/about-assets)
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { Assets } from '@uipath/uipath-typescript/assets';
 *
 * const assets = new Assets(sdk);
 * const allAssets = await assets.getAll();
 * ```
 */
export interface AssetServiceModel {
  /**
   * Gets all assets across folders with optional filtering
   * 
   * @param options Query options including optional folderId and pagination options
   * @returns Promise resolving to either an array of assets NonPaginatedResponse<AssetGetResponse> or a PaginatedResponse<AssetGetResponse> when pagination options are used.
   * {@link AssetGetResponse}
   * @example
   * ```typescript
   * // Standard array return
   * // With folder
   * const folderAssets = await assets.getAll({ folderId: <folderId> });
   * 
   * // First page with pagination
   * const page1 = await assets.getAll({ pageSize: 10 });
   * 
   * // Navigate using cursor
   * if (page1.hasNextPage) {
   *   const page2 = await assets.getAll({ cursor: page1.nextCursor });
   * }
   * 
   * // Jump to specific page
   * const page5 = await assets.getAll({
   *   jumpToPage: 5,
   *   pageSize: 10
   * });
   * ```
   */
  getAll<T extends AssetGetAllOptions = AssetGetAllOptions>(options?: T): Promise<
    T extends HasPaginationOptions<T>
    ? PaginatedResponse<AssetGetResponse>
    : NonPaginatedResponse<AssetGetResponse>
  >;

  /**
   * Gets a single asset by ID
   * 
   * @param id - Asset ID
   * @param folderId - Required folder ID
   * @param options - Optional query parameters (expand, select)
   * @returns Promise resolving to a single asset
   * {@link AssetGetResponse}
   * @example
   * ```typescript
   * // Get asset by ID
   * const asset = await assets.getById(<assetId>, <folderId>);
   * ```
   */
  getById(id: number, folderId: number, options?: AssetGetByIdOptions): Promise<AssetGetResponse>;

  /**
   * Retrieves a single asset by name.
   *
   * @param name - Asset name to search for
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`) and optional query parameters (`expand`, `select`)
   * @returns Promise resolving to a single asset
   * {@link AssetGetResponse}
   * @example
   * ```typescript
   * // By folder ID
   * await assets.getByName('ApiKey', { folderId: 123 });
   *
   * // By folder key (GUID)
   * await assets.getByName('ApiKey', { folderKey: '5f6dadf1-3677-49dc-8aca-c2999dd4b3ba' });
   *
   * // By folder path
   * await assets.getByName('ApiKey', { folderPath: 'Shared/Finance' });
   *
   * // With expand
   * await assets.getByName('ApiKey', { folderPath: 'Shared/Finance', expand: 'keyValueList' });
   * ```
   */
  getByName(name: string, options?: AssetGetByNameOptions): Promise<AssetGetResponse>;

  /**
   * Retrieves a single asset declared in `uipath_resources.ts`.
   *
   * The handle's `folderPath` scopes the lookup. A folder option passed explicitly
   * (`folderId` / `folderKey` / `folderPath`) takes precedence over the handle.
   *
   * @param asset - Handle created with `resource.asset()` from `@uipath/uipath-typescript/resources`
   * @param options - Optional folder override and query parameters (`expand`, `select`)
   * @returns Promise resolving to a single {@link AssetGetResponse}
   * @example
   * ```typescript
   * // uipath_resources.ts
   * import { resource } from '@uipath/uipath-typescript/resources';
   *
   * export class ProjectResources {
   *   static readonly apiKey = resource.asset({ name: 'ApiKey', folderPath: 'Shared/Finance', type: 'text' });
   * }
   *
   * // anywhere in the project
   * await assets.getByName(ProjectResources.apiKey);
   * ```
   */
  getByName(asset: AssetResource, options?: AssetGetByNameOptions): Promise<AssetGetResponse>;

  /**
   * Retrieves a single asset by key (GUID).
   *
   * @param key - Asset key (GUID)
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`) and optional query parameters (`expand`, `select`)
   * @returns Promise resolving to a single {@link AssetGetResponse}
   * @example
   * ```typescript
   * // By folder ID
   * await assets.getByKey('5f6dadf1-3677-49dc-8aca-c2999dd4b3ba', { folderId: 123 });
   *
   * // By folder key (GUID)
   * await assets.getByKey('5f6dadf1-3677-49dc-8aca-c2999dd4b3ba', { folderKey: '<folderKey>' });
   *
   * // By folder path
   * await assets.getByKey('5f6dadf1-3677-49dc-8aca-c2999dd4b3ba', { folderPath: 'Shared/Finance' });
   *
   * // With expand
   * await assets.getByKey('5f6dadf1-3677-49dc-8aca-c2999dd4b3ba', { folderPath: 'Shared/Finance', expand: 'keyValueList' });
   * ```
   */
  getByKey(key: string, options?: AssetGetByKeyOptions): Promise<AssetGetResponse>;

  /**
   * Reads the value of a Secret asset by name.
   *
   * `getByName()` returns a Secret asset without its value. This method returns the value, and it
   * works only inside a running job: a coded function passes its `ctx` to the SDK, which carries
   * the identity of the robot that runs it. On a local run, or in an app, it fails with a
   * `ValidationError` before any request is sent.
   *
   * The robot needs access to the folder that holds the asset. An asset that is not a Secret
   * asset, or that has no value, fails with a `ValidationError`.
   *
   * A job whose token can only read assets is refused on the robot's own route, so the method
   * then reads the value through the API. For that, the asset must have "Expose value to API"
   * turned on. That setting lets anyone who can view assets in the folder read the value through
   * the API, so turn it on only for an asset where that is acceptable. Such a job still gets a
   * value set for its account, but not one that is also bound to a machine, and an asset whose
   * name holds a slash is not found.
   *
   * @internal
   * @param name - Name of the Secret asset
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`). Defaults to the folder the job runs in
   * @returns Promise resolving to the secret value
   * @example
   * ```typescript
   * import { defineFunction } from '@uipath/coded-functions-js-sdk';
   * import { UiPath } from '@uipath/uipath-typescript/core';
   * import { Assets } from '@uipath/uipath-typescript/assets';
   *
   * export default defineFunction({
   *   name: 'call-vendor',
   *   handler: async (_input, ctx) => {
   *     const assets = new Assets(new UiPath(ctx));
   *
   *     // From the folder the job runs in
   *     const apiKey = await assets.getSecretValue('VendorApiKey');
   *
   *     // From another folder
   *     const sharedKey = await assets.getSecretValue('VendorApiKey', { folderPath: 'Shared/Finance' });
   *     return { ready: Boolean(apiKey && sharedKey) };
   *   },
   * });
   * ```
   */
  getSecretValue(name: string, options?: AssetGetSecretValueOptions): Promise<string>;

  /**
   * Reads the value of a Secret asset declared in `uipath_resources.ts`.
   *
   * The handle's `folderPath` scopes the read. A folder option passed explicitly
   * (`folderId` / `folderKey` / `folderPath`) takes precedence over the handle. Like the
   * name form, it works only inside a running job.
   *
   * @internal
   * @param asset - Handle created with `resource.asset()` from `@uipath/uipath-typescript/resources`
   * @param options - Optional folder override
   * @returns Promise resolving to the secret value
   * @example
   * ```typescript
   * // uipath_resources.ts
   * import { resource } from '@uipath/uipath-typescript/resources';
   *
   * export class ProjectResources {
   *   static readonly vendorApiKey = resource.asset({ name: 'VendorApiKey', folderPath: 'Shared/Finance', type: 'secret' });
   * }
   *
   * // inside a coded function handler
   * const apiKey = await assets.getSecretValue(ProjectResources.vendorApiKey);
   * ```
   */
  getSecretValue(asset: AssetResource, options?: AssetGetSecretValueOptions): Promise<string>;

  /**
   * Updates the value of an existing asset, identified by `assetRef` (`{ id }`, `{ name }`, or `{ key }` (GUID)).
   *
   * Fetches the asset internally to determine its type, then updates only the value while
   * preserving the asset's name, scope, and description. Folder scoping in `options` drives
   * both the ref's name/key lookup and the update itself — the same folder options apply to
   * both calls.
   *
   * **Supported value types:** `Text`, `Integer`, and `Bool` only. Other types
   * (`Credential`, `Secret`) throw a `ValidationError`.
   *
   * The `newValue` runtime type must match the asset's `valueType`:
   * - `Text` → `string`
   * - `Integer` → `number` (integer)
   * - `Bool` → `boolean`
   *
   * A handle from `uipath_resources.ts` scopes the name lookup to its folder, applies its runtime
   * overrides, and, when declared with a `type`, restricts `newValue` to that type at compile time.
   *
   * @param assetRef - Asset ref (`{ id }`, `{ name }`, or `{ key }` (GUID)), or a handle from `uipath_resources.ts`
   * @param newValue - New value to apply
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`)
   * @returns Promise resolving when the asset has been updated
   *
   * @example
   * ```typescript
   * // Update by id
   * await assets.updateValue({ id: <assetId> }, 'new-value', { folderId: <folderId> });
   *
   * // Update by name (folder options drive the name lookup)
   * await assets.updateValue({ name: 'ApiKey' }, 42, { folderPath: 'Shared/Finance' });
   *
   * // Update by GUID key
   * await assets.updateValue({ key: '5f6dadf1-3677-49dc-8aca-c2999dd4b3ba' }, true, { folderPath: 'Shared/Finance' });
   * ```
   * @example
   * ```typescript
   * import { ProjectResources } from './uipath_resources';
   *
   * // Declared with type: 'integer', so only a number compiles
   * await assets.updateValue(ProjectResources.invoiceThreshold, 500);
   * ```
   */
  updateValue<R extends AssetRef>(assetRef: R, newValue: AssetValueOf<R>, options?: AssetUpdateValueOptions): Promise<void>;

  /**
   * Updates the value of an existing asset by ID.
   *
   * @deprecated Use {@link AssetServiceModel.updateValue} with `{ id }`, `{ name }`, or `{ key }` instead. This
   * method will be removed in the next major version.
   *
   * @param id - Asset ID
   * @param newValue - New value to apply
   * @param options - Folder scoping (`folderId` / `folderKey` / `folderPath`)
   */
  updateValueById(id: number, newValue: AssetNewValue, options?: AssetUpdateValueByIdOptions): Promise<void>;
}
