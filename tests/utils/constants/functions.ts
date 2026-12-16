/**
 * Test constants for Functions service tests
 */
export const FUNCTION_TEST_CONSTANTS = {
  ID: 'e758581f-2f78-4d86-a8e9-f4bc3aad52ec',
  NAME: 'hello',
  /** A second function in the same package — used for name-listing assertions. */
  OTHER_NAME: 'echo-headers',
  SLUG: 'hello',
  METHOD: 'Post',
  DESCRIPTION: 'Returns a greeting message.',
  ENTRY_POINT_PATH: 'content/functions/hello.ts',
  INPUT_ARGUMENTS: '{"name":"World"}',
  PROCESS_KEY: 'd1519612-2961-488e-af7a-7379cc1c3544',
  PROCESS_NAME: 'my-functions',
  PROCESS_SLUG: 'my-functions',
  /** Trigger name Orchestrator stores for functions deployed since July 2026: `<process name>_<name>`. */
  PREFIXED_NAME: 'my-functions_hello',
  /** The path the trigger is routed by: `<process slug>/<slug>`. */
  ROUTE: 'my-functions/hello',
  /** The trigger's ExternalReference as Orchestrator writes it: `<Method> <route> <FOLDER_KEY>`. */
  EXTERNAL_REFERENCE: 'Post my-functions/hello 4DBF78CB-576C-4847-9959-788AB5E6DD9D',
  /** ExternalReference on a tenant where processes have no slug: the route is the function slug alone. */
  EXTERNAL_REFERENCE_NO_PROCESS_SLUG: 'Post hello 4DBF78CB-576C-4847-9959-788AB5E6DD9D',
  /** A malformed ExternalReference whose route contains a space. */
  EXTERNAL_REFERENCE_SPACED_ROUTE: 'Post my-functions/hello world 4DBF78CB-576C-4847-9959-788AB5E6DD9D',
  /** ExternalReference of a function whose path has a parameter segment. */
  EXTERNAL_REFERENCE_PARAM: 'Get my-functions/invoices/:id 4DBF78CB-576C-4847-9959-788AB5E6DD9D',
  /** A second process in the folder that also declares a `hello` function. */
  OTHER_PROCESS_NAME: 'clean-fn',
  OTHER_PREFIXED_NAME: 'clean-fn_hello',
  /** A different function whose stored name still ends in `_hello`. */
  LOOKALIKE_NAME: 'my-functions_budget_hello',
  /** A name with a quote, and its escaped form inside an OData string literal. */
  QUOTED_NAME: "o'brien",
  QUOTED_NAME_ESCAPED: "o''brien",
  /** Route patterns the SDK cannot fill in: a parameter segment and a wildcard. */
  PARAM_SLUG: 'invoices/:id',
  WILDCARD_SLUG: 'files/*',
  FOLDER_KEY: '4dbf78cb-576c-4847-9959-788ab5e6dd9d',
  INVOKE_INPUT: { name: 'Alice' },
  INVOKE_OUTPUT: { message: 'Hello, Alice!' },
  /** Input for a Get invocation: scalars, a nested value, and members that must not reach the query string. */
  QUERY_INPUT_WITH_EMPTY_VALUES: { name: 'Alice', count: 3, active: true, tags: ['a', 'b'], skipped: undefined, cleared: null },
  /** The query string params that input becomes: nested values are JSON, empty members are dropped. */
  QUERY_PARAMS: { name: 'Alice', count: 3, active: true, tags: '["a","b"]' },
  JOB_KEY: '7f3f4bd6-6f2e-4c5a-9d38-6f3f0a1b2c3d',
} as const;
