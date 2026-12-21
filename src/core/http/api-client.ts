import { Config } from '../config/config';
import { ExecutionContext } from '../context/execution';
import { currentTraceContext, traceHeaders } from '@/core/context/trace';
import { licensingHeaders } from '@/core/context/licensing';
import { sessionTracerOf } from '@/core/tracing/types';
import type { ApiRequestSpec } from '@/models/common/http.internal-types';
import { TokenManager } from '../auth/token-manager';
import { errorResponseParser } from '../errors/parser';
import { ErrorFactory } from '../errors/error-factory';
import { ServerError } from '../errors/server';
import { ValidationError } from '../errors/validation';
import { CONTENT_TYPES, RESPONSE_TYPES } from '../../utils/constants/headers';
import { toSearchParams } from '../../utils/http/params';
import { fetchWithRetry } from '../../utils/http/fetch-with-retry';
import { DEFAULT_API_CLIENT_RETRY, resolveRetryOptions } from '../../utils/http/retry-policy';
import { buildRequestPath } from './request-path';

export const PUBLIC_APP_UNSUPPORTED_CALL =
  "This call isn't available in a public coded app. A public app can start processes, read their job output, " +
  'insert and read entity records, and upload files to buckets.';

export interface ApiClientConfig {
  headers?: Record<string, string>;
}

export class ApiClient {
  private readonly config: Config;
  private readonly executionContext: ExecutionContext;
  private readonly clientConfig: ApiClientConfig;
  private tokenManager: TokenManager;
  constructor(
    config: Config,
    executionContext: ExecutionContext,
    tokenManager: TokenManager,
    clientConfig: ApiClientConfig = {}
  ) {
    this.config = config;
    this.executionContext = executionContext;
    this.clientConfig = clientConfig;
    this.tokenManager = tokenManager;
  }

  /**
   * Gets a valid authentication token, refreshing if necessary.
   * Used internally for API requests and exposed for services that need manual auth headers.
   *
   * @returns The valid token
   * @throws AuthenticationError if no token available or refresh fails
   */
  public async getValidToken(): Promise<string> {
    if (this.config.appKey) {
      throw new ValidationError({ message: PUBLIC_APP_UNSUPPORTED_CALL });
    }
    return this.tokenManager.getValidToken();
  }

  private async getDefaultHeaders(includeDefaultContentType: boolean): Promise<Record<string, string>> {
    const token = await this.getValidToken();

    const base: Record<string, string> = { 'Authorization': `Bearer ${token}` };
    if (includeDefaultContentType) {
      base['Content-Type'] = CONTENT_TYPES.JSON;
    }
    // clientConfig.headers is spread last so a caller-configured Content-Type
    // wins over the default and is preserved on bodyless requests.
    return { ...base, ...this.clientConfig.headers };
  }


