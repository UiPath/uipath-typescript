import { ApiClient } from '../core/http/api-client';
import type { PublicAppTransport } from '../core/http/public-app-client';
import { RequestSpec } from '../models/common/request-spec';
import { PaginatedResponse, PaginationOptions } from '../utils/pagination/types';
import {
  InternalPaginationOptions,
  PaginationType,
  PaginationServiceAccess,
  PaginationFieldNames,
  PaginationDetectionInfo,
  RequestWithPaginationOptions
} from '../utils/pagination/internal-types';
import { PaginationManager } from '../utils/pagination/pagination-manager';
import { PaginationHelpers } from '../utils/pagination/helpers';
import { DEFAULT_PAGE_SIZE, getLimitedPageSize } from '../utils/pagination/constants';
import { ODATA_OFFSET_PARAMS, BUCKET_TOKEN_PARAMS } from '../utils/constants/common';
import { resolveNestedField } from '../utils/object';
import type { IUiPath } from '../core/types';
import { SDKInternalsRegistry } from '../core/internals';

export interface ApiResponse<T> {
  data: T;
}

/**
 * Base class for all UiPath SDK services.
 *
 * Provides common functionality for authentication, configuration, and API communication.
 * All service classes extend this base to inherit dependency injection and HTTP client access.
 *
 * This class implements the dependency injection pattern where services receive a configured
 * UiPath instance. The ApiClient is created internally and handles all HTTP operations
 * including authentication token management.
 *
 * @remarks
 * Service classes should extend this base and call `super(uiPath)` in their constructor.
 * Protected HTTP methods (get, post, put, patch, delete) are available to all subclasses.
 *
 */
export class BaseService {
  // Private field - not visible via Object.keys() or any reflection
  #apiClient: ApiClient;

  /**
   * SDK configuration (read-only). Available to subclasses so they can
   * fall back to init-time defaults like `folderKey`.
   */
  protected readonly config: { folderKey?: string; metaFolderKey?: string; robotKey?: string };

  protected readonly publicApp?: PublicAppTransport;

  /**
   * Creates a base service instance with dependency injection.
   *
   * Extracts configuration, execution context, and token manager from the UiPath instance
   * to initialize an authenticated API client. The ApiClient handles all HTTP operations
   * and token management internally.
   *
   * @param instance - UiPath SDK instance providing authentication and configuration.
   *                    Services supporting invocation scope resolve an omitted client at method call time.
   * @param headers - Optional default headers to include in every request (e.g. `x-uipath-external-user-id` for
   *                  CAS external-app auth)
   *
   * @example
   * ```typescript
   * // Services automatically call this via super()
   * export class EntityService extends BaseService {
   *   constructor(instance: IUiPath) {
   *     super(instance); // Initializes the internal ApiClient
   *   }
   * }
   *
   * // Usage in modular pattern
   * import { UiPath } from '@uipath/uipath-typescript/core';
   * import { Entities } from '@uipath/uipath-typescript/entities';
   *
   * const sdk = new UiPath(config);
   * await sdk.initialize();
   * const entities = new Entities(sdk);
   * ```
   */
  constructor(instance: IUiPath, headers?: Record<string, string>);
  /** When the client is omitted, each call uses the current invocation or environment. */
  constructor(instance?: IUiPath, headers?: Record<string, string>);
  constructor(instance?: IUiPath, headers?: Record<string, string>) {
    const { config, context, tokenManager, folderKey, metaFolderKey, robotKey, publicAppClient } = SDKInternalsRegistry.get(instance);
    this.#apiClient = new ApiClient(config, context, tokenManager, headers ? { headers } : {});
    this.config = { folderKey, metaFolderKey, robotKey };
    this.publicApp = publicAppClient;
  }

  /**
   * Gets a valid authentication token, refreshing if necessary.
   * Use this when you need to manually add Authorization headers (e.g., direct uploads).
   *
   * @returns Promise resolving to a valid access token string
   * @throws AuthenticationError if no token is available or refresh fails
   */
  protected async getValidAuthToken(): Promise<string> {
    return this.#apiClient.getValidToken();
  }

  /**
   * Creates a service accessor for pagination helpers
   * This allows pagination helpers to access protected methods without making them public
   */
  protected createPaginationServiceAccess(): PaginationServiceAccess {
    return {
      get: <T>(path: string, options?: RequestSpec) => this.get<T>(path, options || {}),
      post: <T>(path: string, body?: unknown, options?: RequestSpec) => this.post<T>(path, body, options || {}),
      requestWithPagination: <T>(method: string, path: string, paginationOptions: PaginationOptions, options: RequestWithPaginationOptions) =>
        this.requestWithPagination<T>(method, path, paginationOptions, options)
    };
  }

