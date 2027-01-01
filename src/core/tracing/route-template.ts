import { TRACE_LIMITS } from './constants';

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** OData keys: `Jobs(123)`, `Buckets('name')`, `Releases(Key=...)`. */
const ODATA_KEY = /\(([^()]*)\)/g;
/** A path segment that is a number, or long enough and mixed enough to be an id and not a word. */
const ID_SEGMENT = /^(\d+|(?=[\w.~-]*\d)[\w.~-]{16,})$/;
/**
 * The characters a route word is made of. A segment with anything else (`@`, `%`, a space, a
 * comma) is a value and not part of the endpoint, and may be an email address or a name.
 */
const ROUTE_WORD = /^[\w.$(){}-]*$/;
/** Route words always followed by a business key, which may read like a route word itself. */
const KEY_ROUTES = new Set(['updateByKey']);

/**
 * Turns a request path into a route with every id replaced by `{id}`, so the record names the
 * endpoint and never the resource. The query string is dropped.
 *
 * Limit: a short value made only of letters, such as a name used as a path segment, cannot be told
 * from a route word and is kept.
 */
export function templateRoute(path: string): string {
  const withoutQuery = path.split(/[?#]/, 1)[0];
  return withoutQuery
    .replace(GUID, '{id}')
    .replace(ODATA_KEY, '({id})')
    .split('/')
    .map((segment, index, segments) =>
      KEY_ROUTES.has(segments[index - 1]) || ID_SEGMENT.test(segment) || !ROUTE_WORD.test(segment) ? '{id}' : segment
    )
    .join('/');
}

/** Where the page is, as `location` gives it. */
export interface PageLocation {
  pathname: string;
  search?: string;
  hash?: string;
}

/** A value an app chose, such as a tab or a view name. Anything else may be what a user typed. */
const QUERY_VALUE_WORD = /^[\w.-]+$/;

/**
 * Names the page a record was made on: the path as a route, the route inside the hash for an app
 * that keeps its routes there (`#/orders/7`), and the query parameters the app listed. A parameter
 * that is not listed is never kept, and a listed one whose value is an id or is not a plain word
 * is kept as `{id}`.
 */
export function templatePage(page: PageLocation, keptQueryParams: readonly string[] = []): string {
  const hashRoute = page.hash?.startsWith('#/') ? `#${templateRoute(page.hash.slice(1))}` : '';
  return `${templateRoute(page.pathname)}${hashRoute}${keptQuery(page.search, keptQueryParams)}`;
}

/**
 * What tells one page of the app from another: the path and the route inside the hash, as they
 * are. Only for comparing; never recorded.
 */
export function pageKey(page: PageLocation): string {
  return `${page.pathname}${page.hash?.startsWith('#/') ? page.hash.split('?', 1)[0] : ''}`;
}

function keptQuery(search: string | undefined, names: readonly string[]): string {
  if (!search || names.length === 0) return '';
  const kept: string[] = [];
  for (const [name, value] of new URLSearchParams(search)) {
    if (kept.length === TRACE_LIMITS.MAX_KEPT_QUERY_PARAMS) break;
    if (names.includes(name)) kept.push(`${name}=${maskValue(value)}`);
  }
  return kept.length > 0 ? `?${kept.join('&')}` : '';
}

/** A listed parameter's value as it is recorded: kept when it is a short plain word, `{id}` otherwise. */
function maskValue(value: string): string {
  if (value === '') return '';
  const plainWord = QUERY_VALUE_WORD.test(value) && !ID_SEGMENT.test(value) && value.length <= TRACE_LIMITS.MAX_QUERY_VALUE_LENGTH;
  return plainWord ? value : '{id}';
}
