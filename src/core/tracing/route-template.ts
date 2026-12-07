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
    .map((segment) => (ID_SEGMENT.test(segment) || !ROUTE_WORD.test(segment) ? '{id}' : segment))
    .join('/');
}
