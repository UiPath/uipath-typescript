import { PaginationOptions } from "../../utils/pagination/types";
import { ResourceRef } from "../common/types";
import { EntityFolderScopedOptions } from "./data-fabric.types";

// Re-export — canonical definition is in `./data-fabric.types`.
export type { EntityFolderScopedOptions };

/**
 * Selects an entity by exactly one identifier — `{ id }` (GUID) or `{ name }`.
 *
 * Operational record and attachment methods accept an `EntityRef` and route to the
 * matching Data Fabric by-id or by-name endpoint. See {@link ResourceRef}.
 */
export type EntityRef = ResourceRef<string>;

/**
 * Entity field data type names (SQL-level types returned by the API)
 */
export enum EntityFieldDataType {
  UUID = "UUID",
  STRING = "STRING",
  INTEGER = "INTEGER",
  DATETIME = "DATETIME",
  DATETIME_WITH_TZ = "DATETIME_WITH_TZ",
  DECIMAL = "DECIMAL",
  FLOAT = "FLOAT",
  DOUBLE = "DOUBLE",
  DATE = "DATE",
  BOOLEAN = "BOOLEAN",
  BIG_INTEGER = "BIG_INTEGER",
  MULTILINE_TEXT = "MULTILINE_TEXT",
  /**
   * Large multi-line text, up to a 128 KB byte budget (about 65,536 characters). The
   * Multi-line (Max) feature must be enabled for the tenant, otherwise creating the field or
   * adding it to an existing entity is rejected.
   *
   * Reads are not uniform, and only a single-record read by ID is guaranteed to return the
   * whole value. List and query return a bounded preview: the value itself when it is at most
   * 10,000 characters, its first 10,000 characters followed by `"...[Truncated]"` when longer,
   * or a size marker starting `"HasValue=true Length=N"`, sometimes with a trailing hint.
   * Which of those a tenant returns depends on its rollout state, so treat a preview as
   * opaque: do not parse or compare it, and never write it back, since that replaces the
   * stored value with the preview. An encrypted field always returns the marker
   * `"HasValue=true Encrypted=true"` and never content, on any tenant.
   *
   * The key is absent rather than null whenever there is no value to return: a null value on
   * any read, a join query, and insert/update responses. The field cannot be used in
   * `filterGroup`, `sortOptions`, or a join condition; those requests are rejected.
   */
  MULTILINE_MAX = "MULTILINE_MAX",
  FILE = "FILE",
  CHOICE_SET_SINGLE = "CHOICE_SET_SINGLE",
  CHOICE_SET_MULTIPLE = "CHOICE_SET_MULTIPLE",
  AUTO_NUMBER = "AUTO_NUMBER",
  RELATIONSHIP = "RELATIONSHIP",
}

/**
 * Represents a single entity record
 */
export interface EntityRecord {
  /**
   * Unique identifier for the record
   */
  Id: string;

  /**
   * Additional dynamic fields for the entity
   */
  [key: string]: any;
}

/**
 * Options for getting an entity by Id
 * @deprecated Use {@link EntityGetRecordByIdOptions} instead for better clarity on getting all records of an entity. This type will be removed in future versions.
 */
export type EntityGetRecordsByIdOptions = {
  /** Level of entity expansion (default: 0) */
  expansionLevel?: number;
} & PaginationOptions & EntityFolderScopedOptions;

/**
 * Options for getting all records of an entity
 */
export type EntityGetAllRecordsOptions = EntityGetRecordsByIdOptions;

/**
 * Options for getting a single entity record by entity ID and record ID
 */
export interface EntityGetRecordByIdOptions extends EntityFolderScopedOptions {
  /** Level of entity expansion (default: 0) */
  expansionLevel?: number;
}

/**
 * Options for getting a single entity record by entity name and record ID
 */
export interface EntityGetRecordByNameOptions extends EntityGetRecordByIdOptions {}

/**
 * Common options for entity operations that modify multiple records
 */
export interface EntityOperationOptions extends EntityFolderScopedOptions {
  /** Level of entity expansion (default: 0) */
  expansionLevel?: number;
  /** Whether to fail on first error (default: false) */
  failOnFirst?: boolean;
}

/**
 * Options for inserting a single record into an entity
 * @deprecated Use {@link EntityInsertRecordOptions} instead for better clarity on inserting a single record into an entity. This type will be removed in future versions.
 */
export interface EntityInsertOptions extends EntityFolderScopedOptions {
  /** Level of entity expansion (default: 0) */
  expansionLevel?: number;
}

/**
 * Options for inserting a single record into an entity
 */
export interface EntityInsertRecordOptions extends EntityInsertOptions {}

/**
 * Options for batch inserting data into an entity
 * @deprecated Use {@link EntityInsertRecordsOptions} instead for better clarity on inserting multiple records into an entity. This type will be removed in future versions.
 */
export interface EntityBatchInsertOptions extends EntityOperationOptions {}

/**
 * Options for inserting multiple records into an entity
 */
export interface EntityInsertRecordsOptions extends EntityOperationOptions {}

/**
 * Options for updating a single record in an entity
 */
export interface EntityUpdateRecordOptions extends EntityGetRecordByIdOptions {}

/**
 * Options for updating data in an entity
 * @deprecated Use {@link EntityUpdateRecordsOptions} instead for better clarity on updating records in an entity. This type will be removed in future versions.
 */
export interface EntityUpdateOptions extends EntityOperationOptions {}

/**
 * Options for updating data in an entity
 */
export interface EntityUpdateRecordsOptions extends EntityOperationOptions {}

/**
 * Options for deleting data from an entity
 * @deprecated Use {@link EntityDeleteRecordsOptions} instead for better clarity on deleting records from an entity. This type will be removed in future versions.
 */