  protected async request<T>(method: string, path: string, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    switch (method.toUpperCase()) {
      case 'GET':
        return this.get<T>(path, options);
      case 'POST':
        return this.post<T>(path, options.body, options);
      case 'PUT':
        return this.put<T>(path, options.body, options);
      case 'PATCH':
        return this.patch<T>(path, options.body, options);
      case 'DELETE':
        return this.delete<T>(path, options);
      default:
        throw new Error(`Unsupported HTTP method: ${method}`);
    }
  }

  protected async requestWithSpec<T>(spec: RequestSpec): Promise<ApiResponse<T>> {
    if (!spec.method || !spec.url) {
      throw new Error('Request spec must include method and url');
    }
    return this.request<T>(spec.method, spec.url, spec);
  }

  protected async get<T>(path: string, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    if (this.publicApp?.serves(path)) {
      return { data: (await this.publicApp.request('GET', path, { params: options.params })) as T };
    }
    const response = await this.#apiClient.get<T>(path, options);
    return { data: response };
  }

  protected async post<T>(path: string, data?: unknown, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    if (this.publicApp?.serves(path)) {
      return { data: (await this.publicApp.request('POST', path, { body: data, params: options.params })) as T };
    }
    const response = await this.#apiClient.post<T>(path, data, options);
    return { data: response };
  }

  protected async put<T>(path: string, data?: unknown, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    const response = await this.#apiClient.put<T>(path, data, options);
    return { data: response };
  }

  protected async patch<T>(path: string, data?: unknown, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    const response = await this.#apiClient.patch<T>(path, data, options);
    return { data: response };
  }

  protected async delete<T>(path: string, options: RequestSpec = {}): Promise<ApiResponse<T>> {
    const response = await this.#apiClient.delete<T>(path, options);
    return { data: response };
  }

  /**
   * Execute a request with cursor-based pagination
   */
  protected async requestWithPagination<T>(
    method: string,
    path: string,
    paginationOptions: PaginationOptions,
    options: RequestWithPaginationOptions
  ): Promise<PaginatedResponse<T>> {
    const paginationType = options.pagination.paginationType;

    // Validate and prepare pagination parameters
    const params = this.validateAndPreparePaginationParams(paginationType, paginationOptions);

    // Prepare request parameters based on pagination type
    const requestParams = this.preparePaginationRequestParams(paginationType, params, options.pagination);

    // Route pagination state to wherever the API expects it (body for POST, URL for GET).
    // Caller-supplied options.body / options.params are respected as-is — the api-client
    // already handles params (URL) and body (request body) independently for every method.
    if (method.toUpperCase() === 'POST') {
      const existingBody = (options.body && typeof options.body === 'object') ? options.body as Record<string, unknown> : {};
      options.body = {
        ...existingBody,
        ...requestParams
      };
    } else {
      options.params = {
        ...options.params,
        ...requestParams
      };
    }

    // Make the request
    const response = await this.request<any>(method, path, options);

    // Extract data from the response and create page result
    return this.createPaginatedResponseFromResponse<T>(
      response,
      params,
      paginationType,
      {
        itemsField: options.pagination.itemsField,
        totalCountField: options.pagination.totalCountField,
        continuationTokenField: options.pagination.continuationTokenField
      }
    );
  }

  /**
   * Validates and prepares pagination parameters from options
   */
  private validateAndPreparePaginationParams(
    paginationType: PaginationType,
    paginationOptions: PaginationOptions
  ): InternalPaginationOptions {
    return PaginationHelpers.validatePaginationOptions(paginationOptions, paginationType);
  }

