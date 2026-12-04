import { BaseOptions, FolderScopedOptions, FolderScopingOnly, RequestOptions, ResourceRef } from '../common/types';
import { PaginationOptions } from '../../utils/pagination';

/**
 * Enum for Asset Value Scope
 */
export enum AssetValueScope {
  Global = 'Global',
  PerRobot = 'PerRobot'
}

/**
 * Enum for Asset Value Type
 */
export enum AssetValueType {
  Text = 'Text',
  Bool = 'Bool',
  Integer = 'Integer',
  Credential = 'Credential',
  Secret = 'Secret'
}

/**
 * Interface for key-value pair used in assets
 */
export interface CustomKeyValuePair {
  key?: string;
  value?: string;
}

/**
 * Interface for asset response
 */
export interface AssetGetResponse {
  key: string;
  name: string;
  id: number;
  canBeDeleted: boolean;
  valueScope: AssetValueScope;
  valueType: AssetValueType;
  value: string | null;
  credentialStoreId: number | null;
  keyValueList: CustomKeyValuePair[];
  hasDefaultValue: boolean;
  description: string | null;
  foldersCount: number;
  lastModifiedTime: string | null;
  lastModifierUserId: number | null;
  createdTime: string;
  creatorUserId: number;
}

/**
 * Options for getting assets across folders
 */
export type AssetGetAllOptions = RequestOptions & PaginationOptions & {
  /**
   * Optional folder ID to filter assets by folder
   */
  folderId?: number;
}

/**
 * Options for getting a single asset by ID
 */
export interface AssetGetByIdOptions extends BaseOptions {}

/**
 * Options for getting a single asset by name
 */
export interface AssetGetByNameOptions extends FolderScopedOptions {}

/**
 * Options for getting a single asset by key (GUID)
 */
export interface AssetGetByKeyOptions extends FolderScopedOptions {}

/**
 * New value for {@link AssetServiceModel.updateValue} (and the deprecated
 * {@link AssetServiceModel.updateValueById}).
 *
 * The runtime type must match the asset's `valueType`:
 * - `Text` → `string`
 * - `Integer` → `number`
 * - `Bool` → `boolean`
 */
export type AssetNewValue = string | number | boolean;

/**
 * Options for updating an asset value by ID
 * @deprecated Use {@link AssetUpdateValueOptions} with the ref-based `updateValue` method instead.
 */
export interface AssetUpdateValueByIdOptions extends FolderScopedOptions {}

/**
 * Options for {@link AssetServiceModel.updateValue}. Folder scoping applies to both
 * the ref's name/key lookup and the update — the same folder options drive both calls.
 *
 * Only folder-scoping fields are accepted; `expand` / `select` are intentionally absent because
 * the internal lookup needs the full asset shape (name, valueType, valueScope, description) to
 * round-trip the update body without a redundant follow-up GET.
 */
export interface AssetUpdateValueOptions extends FolderScopingOnly {}

/**
 * Options for {@link AssetServiceModel.getSecretValue}. Only folder-scoping fields are accepted,
 * because the call returns the value alone.
 */
export interface AssetGetSecretValueOptions extends FolderScopingOnly {}

/**
 * Selects an asset by exactly one identifier — `{ id }`, `{ name }`, or `{ key }` (GUID).
 * See {@link ResourceRef}.
 */
export type AssetRef = ResourceRef<number>;
