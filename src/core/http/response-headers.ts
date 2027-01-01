import type { RequestSpec } from '@/models/common/request-spec';

/**
 * A request whose response headers the caller reads, for APIs that answer part of the result there.
 *
 * @internal
 */
export interface HeaderAwareRequestSpec extends RequestSpec {
  /** Called with the headers of a successful response, before the request resolves */
  onResponseHeaders?: (headers: globalThis.Headers) => void;
}