export interface EntityDeleteOptions extends EntityFolderScopedOptions {
  /** Whether to fail on first error (default: false) */
  failOnFirst?: boolean;
}

/**
 * Options for deleting records in an entity
 */
export interface EntityDeleteRecordsOptions extends EntityDeleteOptions {}

export interface EntityDeleteRecordByIdOptions extends EntityFolderScopedOptions {}

export interface EntityImportRecordsByIdOptions extends EntityFolderScopedOptions {}


/**
 * Logical operator for combining query filter groups
 */
export enum LogicalOperator {
  /** Combine conditions with AND — all conditions must match */
  And = 0,
  /** Combine conditions with OR — any condition must match */
  Or = 1,
}

/**
 * Comparison operators for entity query filters.
 * Not all operators are valid for all field types.
 */
export enum QueryFilterOperator {
  Equals = '=',
  NotEquals = '!=',
  GreaterThan = '>',
  LessThan = '<',
  GreaterThanOrEqual = '>=',
  LessThanOrEqual = '<=',
  Contains = 'contains',
  NotContains = 'not contains',
  StartsWith = 'startswith',
  EndsWith = 'endswith',
  In = 'in',
  NotIn = 'not in',
}

/**
 * A single filter condition for querying entity records
 *
 * Values are always strings. For numeric or boolean fields, pass the string representation
 * (e.g., `"42"`, `"true"`). For `In` / `NotIn` operators, use {@link valueList} instead of `value`.
 */
export interface EntityQueryFilter {
  /** Name of the field to filter on */
  fieldName: string;
  /** Comparison operator */
  operator: QueryFilterOperator;
  /** Value to compare against (always a string; omit when using `valueList`) */
  value?: string;
  /** List of values for `in` / `not in` operators */
  valueList?: string[];
}

/**
 * A group of query filters combined with a logical operator
 */
export interface EntityQueryFilterGroup {
  /** Logical operator applied between filters in `queryFilters` (default: AND) */
  logicalOperator?: LogicalOperator;
  /** Logical operator applied between sibling filter groups (default: AND) */
  continueLogicalOperator?: LogicalOperator;
  /** Array of filter conditions */
  queryFilters?: EntityQueryFilter[];
  /** Nested filter groups for complex boolean expressions */
  filterGroups?: EntityQueryFilterGroup[];
}

/**
 * Sort option for query results
 */
export interface EntityQuerySortOption {
  /** Name of the field to sort by */
  fieldName: string;
  /** Whether to sort in descending order (default: false) */
  isDescending?: boolean;
}

/**
 * Aggregate functions supported by the Data Fabric query API.
 */
export enum EntityAggregateFunction {
  Count = 'COUNT',
  Sum = 'SUM',
  Avg = 'AVG',
  Min = 'MIN',
  Max = 'MAX',
}

/**
 * A single aggregate expression to apply during a query.
 *
 * Aggregate results are returned as fields on each item in the response,
 * keyed by `alias` when provided.
 */
export interface EntityAggregate {
  /** Aggregate function to apply */
  function: EntityAggregateFunction;
  /** Field to aggregate on. For `COUNT`, any non-null field works (typically `Id`). */
  field: string;
  /** Optional alias for the aggregate result column. */
  alias?: string;
}

/** Comparison operators supported in a {@link EntityHavingFilter} condition. */
export enum EntityHavingOperator {
  Equals = '=',
  NotEquals = '!=',
  GreaterThan = '>',
  GreaterThanOrEqual = '>=',
  LessThan = '<',
  LessThanOrEqual = '<=',
}

/**
 * One `HAVING` condition over a declared aggregate's result.
 *
 * Conditions reference aggregates by alias (aggregates-only): `aggregateAlias`
 * must match the `alias` of an entry in
 * {@link EntityQueryRecordsOptions.aggregates}. Row-level conditions belong in
 * `filterGroup`, which filters before grouping.
 */
export interface EntityHavingCondition {
  /** Alias of the declared aggregate this condition applies to. */
  aggregateAlias: string;
  /** Comparison operator. */
  operator: EntityHavingOperator;
  /**
   * Comparison value, as a string. Must parse as an integer for `COUNT` and as
   * a number for `SUM`/`AVG`; `MIN`/`MAX` values follow the aggregated field's type.
   */
  value: string;
}

/**
 * Post-aggregation filter (SQL `HAVING`) applied to grouped aggregate results.
 *
 * Requires `aggregates` and `groupBy` on the query. Supported for native entities
 * only; gated by the tenant's `enable-having-on-query` feature
 * flag — the server responds 400 when either doesn't hold. Maximum 5 conditions.
 */
export interface EntityHavingFilter {
  /** Logical operator between conditions (default: {@link LogicalOperator.And}). */
  logicalOperator?: LogicalOperator;
  /** Conditions over declared aggregate aliases. */
  aggregateFilters: EntityHavingCondition[];
}

/**
 * A single cross-entity JOIN clause for a structured query.
 *
 * A join pulls related records together by matching a field on the base (left)
 * entity (`joinFieldName`) to a field on a related (right) entity
 * (`relatedFieldName`). Pass one {@link EntityJoin} per related entity; supplying
 * several composes a multi-entity (multi-join) query. Up to 3 joins are
 * supported (the SDK throws a `ValidationError` for more), and all of them
 * must share the same {@link JoinType}.
 *
 * A join query must also set `selectedFields` or `aggregates` on
 * {@link EntityQueryRecordsOptions}, referencing fields as
 * `"<EntityName>.<FieldName>"` (e.g. `"Customer.Name"`) — bare field names
 * resolve only while unique across the joined entities. Result rows use the
 * same qualified keys; a LEFT join with no match omits the related entity's
 * keys. Joins are not supported on choice-set, relationship, file, encrypted,
 * or system fields, nor on folder-scoped entities. Naming a `MULTILINE_MAX` field in a
 * join condition is rejected; selecting one is allowed, but its key is omitted from the
 * result rows, so read the record by ID to get its value.
 *
 * @example
 * ```typescript
 * import { EntityJoin, JoinType } from '@uipath/uipath-typescript/entities';
 *
 * const join: EntityJoin = {
 *   entityName: "Order",
 *   joinType: JoinType.LeftJoin,
 *   joinFieldName: "customerId",
 *   relatedEntityName: "Customer",
 *   relatedFieldName: "Id",
 * };
 * ```
 */
