import type { RetryOptions } from './http.types';
import type { RequestSpec } from './request-spec';

export interface ApiRequestSpec extends RequestSpec {
  /** Reject an unexpected successful status before decoding its body. */
  expectedStatus?: number;
  /** Keep response reads inside the per-attempt timeout and retry budget. */
  bufferResponseBody?: boolean;
}

/**
 * Retry options once defaults are applied: every live field has a value, and the deprecated
 * inputs have already been folded into their replacements.
 *
 * Internal to the retry engine. Not re-exported from `index.ts` — consumers configure retrying
 * with {@link RetryOptions}, where every field is optional.
 */
export type ResolvedRetryOptions = Required<
  Omit<RetryOptions, 'retryDelay' | 'useExponentialBackoff'>
>;
