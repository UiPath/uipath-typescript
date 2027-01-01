import { ValidationError } from '../../core/errors';
import { BaseService } from '../base';
import { type EntityResource, isEntityResource } from '@/resources';
import { EntityServiceModel, EntityGetResponse, createEntityWithMethods } from '../../models/data-fabric/entities.models';
import {
  EntityGetRecordsByIdOptions,
  EntityGetAllRecordsOptions,
  EntityGetRecordByIdOptions,
  EntityGetRecordByNameOptions,
  EntityInsertOptions,
  EntityInsertRecordOptions,
  EntityBatchInsertOptions,
  EntityInsertRecordsOptions,
  EntityInsertResponse,
  EntityBatchInsertResponse,
  EntityUpdateRecordOptions,
  EntityUpdateRecordResponse,
  EntityUpdateRecordsOptions,
  EntityUpdateResponse,
  EntityDeleteRecordsOptions,
  EntityDeleteResponse,
  EntityUpsertOptions,
  EntityUpsertResponse,
  EntityQueryMemberRecordsOptions,
  EntityUpdateRecordByKeyOptions,
  EntityUpdateRecordByKeyResponse,
  EntityDeleteMemberRecordOptions,
  EntityDeleteMemberRecordResponse,
  EntityRecord,
  RawEntityGetResponse,
  FieldMetaData,
  EntityFileType,
  EntityUploadAttachmentOptions,
  EntityUploadAttachmentResponse,
  EntityDownloadAttachmentOptions,
  EntityDeleteAttachmentOptions,
  EntityDeleteAttachmentResponse,
  EntityQueryRecordsOptions,
  EntityJoin,
  JoinType,
  EntityImportRecordsResponse,
  EntityImportRecordsByIdOptions,
  EntityCreateOptions,
  EntityCreateFieldOptions,
  EntityFieldDataType,
  EntityType,
  EntityGetAllOptions,
  EntityGetByIdOptions,
  EntityGetByNameOptions,
  EntityDeleteByIdOptions,
  EntityDeleteRecordByIdOptions,
  EntityUpdateByIdOptions,
  EntityRef,
  SqlType,
  FieldDisplayType,
  ReferenceType,
  EntityClass,
  EntityCreateExternalSource,
  EntityCreateExternalField,
  EntityCloneRequest,
  EntityCloneJob,
  EntityCloneJobState,
  EntityCloneMode,
  EntityCloneScopeType,
} from '@/models/data-fabric/entities.types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../utils/pagination/types';
import { PaginationType } from '../../utils/pagination/internal-types';
import { PaginationHelpers } from '../../utils/pagination/helpers';
import { ENTITY_PAGINATION, ENTITY_OFFSET_PARAMS, HTTP_METHODS } from '../../utils/constants/common';
import { DATA_FABRIC_ENDPOINTS, DATA_FABRIC_TENANT_FOLDER_ID } from '../../utils/constants/endpoints';
import { FOLDER_KEY, RESPONSE_TYPES } from '../../utils/constants/headers';
import { createHeaders } from '../../utils/http/headers';
import { createParams } from '../../utils/http/params';
import { transformData } from '../../utils/transform';
import {
  EntityFieldTypeMap,
  EntityMap,
  EntitySchemaFieldTypeMap,
  FieldDisplayTypeToDataType,
  ENTITY_FIELD_CONSTRAINT_DEFAULTS,
  ENTITY_FIELD_CONSTRAINT_SPEC,
  ENTITY_TYPE_IDS,
  MAX_QUERY_JOINS,
  EntityClassToIdMap,
} from '../../models/data-fabric/entities.constants';
import { FieldSchemaPayload, SqlFieldType, EntityFieldConstraint, ResolvedReferenceMeta, EntityJoinPayload, FederatedUpsertParts, FederatedUpdateDeltas, RawEntityCloneJob } from '../../models/data-fabric/entities.internal-types';
import { track } from '../../core/telemetry';
import { PUBLIC_APP_ENDPOINTS } from '../../core/http/public-app-client';
import { resolveOverride } from '../../utils/overrides/resolve-override';

/** Wire values for join types on the name-based multi-entity query route. */
const JOIN_TYPE_WIRE: Record<JoinType, EntityJoinPayload['type']> = {
  [JoinType.LeftJoin]: 'LEFT',
  [JoinType.InnerJoin]: 'INNER',
};

/** Qualify `field` with `entityName` unless the caller already qualified it. */
const qualifyJoinField = (entityName: string, field: string): string =>
  field.includes('.') ? field : `${entityName}.${field}`;

/**
 * Translate the public {@link EntityJoin} shape to the multi-entity query wire
 * contract ({@link EntityJoinPayload}) with entity-qualified join keys.
 */
function toWireJoin(join: EntityJoin, baseEntityName: string): EntityJoinPayload {
  return {
    type: JOIN_TYPE_WIRE[join.joinType ?? JoinType.LeftJoin],
    entity: join.relatedEntityName,
    on: {
      left: qualifyJoinField(join.entityName ?? baseEntityName, join.joinFieldName),
      right: qualifyJoinField(join.relatedEntityName, join.relatedFieldName),
    },
  };
}

/** Name of the external object a Federated source reads from (wire shape). */
function externalSourceObjectName(source: Record<string, unknown>): string | undefined {
  return (source.externalObjectDetail as Record<string, unknown> | undefined)?.externalObjectName as string | undefined;
}

/** Internal column name of a Federated source field (wire shape uses `fieldDefinition`). */
function externalSourceFieldName(field: Record<string, unknown>): string | undefined {
  const def = field.fieldDefinition as Record<string, unknown> | undefined;
  return (def?.name ?? def?.Name) as string | undefined;
}

/** External field name a Federated source field is mapped to (what joins reference). */
function externalSourceMappedName(field: Record<string, unknown>): string | undefined {
  const m = (field.externalFieldMappingDetail ?? field.ExternalFieldMappingDetail) as Record<string, unknown> | undefined;
  return (m?.externalFieldName ?? m?.ExternalFieldName) as string | undefined;
}

/** Connection id that identifies a Federated source: a connector `connectionId`, or the
 * `entityId` for a native (entity-backed) source (matching how joins carry it). */
function sourceConnId(s: Record<string, unknown>): string | undefined {
  const ext = s.externalConnectionDetail as Record<string, unknown> | undefined;
  const nat = s.nativeConnectionDetail as Record<string, unknown> | undefined;
  return (ext?.connectionId as string | undefined) ?? (nat?.entityId as string | undefined);
}

/**
 * Carries an existing source forward for the upsert. The only reshaping the write needs
 * is defaulting `fieldDisplayType`/`description` on each field definition: the GET omits
 * them, but the upsert requires `fieldDisplayType` (a missing one fails the source's field
 * validation and surfaces as a misleading join-dependency error). Server-managed identity
 * fields round-trip harmlessly, so everything else is kept as-is.
 */
function carryForwardSource(source: Record<string, unknown>): Record<string, unknown> {
  const fields = ((source.fields as Array<Record<string, unknown>> | undefined) ?? []).map(f => {
    const fieldDefinition: Record<string, unknown> = { ...(f.fieldDefinition as Record<string, unknown> | undefined) };
    if (fieldDefinition.fieldDisplayType === undefined && fieldDefinition.FieldDisplayType === undefined) {
      fieldDefinition.fieldDisplayType = FieldDisplayType.Basic;
    }
    if (fieldDefinition.description === undefined && fieldDefinition.Description === undefined) {
      fieldDefinition.description = '';
    }
    return { ...f, fieldDefinition };
  });
  return { ...source, fields };
}

/**
 * Applies the runtime resource-overrides table to a design-time entity name. Data Fabric does
 * not accept a `folderPath` header, so the redirect's `folderPath` field is intentionally ignored
 * — only the redirected `name` is used. Unscoped `entity.<name>` publisher keys still match.
 *
 * Deliberately not named `resolveEntityName` to avoid colliding with the class-private async
 * lookup `EntityService.resolveEntityName(id, folderKey)` (id → name via `GET_BY_ID`).
 */
function applyEntityNameOverride(entityName: string): string {
  const override = resolveOverride('Entity', entityName);
  return override?.name ?? entityName;
}

/** A path segment that URL parsing resolves away, encoded or not. */
const DOT_SEGMENT = /^(\.|%2e){1,2}$/i;