export interface EntityJoin {
  /** Name of the base (left) entity that owns `joinFieldName`. Defaults to the queried entity; set it to anchor chained joins. */
  entityName?: string;
  /** Join type to apply (default: {@link JoinType.LeftJoin}). */
  joinType?: JoinType;
  /** Field on the base entity used as the join key. */
  joinFieldName: string;
  /** Name of the related (right) entity to join in. */
  relatedEntityName: string;
  /** Field on `relatedEntityName` matched against `joinFieldName`. */
  relatedFieldName: string;
}

/**
 * Options for querying entity records with filters, sorting, aggregates, and pagination.
 *
 * Use `pageSize`, `cursor`, or `jumpToPage` for SDK-managed pagination.
 * The SDK computes and manages offset parameters automatically.
 */
export type EntityQueryRecordsOptions = {
  /** Filter conditions to apply */
  filterGroup?: EntityQueryFilterGroup;
  /** List of field names to include in results (returns all fields if omitted) */
  selectedFields?: string[];
  /** Sort options for the results */
  sortOptions?: EntityQuerySortOption[];
  /** Level of entity expansion for related fields (default: 0) */
  expansionLevel?: number;
  /** Aggregate expressions (COUNT, SUM, AVG, MIN, MAX) to apply across the result set. */
  aggregates?: EntityAggregate[];
  /** Field names to group aggregate results by. */
  groupBy?: string[];
  /**
   * Post-aggregation filter on grouped results (SQL `HAVING`). Conditions
   * reference declared aggregate aliases; requires `aggregates` and `groupBy`.
   * See {@link EntityHavingFilter} for constraints.
   */
  havingFilter?: EntityHavingFilter;
  /**
   * Cross-entity joins. Each entry joins one related entity into the query;
   * supply several for a multi-join query. Requires `selectedFields` or
   * `aggregates` to be set. See {@link EntityJoin} for constraints and the
   * result-row key format.
   */
  joins?: EntityJoin[];
} & PaginationOptions & EntityFolderScopedOptions;

/**
 * Options for querying the records of a child entity through its root entity.
 */
export type EntityQueryMemberRecordsOptions = PaginationOptions & EntityFolderScopedOptions & {
  /** Filter conditions to apply */
  filterGroup?: EntityQueryFilterGroup;
  /** Sort options for the results */
  sortOptions?: EntityQuerySortOption[];
};

/**
 * Response from querying entity records
 */
export interface EntityQueryRecordsResponse {
  /** Array of matching entity records */
  items: EntityRecord[];
  /** Total number of records matching the filter (before pagination) */
  totalCount: number;
}

/**
 * Common field properties shared across field definition and update types
 */
export interface EntityFieldBase {
  /** Human-readable display name shown in the UI (defaults to `name` if omitted) */
  displayName?: string;
  /** Optional field description */
  description?: string;
  /** Whether the field is required (default: false) */
  isRequired?: boolean;
  /** Whether the field value must be unique across records (default: false) */
  isUnique?: boolean;
  /** Whether role-based access control is enabled for this field (default: false) */
  isRbacEnabled?: boolean;
  /** Whether the field value is encrypted at rest (default: false) */
  isEncrypted?: boolean;
  /** Whether the field is hidden from the UI (default: false) */
  isHiddenField?: boolean;
  /** Default value for the field */
  defaultValue?: string;
  /** Maximum character length for STRING fields (default: 200, range: 1–4000) and MULTILINE_TEXT fields (default: 200, range: 1–10000). */
  lengthLimit?: number;
  /** Maximum allowed value for numeric fields (INTEGER, BIG_INTEGER, FLOAT, DOUBLE, DECIMAL — default: 1,000,000,000,000; range: ±9,007,199,254,740,991) */
  maxValue?: number;
  /** Minimum allowed value for numeric fields (INTEGER, BIG_INTEGER, FLOAT, DOUBLE, DECIMAL — default: -1,000,000,000,000; range: ±9,007,199,254,740,991) */
  minValue?: number;
  /** Number of decimal places for DECIMAL, FLOAT, and DOUBLE fields (default: 2, range: 0–10) */
  decimalPrecision?: number;
}

/**
 * User-facing field definition for creating or updating entity schemas
 */
export interface EntityCreateFieldOptions extends EntityFieldBase {
  /**
   * Field name — must start with a letter and contain only
   * letters, numbers, and underscores (e.g., `"productName"`).
   * Matches the `name` field returned by `getById`.
   */
  name: string;
  /** Field data type — one of the {@link EntityFieldDataType} values (default: STRING) */
  type?: EntityFieldDataType;
  /** Choice set ID for choice-set fields */
  choiceSetId?: string;
  /** UUID of the referenced entity (required when `type` is `RELATIONSHIP`; ignored for `FILE`). */
  referenceEntityId?: string;
  /** UUID of the referenced field on the target entity (required when `type` is `RELATIONSHIP`; ignored for `FILE`). */
  referenceFieldId?: string;
  /**
   * Folder key of the reference target when it lives outside the source's folder. Pass `'00000000-0000-0000-0000-000000000000'` for tenant-level system targets.
   *
   * @experimental Folder-scoped Data Fabric is in preview — the contract may change.
   */
  referenceFolderKey?: string;
}



