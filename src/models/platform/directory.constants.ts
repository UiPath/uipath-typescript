/**
 * Platform directory field and value mappings.
 */

import { PlatformDirectoryEntityType } from './directory.types';

/**
 * Semantic renames applied to directory search results — `identifier`/`identityName`
 * become the SDK-wide `id`/`name`.
 */
export const PlatformDirectoryEntryMap = {
  identifier: 'id',
  identityName: 'name',
} as const;

/**
 * Semantic renames applied to membership-check results.
 */
export const PlatformDirectoryGroupMap = {
  identifier: 'id',
} as const;

/**
 * Maps the numeric `type` codes the API returns to {@link PlatformDirectoryEntityType}.
 * The Swagger spec declares string values, but the live API sends codes.
 */
export const PlatformDirectoryEntityTypeMap: { [key: number]: PlatformDirectoryEntityType } = {
  0: PlatformDirectoryEntityType.User,
  1: PlatformDirectoryEntityType.Group,
  2: PlatformDirectoryEntityType.Application,
};

/**
 * Ends of the `objectType` names (`LocalUser`, `DirectoryGroup`, ...), which bulk resolve sends
 * in place of a `type` code.
 */
export const PLATFORM_DIRECTORY_OBJECT_TYPE_SUFFIXES: readonly (readonly [string, PlatformDirectoryEntityType])[] = [
  ['User', PlatformDirectoryEntityType.User],
  ['Group', PlatformDirectoryEntityType.Group],
  ['Application', PlatformDirectoryEntityType.Application],
];

/** The most IDs the bulk-resolve endpoint accepts in one request. */
export const DIRECTORY_RESOLVE_BATCH_SIZE = 50;
