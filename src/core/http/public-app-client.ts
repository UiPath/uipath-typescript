import { ErrorFactory } from '../errors/error-factory';
import { errorResponseParser } from '../errors/parser';
import { ServerError } from '../errors/server';
import { CONTENT_TYPES } from '../../utils/constants/headers';

/** Apps server API base, under the organization. */
export const APPS_API_BASE = 'apps_/default/api/v1/default';

const PUBLIC_ROUTE_PREFIX = 'integrations/codedapp/';

export const PUBLIC_APP_ENDPOINTS = {
  ENTITY_RECORDS: (entityName: string) => `${PUBLIC_ROUTE_PREFIX}datafabric/entities/${encodeURIComponent(entityName)}/records`,
  START_JOB: (bindingKey: string) => `${PUBLIC_ROUTE_PREFIX}orchestrator/processes/${encodeURIComponent(bindingKey)}/jobs`,
  JOB_OUTPUT: (jobKey: string) => `${PUBLIC_ROUTE_PREFIX}orchestrator/jobs/${encodeURIComponent(jobKey)}/output`,
  ENTITY_RECORD: (entityName: string, recordId: string) =>
    `${PUBLIC_ROUTE_PREFIX}datafabric/entities/${encodeURIComponent(entityName)}/records/${encodeURIComponent(recordId)}`,
  BUCKET_FILES: (bucketKey: string) => `${PUBLIC_ROUTE_PREFIX}orchestrator/buckets/${encodeURIComponent(bucketKey)}/files`,
};

const APP_KEY_HEADER = 'X-UiPath-App-Key';

/**
 * The app key is also the token IP restriction's trusted public apps match, so every call carries it as this query
 * parameter: an app the admin trusts then works for visitors outside the org's allowed IP ranges.
 */
const APP_UNIQUE_TOKEN_PARAM = 'appUniqueToken';

export function publicBindingKey(name: string, folderPath?: string): string {
  return folderPath ? `${name}.${folderPath}` : name;
}

// Omits BodyInit, which needs the DOM lib, so Node-only consumers can type-check the published .d.ts files.
export interface PublicAppTransport {
  serves(path: string): boolean;
  request(method: string, path: string, options?: { body?: unknown; params?: Record<string, unknown> }): Promise<unknown>;
  uploadFile(bucketKey: string, fileName: string, content: Blob | ArrayBufferView): Promise<{ path: string }>;
}

export class PublicAppClient implements PublicAppTransport {
  private readonly appsBase: string;
  private readonly appKey: string;
  private sessionBootstrap: Promise<void> | null = null;

  constructor(baseUrl: string, orgName: string, appKey: string) {
    this.appsBase = `${baseUrl.replace(/\/$/, '')}/${orgName}/${APPS_API_BASE}`;
    this.appKey = appKey;
  }

  serves(path: string): boolean {
    return path.startsWith(PUBLIC_ROUTE_PREFIX);
  }

  async uploadFile(bucketKey: string, fileName: string, content: Blob | Uint8Array<ArrayBuffer> | File): Promise<{ path: string }> {
    const contentType = content instanceof Blob && content.type ? content.type : 'application/octet-stream';
    return this.request('POST', PUBLIC_APP_ENDPOINTS.BUCKET_FILES(bucketKey), {
      params: { fileName },
      raw: { body: content, contentType },
    }) as Promise<{ path: string }>;
  }

  async ensureSession(): Promise<void> {
    if (!this.sessionBootstrap) {
      this.sessionBootstrap = (async () => {
        const query = new URLSearchParams({ [APP_UNIQUE_TOKEN_PARAM]: this.appKey });
        const response = await fetch(`${this.appsBase}/${PUBLIC_ROUTE_PREFIX}session?${query}`, {
          method: 'POST',
          credentials: 'include',
          headers: { [APP_KEY_HEADER]: this.appKey },
        }).catch((error) => {
          throw ErrorFactory.createNetworkError(error);
        });
        if (!response.ok) {
          const errorInfo = await errorResponseParser.parse(response);
          throw ErrorFactory.createFromHttpStatus(response.status, errorInfo);
        }
      })();
      this.sessionBootstrap.catch(() => undefined).finally(() => {
        this.sessionBootstrap = null;
      });
    }
    return this.sessionBootstrap;
  }

  async request(
    method: string,
    path: string,
    { body, params, raw }: { body?: unknown; params?: Record<string, unknown>; raw?: { body: BodyInit; contentType: string } } = {},
  ): Promise<unknown> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== null) query.set(key, String(value));
    }
    query.set(APP_UNIQUE_TOKEN_PARAM, this.appKey);
    const url = `${this.appsBase}/${path}?${query}`;
    const contentType = raw?.contentType ?? (body === undefined ? undefined : CONTENT_TYPES.JSON);
    const doFetch = () =>
      fetch(url, {
        method,
        credentials: 'include',
        headers: {
          [APP_KEY_HEADER]: this.appKey,
          ...(contentType ? { 'Content-Type': contentType } : {}),
        },
        body: raw ? raw.body : body === undefined ? undefined : JSON.stringify(body),
      }).catch((error) => {
        throw ErrorFactory.createNetworkError(error);
      });

    let response = await doFetch();
    if (response.status === 401) {
      await this.ensureSession();
      response = await doFetch();
    }

    if (!response.ok) {
      const errorInfo = await errorResponseParser.parse(response);
      throw ErrorFactory.createFromHttpStatus(response.status, errorInfo);
    }
    if (response.status === 204) {
      return undefined;
    }
    const text = await response.text();
    if (!text) {
      return undefined;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new ServerError({ message: 'Failed to parse the Apps service response as JSON', statusCode: response.status });
    }
  }
}