  private async request<T>(method: string, path: string, options: ApiRequestSpec = {}): Promise<T> {
    // Ensure path starts with a forward slash
    const normalizedPath = path.startsWith('/') ? path.substring(1) : path;
    
    // Throws for a tenant-scoped path without a tenant.
    const url = new URL(buildRequestPath(this.config, normalizedPath), this.config.baseUrl).toString();

    const isFormData = options.body instanceof FormData;
    // FormData sets its own boundary header; GET/HEAD carry no body, and some
    // gateways (e.g. function HTTP triggers) reject Content-Type on bodyless
    // requests. Only inject the default JSON Content-Type when the request has
    // a JSON body. Callers can still override via clientConfig.headers or
    // per-request options.headers, and those overrides survive regardless of
    // the request method.
    const isBodyless = isFormData || method === 'GET' || method === 'HEAD';
    const defaultHeaders = await this.getDefaultHeaders(!isBodyless);

    const searchParams = toSearchParams(options.params);
    const fullUrl = searchParams.toString() ? `${url}?${searchParams.toString()}` : url;

    let body = undefined;
    if (options.body) {
      if (isFormData) {
        body = options.body as FormData;
      } else if (options.bodyOptions?.stringify === false) {
        // Raw payloads (e.g. ontology artifact text sent with its own Content-Type) must reach the
        // service as-is; JSON.stringify would quote the text and escape its newlines.
        body = options.body as string;
      } else {
        body = JSON.stringify(options.body);
      }
    }

    // Retrying is off unless the caller supplied settings, so service methods keep their
    // existing single-attempt behaviour. `retryOptions` and `timeoutOptions` are the deprecated
    // spellings, honoured only when the current field is absent.
    const retrySettings = resolveRetryOptions(
      options.retry ?? options.retryOptions,
      DEFAULT_API_CLIENT_RETRY
    );
    const timeoutMs = options.timeoutMs ?? options.timeoutOptions?.timeout;

    // Started last, right before the request: if building the query or the body throws, no record is left open.
    // Inside a traced session every call joins the session's trace; otherwise each call gets its own.
    // A recorded call names its own record, so what the server records sits under it.
    const tracedCall = sessionTracerOf(this.executionContext)?.startHttpCall(method, normalizedPath);
    const headers: Record<string, string> = {
      ...defaultHeaders,
      ...traceHeaders(tracedCall?.trace ?? currentTraceContext(this.executionContext), fullUrl, this.config.baseUrl),
      ...licensingHeaders(fullUrl, this.config.baseUrl),
      ...options.headers
    };

    try {
      const response = await fetchWithRetry(
        fullUrl,
        { method, headers, body },
        { retry: retrySettings, timeoutMs, signal: options.signal, ...(options.bufferResponseBody && { bufferResponseBody: true }) }
      );

      if (!response.ok) {
        const errorInfo = await errorResponseParser.parse(response);
        const httpError = ErrorFactory.createFromHttpStatus(response.status, errorInfo);
        tracedCall?.end({ statusCode: response.status, error: httpError });
        throw httpError;
      }
      if (options.expectedStatus !== undefined && response.status !== options.expectedStatus) {
        await response.body?.cancel();
        throw new ServerError({ message: 'Unexpected response status', statusCode: response.status });
      }
      // Ended once the body is read, so the code that awaited this call runs while the call's
      // click is still open and its own calls sit under that click.
      const result = await this.readBody<T>(response, headers, options);
      tracedCall?.end({ statusCode: response.status });
      return result;
    } catch (error: any) {
      // Does nothing when the call was already ended above.
      tracedCall?.end({ error });
      // If it's already one of our errors, re-throw it
      if (error.type && error.type.includes('Error')) {
        throw error;
      }

      // Otherwise, it's a genuine network/fetch failure
      throw ErrorFactory.createNetworkError(error);
    }

  }

  async get<T>(path: string, options: ApiRequestSpec = {}): Promise<T> {
    return this.request<T>('GET', path, options);
  }

  async post<T>(path: string, data?: unknown, options: ApiRequestSpec = {}): Promise<T> {
    return this.request<T>('POST', path, { ...options, body: data });
  }

  async put<T>(path: string, data?: unknown, options: ApiRequestSpec = {}): Promise<T> {
    return this.request<T>('PUT', path, { ...options, body: data });
  }

  async patch<T>(path: string, data?: unknown, options: ApiRequestSpec = {}): Promise<T> {
    return this.request<T>('PATCH', path, { ...options, body: data });
  }

  async delete<T>(path: string, options: ApiRequestSpec = {}): Promise<T> {
    return this.request<T>('DELETE', path, options);
  }

  /** Turns the response body into the result the caller asked for: nothing, a blob, XML text or parsed JSON. */
  private async readBody<T>(response: Response, headers: Record<string, string>, options: ApiRequestSpec): Promise<T> {
    if (response.status === 204) {
      return undefined as T;
    }

    // Handle blob response type for binary data (e.g., file downloads)
    if (options.responseType === RESPONSE_TYPES.BLOB) {
      const blob = await response.blob();
      return blob as T;
    }

    // Check if we're expecting XML
    const acceptHeader = headers['Accept'] || headers['accept'];
    if (acceptHeader === CONTENT_TYPES.XML) {
      const text = await response.text();
      return text as T;
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new ServerError({
          message: `Server returned non-JSON response (${response.status} ${response.url}): ${error.message}`,
          statusCode: response.status,
        });
      }
      throw error;
    }
  }
}
