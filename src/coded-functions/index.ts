/**
 * UiPath coded functions
 *
 * Services and connector calls that act for the function invocation calling them, so a coded function
 * can use them without passing a client.
 *
 * @example
 * ```typescript
 * import { Assets } from '@uipath/uipath-typescript/assets';
 * import { invocationScoped } from '@uipath/uipath-typescript/coded-functions';
 *
 * const assets = invocationScoped(Assets);
 * ```
 *
 * @module
 */

export { invocationScoped } from './invocation-scoped';
export type { InvocationScopable } from './invocation-scoped';
export { execute, executeActivity, executeHttp } from './connector-calls';