export interface EntityGetAllOptions extends EntityFolderScopedOptions {
  /**
   * When `true`, returns tenant-level and folder-level entities together.
   * Omit (or `false`, the default) to return only tenant-level entities.
   * Ignored when `folderKey` is provided — `folderKey` is preferred over `includeFolderEntities` when both are set.
   *
   * @experimental Folder-scoped Data Fabric is in preview — the contract may change.
   */
  includeFolderEntities?: boolean;
}

export interface EntityGetByIdOptions extends EntityFolderScopedOptions {}

/**
 * Options for getting entity metadata by entity name
 */
export interface EntityGetByNameOptions extends EntityGetByIdOptions {}

export interface EntityDeleteByIdOptions extends EntityFolderScopedOptions {}

/**
 * Options for creating a new Data Fabric entity
 */
export interface EntityCreateOptions extends EntityFolderScopedOptions {
  /** Human-readable display name shown in the UI (defaults to `name` if omitted) */
  displayName?: string;
  /** Optional entity description */
  description?: string;
  /** Whether role-based access control is enabled for this entity (default: false) */
  isRbacEnabled?: boolean;
  /**
   * Whether Analytics integration is enabled for this entity (default: false).
   * Surfaced by `getById` as `isAnalyticsEnabled`.
   *
   * @experimental Analytics integration is in preview — the contract may change.
   */
  isAnalyticsEnabled?: boolean;
  /**
   * Product class of the entity (default: `Native`). Set to `Federated` to create a
   * federated entity — a read-only view over one or more external/native sources.
   * A Federated entity requires at least one source in `externalFields`.
   *
   * @experimental
   */
  entityClass?: EntityClass;
  /**
   * External source definitions — the connections, objects, and field mappings a
   * Federated entity reads from. Required when `entityClass` is `Federated`; ignored
   * for Native entities.
   *
   * @experimental
   */
  externalFields?: EntityCreateExternalSource[];
  /**
   * Cross-source joins for a multi-source Federated entity. Each entry joins two
   * sources by object + field name; omit for a single-source Federated entity.
   *
   * @experimental
   */
  sourceJoinConditionDetails?: SourceJoinConditionDetail[];
}

/**
 * Identifies a field by its ID and supplies metadata updates to apply
 */
export interface EntityFieldUpdateOptions extends EntityFieldBase {
  /** ID of the field to update */
  id: string;
}

/**
 * Identifies a field to remove by its name
 */
export interface EntityRemoveFieldOptions {
  /** Name of the field to remove */
  name: string;
}

/**
 * Options for updating an existing entity — schema and/or metadata in a single call.
 *
 * Schema changes (`addFields`, `removeFields`, `updateFields`) and metadata changes
 * (`displayName`, `description`, `isRbacEnabled`) can be combined; each is applied
 * only when the corresponding fields are provided.
 */
export interface EntityUpdateByIdOptions extends EntityFolderScopedOptions {
  /** New fields to add */
  addFields?: EntityCreateFieldOptions[];
  /** Fields to remove, each identified by field name */
  removeFields?: EntityRemoveFieldOptions[];
  /** Fields to update, each identified by its field ID */
  updateFields?: EntityFieldUpdateOptions[];
  /** New display name for the entity */
  displayName?: string;
  /** New description for the entity */
  description?: string;
  /** Whether role-based access control is enabled for this entity */
  isRbacEnabled?: boolean;

  // ── Federated source/join deltas ──

  /**
   * External sources to add to a Federated entity (same shape as create's `externalFields`).
   * A new source is not primary: it must be joined to the entity's join graph in the same
   * call, with `addSourceJoins` (or `replaceSourceJoins`), or the backend rejects the update.
   *
   * @experimental
   */
  addExternalSources?: EntityCreateExternalSource[];
  /**
   * External sources to remove, each identified by object name + connection id. Joins that
   * use a removed source are removed with it. A Federated entity has at least one source, so
   * removing the last one needs a replacement source (`addExternalSources`) in the same call.
   * The remaining sources must still form a valid join graph (the backend enforces this), so
   * removing the primary source requires `replaceSourceJoins` to re-join them in the same call.
   *
   * @experimental
   */
  removeExternalSources?: FederatedSourceRef[];
  /**
   * Fields to add to an existing source (or one added in the same call), identified by object
   * name + connection id. A field name must be unique across all sources of the entity.
   *
   * @experimental
   */
  addExternalFields?: EntityAddExternalFields[];
  /**
   * Fields to remove from a source, identified by object name + connection id, and by the
   * field's name on the entity (`fieldDefinition.name`). A source must keep at least one
   * field (the backend rejects a source with none): to swap all of a source's fields, remove
   * them and add the new ones in the same call.
   * Joins that use a removed field are removed with it.
   *
   * @experimental
   */
  removeExternalFields?: EntityRemoveExternalFields[];
  /**
   * Joins to add. Use it to connect a source added in the same call (`addExternalSources`)
   * to the entity's primary source. A Federated entity with N sources has exactly N-1
   * joins; the backend rejects any other number.
   *
   * Cannot be combined with `replaceSourceJoins`.
   *
   * @experimental
   */
  addSourceJoins?: SourceJoinConditionDetail[];
  /**
   * Change the join fields (`sourceJoinField` and/or `relatedSourceJoinField`) of an existing
   * join, identified by both sides' object name + connection id. It cannot change which
   * sources the join connects, its direction or its join type: to change the primary source,
   * use `replaceSourceJoins`.
   *
   * Cannot be combined with `replaceSourceJoins`.
   *
   * @experimental
   */
  updateSourceJoin?: EntityUpdateSourceJoin[];
  /**
   * Replace the entity's whole set of joins with this list. This is the way to change the
   * primary source: the primary source is the one every join starts from, so pass the
   * complete new join set rooted at the new primary. Every non-primary source must be the
   * related side of exactly one join.
   *
   * A join cannot be removed on its own, because every source except the primary has to stay
   * joined. Pass the full set even if only some joins change. An empty list is valid only for
   * an entity with a single source.
   *
   * Cannot be combined with `addSourceJoins` or `updateSourceJoin`.
   *
   * @experimental
   */
  replaceSourceJoins?: SourceJoinConditionDetail[];
  /**
   * Point a connector source at a different Integration Service connection, identified by
   * object name + current connection id. The source keeps its object, fields and joins, and
   * the joins that reference it are updated to the new connection id.
   *
   * The SDK does not check the new connection. The caller must make sure it belongs to the
   * same connector and exposes the same object with every field the source maps. Native
   * (entity-backed) sources cannot be changed this way.
   *
   * @experimental
   */
  updateExternalConnection?: EntityUpdateExternalConnection[];
}

