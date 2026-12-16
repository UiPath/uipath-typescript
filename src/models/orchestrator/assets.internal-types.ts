/**
 * Internal types for the Assets service — raw API wire formats before
 * transformation. Not exported through the public barrel.
 */

/** The part of an asset response that holds a secret value. */
export interface RawSecretAssetResponse {
  SecretValue?: string | null;
}
