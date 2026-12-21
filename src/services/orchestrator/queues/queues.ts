import { FolderScopedService } from '../../folder-scoped';
import { type FieldShape, type QueueItemOf, type QueueItemShape, type QueueResource, type QueueSpecificDataOf, type TypedQueueResource, isQueueResource } from '@/resources';
import { unpackFolderScopedHandle } from '@/utils/overrides/handles';
import {
  QueueGetResponse,
  QueueGetAllOptions,
  QueueGetByIdOptions,
  QueueGetByIdScopedOptions,
  QueueGetByNameOptions,
  QueueGetByKeyOptions,
  QueueGetAllItemsOptions,
  QueueInsertItemOptions,
  QueueItem,
  QueueItemValue,
  QueuePriority,
  QueueItemProcessingError,
  QueueRef,
  QueueStartTransactionOptions,
  QueueCompleteTransactionOptions,
  QueueTransactionOutcome
} from '../../../models/orchestrator/queues.types';
import {
  QueueServiceModel,
  QueueGetWithMethodsResponse,
  TypedQueueGetResponse,
  createQueueWithMethods
} from '@/models/orchestrator/queues.models';
import type { QueueBoundOperations } from '../../../models/orchestrator/queues.internal-types';
import {
  addPrefixToKeys,
  pascalToCamelCaseKeys,
  transformData,
  transformOptions
} from '../../../utils/transform';
import { ValidationError } from '../../../core/errors';
import { createHeaders } from '../../../utils/http/headers';
import { FOLDER_ID } from '../../../utils/constants/headers';
import { resolveFolderHeaders } from '../../../utils/folder/folder-headers';
import { QUEUE_ENDPOINTS } from '../../../utils/constants/endpoints';
import { ODATA_PREFIX, ODATA_PAGINATION, ODATA_OFFSET_PARAMS } from '../../../utils/constants/common';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../../utils/pagination';
import { PaginationHelpers } from '../../../utils/pagination/helpers';
import { PaginationType } from '../../../utils/pagination/internal-types';
import { QueueMap, QueueItemMap, QueueItemProcessingErrorMap } from '../../../models/orchestrator/queues.constants';
import { track } from '../../../core/telemetry';
import { resolveOverride } from '../../../utils/overrides/resolve-override';

/**
 * Transforms a raw API queue item into the SDK shape. `SpecificContent` and
 * `Output` hold user-defined keys, so they are excluded from case conversion
 * and reattached unchanged (same contract as Data Fabric record data); their
 * JSON-string duplicates (`SpecificData`/`OutputData`) are dropped.
 */
function transformQueueItem(queueItem: Record<string, unknown>): QueueItem {
  const { SpecificContent, Output, SpecificData: _sd, OutputData: _od, ...rest } = queueItem;

  const transformed = transformData(
    pascalToCamelCaseKeys(rest) as QueueItem,
    QueueItemMap
  ) as QueueItem;

  // The nested failure object has its own creationTime to rename.
  if (transformed.processingError) {
    transformed.processingError = transformData(
      transformed.processingError,
      QueueItemProcessingErrorMap
    ) as QueueItemProcessingError;
  }

  transformed.specificData = (SpecificContent as Record<string, unknown> | undefined) ?? null;
  transformed.outputData = (Output as Record<string, unknown> | undefined) ?? null;

  return transformed;
}

/**
 * Service for interacting with UiPath Orchestrator Queues API
 */
export class QueueService extends FolderScopedService implements QueueServiceModel {
  // Bound queue objects call these so they hit exactly the queue they describe: name overrides
  // apply to lookups, not to a queue the caller already resolved.
  private readonly boundOperations: QueueBoundOperations = {
    insertItem: (queue, specificData, options) => this.insertBoundItem(queue, specificData, options),
    startTransaction: (queue) => this.startBoundTransaction(queue)
  };