/** Identifies one Federated source on the entity by its external object name plus the
 * connection it reads from. Both are required: an object name alone is ambiguous, because a
 * Federated entity may have two sources with the same object name on different connections.
 * `sourceConnectionId` is a connector `connectionId`, or the `entityId` for a native
 * (entity-backed) source. @experimental */
export interface FederatedSourceRef {
  /** Name of the source's external object (for a native source, the name of the referenced entity). */
  sourceObjectName: string;
  /** Connection the source reads from: an Integration Service `connectionId`, or the `entityId` for a native source. */
  sourceConnectionId: string;
}

/** Fields to add to a Federated source, identified by object name + connection id. @experimental */
export interface EntityAddExternalFields extends FederatedSourceRef {
  /** Fields to map on the source. Each field's name on the entity must be unique across all sources. */
  fields: EntityCreateExternalField[];
}

/** Fields to remove from a Federated source, identified by object name + connection id. @experimental */
export interface EntityRemoveExternalFields extends FederatedSourceRef {
  /** Names of the fields to remove, as they are named on the entity (`fieldDefinition.name`), not the external field names. */
  fieldNames: string[];
}

/** Changes the join fields of an existing Federated cross-source join, identified by both
 * sides' object name + connection id. Only the supplied fields change; the other is kept.
 * The join's sources, direction and type cannot be changed here. @experimental */
export interface EntityUpdateSourceJoin extends FederatedSourceRef {
  /** Name of the related side's external object. Together with `relatedSourceConnectionId` it identifies the join. */
  relatedSourceObjectName: string;
  /** Connection of the related side: a `connectionId`, or the `entityId` for a native source. */
  relatedSourceConnectionId: string;
  /** New join field on the source object, as an external field name. Omit to keep the current one. */
  sourceJoinField?: string;
  /** New join field on the related object, as an external field name. Omit to keep the current one. */
  relatedSourceJoinField?: string;
}

/** Replaces the connection a Federated connector source reads from. The source is
 * identified by object name + current connection id. The connector and object stay the
 * same; the connection id and, when supplied, its element instance id, folder key and
 * name are swapped. @experimental */
export interface EntityUpdateExternalConnection extends FederatedSourceRef {
  /** Integration Service id of the connection the source should read from from now on. */
  newConnectionId: string;
  /** Element instance id of the new connection. Pass it together with `newConnectionId`: the old value belongs to the old connection. */
  newElementInstanceId?: number;
  /** Folder that owns the new connection. Pass it when it differs from the old connection's folder. */
  newFolderKey?: string;
  /** Display name of the new connection. */
  newConnectionName?: string;
}

/**
 * Response from a bulk import operation
 */
export interface EntityImportRecordsResponse {
  /** Total number of records in the import file */
  totalRecords: number;
  /** Number of records successfully inserted */
  insertedRecords: number;
  /** Link to download the error file (if any records failed) */
  errorFileLink?: string | null;
}

/**
 * Supported file types for attachment upload
 */
export type EntityFileType = Blob | File | Uint8Array;

/**
 * Optional options for uploading an attachment to an entity record
 */
export interface EntityUploadAttachmentOptions extends EntityFolderScopedOptions {
  /** Optional expansion level (default: 0) */
  expansionLevel?: number;
}

/**
 * Optional options for downloading an attachment from an entity record
 */
export interface EntityDownloadAttachmentOptions extends EntityFolderScopedOptions {}

/**
 * Optional options for deleting an attachment from an entity record
 */
export interface EntityDeleteAttachmentOptions extends EntityFolderScopedOptions {}

/**
 * Response from uploading an attachment to an entity record
 */
export type EntityUploadAttachmentResponse = Record<string, unknown>;

/**
 * Response from deleting an attachment from an entity record
 */
export type EntityDeleteAttachmentResponse = Record<string, unknown>;

/**
 * Represents a failure record in an entity operation
 */
export interface FailureRecord {
  /** Error message */
  error?: string;
  /** Original record that failed */
  record?: Record<string, any>;
}

/**
 * Response from an entity operation that modifies multiple records
 */
export interface EntityOperationResponse {
  /** Records that were successfully processed */
  successRecords: Record<string, any>[];
  /** Records that failed processing */
  failureRecords: FailureRecord[];
}

/**
 * Response from inserting a single record into an entity.
 * Returns the inserted record with its generated record ID and other fields.
 */
export interface EntityInsertResponse extends EntityRecord {}

/**
 * Response from updating a single record in an entity.
 * Returns the updated record.
 */
export interface EntityUpdateRecordResponse extends EntityRecord {}