/** How the record query routes page. */
const RECORD_QUERY_PAGINATION = {
  paginationType: PaginationType.OFFSET,
  itemsField: ENTITY_PAGINATION.ITEMS_FIELD,
  totalCountField: ENTITY_PAGINATION.TOTAL_COUNT_FIELD,
  paginationParams: {
    pageSizeParam: ENTITY_OFFSET_PARAMS.PAGE_SIZE_PARAM,
    offsetParam: ENTITY_OFFSET_PARAMS.OFFSET_PARAM,
    countParam: ENTITY_OFFSET_PARAMS.COUNT_PARAM
  }
};

/**
 * Unwraps an {@link EntityRef} into the identifier and which Data Fabric route to hit.
 * Data Fabric exposes parallel by-id and by-name record/attachment routes, so a ref maps
 * to a direct endpoint switch — this is a synchronous check, not a lookup call.
 *
 * The `{name}` branch is routed through {@link applyEntityNameOverride} so a runtime override
 * redirects the design-time entity name to the target before it becomes part of the URL.
 */
function unwrapEntityRef(entityRef: EntityRef, callerLabel: string): { byId: boolean; identifier: string } {
  const { id, name } = (entityRef ?? {}) as { id?: string; name?: string };
  if (id && name) {
    throw new ValidationError({
      message: `${callerLabel}: entityRef must supply exactly one of 'id' or 'name', not both.`,
    });
  }
  if (id) {
    return { byId: true, identifier: id };
  }
  if (name) {
    return { byId: false, identifier: applyEntityNameOverride(name) };
  }
  throw new ValidationError({
    message: `${callerLabel}: entityRef must supply exactly one of 'id' or 'name'.`,
  });
}

/** Map the clone-job wire shape to the public type, renaming `createdAt` to `createdTime`. */
function toEntityCloneJob(raw: RawEntityCloneJob): EntityCloneJob {
  return {
    jobId: raw.jobId,
    state: raw.state as EntityCloneJobState,
    createdTime: raw.createdAt,
    failureReasonCode: raw.failureReasonCode,
    failurePhase: raw.failurePhase,
    failureMessage: raw.failureMessage,
  };
}

/**
 * Service for interacting with the Data Fabric Entity API
 */
export class EntityService extends BaseService implements EntityServiceModel {
  @track('Entities.GetById')
  async getById(id: string, options?: EntityGetByIdOptions): Promise<EntityGetResponse> {
    return this.fetchEntityMetadata(DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(id), options?.folderKey);
  }

  getByName(entityName: string, options?: EntityGetByNameOptions): Promise<EntityGetResponse>;
  getByName(entity: EntityResource, options?: EntityGetByNameOptions): Promise<EntityGetResponse>;
  @track('Entities.GetByName')
  async getByName(nameOrHandle: string | EntityResource, options?: EntityGetByNameOptions): Promise<EntityGetResponse> {
    const entityName = isEntityResource(nameOrHandle) ? nameOrHandle.name : nameOrHandle;
    return this.fetchEntityMetadata(DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(applyEntityNameOverride(entityName)), options?.folderKey);
  }

  @track('Entities.GetAllRecords')
  async getAllRecords<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(
    entityId: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  > {
    return this.getRecordsImpl<T>(true, entityId, options);
  }

  @track('Entities.GetRecordsByName')
  async getRecordsByName<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(
    entityName: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  > {
    return this.getRecordsImpl<T>(false, this.publicApp ? entityName : applyEntityNameOverride(entityName), options);
  }

  @track('Entities.GetRecordById')
  async getRecordById(
    entityId: string,
    recordId: string,
    options: EntityGetRecordByIdOptions = {}
  ): Promise<EntityRecord> {
    return this.getRecordImpl(true, entityId, recordId, options);
  }

  @track('Entities.GetRecordByName')
  async getRecordByName(
    entityName: string,
    recordId: string,
    options: EntityGetRecordByNameOptions = {}
  ): Promise<EntityRecord> {
    return this.getRecordImpl(false, this.publicApp ? entityName : applyEntityNameOverride(entityName), recordId, options);
  }

  @track('Entities.InsertRecord')
  async insertRecord(entityRef: EntityRef, data: Record<string, any>, options: EntityInsertRecordOptions = {}): Promise<EntityInsertResponse> {
    if (this.publicApp) {
      const { name } = (entityRef ?? {}) as { name?: string };
      if (!name) {
        throw new ValidationError({ message: 'Entities.insertRecord: a public app reaches an entity by its binding name (`{ name }`), not by id.' });
      }
      return this.insertRecordImpl(false, name, data, options);
    }
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.insertRecord');
    return this.insertRecordImpl(byId, identifier, data, options);
  }

  @track('Entities.InsertRecordById')
  async insertRecordById(id: string, data: Record<string, any>, options: EntityInsertRecordOptions = {}): Promise<EntityInsertResponse> {
    return this.insertRecordImpl(true, id, data, options);
  }

  @track('Entities.InsertRecords')
  async insertRecords(entityRef: EntityRef, data: Record<string, any>[], options: EntityInsertRecordsOptions = {}): Promise<EntityBatchInsertResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.insertRecords');
    return this.insertRecordsImpl(byId, identifier, data, options);
  }

  @track('Entities.InsertRecordsById')
  async insertRecordsById(id: string, data: Record<string, any>[], options: EntityInsertRecordsOptions = {}): Promise<EntityBatchInsertResponse> {
    return this.insertRecordsImpl(true, id, data, options);
  }

  @track('Entities.UpdateRecord')
  async updateRecord(entityRef: EntityRef, recordId: string, data: Record<string, any>, options: EntityUpdateRecordOptions = {}): Promise<EntityUpdateRecordResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.updateRecord');
    return this.updateRecordImpl(byId, identifier, recordId, data, options);
  }

  @track('Entities.UpdateRecordById')
  async updateRecordById(entityId: string, recordId: string, data: Record<string, any>, options: EntityUpdateRecordOptions = {}): Promise<EntityUpdateRecordResponse> {
    return this.updateRecordImpl(true, entityId, recordId, data, options);
  }