  /**
   * Prepares request parameters for pagination based on pagination type
   */
  private preparePaginationRequestParams(
    paginationType: PaginationType,
    params: InternalPaginationOptions,
    paginationConfig?: RequestWithPaginationOptions['pagination']
  ): Record<string, any> {
    const requestParams: Record<string, any> = {};
    let limitedPageSize: number;
    
    const paginationParams = paginationConfig?.paginationParams;
    
    switch (paginationType) {
      case PaginationType.OFFSET:
        limitedPageSize = getLimitedPageSize(params.pageSize);
        const pageSizeParam = paginationParams?.pageSizeParam || ODATA_OFFSET_PARAMS.PAGE_SIZE_PARAM;
        const offsetParam = paginationParams?.offsetParam || ODATA_OFFSET_PARAMS.OFFSET_PARAM;
        // Honor an explicit `countParam: undefined` (non-OData API, no count param);
        // fall back to the OData default only when the key is absent entirely.
        const countParam = paginationParams && 'countParam' in paginationParams
          ? paginationParams.countParam
          : ODATA_OFFSET_PARAMS.COUNT_PARAM;
        // When true (default), converts pageNumber to a skip/offset value (e.g., page 3 with pageSize 10 → skip 20).
        // When false, passes pageNumber directly as the offset param — used by APIs that accept a page number instead of a record offset.
        const convertToSkip = paginationParams?.convertToSkip ?? true;
        // When true, sends pageNumber - 1 (for 0-based APIs). Default false (1-based).
        const zeroBased = paginationParams?.zeroBased ?? false;

        requestParams[pageSizeParam] = limitedPageSize;
        if (convertToSkip) {
          if (params.pageNumber && params.pageNumber > 1) {
            requestParams[offsetParam] = (params.pageNumber - 1) * limitedPageSize;
          }
        } else {
          const sdkPageNumber = params.pageNumber || 1;
          requestParams[offsetParam] = zeroBased ? sdkPageNumber - 1 : sdkPageNumber;
        }
        if (countParam) {
          requestParams[countParam] = true;
        }
        break;
        
      case PaginationType.TOKEN:
        const tokenPageSizeParam = paginationParams?.pageSizeParam || BUCKET_TOKEN_PARAMS.PAGE_SIZE_PARAM;
        const tokenParam = paginationParams?.tokenParam || BUCKET_TOKEN_PARAMS.TOKEN_PARAM;

        if (params.pageSize) {
          requestParams[tokenPageSizeParam] = getLimitedPageSize(params.pageSize);
        }
        if (params.continuationToken) {
          requestParams[tokenParam] = params.continuationToken;
        }
        break;

    }

    return requestParams;
  }

  /**
   * Creates a paginated response from API response
   */
  private createPaginatedResponseFromResponse<T>(
    response: ApiResponse<any>,
    params: InternalPaginationOptions,
    paginationType: PaginationType,
    fields: PaginationFieldNames
  ): PaginatedResponse<T> {
    // Extract fields from response
    const itemsField = fields.itemsField ||
      (paginationType === PaginationType.TOKEN ? 'items' : 'value');

    const totalCountField = fields.totalCountField || 'totalRecordCount';

    const continuationTokenField = fields.continuationTokenField || 'continuationToken';

    // Extract items and metadata
    // Handle both plain array responses and envelope responses ({ value: [...], totalRecordCount: N }).
    // itemsField may be a dotted path (e.g. 'data.agents') for nested envelopes.
    const items = Array.isArray(response.data) ? response.data : ((resolveNestedField(response.data, itemsField) as T[]) || []);
    const rawTotalCount = Array.isArray(response.data) ? undefined : resolveNestedField(response.data, totalCountField);
    const totalCount = typeof rawTotalCount === 'number' ? rawTotalCount : undefined;
    const continuationToken = response.data[continuationTokenField];
    
    // Determine if there are more pages
    const hasMore = this.determineHasMorePages(
      paginationType,
      {
        totalCount,
        pageSize: params.pageSize,
        currentPage: params.pageNumber || 1,
        itemsCount: items.length,
        continuationToken
      }
    );
    
    // Create and return the page result
    return PaginationManager.createPaginatedResponse<T>(
      {
        pageInfo: {
          hasMore,
          totalCount,
          currentPage: params.pageNumber,
          pageSize: params.pageSize,
          continuationToken
        },
        type: paginationType,
      },
      items
    );
  }

  /**
   * Determines if there are more pages based on pagination type and metadata
   */
  private determineHasMorePages(
    paginationType: PaginationType,
    info: PaginationDetectionInfo
  ): boolean {
    switch (paginationType) {
      case PaginationType.OFFSET:
        const effectivePageSize = info.pageSize ?? DEFAULT_PAGE_SIZE;
        
        // If totalCount is available, use it for precise calculation
        if (info.totalCount !== undefined) {
          return (info.currentPage * effectivePageSize) < info.totalCount;
        }
        
        // Fallback when totalCount is not available
        // NOTE: This code path should rarely be executed as the APIs typically return totalCount
        return info.itemsCount === effectivePageSize;
        
      case PaginationType.TOKEN:
        return !!info.continuationToken;

      default:
        return false;
    }
  }

}