/**
 * Response from batch inserting data into an entity
 */
export interface EntityBatchInsertResponse extends EntityOperationResponse {}

/**
 * Response from updating data in an entity
 */
export interface EntityUpdateResponse extends EntityOperationResponse {}

/**
 * Response from deleting data from an entity
 */
export interface EntityDeleteResponse extends EntityOperationResponse {}

/**
 * Whether an upsert created a record or updated one that already existed.
 */
export enum EntityMultiEntityWriteOperation {
  Insert = "Insert",
  Update = "Update",
}

/**
 * Write response of a node in request tree. Results follow the same structure as the request.
 */
export interface EntityMultiEntityWriteResponseNode {
  /** Name of the entity */
  entityName: string;
  /** Record was created or updated */
  op: EntityMultiEntityWriteOperation;
  /** ID of the record. */
  id: string;
  /** Number of rows the write affected */
  affectedRows: number;
  /**
   * `true` when an update changed nothing and only confirmed the row is there.
   */
  noOp: boolean;
  /** The row's version after the write. */
  version?: number;
  /** Results for the child records nested under this one */
  members: EntityMultiEntityWriteResponseNode[];
}

/**
 * For an upsert transaction, results include the top-level record and its nested child results.
 */
export interface EntityMultiEntityWriteResponse extends EntityMultiEntityWriteResponseNode {
  /** Total records written across every entity in the transaction */
  totalRecordsAffected: number;
}

/**
 * Response from upserting a record.
 *
 * The raw response also carries `children`, `cascadeDeletedChildren` and `deletedCount` for composite entities.
 */
export interface EntityUpsertResponse extends EntityRecord {
  transaction?: EntityMultiEntityWriteResponse;
}

/**
 * Options for upserting a record
 */
export interface EntityUpsertOptions extends EntityFolderScopedOptions {
  expansionLevel?: number;
}

/**
 * Options for updating a record by its business key
 */
export interface EntityUpdateRecordByKeyOptions extends EntityFolderScopedOptions {}

/**
 * Child records a write touched in one child entity.
 */
export interface EntityMemberWriteResult {
  /** The records written. */
  records: EntityRecord[];
  /** Whether the child entity has more records than the ones listed. */
  hasMore: boolean;
}

/**
 * Response from updating a record by its business key.
 */
export interface EntityUpdateRecordByKeyResponse extends EntityRecord {
  /** Results for the child records, keyed by child entity name. Empty when the entity is not a composite. */
  children: Record<string, EntityMemberWriteResult>;
}

/**
 * Options for deleting a record of a child entity
 */
export interface EntityDeleteMemberRecordOptions extends EntityFolderScopedOptions {}

/**
 * Response from deleting a record of a child entity.
 */
export interface EntityDeleteMemberRecordResponse {
  /** ID of the child record, or null when the API does not name it. */
  recordId: string | null;
  /** 1 when the record was deleted, 0 when no record has the ID. */
  deletedCount: number;
  /** Number of records deleted along with it, keyed by child entity name. */
  cascadeDeletedChildren: Record<string, number>;
}

/**
 * Entity type enum
 */
export enum EntityType {
  Entity = "Entity",
  ChoiceSet = "ChoiceSet",
  InternalEntity = "InternalEntity",
  SystemEntity = "SystemEntity",
}

/**
 * Product classification of an entity.
 */
export enum EntityClass {
  /** Native entity — data fully stored and managed within UiPath */
  Native = "Native",
  /** Federated entity — unified read-only view across UiPath and external sources. */
  Federated = "Federated",
  /** Case-family entity — read-only: returned by `getById`, not a valid value for `create`. */
  Case = "Case",
}

/**
 * Field type metadata
 */
export interface FieldDataType {
  name: EntityFieldDataType;
  lengthLimit?: number;
  maxValue?: number;
  minValue?: number;
  decimalPrecision?: number;
}

/**
 * Reference types for fields
 */
export enum ReferenceType {
  ManyToOne = "ManyToOne",
}

/**
 * Field display types
 */
export enum FieldDisplayType {
  Basic = "Basic",
  Relationship = "Relationship",
  File = "File",
  ChoiceSetSingle = "ChoiceSetSingle",
  ChoiceSetMultiple = "ChoiceSetMultiple",
  AutoNumber = "AutoNumber",
}

/**
 * Read/write direction for an external field.
 */
export enum DataDirectionType {
  ReadOnly = "ReadOnly",
  ReadAndWrite = "ReadAndWrite",
}

/**
 * Join type applied when matching records across entities.
 *
 * Used by {@link EntityJoin} for cross-entity query joins and by
 * {@link SourceJoinCriteria} in entity metadata.
 */
export enum JoinType {
  /** LEFT JOIN — all base-entity records, with related fields empty when unmatched. */
  LeftJoin = "LeftJoin",
  /** INNER JOIN — only base-entity records with a matching related record. */
  InnerJoin = "InnerJoin",
}

/**
 * Field reference with ID
 */
export interface Field {
  id: string;
  definition?: FieldMetaData;
}

/**
 * SQL type metadata
 */
export interface SqlType {
  /** Raw SQL type name (e.g., `"NVARCHAR"`, `"INT"`, `"UNIQUEIDENTIFIER"`) */
  name: string;
  lengthLimit?: number;
  maxValue?: number;
  minValue?: number;
  decimalPrecision?: number;
}

/**
 * Detailed field definition
 */