  @track('Entities.UpdateRecords')
  async updateRecords(entityRef: EntityRef, data: EntityRecord[], options: EntityUpdateRecordsOptions = {}): Promise<EntityUpdateResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.updateRecords');
    return this.updateRecordsImpl(byId, identifier, data, options);
  }

  @track('Entities.UpdateRecordsById')
  async updateRecordsById(id: string, data: EntityRecord[], options: EntityUpdateRecordsOptions = {}): Promise<EntityUpdateResponse> {
    return this.updateRecordsImpl(true, id, data, options);
  }

  @track('Entities.Upsert')
  async upsert(
    entityRef: EntityRef,
    data: Record<string, any>,
    options: EntityUpsertOptions = {}
  ): Promise<EntityUpsertResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.upsert');
    // The route is name-only, so an id ref costs a lookup.
    const entityName = byId ? await this.resolveEntityName(identifier, options.folderKey) : identifier;
    return this.upsertImpl(entityName, data, options);
  }

  @track('Entities.UpdateRecordByKey')
  async updateRecordByKey(
    entityRef: EntityRef,
    key: string,
    data: Record<string, any>,
    options?: EntityUpdateRecordByKeyOptions
  ): Promise<EntityUpdateRecordByKeyResponse> {
    this.requireValues('Entities.updateRecordByKey', { key });
    const entityName = await this.resolveRefName(entityRef, 'Entities.updateRecordByKey', options?.folderKey);
    // Returned as sent: record keys are the entity's own schema.
    const response = await this.post<EntityUpdateRecordByKeyResponse>(
      DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_KEY(entityName, key),
      data,
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) }
    );
    return response.data;
  }

  @track('Entities.QueryMemberRecords')
  async queryMemberRecords<T extends EntityQueryMemberRecordsOptions = EntityQueryMemberRecordsOptions>(
    entityRef: EntityRef,
    memberName: string,
    options?: T
  ): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<EntityRecord> : NonPaginatedResponse<EntityRecord>> {
    this.requireValues('Entities.queryMemberRecords', { memberName });
    const entityName = await this.resolveRefName(entityRef, 'Entities.queryMemberRecords', options?.folderKey);
    // folderKey is header-only
    const { folderKey, ...rest } = options ?? {};
    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint: () => DATA_FABRIC_ENDPOINTS.ENTITY.MEMBER.QUERY(entityName, memberName),
      method: HTTP_METHODS.POST,
      headers: createHeaders({ [FOLDER_KEY]: folderKey }),
      pagination: RECORD_QUERY_PAGINATION,
      excludeFromPrefix: ['filterGroup', 'sortOptions']
    }, options === undefined ? undefined : (rest as T));
  }

  @track('Entities.DeleteMemberRecord')
  async deleteMemberRecord(
    entityRef: EntityRef,
    memberName: string,
    recordId: string,
    options?: EntityDeleteMemberRecordOptions
  ): Promise<EntityDeleteMemberRecordResponse> {
    this.requireValues('Entities.deleteMemberRecord', { memberName, recordId });
    const entityName = await this.resolveRefName(entityRef, 'Entities.deleteMemberRecord', options?.folderKey);
    const response = await this.delete<EntityDeleteMemberRecordResponse>(
      DATA_FABRIC_ENDPOINTS.ENTITY.MEMBER.DELETE_RECORD(entityName, memberName, recordId),
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) }
    );
    return response.data;
  }

  @track('Entities.DeleteRecords')
  async deleteRecords(entityRef: EntityRef, recordIds: string[], options: EntityDeleteRecordsOptions = {}): Promise<EntityDeleteResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.deleteRecords');
    return this.deleteRecordsImpl(byId, identifier, recordIds, options);
  }

  @track('Entities.DeleteRecordsById')
  async deleteRecordsById(id: string, recordIds: string[], options: EntityDeleteRecordsOptions = {}): Promise<EntityDeleteResponse> {
    return this.deleteRecordsImpl(true, id, recordIds, options);
  }

  @track('Entities.DeleteRecord')
  async deleteRecord(entityRef: EntityRef, recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.deleteRecord');
    return this.deleteRecordImpl(byId, identifier, recordId, options);
  }

  @track('Entities.DeleteRecordById')
  async deleteRecordById(entityId: string, recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void> {
    return this.deleteRecordImpl(true, entityId, recordId, options);
  }

  @track('Entities.GetAll')
  async getAll(options?: EntityGetAllOptions): Promise<EntityGetResponse[]> {
    // Tenant-only by default via the tenant-marker folder key (v3 has no other tenant filter);
    // includeFolderEntities opts into cross-scope. folderKey wins over includeFolderEntities.
    const folderKey = options?.folderKey
      ?? (options?.includeFolderEntities ? undefined : DATA_FABRIC_TENANT_FOLDER_ID);

    const response = await this.get<RawEntityGetResponse[]>(
      DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
      { headers: createHeaders({ [FOLDER_KEY]: folderKey }) }
    );
    
    // Apply transformations
    const entities = response.data.map(entity => {
      // Transform each entity
      const metadata = transformData(entity as RawEntityGetResponse, EntityMap);
      this.applyFieldMappings(metadata);
      // Attach entity methods
      return createEntityWithMethods(metadata, this);
    });
    
    return entities;
  }

  @track('Entities.QueryRecords')
  async queryRecords<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(
    entityRef: EntityRef,
    options?: T
  ): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<EntityRecord> : NonPaginatedResponse<EntityRecord>> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.queryRecords');
    return this.queryRecordsImpl<T>(byId, identifier, options);
  }

  @track('Entities.QueryRecordsById')
  async queryRecordsById<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(
    id: string,
    options?: T
  ): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<EntityRecord> : NonPaginatedResponse<EntityRecord>> {
    return this.queryRecordsImpl<T>(true, id, options);
  }

  @track('Entities.ImportRecords')
  async importRecords(entityRef: EntityRef, file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.importRecords');
    return this.importRecordsImpl(byId, identifier, file, options);
  }

  @track('Entities.ImportRecordsById')
  async importRecordsById(id: string, file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse> {
    return this.importRecordsImpl(true, id, file, options);
  }

  @track('Entities.DownloadAttachment')
  async downloadAttachment(entityRef: EntityRef, recordId: string, fieldName: string, options?: EntityDownloadAttachmentOptions): Promise<Blob> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.downloadAttachment');
    const response = await this.get<Blob>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.DOWNLOAD_ATTACHMENT(identifier, recordId, fieldName)
        : DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(identifier, recordId, fieldName),
      {
        responseType: RESPONSE_TYPES.BLOB,
        headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }),
      }
    );

    return response.data;
  }

  @track('Entities.UploadAttachment')
  async uploadAttachment(entityRef: EntityRef, recordId: string, fieldName: string, file: EntityFileType, options?: EntityUploadAttachmentOptions): Promise<EntityUploadAttachmentResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.uploadAttachment');
    const formData = new FormData();
    if (file instanceof Uint8Array) {
      formData.append('file', new Blob([file.buffer as ArrayBuffer]));
    } else {
      formData.append('file', file);
    }

    const params = createParams({ expansionLevel: options?.expansionLevel });

    const response = await this.post<EntityUploadAttachmentResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.UPLOAD_ATTACHMENT(identifier, recordId, fieldName)
        : DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(identifier, recordId, fieldName),
      formData,
      {
        params,
        headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }),
      }
    );

    return response.data;
  }

  @track('Entities.DeleteAttachment')
  async deleteAttachment(entityRef: EntityRef, recordId: string, fieldName: string, options?: EntityDeleteAttachmentOptions): Promise<EntityDeleteAttachmentResponse> {
    const { byId, identifier } = unwrapEntityRef(entityRef, 'Entities.deleteAttachment');
    const response = await this.delete<EntityDeleteAttachmentResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_ATTACHMENT(identifier, recordId, fieldName)
        : DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(identifier, recordId, fieldName),
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) },
    );

    return response.data;
  }

  async getRecordsById<T extends EntityGetRecordsByIdOptions = EntityGetRecordsByIdOptions>(
    entityId: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  > {
    return this.getAllRecords(entityId, options);
  }

  async insertById(id: string, data: Record<string, any>, options: EntityInsertOptions = {}): Promise<EntityInsertResponse> {
    return this.insertRecordById(id, data, options);
  }

  async batchInsertById(id: string, data: Record<string, any>[], options: EntityBatchInsertOptions = {}): Promise<EntityBatchInsertResponse> {
    return this.insertRecordsById(id, data, options);
  }

  @track('Entities.Create')
  async create(name: string, fields: EntityCreateFieldOptions[], options?: EntityCreateOptions): Promise<string> {
    const opts = options ?? {};
    // entityClassId is only sent when a class is explicitly chosen — native creates
    // stay byte-identical to the legacy shape (no discriminator).
    let entityClassId: number | undefined;
    if (opts.entityClass !== undefined) {
      entityClassId = EntityClassToIdMap[opts.entityClass];
      if (entityClassId === undefined) {
        throw new ValidationError({
          message: `entityClass '${opts.entityClass}' is not creatable. Use EntityClass.Native or EntityClass.Federated.`,
        });
      }
    }
    if (opts.entityClass === EntityClass.Federated && !opts.externalFields?.length) {
      throw new ValidationError({
        message: 'Federated entities require at least one external source in `externalFields`.',
      });
    }
    const fieldPayloads = await this.buildFieldsWithReferenceMeta(fields);
    const externalFields = await this.buildExternalSourcesPayload(opts.externalFields);
    const payload = {
      ...(opts.description !== undefined && { description: opts.description }),
      displayName: opts.displayName ?? name,
      entityDefinition: {
        name,
        fields: fieldPayloads,
        folderId: opts.folderKey ?? DATA_FABRIC_TENANT_FOLDER_ID,
        isRbacEnabled: opts.isRbacEnabled ?? false,
        isInsightsEnabled: opts.isAnalyticsEnabled ?? false,
        externalFields,
        ...(entityClassId !== undefined && { entityClassId }),
        ...(opts.sourceJoinConditionDetails !== undefined && { sourceJoinConditionDetails: opts.sourceJoinConditionDetails }),
      },
    };
    const response = await this.post<string>(
      DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
      payload,
      { headers: createHeaders({ [FOLDER_KEY]: opts.folderKey }) },
    );
    return response.data;
  }

  @track('Entities.Clone')
  async clone(request: EntityCloneRequest): Promise<EntityCloneJob> {
    const targetFolderKey = request.target?.scopeType === EntityCloneScopeType.Folder
      ? request.target.folderKey?.trim()
      : undefined;
    if (!targetFolderKey) {
      throw new ValidationError({
        message: 'clone requires a folder-scoped target with a non-empty folderKey.',
      });
    }
    if (!request.entityIds?.length) {
      throw new ValidationError({
        message: 'clone requires at least one entity id in entityIds.',
      });
    }
    // The SDK surfaces the user-facing `folderKey`; the clone API wire shape expects `folderId`.
    const sourceFolderKey = request.source?.folderKey?.trim();
    const payload = {
      source: {
        scopeType: request.source.scopeType,
        ...(sourceFolderKey && { folderId: sourceFolderKey }),
      },
      target: { scopeType: request.target.scopeType, folderId: targetFolderKey },
      entityIds: request.entityIds,
      options: { mode: request.options?.mode ?? EntityCloneMode.SchemaAndData },
    };
    const response = await this.post<RawEntityCloneJob>(DATA_FABRIC_ENDPOINTS.ENTITY.CLONE, payload);
    return toEntityCloneJob(response.data);
  }

  @track('Entities.GetCloneJob')
  async getCloneJob(jobId: string): Promise<EntityCloneJob> {
    const trimmedJobId = jobId?.trim();
    if (!trimmedJobId) {
      throw new ValidationError({ message: 'getCloneJob requires a non-empty job id.' });
    }
    const response = await this.get<RawEntityCloneJob>(DATA_FABRIC_ENDPOINTS.ENTITY.CLONE_JOB(trimmedJobId));
    return toEntityCloneJob(response.data);
  }

  @track('Entities.DeleteById')
  async deleteById(id: string, options?: EntityDeleteByIdOptions): Promise<void> {
    await this.delete(
      DATA_FABRIC_ENDPOINTS.ENTITY.DELETE(id),
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) },
    );
  }

  @track('Entities.UpdateById')
  async updateById(id: string, options?: EntityUpdateByIdOptions): Promise<void> {
    const opts = options ?? {};
    const hasFederatedChanges = !!(
      opts.addExternalSources?.length ||
      opts.removeExternalSources?.length ||
      opts.addExternalFields?.length ||
      opts.removeExternalFields?.length ||
      opts.addSourceJoins?.length ||
      opts.updateSourceJoin?.length ||
      opts.replaceSourceJoins !== undefined ||
      opts.updateExternalConnection?.length
    );
    const hasSchemaChanges = !!(opts.addFields?.length || opts.removeFields?.length || opts.updateFields?.length) || hasFederatedChanges;
    const hasMetadataChanges = opts.displayName !== undefined || opts.description !== undefined || opts.isRbacEnabled !== undefined;

    if (!hasSchemaChanges && !hasMetadataChanges) {
      throw new ValidationError({
        message: 'updateById requires at least one change — pass addFields, removeFields, updateFields, displayName, description, isRbacEnabled, or a federated source/join delta (addExternalSources, removeExternalSources, addExternalFields, removeExternalFields, addSourceJoins, updateSourceJoin, replaceSourceJoins, updateExternalConnection).',
      });
    }

    if (hasSchemaChanges) {
      await this.applySchemaUpdate(id, opts);
    }
    if (hasMetadataChanges) {
      await this.patch(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(id),
        {
          ...(opts.displayName !== undefined && { displayName: opts.displayName }),
          ...(opts.description !== undefined && { description: opts.description }),
          ...(opts.isRbacEnabled !== undefined && { isRbacEnabled: opts.isRbacEnabled }),
        },
        { headers: createHeaders({ [FOLDER_KEY]: opts.folderKey }) },
      );
    }
  }

  /**
   * Fetches the current entity schema, applies the field delta, then posts the full updated schema.
   *
   * @param entityId - UUID of the entity to update
   * @param options - Field changes to apply
   * @private
   */
  private async applySchemaUpdate(entityId: string, options: Pick<EntityUpdateByIdOptions, 'addFields' | 'removeFields' | 'updateFields' | 'folderKey'> & FederatedUpdateDeltas): Promise<void> {
    const folderHeaders = createHeaders({ [FOLDER_KEY]: options.folderKey });
    const entityResponse = await this.get<RawEntityGetResponse>(
      DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(entityId),
      { headers: folderHeaders },
    );
    const raw = entityResponse.data;

    // Carry forward existing non-system fields from GET response (skip system/primary-key
    // fields). Exclude external fields: on a Federated entity the GET flattens the external
    // source fields into `fields` too (isExternalField=true); they belong only under
    // `externalFields`, so reposting them here duplicates them and the upsert fails.
    let fields: FieldMetaData[] = (raw.fields ?? [])
      .filter(f => !f.isSystemField && !f.isPrimaryKey && !f.isExternalField);

    // Filter out removed fields
    if (options.removeFields?.length) {
      const existingNames = new Set(fields.map(f => f.name));
      const missing = options.removeFields.filter(r => !existingNames.has(r.name)).map(r => r.name);
      if (missing.length) {
        throw new ValidationError({
          message: `Cannot remove field(s) — no matching non-system field found for name(s): ${missing.join(', ')}.`,
        });
      }
      const removeSet = new Set(options.removeFields.map(r => r.name));
      fields = fields.filter(f => !removeSet.has(f.name));
    }

    // Apply per-field metadata updates (matched by field ID)
    if (options.updateFields?.length) {
      const existingIds = new Set(fields.map(f => f.id));
      const missing = options.updateFields.filter(u => !existingIds.has(u.id)).map(u => u.id);
      if (missing.length) {
        throw new ValidationError({
          message: `Cannot update field(s) — no matching non-system field found for id(s): ${missing.join(', ')}.`,
        });
      }
      const updateMap = new Map(options.updateFields.map(u => [u.id, u]));
      fields = fields.map(f => {
        const update = updateMap.get(f.id ?? '');
        if (!update) return f;
        const constraintUpdate = {
          ...(update.lengthLimit !== undefined && { lengthLimit: update.lengthLimit }),
          ...(update.maxValue !== undefined && { maxValue: update.maxValue }),
          ...(update.minValue !== undefined && { minValue: update.minValue }),
          ...(update.decimalPrecision !== undefined && { decimalPrecision: update.decimalPrecision }),
        };
        const hasConstraintUpdate = Object.keys(constraintUpdate).length > 0;
        if (hasConstraintUpdate) {
          if (!f.sqlType) {
            throw new ValidationError({
              message: `Cannot update constraints on field '${f.name}' (id: ${f.id}) — the field is missing sqlType metadata in the entity definition.`,
            });
          }
          this.validateFieldConstraints(this.resolveFieldDataType(f), update, f.name);
        }
        return {
          ...f,
          ...(update.displayName !== undefined && { displayName: update.displayName }),
          ...(update.description !== undefined && { description: update.description }),
          ...(update.isRequired !== undefined && { isRequired: update.isRequired }),
          ...(update.isUnique !== undefined && { isUnique: update.isUnique }),
          ...(update.isRbacEnabled !== undefined && { isRbacEnabled: update.isRbacEnabled }),
          ...(update.isEncrypted !== undefined && { isEncrypted: update.isEncrypted }),
          ...(update.isHiddenField !== undefined && { isHiddenField: update.isHiddenField }),
          ...(update.defaultValue !== undefined && { defaultValue: update.defaultValue }),
          ...(hasConstraintUpdate && f.sqlType && { sqlType: { ...f.sqlType, ...constraintUpdate } }),
        };
      });
    }

    const newFields: FieldSchemaPayload[] = [];
    if (options.addFields?.length) {
      newFields.push(...await this.buildFieldsWithReferenceMeta(options.addFields));
    }

    // Carry forward (and, for Federated entities, translate + apply deltas to) the
    // external sources and joins. Reposting the raw `externalFields` alone would drop
    // the joins and class discriminator — the v3 upsert is a full-definition replace.
    const federated = await this.buildFederatedUpsertParts(raw, options);

    await this.post(
      DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
      {
        displayName: raw.displayName,
        description: raw.description,
        entityDefinition: {
          id: entityId,
          name: raw.name,
          fields: [...fields, ...newFields],
          folderId: raw.folderId ?? DATA_FABRIC_TENANT_FOLDER_ID,
          isRbacEnabled: raw.isRbacEnabled ?? false,
          // `raw` is the untransformed GET response, so read the wire key `isInsightsEnabled`
          // directly (it is not on the public type, which exposes it as `isAnalyticsEnabled`).
          isInsightsEnabled: (raw as { isInsightsEnabled?: boolean }).isInsightsEnabled ?? false,
          externalFields: federated.externalFields,
          ...(federated.entityClassId !== undefined && { entityClassId: federated.entityClassId }),
          ...(federated.sourceJoinConditionDetails !== undefined && { sourceJoinConditionDetails: federated.sourceJoinConditionDetails }),
        },
      },
      { headers: folderHeaders },
    );
  }

  /**
   * Resolves an entity's name from its ID. Untracked internal helper — calling
   * the public `getById` from another `@track`-decorated method would emit
   * double telemetry (see conventions.md, delegation anti-pattern).
   *
   * @param id - Entity ID to resolve
   * @param folderKey - Optional folder key sent as the X-UIPATH-FolderKey header
   * @private
   */
  private async resolveEntityName(id: string, folderKey?: string): Promise<string> {
    const response = await this.get<RawEntityGetResponse>(
      DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(id),
      { headers: createHeaders({ [FOLDER_KEY]: folderKey }) }
    );
    return transformData(response.data, EntityMap).name;
  }

  /**
   * Translates a raw GET into the write-ready Federated parts, then applies any
   * source/join deltas. Joins arrive as `sourceJoinCriterias` (object/field IDs) and
   * are resolved to `sourceJoinConditionDetails` (object names + connection ids) using
   * each source's `externalObjectDetail.id` → connection map. `joinType` passes through
   * as-is (the API accepts both the string form and the numeric form).
   */
  private async buildFederatedUpsertParts(
    raw: RawEntityGetResponse,
    options: FederatedUpdateDeltas,
  ): Promise<FederatedUpsertParts> {
    // Carry forward current sources (only `fieldDisplayType`/`description` need defaulting).
    let externalFields: Array<Record<string, unknown>> = (raw.externalFields ?? []).map(s => carryForwardSource({ ...s } as Record<string, unknown>));
    let joins = this.translateSourceJoins(raw);
    const entityClassId = raw.entityClass ? EntityClassToIdMap[raw.entityClass] : undefined;

    // A source is identified by (object name, connection id) — object name alone is
    // ambiguous, since an entity may have two sources with the same object name on
    // different connections.
    const findSource = (ref: { sourceObjectName: string; sourceConnectionId: string }): Record<string, unknown> | undefined =>
      externalFields.find(s => externalSourceObjectName(s) === ref.sourceObjectName && sourceConnId(s) === ref.sourceConnectionId);
    const notFound = (action: string, ref: { sourceObjectName: string; sourceConnectionId: string }): ValidationError =>
      new ValidationError({ message: `Cannot ${action}: no source '${ref.sourceObjectName}' with connection '${ref.sourceConnectionId}' on the entity.` });

    if (options.replaceSourceJoins !== undefined && (options.addSourceJoins?.length || options.updateSourceJoin?.length)) {
      throw new ValidationError({ message: 'replaceSourceJoins sets the entity\'s complete join set, so it cannot be combined with addSourceJoins or updateSourceJoin.' });
    }

    if (options.addExternalSources?.length) {
      externalFields.push(...await this.buildExternalSourcesPayload(options.addExternalSources));
    }
    if (options.removeExternalSources?.length) {
      const removeKeys = new Set(options.removeExternalSources.map(r => `${r.sourceObjectName} ${r.sourceConnectionId}`));
      externalFields = externalFields.filter(s => !removeKeys.has(`${externalSourceObjectName(s) ?? ''} ${sourceConnId(s) ?? ''}`));
      joins = joins.filter(j =>
        !removeKeys.has(`${j.sourceObjectName as string} ${j.sourceObjectConnectionId as string}`) &&
        !removeKeys.has(`${j.relatedSourceObjectName as string} ${j.relatedSourceObjectConnectionId as string}`));
    }
    if (options.addExternalFields?.length) {
      for (const add of options.addExternalFields) {
        const src = findSource(add);
        if (!src) throw notFound('add fields', add);
        const builtFields = await this.buildExternalFieldsPayload(add.fields);
        const existing = (src.fields as Array<Record<string, unknown>> | undefined) ?? [];
        src.fields = [...existing, ...builtFields];
      }
    }
    if (options.removeExternalFields?.length) {
      for (const rem of options.removeExternalFields) {
        const src = findSource(rem);
        if (!src) throw notFound('remove fields', rem);
        const drop = new Set(rem.fieldNames);
        const all = (src.fields as Array<Record<string, unknown>> | undefined) ?? [];
        const dropExternal = new Set(all.filter(f => drop.has(externalSourceFieldName(f) ?? '')).map(f => externalSourceMappedName(f) ?? ''));
        src.fields = all.filter(f => !drop.has(externalSourceFieldName(f) ?? ''));
        joins = joins.filter(j =>
          !(j.sourceObjectName === rem.sourceObjectName && j.sourceObjectConnectionId === rem.sourceConnectionId && dropExternal.has(j.sourceJoinField as string)) &&
          !(j.relatedSourceObjectName === rem.sourceObjectName && j.relatedSourceObjectConnectionId === rem.sourceConnectionId && dropExternal.has(j.relatedSourceJoinField as string)));
      }
    }
    if (options.addSourceJoins?.length) {
      joins.push(...options.addSourceJoins.map(j => ({ ...j } as Record<string, unknown>)));
    }
    if (options.replaceSourceJoins !== undefined) {
      joins = options.replaceSourceJoins.map(j => ({ ...j } as Record<string, unknown>));
    }

    if (options.updateSourceJoin?.length) {
      for (const up of options.updateSourceJoin) {
        const join = joins.find(j =>
          j.sourceObjectName === up.sourceObjectName && j.sourceObjectConnectionId === up.sourceConnectionId &&
          j.relatedSourceObjectName === up.relatedSourceObjectName && j.relatedSourceObjectConnectionId === up.relatedSourceConnectionId);
        if (!join) throw new ValidationError({ message: `Cannot update join: no join between '${up.sourceObjectName}' (${up.sourceConnectionId}) and '${up.relatedSourceObjectName}' (${up.relatedSourceConnectionId}).` });
        if (up.sourceJoinField !== undefined) join.sourceJoinField = up.sourceJoinField;
        if (up.relatedSourceJoinField !== undefined) join.relatedSourceJoinField = up.relatedSourceJoinField;
      }
    }
    if (options.updateExternalConnection?.length) {
      for (const swap of options.updateExternalConnection) {
        const src = findSource(swap);
        if (!src) throw notFound('replace connection', swap);
        if (src.nativeConnectionDetail !== undefined) {
          throw new ValidationError({ message: `Cannot replace connection: source '${swap.sourceObjectName}' is a native (entity-backed) source, not a connector source.` });
        }
        const existingConn = src.externalConnectionDetail as Record<string, unknown> | undefined;
        src.externalConnectionDetail = {
          ...existingConn,
          connectionId: swap.newConnectionId,
          ...(swap.newElementInstanceId !== undefined && { elementInstanceId: swap.newElementInstanceId }),
          ...(swap.newFolderKey !== undefined && { folderKey: swap.newFolderKey }),
          ...(swap.newConnectionName !== undefined && { connectionName: swap.newConnectionName }),
        };
        const oldConnId = swap.sourceConnectionId;
        const newConnId = swap.newConnectionId;
        for (const j of joins) {
          if (j.sourceObjectName === swap.sourceObjectName && j.sourceObjectConnectionId === oldConnId) j.sourceObjectConnectionId = newConnId;
          if (j.relatedSourceObjectName === swap.sourceObjectName && j.relatedSourceObjectConnectionId === oldConnId) j.relatedSourceObjectConnectionId = newConnId;
        }
      }
    }

    externalFields = externalFields.map(s => ({
      ...s,
      externalObjectDetail: { ...(s.externalObjectDetail as Record<string, unknown>), isPrimarySource: false },
    }));

    return {
      externalFields,
      ...(entityClassId !== undefined && { entityClassId }),
      ...(joins.length > 0 && { sourceJoinConditionDetails: joins }),
    };
  }

  /**
   * Resolves read-shape `sourceJoinCriterias` (object/field IDs) into write-shape
   * `sourceJoinConditionDetails` (object names + connection ids). The connection id for a
   * source is its `externalConnectionDetail.connectionId` (external) or
   * `nativeConnectionDetail.entityId` (a Native source referencing another UiPath entity).
   */
  private translateSourceJoins(raw: RawEntityGetResponse): Array<Record<string, unknown>> {
    const byObjectId = new Map<string, { name?: string; connectionId?: string }>();
    for (const source of raw.externalFields ?? []) {
      const objectId = source.externalObjectDetail?.id;
      if (!objectId) continue;
      byObjectId.set(objectId, {
        name: source.externalObjectDetail?.externalObjectName,
        connectionId: source.externalConnectionDetail?.connectionId ?? source.nativeConnectionDetail?.entityId,
      });
    }
    return (raw.sourceJoinCriterias ?? []).map(join => {
      const src = byObjectId.get(join.sourceObjectId ?? '');
      const related = byObjectId.get(join.relatedSourceObjectId ?? '');
      return {
        sourceObjectName: src?.name,
        sourceJoinField: join.joinFieldName,
        sourceObjectConnectionId: src?.connectionId,
        joinType: join.joinType,
        relatedSourceObjectName: related?.name,
        relatedSourceJoinField: join.relatedSourceFieldName,
        relatedSourceObjectConnectionId: related?.connectionId,
      };
    });
  }

  /**
   * Orchestrates all field mapping transformations
   *
   * @param metadata - Entity metadata to transform
   * @private
   */
  private applyFieldMappings(metadata: RawEntityGetResponse): void {
    this.mapFieldTypes(metadata);
    this.mapExternalFields(metadata);
  }

  /**
   * Maps SQL field types to friendly EntityFieldTypes
   * 
   * @param metadata - Entity metadata with fields
   * @private
   */
  private mapFieldTypes(metadata: RawEntityGetResponse): void {
    if (!metadata.fields?.length) return;

    metadata.fields = metadata.fields.map(field => {
      // Rename sqlType to fieldDataType
      let transformedField = transformData(field, EntityMap);

      // Map field type: prefer fieldDisplayType for types that share SQL types (File, ChoiceSet, AutoNumber)
      if (transformedField.fieldDataType?.name) {
        const mapped = this.tryResolveFieldDataType(transformedField.fieldDisplayType, field.sqlType?.name);
        if (mapped) {
          transformedField.fieldDataType.name = mapped;
        }
      }

      this.transformNestedReferences(transformedField);

      return transformedField;
    });
  }

  /**
   * Resolves an {@link EntityFieldDataType} from a field's `fieldDisplayType` and
   * raw SQL type name. Prefers `fieldDisplayType` to disambiguate types that
   * share a SQL type (FILE, CHOICE_SET_*, AUTO_NUMBER, RELATIONSHIP); falls back
   * to the SQL-type-name mapping. Returns `undefined` if neither resolves.
   */
  private tryResolveFieldDataType(
    fieldDisplayType: FieldDisplayType | undefined,
    sqlTypeName: string | undefined,
  ): EntityFieldDataType | undefined {
    const displayMapped = fieldDisplayType ? FieldDisplayTypeToDataType[fieldDisplayType] : undefined;
    if (displayMapped) return displayMapped;
    return sqlTypeName ? EntityFieldTypeMap[sqlTypeName as SqlFieldType] : undefined;
  }

  /**
   * Transforms nested reference objects in field metadata
   */
  private transformNestedReferences(field: FieldMetaData): void {
    if (field.referenceEntity) {
      field.referenceEntity = transformData(field.referenceEntity, EntityMap);
    }
    if (field.referenceChoiceSet) {
      field.referenceChoiceSet = transformData(field.referenceChoiceSet, EntityMap);
    }
    if (field.referenceField?.definition) {
      field.referenceField.definition = transformData(field.referenceField.definition, EntityMap);
    }
  }

  /**
   * Maps external field names to consistent naming
   *
   * @param metadata - Entity metadata with externalFields
   * @private
   */
  private mapExternalFields(metadata: RawEntityGetResponse): void {
    if (!metadata.externalFields?.length) return;

    metadata.externalFields = metadata.externalFields.map(externalSource => {
      if (externalSource.fields?.length) {
        externalSource.fields = externalSource.fields.map(field => {
          const transformedField = transformData(field, EntityMap);
          if (transformedField.fieldMetaData) {
            transformedField.fieldMetaData = transformData(transformedField.fieldMetaData, EntityMap);
            this.transformNestedReferences(transformedField.fieldMetaData);
          }
          return transformedField;
        });
      }
      return externalSource;
    });
  }

  private async buildFieldsWithReferenceMeta(fields: EntityCreateFieldOptions[]): Promise<FieldSchemaPayload[]> {
    const metas = await Promise.all(fields.map(f => this.buildReferenceMeta(f)));
    return fields.map((f, i) => this.buildSchemaFieldPayload(f, metas[i]));
  }

  /** Builds the wire `fields` payload for a Federated source (field definition + mapping). */
  private async buildExternalFieldsPayload(
    fields?: EntityCreateExternalField[],
  ): Promise<Array<Record<string, unknown>>> {
    const list = fields ?? [];
    const fieldDefs = await this.buildFieldsWithReferenceMeta(list.map(f => f.field));
    return list.map((f, i) => ({
      fieldDefinition: fieldDefs[i],
      externalFieldMappingDetail: f.externalFieldMappingDetail,
    }));
  }

  /**
   * Builds the wire `externalFields` payload for a Federated entity. Each source's
   * internal columns run through the same {@link buildFieldsWithReferenceMeta} pipeline
   * as native fields (so `fieldDefinition` is identical to a native field), then pair
   * with their external mapping and source connection/object details.
   */
  private async buildExternalSourcesPayload(
    sources?: EntityCreateExternalSource[],
  ): Promise<Array<Record<string, unknown>>> {
    if (!sources?.length) return [];
    return Promise.all(sources.map(async source => ({
      fields: await this.buildExternalFieldsPayload(source.fields),
      externalObjectDetail: source.externalObjectDetail,
      ...(source.externalConnectionDetail !== undefined && { externalConnectionDetail: source.externalConnectionDetail }),
      ...(source.nativeConnectionDetail !== undefined && { nativeConnectionDetail: source.nativeConnectionDetail }),
    })));
  }

  // Choice-set targets resolve server-side by NAME (the API rejects cross-folder
  // refs with empty target name even when folderId is supplied), so the SDK
  // fetches the name once for each cross-folder choice-set field. Relationship
  // targets resolve by folderId — no lookup needed.
  private async buildReferenceMeta(field: EntityCreateFieldOptions): Promise<ResolvedReferenceMeta | undefined> {
    if (field.referenceFolderKey === undefined) return undefined;
    if (field.referenceEntityId === undefined && field.choiceSetId === undefined) return undefined;

    const folderId = field.referenceFolderKey;
    const meta: ResolvedReferenceMeta = {};

    if (field.referenceEntityId !== undefined) {
      meta.referenceEntity = { id: field.referenceEntityId, folderId };
    }
    if (field.choiceSetId !== undefined) {
      const lookupFolderKey = folderId === DATA_FABRIC_TENANT_FOLDER_ID ? undefined : folderId;
      const target = await this.get<RawEntityGetResponse>(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(field.choiceSetId),
        { headers: createHeaders({ [FOLDER_KEY]: lookupFolderKey }) },
      );
      meta.referenceChoiceSet = {
        id: field.choiceSetId,
        name: target.data.name,
        folderId,
        entityType: EntityType.ChoiceSet,
        entityTypeId: ENTITY_TYPE_IDS[EntityType.ChoiceSet],
      };
    }
    return meta;
  }

  /** Converts a user-facing EntityCreateFieldOptions to the raw API field payload */
  private buildSchemaFieldPayload(
    field: EntityCreateFieldOptions,
    refMeta?: ResolvedReferenceMeta,
  ): FieldSchemaPayload {
    const fieldType = field.type ?? EntityFieldDataType.STRING;
    this.validateFieldConstraints(fieldType, field, field.name);
    const isRelationship = fieldType === EntityFieldDataType.RELATIONSHIP;
    const isFile = fieldType === EntityFieldDataType.FILE;
    if (isRelationship && (!field.referenceEntityId || !field.referenceFieldId)) {
      throw new ValidationError({
        message: `Field '${field.name}' of type ${fieldType} requires both referenceEntityId and referenceFieldId (UUIDs of the target entity and field).`,
      });
    }
    const mapping = EntitySchemaFieldTypeMap[fieldType];
    // Prefer the resolved {id, name, folderId} body so cross-folder targets resolve
    // server-side; fall back to a bare {id} when no meta was fetched.
    const referenceEntityBody = refMeta?.referenceEntity ?? (field.referenceEntityId === undefined ? undefined : { id: field.referenceEntityId });
    const referenceChoiceSetBody = refMeta?.referenceChoiceSet;
    return {
      name: field.name,
      displayName: field.displayName ?? field.name,
      sqlType: {
        name: mapping.sqlTypeName,
        ...this.buildSqlTypeConstraints(fieldType, field),
      },
      fieldDisplayType: mapping.fieldDisplayType,
      description: field.description ?? '',
      isRequired: field.isRequired ?? false,
      isUnique: field.isUnique ?? false,
      isRbacEnabled: field.isRbacEnabled ?? false,
      isEncrypted: field.isEncrypted ?? false,
      isHiddenField: field.isHiddenField ?? false,
      ...(field.defaultValue !== undefined && { defaultValue: field.defaultValue }),
      ...(field.choiceSetId !== undefined && { choiceSetId: field.choiceSetId }),
      ...(isRelationship && { isForeignKey: true, referenceType: ReferenceType.ManyToOne }),
      ...(!isFile && referenceEntityBody !== undefined && { referenceEntity: referenceEntityBody }),
      ...(referenceChoiceSetBody !== undefined && { referenceChoiceSet: referenceChoiceSetBody }),
      ...(!isFile && field.referenceFieldId !== undefined && { referenceField: { id: field.referenceFieldId } }),
    };
  }

  /**
   * Derives the user-facing {@link EntityFieldDataType} for a field on the raw
   * API response. Throws if the field's `fieldDisplayType` and `sqlType.name`
   * are both unmappable.
   */
  private resolveFieldDataType(f: FieldMetaData): EntityFieldDataType {
    const mapped = this.tryResolveFieldDataType(f.fieldDisplayType, f.sqlType?.name);
    if (!mapped) {
      throw new ValidationError({
        message: `Cannot determine field type for '${f.name}' (id: ${f.id}) — sqlType '${f.sqlType?.name ?? '(missing)'}' and fieldDisplayType '${f.fieldDisplayType ?? '(missing)'}' are both unrecognized.`,
      });
    }
    return mapped;
  }

  /**
   * Validates that the user-supplied constraint properties on a field are
   * supported by the field's data type. Throws a `ValidationError` listing
   * any unsupported properties.
   */
  private validateFieldConstraints(
    type: EntityFieldDataType,
    field: Pick<EntityCreateFieldOptions, EntityFieldConstraint>,
    fieldName: string,
  ): void {
    const spec = ENTITY_FIELD_CONSTRAINT_SPEC[type] ?? {};
    const supported = Object.keys(spec) as EntityFieldConstraint[];
    const provided = Object.values(EntityFieldConstraint).filter(name => field[name] !== undefined);

    const unsupported = provided.filter(p => !(p in spec));
    if (unsupported.length > 0) {
      const allowedDesc = supported.length > 0 ? supported.join(', ') : 'none';
      throw new ValidationError({
        message: `Field '${fieldName}' of type ${type} does not accept ${unsupported.join(', ')}. Allowed constraints for this type: ${allowedDesc}.`,
      });
    }

    // Range check: each user-supplied constraint must be within its allowed bounds.
    for (const name of provided) {
      const range = spec[name];
      const value = field[name];
      if (range && value !== undefined && (value < range.min || value > range.max)) {
        throw new ValidationError({
          message: `Field '${fieldName}' of type ${type} has ${name} ${value} out of range [${range.min}, ${range.max}].`,
        });
      }
    }

    // Cross-field check: when both bounds are user-supplied in the same call,
    // minValue must be strictly less than maxValue.
    if (field.minValue !== undefined && field.maxValue !== undefined && field.minValue >= field.maxValue) {
      throw new ValidationError({
        message: `Field '${fieldName}' of type ${type} has minValue ${field.minValue} >= maxValue ${field.maxValue}. minValue must be strictly less than maxValue.`,
      });
    }
  }

  /**
   * Returns the sqlType constraint fields for a given field type.
   *
   * The API requires specific constraint properties to be set per SQL type;
   * without them the field is stored in an incomplete state, causing
   * "Field type cannot be changed" errors when the UI later tries to edit
   * advanced options. User-supplied values from `EntityCreateFieldOptions`
   * override the defaults where the type accepts overrides.
   */
  private buildSqlTypeConstraints(type: EntityFieldDataType, field: EntityCreateFieldOptions): Omit<SqlType, 'name'> {
    const defaults = ENTITY_FIELD_CONSTRAINT_DEFAULTS;
    switch (type) {
      case EntityFieldDataType.STRING:
        return { lengthLimit: field.lengthLimit ?? defaults.STRING_LENGTH_LIMIT };
      case EntityFieldDataType.MULTILINE_TEXT:
        return { lengthLimit: field.lengthLimit ?? defaults.MULTILINE_TEXT_LENGTH_LIMIT };
      case EntityFieldDataType.MULTILINE_MAX:
        return { lengthLimit: field.lengthLimit ?? defaults.MULTILINE_MAX_LENGTH_LIMIT };
      case EntityFieldDataType.DECIMAL:
        return {
          lengthLimit: defaults.DECIMAL_LENGTH_LIMIT,
          decimalPrecision: field.decimalPrecision ?? defaults.DECIMAL_PRECISION,
          maxValue: field.maxValue ?? defaults.NUMERIC_MAX_VALUE,
          minValue: field.minValue ?? defaults.NUMERIC_MIN_VALUE,
        };
      case EntityFieldDataType.BOOLEAN:
        return { lengthLimit: defaults.BOOLEAN_LENGTH_LIMIT };
      case EntityFieldDataType.DATE:
      case EntityFieldDataType.DATETIME_WITH_TZ:
        return { lengthLimit: defaults.DATE_LENGTH_LIMIT };
      case EntityFieldDataType.INTEGER:
      case EntityFieldDataType.BIG_INTEGER:
        return {
          maxValue: field.maxValue ?? defaults.NUMERIC_MAX_VALUE,
          minValue: field.minValue ?? defaults.NUMERIC_MIN_VALUE,
        };
      case EntityFieldDataType.FLOAT:
      case EntityFieldDataType.DOUBLE:
        return {
          decimalPrecision: field.decimalPrecision ?? defaults.DECIMAL_PRECISION,
          maxValue: field.maxValue ?? defaults.NUMERIC_MAX_VALUE,
          minValue: field.minValue ?? defaults.NUMERIC_MIN_VALUE,
        };
      case EntityFieldDataType.FILE:
      case EntityFieldDataType.RELATIONSHIP:
        // UNIQUEIDENTIFIER fixed lengthLimit (300)
        return { lengthLimit: defaults.UNIQUEIDENTIFIER_LENGTH_LIMIT };
      case EntityFieldDataType.CHOICE_SET_MULTIPLE:
        // CHOICE_SET_MULTIPLE fixed lengthLimit (4000)
        return { lengthLimit: defaults.CHOICE_SET_MULTIPLE_LENGTH_LIMIT };
      default:
        // UUID, CHOICE_SET_SINGLE, AUTO_NUMBER, DATETIME — (sqlType: { name })
        return {};
    }
  }

  private async fetchEntityMetadata(endpoint: string, folderKey?: string): Promise<EntityGetResponse> {
    const response = await this.get<RawEntityGetResponse>(
      endpoint,
      { headers: createHeaders({ [FOLDER_KEY]: folderKey }) }
    );
    const metadata = transformData(response.data as RawEntityGetResponse, EntityMap);
    this.applyFieldMappings(metadata);
    return createEntityWithMethods(metadata, this);
  }

  private getRecordsImpl<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(
    byId: boolean,
    identifier: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  > {
    // folderKey is header-only — destructure it out so PaginationHelpers doesn't serialise it
    // into the query string as $folderKey.
    const { folderKey, ...rest } = options ?? {};
    const downstreamOptions = options === undefined ? undefined : (rest as T);
    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint: () => byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.GET_ENTITY_RECORDS(identifier)
        : this.publicApp
          ? PUBLIC_APP_ENDPOINTS.ENTITY_RECORDS(identifier)
          : DATA_FABRIC_ENDPOINTS.ENTITY.GET_ENTITY_RECORDS_BY_NAME(identifier),
      headers: createHeaders({ [FOLDER_KEY]: folderKey }),
      pagination: {
        paginationType: PaginationType.OFFSET,
        itemsField: ENTITY_PAGINATION.ITEMS_FIELD,
        totalCountField: ENTITY_PAGINATION.TOTAL_COUNT_FIELD,
        paginationParams: {
          pageSizeParam: ENTITY_OFFSET_PARAMS.PAGE_SIZE_PARAM,
          offsetParam: ENTITY_OFFSET_PARAMS.OFFSET_PARAM,
          countParam: ENTITY_OFFSET_PARAMS.COUNT_PARAM
        }
      },
      excludeFromPrefix: ['expansionLevel'] // Don't add ODATA prefix to expansionLevel
    }, downstreamOptions);
  }

  private async getRecordImpl(
    byId: boolean,
    identifier: string,
    recordId: string,
    options: EntityGetRecordByIdOptions
  ): Promise<EntityRecord> {
    const params = createParams({ expansionLevel: options.expansionLevel });
    const response = await this.get<EntityRecord>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_ID(identifier, recordId)
        : this.publicApp
          ? PUBLIC_APP_ENDPOINTS.ENTITY_RECORD(identifier, recordId)
          : DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_NAME(identifier, recordId),
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async insertRecordImpl(byId: boolean, identifier: string, data: Record<string, any>, options: EntityInsertRecordOptions): Promise<EntityInsertResponse> {
    const params = createParams({ expansionLevel: options.expansionLevel });
    const response = await this.post<EntityInsertResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_ID(identifier)
        : this.publicApp
          ? PUBLIC_APP_ENDPOINTS.ENTITY_RECORDS(identifier)
          : DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_NAME(identifier),
      data,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async insertRecordsImpl(byId: boolean, identifier: string, data: Record<string, any>[], options: EntityInsertRecordsOptions): Promise<EntityBatchInsertResponse> {
    const params = createParams({ expansionLevel: options.expansionLevel, failOnFirst: options.failOnFirst });
    const response = await this.post<EntityBatchInsertResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_ID(identifier)
        : DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_NAME(identifier),
      data,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async updateRecordImpl(byId: boolean, identifier: string, recordId: string, data: Record<string, any>, options: EntityUpdateRecordOptions): Promise<EntityUpdateRecordResponse> {
    const params = createParams({ expansionLevel: options.expansionLevel });
    const response = await this.post<EntityUpdateRecordResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_RECORD_BY_ID(identifier, recordId)
        : DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_RECORD_BY_NAME(identifier, recordId),
      data,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async updateRecordsImpl(byId: boolean, identifier: string, data: EntityRecord[], options: EntityUpdateRecordsOptions): Promise<EntityUpdateResponse> {
    const params = createParams({ expansionLevel: options.expansionLevel, failOnFirst: options.failOnFirst });
    const response = await this.post<EntityUpdateResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_ID(identifier)
        : DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_NAME(identifier),
      data,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  /** Resolves an entity ref to a name for the routes that take only a name; an id ref costs a lookup. */
  private async resolveRefName(entityRef: EntityRef, callerLabel: string, folderKey?: string): Promise<string> {
    const { byId, identifier } = unwrapEntityRef(entityRef, callerLabel);
    this.requireValues(callerLabel, { entityName: identifier });
    return byId ? this.resolveEntityName(identifier, folderKey) : identifier;
  }

  /** Rejects path values that are empty, or that a URL parser would read as a move up the path. */
  private requireValues(callerLabel: string, values: Record<string, string>): void {
    for (const [name, value] of Object.entries(values)) {
      if (!value) throw new ValidationError({ message: `${name} is required for ${callerLabel}` });
      if (DOT_SEGMENT.test(value)) throw new ValidationError({ message: `${name} for ${callerLabel} cannot be '${value}'` });
    }
  }

  private async upsertImpl(
    entityName: string,
    data: Record<string, any>,
    options: EntityUpsertOptions
  ): Promise<EntityUpsertResponse> {
    const params = createParams({ expansionLevel: options.expansionLevel });
    // Returned as sent — the response is already camelCase.
    const response = await this.post<EntityUpsertResponse>(
      DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT_RECORD_BY_NAME(entityName),
      data,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async deleteRecordsImpl(byId: boolean, identifier: string, recordIds: string[], options: EntityDeleteRecordsOptions): Promise<EntityDeleteResponse> {
    const params = createParams({ failOnFirst: options.failOnFirst });
    const response = await this.post<EntityDeleteResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_BY_ID(identifier)
        : DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_BY_NAME(identifier),
      recordIds,
      { params, headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    return response.data;
  }

  private async deleteRecordImpl(byId: boolean, identifier: string, recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void> {
    await this.delete(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_ID(identifier, recordId)
        : DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_NAME(identifier, recordId),
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) },
    );
  }

  private async queryRecordsImpl<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(
    byId: boolean,
    identifier: string,
    options?: T
  ): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<EntityRecord> : NonPaginatedResponse<EntityRecord>> {
    if (options?.joins && options.joins.length > MAX_QUERY_JOINS) {
      throw new ValidationError({
        message: `A maximum of ${MAX_QUERY_JOINS} joins is supported per query (received ${options.joins.length})`,
      });
    }
    // The multi-entity query API rejects join queries without a projection;
    // surface that requirement client-side with an actionable message.
    if (options?.joins && options.joins.length > 0 && !options.selectedFields?.length && !options.aggregates?.length) {
      throw new ValidationError({
        message: 'Join queries require selectedFields or aggregates — reference fields as "<EntityName>.<FieldName>" (e.g. "Customer.name")',
      });
    }
    // The server's aggregates-only HAVING contract requires aggregates + groupBy;
    // surface that requirement client-side with an actionable message.
    if (options?.havingFilter && (!options.aggregates?.length || !options.groupBy?.length)) {
      throw new ValidationError({
        message: 'havingFilter requires aggregates and groupBy — conditions reference declared aggregate aliases; use filterGroup for row-level conditions',
      });
    }
    // folderKey is header-only; expansionLevel must be sent as a query param by PaginationHelpers.
    const { folderKey, expansionLevel, ...rest } = options ?? {};
    // The v3 by-id route rejects joins; resolve the name and address by name for join queries.
    let getEndpoint = () => byId
      ? DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_ID(identifier)
      : DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_NAME(identifier);
    if (options?.joins && options.joins.length > 0) {
      const baseEntityName = byId ? await this.resolveEntityName(identifier, folderKey) : identifier;
      (rest as Record<string, unknown>).joins = options.joins.map(join => toWireJoin(join, baseEntityName));
      getEndpoint = () => DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_NAME(baseEntityName);
    }
    const downstreamOptions = options === undefined ? undefined : (rest as T);
    return PaginationHelpers.getAll({
      serviceAccess: this.createPaginationServiceAccess(),
      getEndpoint,
      method: HTTP_METHODS.POST,
      headers: createHeaders({ [FOLDER_KEY]: folderKey }),
      queryParams: createParams({ expansionLevel }),
      pagination: RECORD_QUERY_PAGINATION,
      excludeFromPrefix: ['filterGroup', 'selectedFields', 'sortOptions', 'aggregates', 'groupBy', 'joins', 'havingFilter']
    }, downstreamOptions);
  }

  private async importRecordsImpl(byId: boolean, identifier: string, file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse> {
    const formData = new FormData();
    if (file instanceof Uint8Array) {
      formData.append('file', new Blob([file.buffer as ArrayBuffer]));
    } else {
      formData.append('file', file);
    }

    const response = await this.post<EntityImportRecordsResponse>(
      byId
        ? DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_ID(identifier)
        : DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_NAME(identifier),
      formData,
      { headers: createHeaders({ [FOLDER_KEY]: options?.folderKey }) },
    );

    return response.data;
  }

}
