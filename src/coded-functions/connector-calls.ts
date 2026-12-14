import { invocationClient } from '@/core/host/invocation-client';
import type { ConnectionResource } from '@/resources';
import type {
  ExecuteActivityOptions,
  ExecuteActivityResult,
  ExecuteHttpOptions,
  ExecuteHttpResult,
  ExecuteMethod,
  ExecuteOptions,
  ExecuteResult,
} from '@/models/integration-service/execution.types';
import { execute as executeWithClient } from '@/services/integration-service/execution/execution';
import { executeActivity as executeActivityWithClient } from '@/services/integration-service/execution/activity';
import { executeHttp as executeHttpWithClient } from '@/services/integration-service/execution/http-request';

/**
 * Execute an arbitrary HTTP operation against a connection, for the function invocation that makes
 * the call. In a UiPath coded function, each call acts for that invocation and must run from a
 * handler; outside a coded functions runtime, it uses the configuration that `new UiPath()` loads.
 *
 * @experimental
 *
 * /// warning
 * Preview: This function is experimental and may change or be removed in future releases.
 * ///
 *
 * Like the forms that take a client, this does not throw on non-2xx responses.
 *
 * @param connection - Connection GUID, or a handle created with `resource.connection()` from
 *   `@uipath/uipath-typescript/resources`
 * @param objectName - Connector object name (e.g. `tickets`, `messages`)
 * @param method - HTTP method (defaults to `GET`)
 * @param options - Body, query params, folder scoping (`folderId` / `folderKey` / `folderPath`),
 *   and robustness knobs (`retry`, `timeoutMs`, `signal`)
 * @returns Promise resolving to an {@link ExecuteResult}
 *
 * @example
 * ```typescript
 * import { execute } from '@uipath/uipath-typescript/coded-functions';
 *
 * const result = await execute('<connectionId>', 'tickets', 'GET');
 * ```
 */
export async function execute(
  connection: string | ConnectionResource,
  objectName: string,
  method?: ExecuteMethod,
  options?: ExecuteOptions,
): Promise<ExecuteResult> {
  const client = await invocationClient();
  return typeof connection === 'string'
    ? executeWithClient(client, connection, objectName, method, options)
    : executeWithClient(client, connection, objectName, method, options);
}

/**
 * Run a connector activity through a connection, for the function invocation that makes the call.
 * In a UiPath coded function, each call acts for that invocation and must run from a handler;
 * outside a coded functions runtime, it uses the configuration that `new UiPath()` loads.
 *
 * @experimental
 *
 * /// warning
 * Preview: This function is experimental and may change or be removed in future releases.
 * ///
 *
 * Like the forms that take a client, this does not throw on non-2xx responses.
 *
 * @param connection - Connection GUID, or a handle created with `resource.connection()` from
 *   `@uipath/uipath-typescript/resources`
 * @param objectName - Connector object name (e.g. `tickets`, `messages`)
 * @param method - HTTP method (defaults to `GET`)
 * @param options - Body, query params, files, paging (`maxRecords`), folder scoping
 *   (`folderId` / `folderKey` / `folderPath`), and robustness knobs (`retry`, `timeoutMs`, `signal`)
 * @returns Promise resolving to an {@link ExecuteActivityResult}
 *
 * @example
 * ```typescript
 * import { executeActivity } from '@uipath/uipath-typescript/coded-functions';
 *
 * const result = await executeActivity('<connectionId>', 'tickets', 'GET', { maxRecords: 50 });
 * ```
 */
export async function executeActivity(
  connection: string | ConnectionResource,
  objectName: string,
  method?: ExecuteMethod,
  options?: ExecuteActivityOptions,
): Promise<ExecuteActivityResult> {
  const client = await invocationClient();
  return typeof connection === 'string'
    ? executeActivityWithClient(client, connection, objectName, method, options)
    : executeActivityWithClient(client, connection, objectName, method, options);
}

/**
 * Send an HTTP request to a vendor API through a connection, for the function invocation that
 * makes the call. In a UiPath coded function, each call acts for that invocation and must run from a
 * handler; outside a coded functions runtime, it uses the configuration that `new UiPath()` loads.
 *
 * @experimental
 *
 * /// warning
 * Preview: This function is experimental and may change or be removed in future releases.
 * ///
 *
 * Like the forms that take a client, this does not throw on non-2xx responses.
 *
 * @param connection - Connection GUID, or a handle created with `resource.connection()` from
 *   `@uipath/uipath-typescript/resources`
 * @param url - Vendor URL. A path such as `/v2/tickets` is resolved against the connection's base URL
 * @param method - HTTP method to send to the vendor (defaults to `GET`)
 * @param options - Headers, query params, body, folder scoping (`folderId` / `folderKey` /
 *   `folderPath`), and robustness knobs (`retry`, `timeoutMs`, `signal`)
 * @returns Promise resolving to an {@link ExecuteHttpResult}
 *
 * @example
 * ```typescript
 * import { executeHttp } from '@uipath/uipath-typescript/coded-functions';
 *
 * const result = await executeHttp('<connectionId>', '/v2/tickets');
 * ```
 */
export async function executeHttp(
  connection: string | ConnectionResource,
  url: string,
  method?: ExecuteMethod,
  options?: ExecuteHttpOptions,
): Promise<ExecuteHttpResult> {
  const client = await invocationClient();
  return typeof connection === 'string'
    ? executeHttpWithClient(client, connection, url, method, options)
    : executeHttpWithClient(client, connection, url, method, options);
}