  @track('Queues.GetAll')
  async getAll<T extends QueueGetAllOptions = QueueGetAllOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<QueueGetWithMethodsResponse>
      : NonPaginatedResponse<QueueGetWithMethodsResponse>
  > {
    const { folderId, folderKey, folderPath, ...queryOptions } = options ?? {};
    const hasFolderScope = folderId !== undefined || !!folderKey?.trim() || !!folderPath?.trim();
    const headers = hasFolderScope
      ? resolveFolderHeaders({ folderId, folderKey, folderPath, resourceType: 'Queues.getAll' })
      : undefined;
    const apiOptions = transformOptions(queryOptions, QueueMap);

    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint: () => hasFolderScope ? QUEUE_ENDPOINTS.GET_BY_FOLDER : QUEUE_ENDPOINTS.GET_ALL,
      getByFolderEndpoint: QUEUE_ENDPOINTS.GET_BY_FOLDER,
      headers,
      transformFn: (queue: Record<string, unknown>) =>
        createQueueWithMethods(
          transformData(pascalToCamelCaseKeys(queue) as QueueGetResponse, QueueMap),
          this,
          this.boundOperations
        ),
      pagination: {
        paginationType: PaginationType.OFFSET,
        itemsField: ODATA_PAGINATION.ITEMS_FIELD,
        totalCountField: ODATA_PAGINATION.TOTAL_COUNT_FIELD,
        paginationParams: {
          pageSizeParam: ODATA_OFFSET_PARAMS.PAGE_SIZE_PARAM,
          offsetParam: ODATA_OFFSET_PARAMS.OFFSET_PARAM,
          countParam: ODATA_OFFSET_PARAMS.COUNT_PARAM
        }
      }
    }, apiOptions) as any;
  }

  getById(id: number, options?: QueueGetByIdScopedOptions): Promise<QueueGetWithMethodsResponse>;
  getById(id: number, folderId: number, options?: QueueGetByIdOptions): Promise<QueueGetResponse>;
  @track('Queues.GetById')
  async getById(
    id: number,
    folderIdOrOptions?: number | QueueGetByIdScopedOptions,
    options: QueueGetByIdOptions = {}
  ): Promise<QueueGetResponse | QueueGetWithMethodsResponse> {
    if (typeof folderIdOrOptions === 'number') {
      const headers = createHeaders({ [FOLDER_ID]: folderIdOrOptions });

      const apiFieldOptions = transformOptions(options, QueueMap);
      const apiOptions = addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions));

      const response = await this.get<QueueGetResponse>(
        QUEUE_ENDPOINTS.GET_BY_ID(id),
        {
          headers,
          params: apiOptions
        }
      );

      return transformData(pascalToCamelCaseKeys(response.data) as QueueGetResponse, QueueMap);
    }
    const { folderId, folderKey, folderPath, ...queryOptions } = folderIdOrOptions ?? {};

    const headers = resolveFolderHeaders({
      folderId,
      folderKey,
      folderPath,
      resourceType: 'Queues.getById',
      fallbackFolderKey: this.config.folderKey
    });

    const apiFieldOptions = transformOptions(queryOptions, QueueMap);
    const apiOptions = addPrefixToKeys(apiFieldOptions, ODATA_PREFIX, Object.keys(apiFieldOptions));

    const response = await this.get<QueueGetResponse>(
      QUEUE_ENDPOINTS.GET_BY_ID(id),
      {
        headers,
        params: apiOptions
      }
    );

    const rawQueue = transformData(pascalToCamelCaseKeys(response.data) as QueueGetResponse, QueueMap);
    return createQueueWithMethods(rawQueue, this, this.boundOperations);
  }

  getByName(name: string, options?: QueueGetByNameOptions): Promise<QueueGetWithMethodsResponse>;
  getByName<D extends QueueItemShape, O extends FieldShape>(
    queue: TypedQueueResource<D, O>,
    options?: QueueGetByNameOptions
  ): Promise<TypedQueueGetResponse<TypedQueueResource<D, O>>>;
  getByName(queue: QueueResource, options?: QueueGetByNameOptions): Promise<QueueGetWithMethodsResponse>;
  @track('Queues.GetByName')
  async getByName(nameOrHandle: string | QueueResource, options: QueueGetByNameOptions = {}): Promise<QueueGetWithMethodsResponse> {
    const { name, options: effectiveOptions, overrideScope } = unpackFolderScopedHandle(nameOrHandle, options);
    const { result } = await this.getByNameLookup<Record<string, unknown>, QueueGetWithMethodsResponse>(
      'Queue',
      QUEUE_ENDPOINTS.GET_BY_FOLDER,
      name,
      effectiveOptions,
      (raw) => createQueueWithMethods(
        transformData(pascalToCamelCaseKeys(raw) as QueueGetResponse, QueueMap),
        this,
        this.boundOperations
      ),
      QueueMap,
      undefined,
      overrideScope,
    );
    return result;
  }

  @track('Queues.GetByKey')
  async getByKey(key: string, options: QueueGetByKeyOptions = {}): Promise<QueueGetWithMethodsResponse> {
    const { result } = await this.getByKeyLookup<Record<string, unknown>, QueueGetWithMethodsResponse>(
      'Queue',
      QUEUE_ENDPOINTS.GET_BY_FOLDER,
      key,
      options,
      (raw) => createQueueWithMethods(
        transformData(pascalToCamelCaseKeys(raw) as QueueGetResponse, QueueMap),
        this,
        this.boundOperations
      ),
      QueueMap,
    );
    return result;
  }

  @track('Queues.GetAllItems')
  async getAllItems<T extends QueueGetAllItemsOptions = QueueGetAllItemsOptions>(
    queueId: number,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<QueueItem>
      : NonPaginatedResponse<QueueItem>
  > {
    if (!queueId) {
      throw new ValidationError({ message: 'queueId is required for getAllItems' });
    }

    const { folderId, folderKey, folderPath, filter, ...restOptions } = options ?? {};
    const headers = resolveFolderHeaders({
      folderId,
      folderKey,
      folderPath,
      resourceType: 'Queues.getAllItems',
      fallbackFolderKey: this.config.folderKey
    });

    // Scope the listing to the queue; a caller-provided filter is merged in.
    const mergedFilter = filter
      ? `(${filter}) and queueId eq ${queueId}`
      : `queueId eq ${queueId}`;

    // Rewrite renamed SDK field names → API names inside OData strings
    // (e.g. queueId → queueDefinitionId, createdTime → creationTime).
    const apiOptions = transformOptions({ ...restOptions, filter: mergedFilter }, QueueItemMap);

    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint: () => QUEUE_ENDPOINTS.GET_ITEMS,
      getByFolderEndpoint: QUEUE_ENDPOINTS.GET_ITEMS,
      headers,
      transformFn: transformQueueItem,
      pagination: {
        paginationType: PaginationType.OFFSET,
        itemsField: ODATA_PAGINATION.ITEMS_FIELD,
        totalCountField: ODATA_PAGINATION.TOTAL_COUNT_FIELD,
        paginationParams: {
          pageSizeParam: ODATA_OFFSET_PARAMS.PAGE_SIZE_PARAM,
          offsetParam: ODATA_OFFSET_PARAMS.OFFSET_PARAM,
          countParam: ODATA_OFFSET_PARAMS.COUNT_PARAM
        }
      }
    }, apiOptions) as any;
  }

  insertItemByName<Q extends string | QueueResource>(
    queue: Q,
    specificData: QueueSpecificDataOf<Q>,
    options?: QueueInsertItemOptions
  ): Promise<QueueItemOf<Q>>;
  @track('Queues.InsertItemByName')
  async insertItemByName(
    queue: string | QueueResource,
    specificData: Record<string, QueueItemValue>,
    options: QueueInsertItemOptions = {}
  ): Promise<QueueItem> {
    const { name: queueName, options: scoped, overrideScope } = unpackFolderScopedHandle(queue, options);
    if (!queueName) {
      throw new ValidationError({ message: 'queueName is required for insertItemByName' });
    }

    // Runtime override redirects the design-time queue name (+ optionally folderPath) before the
    // wire body and folder headers are built, mirroring how `getByNameLookup` handles it for reads.
    const override = resolveOverride('Queue', queueName, overrideScope ? overrideScope.folderPath : scoped.folderPath);
    const resolvedName = override?.name ?? queueName;
    const resolvedFolderPath = override?.folderPath ?? scoped.folderPath;

    const headers = resolveFolderHeaders({
      folderId: scoped.folderId,
      folderKey: scoped.folderKey,
      folderPath: resolvedFolderPath,
      resourceType: 'Queues.insertItemByName',
      fallbackFolderKey: this.config.folderKey
    });

    return this.addItem(resolvedName, headers, specificData, scoped);
  }

  // The bound path reports under the same events as the name-based methods it replaces.
  @track('Queues.InsertItemByName')
  private async insertBoundItem(
    { name, folderId }: { name: string; folderId: number },
    specificData: Record<string, QueueItemValue>,
    options: Omit<QueueInsertItemOptions, 'folderId' | 'folderKey' | 'folderPath'> = {}
  ): Promise<QueueItem> {
    return this.addItem(name, createHeaders({ [FOLDER_ID]: folderId }), specificData, options);
  }

  @track('Queues.StartTransaction')
  private async startBoundTransaction({ name, folderId }: { name: string; folderId: number }): Promise<QueueItem | null> {
    return this.acquireItem(name, createHeaders({ [FOLDER_ID]: folderId }));
  }

  private async addItem(
    queueName: string,
    headers: Record<string, string>,
    specificData: Record<string, QueueItemValue>,
    options: Omit<QueueInsertItemOptions, 'folderId' | 'folderKey' | 'folderPath'>
  ): Promise<QueueItem> {
    const response = await this.post<Record<string, unknown>>(
      QUEUE_ENDPOINTS.ADD_ITEM,
      {
        itemData: {
          Name: queueName,
          Priority: options.priority ?? QueuePriority.Normal,
          Reference: options.reference,
          Progress: options.progress,
          DeferDate: options.deferDate?.toISOString(),
          DueDate: options.dueDate?.toISOString(),
          RiskSlaDate: options.riskSlaDate?.toISOString(),
          // User-defined keys — sent exactly as provided (no case conversion).
          SpecificContent: specificData
        }
      },
      { headers }
    );

    return transformQueueItem(response.data);
  }

  startTransaction<R extends QueueRef>(queue: R, options?: QueueStartTransactionOptions): Promise<QueueItemOf<R> | null>;
  @track('Queues.StartTransaction')
  async startTransaction(queue: QueueRef, options: QueueStartTransactionOptions = {}): Promise<QueueItem | null> {
    const handle = isQueueResource(queue) ? unpackFolderScopedHandle(queue, options) : undefined;
    const scoped = handle?.options ?? options;
    // Runtime override applies to the {name} branch — redirects both the wire name and folderPath
    // header. The {id} branch resolves via the API's own id→name lookup, so overrides don't apply.
    let resolvedFolderPath = scoped.folderPath;
    let queueName: string;
    if (queue?.name) {
      const override = resolveOverride('Queue', queue.name, handle ? handle.overrideScope?.folderPath : options.folderPath);
      queueName = override?.name ?? queue.name;
      resolvedFolderPath = override?.folderPath ?? scoped.folderPath;
    } else if (queue?.id == null) {
      throw new ValidationError({ message: 'queue id or name is required for startTransaction' });
    } else {
      queueName = '';
    }

    const headers = resolveFolderHeaders({
      folderId: scoped.folderId,
      folderKey: scoped.folderKey,
      folderPath: resolvedFolderPath,
      resourceType: 'Queues.startTransaction',
      fallbackFolderKey: this.config.folderKey
    });

    if (!queueName) {
      // {id} branch: resolve the queue name via the by-id lookup (headers already set).
      queueName = await this.resolveQueueName(queue.id!, headers);
    }

    return this.acquireItem(queueName, headers);
  }

  private async acquireItem(queueName: string, headers: Record<string, string>): Promise<QueueItem | null> {
    // A coded function's token alone gets 204 every time. Orchestrator only
    // hands out the item when told which robot is asking, so send its key.
    const response = await this.post<Record<string, unknown> | undefined>(
      QUEUE_ENDPOINTS.START_TRANSACTION,
      {
        transactionData: { Name: queueName, RobotIdentifier: this.config.robotKey }
      },
      { headers }
    );

    // Orchestrator returns 204 (empty body) when no item is available.
    if (!response.data || typeof response.data !== 'object') {
      return null;
    }

    return transformQueueItem(response.data);
  }

  @track('Queues.CompleteTransaction')
  async completeTransaction(
    itemId: number,
    outcome: QueueTransactionOutcome,
    options: QueueCompleteTransactionOptions = {}
  ): Promise<void> {
    if (!itemId) {
      throw new ValidationError({ message: 'itemId is required for completeTransaction' });
    }

    const headers = resolveFolderHeaders({
      folderId: options.folderId,
      folderKey: options.folderKey,
      folderPath: options.folderPath,
      resourceType: 'Queues.completeTransaction',
      fallbackFolderKey: this.config.folderKey
    });

    const transactionResult: Record<string, unknown> = {
      IsSuccessful: outcome === QueueTransactionOutcome.Successful,
      ProcessingException: options.processingError && {
        Reason: options.processingError.reason,
        Details: options.processingError.details,
        Type: options.processingError.type,
        AssociatedImageFilePath: options.processingError.associatedImageFilePath
      },
      DeferDate: options.deferDate?.toISOString(),
      DueDate: options.dueDate?.toISOString(),
      Progress: options.progress,
      OperationId: options.operationId,
      // User-defined keys — attached unchanged (no case conversion);
      // undefined fields are dropped during serialization like the rest.
      Output: options.outputData,
      Analytics: options.analytics
    };

    // SetTransactionResult returns no content.
    await this.post<void>(
      QUEUE_ENDPOINTS.SET_TRANSACTION_RESULT(itemId),
      { transactionResult },
      { headers }
    );
  }

  /**
   * Resolves a queue ID to the queue's name.
   */
  private async resolveQueueName(queueId: number, headers: Record<string, string>): Promise<string> {
    const response = await this.get<{ Name: string }>(
      QUEUE_ENDPOINTS.GET_BY_ID(queueId),
      { headers, params: { '$select': 'Name' } }
    );
    return response.data.Name;
  }
}
