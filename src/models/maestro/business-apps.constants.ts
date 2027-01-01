/**
 * Business App field mappings.
 */

/**
 * Semantic renames applied to business app rows.
 *
 * The API suffixes its timestamps with `Utc`; the SDK names every timestamp `*Time`.
 */
export const BusinessAppMap = {
  createdTimeUtc: 'createdTime',
  modifiedTimeUtc: 'lastModifiedTime',
} as const;