export interface FieldMetaData {
  id: string;
  name: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isExternalField: boolean;
  isHiddenField: boolean;
  isUnique: boolean;
  isRequired: boolean;
  isSystemField: boolean;
  isAttachment: boolean;
  isEncrypted: boolean;
  isRbacEnabled: boolean;
  fieldDisplayType: FieldDisplayType;
  /** Transformed field data type — present after SDK transformation */
  fieldDataType: FieldDataType;
  createdTime: string;
  createdBy: string;
  /** Raw SQL type from API — present on raw GET responses, used on write payloads */
  sqlType?: SqlType;
  updatedTime?: string;
  updatedBy?: string;
  displayName?: string;
  description?: string;
  referenceName?: string;
  referenceEntity?: RawEntityGetResponse;
  referenceChoiceSet?: RawEntityGetResponse;
  referenceField?: Field;
  referenceType?: ReferenceType;
  choiceSetId?: string;
  defaultValue?: string;
}

/**
 * External object details
 */
export interface ExternalObject {
  id: string;
  externalObjectName?: string;
  externalObjectDisplayName?: string;
  primaryKey?: string;
  externalConnectionId: string;
  entityId?: string;
  isPrimarySource: boolean;
  /** External access method for the object */
  method?: string;
}

/**
 * External connection details
 */
export interface ExternalConnection {
  id: string;
  connectionId: string;
  elementInstanceId: number;
  folderKey: string;
  connectorKey?: string;
  connectorName?: string;
  connectionName?: string;
}

/**
 * Operator-level searchability metadata.
 *
 * @experimental
 */
export interface SearchabilityOperator {
  searchableOperators?: string[];
}

/**
 * Named-search searchability metadata.
 *
 * @experimental
 */
export interface SearchabilityNamedSearch {
  searchableNames?: string[];
}

/**
 * Field searchability metadata.
 *
 * @experimental
 */
export interface Searchability {
  searchable: boolean;
  supportsOperators?: SearchabilityOperator;
  supportsNamedSearch?: SearchabilityNamedSearch;
}

/**
 * External field mapping
 */
export interface ExternalFieldMapping {
  id: string;
  externalFieldName?: string;
  externalFieldDisplayName?: string;
  externalObjectId: string;
  externalFieldType?: string;
  internalFieldId: string;
  directionType: DataDirectionType;
  /** Field searchability metadata */
  searchability?: Searchability;
  /** Whether this external field is required for read operations */
  isRequiredForRead?: boolean;
  /** Whether this external field can be used for sorting */
  sortable?: boolean;
}

/**
 * External field
 */
export interface ExternalField {
  fieldMetaData: FieldMetaData;
  externalFieldMappingDetail: ExternalFieldMapping;
}

/**
 * Native connection detail — set for a Native source referencing another UiPath entity
 * (Federated entities with Native sources). When present, `externalConnectionDetail` may be empty.
 * @experimental
 */
export interface NativeConnectionDetail {
  /** Id of the referenced native UiPath entity (the source to read from) */
  entityId: string;
  /** Folder that owns the referenced native entity */
  folderKey: string;
}

/**
 * External source fields
 */
export interface ExternalSourceFields {
  fields?: ExternalField[];
  externalObjectDetail?: ExternalObject;
  externalConnectionDetail?: ExternalConnection;
  /** Set for a Native source (referencing another UiPath entity); see {@link NativeConnectionDetail}. @experimental */
  nativeConnectionDetail?: NativeConnectionDetail;
}

/**
 * Source join criteria
 */
export interface SourceJoinCriteria {
  id: string;
  entityId: string;
  /** Id of the source object on the owning side of the join */
  sourceObjectId?: string;
  joinFieldName?: string;
  joinType: JoinType;
  relatedSourceObjectId?: string;
  relatedSourceFieldName?: string;
}

/**
 * A join between two sources of a Federated entity, expressed by source object and field names.
 * @experimental
 */
export interface SourceJoinConditionDetail {
  /** Name of the object on the owning side of the join. The owning side of every join is the entity's primary source. */
  sourceObjectName: string;
  /** External field name on the source object that is matched. It must be mapped on the source. */
  sourceJoinField: string;
  /** Connection of the source object: an Integration Service `connectionId`, or the `entityId` for a native source. Identifies the source when two sources share an object name. */
  sourceObjectConnectionId?: string;
  /** How records are matched across the two sources. The backend stores every join as a left join, whatever value is passed. */
  joinType: JoinType;
  /** Name of the object on the related side of the join. */
  relatedSourceObjectName: string;
  /** External field name on the related object that is matched. It must be mapped on the related source. */
  relatedSourceJoinField: string;
  /** Connection of the related object: an Integration Service `connectionId`, or the `entityId` for a native source. */
  relatedSourceObjectConnectionId?: string;
}

/**
 * Connection an external source reads from.
 * @experimental
 */
export interface EntityCreateExternalConnection {
  /** Integration Service connection id. */
  connectionId: string;
  /** Element instance id of the connection, as Integration Service reports it. Without it the entity reads no rows. */
  elementInstanceId?: number;
  /** Folder that owns the connection. */
  folderKey?: string;
  /** Connector key (e.g. `uipath-salesforce`). */
  connectorKey: string;
  /** Connector display name. */
  connectorName: string;
  /** Connection display name. */
  connectionName?: string;
}

/**
 * External object (table) a source reads from.
 * @experimental
 */
export interface EntityCreateExternalObject {
  /** Name of the object on the external system (e.g. `Account`). */
  externalObjectName: string;
  /** Display name of the external object. */
  externalObjectDisplayName?: string;
  /** Primary key field on the external object (`Id` for a native source). */
  primaryKey?: string;
  /** Not used to pick the primary source: the backend derives it from the joins (the source every join starts from). */
  isPrimarySource?: boolean;
  /** Operations catalog of the object as a JSON string, as Integration Service describes it for the List operation. It carries the required List parameters the entity needs to read the object. Not used for a native source. */
  method?: string;
}

/**
 * Maps an external source field to its internal column.
 * @experimental
 */
export interface EntityCreateExternalFieldMapping {
  /** Name of the field on the external source (for a native source, the column name). Joins refer to a field by this name. */
  externalFieldName: string;
  /** Display name of the external source field. */
  externalFieldDisplayName?: string;
  /** Type of the field on the external source, as the source reports it (for example `string`). */
  externalFieldType?: string;
  /** Read-only vs read/write direction for this field. */
  directionType: DataDirectionType;
  /** Whether and how the field can be filtered, as the source reports it. Without it the field cannot be used in filters. */
  searchability?: Searchability;
  /** Whether the source needs this field's value to read the object at all (a required List parameter). */
  isRequiredForRead?: boolean;
  /** Whether the entity can be sorted on this field. */
  sortable?: boolean;
}

/**
 * A single field contributed by an external source on create: an internal column
 * (defined exactly like a native field via {@link EntityCreateFieldOptions}) plus the
 * mapping back to the external source field.
 * @experimental
 */
export interface EntityCreateExternalField {
  /** Internal column definition — same shape as a native create field. */
  field: EntityCreateFieldOptions;
  /** Mapping from the external source field to this internal column. */
  externalFieldMappingDetail: EntityCreateExternalFieldMapping;
}

/**
 * One source of a Federated entity on create — the connection and object it reads
 * from, and the fields it contributes. Supply `externalConnectionDetail` for a truly
 * external source, or `nativeConnectionDetail` for a source backed by another UiPath
 * entity.
 * @experimental
 */
export interface EntityCreateExternalSource {
  /** Fields this source contributes to the federated entity. */
  fields?: EntityCreateExternalField[];
  /** The external object (table) this source reads from. Required — identifies the source table; no server default. */
  externalObjectDetail: EntityCreateExternalObject;
  /** Connection for a truly external source (Salesforce, SAP, ServiceNow, …). */
  externalConnectionDetail?: EntityCreateExternalConnection;
  /** Connection for a Native source referencing another UiPath entity. */
  nativeConnectionDetail?: NativeConnectionDetail;
}

/**
 * Entity metadata returned by getById
 */
export interface RawEntityGetResponse {
  name: string;
  displayName: string;
  entityType: EntityType;
  /** Numeric entity type identifier */
  entityTypeId?: number;
  /** Template discriminator — null for non-templated entities, set for templated ones */
  templateName?: string;
  /** Product classification: Native, Federated, or Case. @experimental */
  entityClass?: EntityClass;
  description?: string;
  fields: FieldMetaData[];
  folderId?: string;
  /** External source definitions — present only on Federated entities. @experimental */
  externalFields?: ExternalSourceFields[];
  /** Cross-source join criteria — present only on Federated entities. @experimental */
  sourceJoinCriterias?: SourceJoinCriteria[];
  recordCount?: number;
  storageSizeInMB?: number;
  usedStorageSizeInMB?: number;
  attachmentSizeInByte?: number;
  isRbacEnabled: boolean;
  /**
   * Whether Analytics integration is enabled for this entity.
   *
   * @experimental Analytics integration is in preview — the contract may change.
   */
  isAnalyticsEnabled?: boolean;
  id: string;
  createdBy: string;
  createdTime: string;
  updatedTime?: string;
  updatedBy?: string;
}

// ===== ENTITY CLONE =====

/** Scope an entity clone reads from or writes to. Clone targets must be folder-scoped. */
export enum EntityCloneScopeType {
  Tenant = "Tenant",
  Folder = "Folder",
}

/** What a clone copies: `SchemaAndData` (schema + rows + attachments, clean target) or `DataOnly` (rows into a pre-existing, schema-compatible, empty target). */
export enum EntityCloneMode {
  SchemaAndData = "SchemaAndData",
  DataOnly = "DataOnly",
}

/** Lifecycle of a clone job. `Done`, `Failed`, `RolledBack`, and `RollbackFailed` are terminal. */
export enum EntityCloneJobState {
  Queued = "Queued",
  Validating = "Validating",
  SchemaCopying = "SchemaCopying",
  DataCopying = "DataCopying",
  FilesCopying = "FilesCopying",
  Verifying = "Verifying",
  Done = "Done",
  Failed = "Failed",
  RollingBack = "RollingBack",
  RolledBack = "RolledBack",
  RollbackFailed = "RollbackFailed",
}

/** Where a clone reads from. `folderKey` is required only when `scopeType` is `Folder`. */
export interface EntityCloneSource {
  scopeType: EntityCloneScopeType;
  folderKey?: string | null;
}

/** Where a clone writes to. Always folder-scoped with a concrete `folderKey`. */
export interface EntityCloneTarget {
  scopeType: EntityCloneScopeType.Folder;
  folderKey: string;
}

/** Clone tuning. `mode` defaults to `SchemaAndData` when omitted. */
export interface EntityCloneOptions {
  mode?: EntityCloneMode;
}

/** Request body for {@link EntityServiceModel.clone}. */
export interface EntityCloneRequest {
  /** Where to clone from. Tenant- or folder-scoped. */
  source: EntityCloneSource;
  /** Where to clone into. Always a folder. */
  target: EntityCloneTarget;
  /** Ids of the root entities/choicesets to clone; their full dependency closure is cloned alongside them, up to 1000 items total. */
  entityIds: string[];
  /** Clone options; defaults to `{ mode: 'SchemaAndData' }`. */
  options?: EntityCloneOptions;
}

/** Clone job descriptor returned when a job is started and on each status poll. Failure fields are set only on failure. */
export interface EntityCloneJob {
  jobId: string;
  state: EntityCloneJobState;
  createdTime: string;
  failureReasonCode?: string | null;
  failurePhase?: string | null;
  failureMessage?: string | null;
}
