import type { EntityResource } from '@/resources';
import {
  EntityGetRecordsByIdOptions,
  EntityGetRecordByIdOptions,
  EntityGetRecordByNameOptions,
  EntityInsertOptions,
  EntityBatchInsertOptions,
  EntityInsertResponse,
  EntityBatchInsertResponse,
  EntityUpdateResponse,
  EntityUpdateRecordOptions,
  EntityUpdateRecordResponse,
  EntityDeleteResponse,
  EntityRecord,
  RawEntityGetResponse,
  EntityFileType,
  EntityUploadAttachmentOptions,
  EntityUploadAttachmentResponse,
  EntityDownloadAttachmentOptions,
  EntityDeleteAttachmentOptions,
  EntityDeleteAttachmentResponse,
  EntityInsertRecordsOptions,
  EntityUpdateRecordsOptions,
  EntityDeleteRecordsOptions,
  EntityGetAllRecordsOptions,
  EntityInsertRecordOptions,
  EntityQueryRecordsOptions,
  EntityImportRecordsResponse,
  EntityImportRecordsByIdOptions,
  EntityCreateOptions,
  EntityCreateFieldOptions,
  EntityGetAllOptions,
  EntityGetByIdOptions,
  EntityDeleteByIdOptions,
  EntityDeleteRecordByIdOptions,
  EntityUpdateByIdOptions,
  EntityGetByNameOptions,
  EntityUpsertOptions,
  EntityUpsertResponse,
  EntityQueryMemberRecordsOptions,
  EntityUpdateRecordByKeyOptions,
  EntityUpdateRecordByKeyResponse,
  EntityDeleteMemberRecordOptions,
  EntityDeleteMemberRecordResponse,
  EntityRef,
  EntityCloneRequest,
  EntityCloneJob,
} from './entities.types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../utils/pagination/types';

/**
 * Service for managing UiPath Data Fabric Entities.
 *
 * Entities are collections of records that can be used to store and manage data in the Data Fabric. [UiPath Data Fabric Guide](https://docs.uipath.com/data-service/automation-cloud/latest/user-guide/introduction)
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { Entities } from '@uipath/uipath-typescript/entities';
 *
 * const entities = new Entities(sdk);
 * const allEntities = await entities.getAll();
 * ```
 */
export interface EntityServiceModel {
  /**
   * Gets entities in the tenant.
   *
   * Three call modes:
   * - `getAll()` — default. Returns only tenant-level entities.
   * - `getAll({ folderKey: "<uuid>" })` — preferred for folder-scoped data. Returns only entities in that folder.
   * - `getAll({ includeFolderEntities: true })` — returns tenant-level **and** folder-level entities together. `folderKey` is preferred over `includeFolderEntities` when both are set.
   *
   * @param options - Optional {@link EntityGetAllOptions} (`folderKey` to list a single folder's entities — preferred when scoping to a folder; `includeFolderEntities: true` to list tenant + folder entities together) The `folderKey` property is **experimental**.
   * @returns Promise resolving to an array of entity metadata
   * {@link EntityGetResponse}
   * @example
   * ```typescript
   * // Tenant-only (default)
   * const tenantEntities = await entities.getAll();
   *
   * // A single folder's entities (preferred when targeting a specific folder)
   * const folderEntities = await entities.getAll({ folderKey: "<folderKey>" });
   *
   * // Tenant + folder entities together
   * const allEntities = await entities.getAll({ includeFolderEntities: true });
   *
   * // Iterate through entities
   * tenantEntities.forEach(entity => {
   *   console.log(`Entity: ${entity.displayName} (${entity.name})`);
   *   console.log(`Type: ${entity.entityType}`);
   * });
   *
   * // Find a specific entity by name
   * const customerEntity = tenantEntities.find(e => e.name === 'Customer');
   *
   * // Use entity methods directly
   * if (customerEntity) {
   *   const records = await customerEntity.getAllRecords();
   *   console.log(`Customer records: ${records.items.length}`);
   *
   *   // Insert a single record
   *   const insertResult = await customerEntity.insertRecord({ name: "John", age: 30 });
   *
   *   // Or batch insert multiple records
   *   const batchResult = await customerEntity.insertRecords([
   *     { name: "Jane", age: 25 },
   *     { name: "Bob", age: 35 }
   *   ]);
   * }
   * ```
   */
  getAll(options?: EntityGetAllOptions): Promise<EntityGetResponse[]>;

  /**
   * Gets entity metadata by entity ID with attached operation methods
   *
   * @param id - UUID of the entity
   * @param options - Optional {@link EntityGetByIdOptions} (e.g. `folderKey` for folder-scoped entities) The `folderKey` property is **experimental**.
   * @returns Promise resolving to entity metadata with operation methods ({@link EntityGetResponse})
   * @example
   * ```typescript
   * import { Entities, ChoiceSets } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   * const choicesets = new ChoiceSets(sdk);
   *
   * // Get entity metadata with methods
   * const entity = await entities.getById("<entityId>");
   *
   * // Folder-scoped: pass the entity's folder key
   * const folderEntity = await entities.getById("<entityId>", { folderKey: "<folderKey>" });
   *
   * // Call operations directly on the entity
   * const records = await entity.getAllRecords();
   *
   * // If a field references a ChoiceSet, get the choiceSetId from records.fields
   * const choiceSetId = records.fields[0].referenceChoiceSet?.id;
   * if (choiceSetId) {
   *   const choiceSetValues = await choicesets.getById(choiceSetId);
   * }
   *
   * // Insert a single record
   * const insertResult = await entity.insertRecord({ name: "John", age: 30 });
   *
   * // Or batch insert multiple records
   * const batchResult = await entity.insertRecords([
   *     { name: "Jane", age: 25 },
   *     { name: "Bob", age: 35 }
   * ]);
   * ```
   */
  getById(id: string, options?: EntityGetByIdOptions): Promise<EntityGetResponse>;

  /**
   * Gets entity records by entity ID
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecordById} for
   * the guaranteed full value.
   *
   * @param entityId - UUID of the entity
   * @param options - Query options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to entity records ({@link EntityRecord}) — a NonPaginatedResponse, or a PaginatedResponse when pagination options are used.
   * @example
   * ```typescript
   * // Basic usage (non-paginated)
   * const records = await entities.getAllRecords("<entityId>");
   *
   * // With expansion level
   * const records = await entities.getAllRecords(<entityId>, {
   *   expansionLevel: 1
   * });
   *
   * // With pagination
   * const paginatedResponse = await entities.getAllRecords(<entityId>, {
   *   pageSize: 50,
   *   expansionLevel: 1
   * });
   *
   * // Navigate to next page
   * const nextPage = await entities.getAllRecords(<entityId>, {
   *   cursor: paginatedResponse.nextCursor,
   *   expansionLevel: 1
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * const records = await entities.getAllRecords("<entityId>", { folderKey: "<folderKey>" });
   * ```
   */
  getAllRecords<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(entityId: string, options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Gets entity records by entity name.
   *
   * Sibling of {@link getAllRecords} that addresses the entity by name — useful when you only
   * have the resource name (e.g. solution binding overrides), avoiding a lookup to resolve the ID.
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecordByName} for
   * the guaranteed full value.
   *
   * @param entityName - Name of the entity
   * @param options - Query options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to entity records ({@link EntityRecord}) — a NonPaginatedResponse, or a PaginatedResponse when pagination options are used.
   * @example
   * ```typescript
   * // Basic usage (non-paginated)
   * const records = await entities.getRecordsByName("Customer");
   *
   * // With pagination and expansion level
   * const paginatedResponse = await entities.getRecordsByName("Customer", { pageSize: 50, expansionLevel: 1 });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * const records = await entities.getRecordsByName("Customer", { folderKey: "<folderKey>" });
   * ```
   */
  getRecordsByName<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(entityName: string, options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * @deprecated Use {@link getAllRecords} instead.
   * @hidden
   */
  getRecordsById<T extends EntityGetRecordsByIdOptions = EntityGetRecordsByIdOptions>(entityId: string, options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Gets a single entity record by entity ID and record ID
   *
   * Returns the full record, including the complete content of `MULTILINE_MAX` fields.
   *
   * @param entityId - UUID of the entity
   * @param recordId - UUID of the record
   * @param options - Query options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to a single entity record ({@link EntityRecord})
   * @example
   * ```typescript
   * // First, get records to obtain the record ID
   * const records = await entities.getAllRecords("<entityId>");
   * // Get the recordId for the record
   * const recordId = records.items[0].Id;
   * // Get the record
   * const record = await entities.getRecordById(<entityId>, recordId);
   * 
   * // With expansion level
   * const record = await entities.getRecordById(<entityId>, recordId, {
   *   expansionLevel: 1
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * const record = await entities.getRecordById(<entityId>, recordId, {
   *   folderKey: "<folderKey>"
   * });
   * ```
   */
  getRecordById(entityId: string, recordId: string, options?: EntityGetRecordByIdOptions): Promise<EntityRecord>;

  /**
   * Gets a single entity record by entity name and record ID
   *
   * Sibling of {@link getRecordById} that addresses the entity by name. Returns the full record,
   * including the complete content of `MULTILINE_MAX` fields.
   *
   * @param entityName - Name of the entity
   * @param recordId - UUID of the record
   * @param options - Query options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to a single entity record ({@link EntityRecord})
   * @example
   * ```typescript
   * // First, get records to obtain the record ID
   * const records = await entities.getRecordsByName("Customer");
   * const recordId = records.items[0].Id;
   *
   * // Get the record
   * const record = await entities.getRecordByName("Customer", recordId);
   *
   * // Folder-scoped entity: pass the entity's folder key
   * const record = await entities.getRecordByName("Customer", recordId, { folderKey: "<folderKey>" });
   * ```
   */
  getRecordByName(entityName: string, recordId: string, options?: EntityGetRecordByNameOptions): Promise<EntityRecord>;

  /**
   * Inserts a single record into an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Note: Data Fabric supports trigger events only on individual inserts, not on inserting multiple records.
   * Use this method if you need trigger events to fire for the inserted record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param data - Record to insert
   * @param options - Insert options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the inserted record with generated record ID ({@link EntityInsertResponse})
   * @example
   * ```typescript
   * // By id
   * const result = await entities.insertRecord({ id: "<entityId>" }, { name: "John", age: 30 });
   *
   * // By name (e.g. solution binding overrides that resolve resources by name)
   * const result = await entities.insertRecord({ name: "Customer" }, { name: "John", age: 30 });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.insertRecord({ name: "Customer" }, { name: "John", age: 30 }, { folderKey: "<folderKey>" });
   * ```
   */
  insertRecord(entityRef: EntityRef, data: Record<string, any>, options?: EntityInsertRecordOptions): Promise<EntityInsertResponse>;

  /**
   * Inserts a single record into an entity by entity ID
   *
   * @deprecated Use {@link insertRecord} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Data Fabric supports trigger events only on individual inserts, not on inserting multiple records.
   * Use this method if you need trigger events to fire for the inserted record.
   *
   * @param id - UUID of the entity
   * @param data - Record to insert
   * @param options - Insert options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the inserted record with generated record ID ({@link EntityInsertResponse})
   * @example
   * ```typescript
   * // Basic usage
   * const result = await entities.insertRecordById(<entityId>, { name: "John", age: 30 });
   *
   * // With options
   * const result = await entities.insertRecordById(<entityId>, { name: "John", age: 30 }, {
   *   expansionLevel: 1
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.insertRecordById(<entityId>, { name: "John", age: 30 }, {
   *   folderKey: "<folderKey>"
   * });
   * ```
   */
  insertRecordById(id: string, data: Record<string, any>, options?: EntityInsertRecordOptions): Promise<EntityInsertResponse>;

  /**
   * @deprecated Use {@link insertRecord} with `{ id }` or `{ name }` instead.
   * @hidden
   */
  insertById(id: string, data: Record<string, any>, options?: EntityInsertOptions): Promise<EntityInsertResponse>;

  /**
   * Inserts one or more records into an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Note: Records inserted using insertRecords will not trigger Data Fabric trigger events. Use {@link insertRecord} if you need
   * trigger events to fire for each inserted record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param data - Array of records to insert
   * @param options - Insert options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to insert response ({@link EntityBatchInsertResponse})
   * @example
   * ```typescript
   * // By id
   * const result = await entities.insertRecords({ id: "<entityId>" }, [{ name: "John", age: 30 }, { name: "Jane", age: 25 }]);
   *
   * // By name
   * const result = await entities.insertRecords({ name: "Customer" }, [{ name: "John", age: 30 }], { failOnFirst: true });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.insertRecords({ name: "Customer" }, [{ name: "John", age: 30 }], { folderKey: "<folderKey>" });
   * ```
   */
  insertRecords(entityRef: EntityRef, data: Record<string, any>[], options?: EntityInsertRecordsOptions): Promise<EntityBatchInsertResponse>;

  /**
   * Inserts one or more records into an entity by entity ID
   *
   * @deprecated Use {@link insertRecords} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Records inserted using insertRecordsById will not trigger Data Fabric trigger events. Use {@link insertRecord} if you need
   * trigger events to fire for each inserted record.
   *
   * @param id - UUID of the entity
   * @param data - Array of records to insert
   * @param options - Insert options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to insert response ({@link EntityBatchInsertResponse})
   * @example
   * ```typescript
   * // Basic usage
   * const result = await entities.insertRecordsById(<entityId>, [
   *   { name: "John", age: 30 },
   *   { name: "Jane", age: 25 }
   * ]);
   *
   * // With options
   * const result = await entities.insertRecordsById(<entityId>, [
   *   { name: "John", age: 30 },
   *   { name: "Jane", age: 25 }
   * ], {
   *   expansionLevel: 1,
   *   failOnFirst: true
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.insertRecordsById(<entityId>, [
   *   { name: "John", age: 30 },
   *   { name: "Jane", age: 25 }
   * ], { folderKey: "<folderKey>" });
   * ```
   */
  insertRecordsById(id: string, data: Record<string, any>[], options?: EntityInsertRecordsOptions): Promise<EntityBatchInsertResponse>;

  /**
   * @deprecated Use {@link insertRecords} with `{ id }` or `{ name }` instead.
   * @hidden
   */
  batchInsertById(id: string, data: Record<string, any>[], options?: EntityBatchInsertOptions): Promise<EntityBatchInsertResponse>;

  /**
   * Updates a single record in an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * Note: Data Fabric supports trigger events only on individual updates, not on updating multiple records.
   * Use this method if you need trigger events to fire for the updated record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordId - UUID of the record to update
   * @param data - Key-value pairs of fields to update
   * @param options - Update options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the updated record ({@link EntityUpdateRecordResponse})
   * @example
   * ```typescript
   * // By id
   * const result = await entities.updateRecord({ id: "<entityId>" }, "<recordId>", { name: "John Updated", age: 31 });
   *
   * // By name
   * const result = await entities.updateRecord({ name: "Customer" }, "<recordId>", { name: "John Updated" });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.updateRecord({ name: "Customer" }, "<recordId>", { name: "John Updated" }, { folderKey: "<folderKey>" });
   * ```
   */
  updateRecord(entityRef: EntityRef, recordId: string, data: Record<string, any>, options?: EntityUpdateRecordOptions): Promise<EntityUpdateRecordResponse>;

  /**
   * Updates a single record in an entity by entity ID
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * @deprecated Use {@link updateRecord} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Data Fabric supports trigger events only on individual updates, not on updating multiple records.
   * Use this method if you need trigger events to fire for the updated record.
   *
   * @param entityId - UUID of the entity
   * @param recordId - UUID of the record to update
   * @param data - Key-value pairs of fields to update
   * @param options - Update options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the updated record ({@link EntityUpdateRecordResponse})
   * @example
   * ```typescript
   * // Basic usage
   * const result = await entities.updateRecordById(<entityId>, <recordId>, { name: "John Updated", age: 31 });
   *
   * // With options
   * const result = await entities.updateRecordById(<entityId>, <recordId>, { name: "John Updated", age: 31 }, {
   *   expansionLevel: 1
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.updateRecordById(<entityId>, <recordId>, { name: "John Updated" }, {
   *   folderKey: "<folderKey>"
   * });
   * ```
   */
  updateRecordById(entityId: string, recordId: string, data: Record<string, any>, options?: EntityUpdateRecordOptions): Promise<EntityUpdateRecordResponse>;

  /**
   * Updates data in an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * Note: Records updated using updateRecords will not trigger Data Fabric trigger events. Use {@link updateRecord} if you need trigger events to fire for each updated record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param data - Array of records to update. Each record MUST contain the record id.
   * @param options - Update options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to update response ({@link EntityUpdateResponse})
   * @example
   * ```typescript
   * // By id
   * const result = await entities.updateRecords({ id: "<entityId>" }, [{ Id: "123", name: "John Updated" }]);
   *
   * // By name
   * const result = await entities.updateRecords({ name: "Customer" }, [{ Id: "123", name: "John Updated" }], { failOnFirst: true });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.updateRecords({ name: "Customer" }, [{ Id: "123", name: "John Updated" }], { folderKey: "<folderKey>" });
   * ```
   */
  updateRecords(entityRef: EntityRef, data: EntityRecord[], options?: EntityUpdateRecordsOptions): Promise<EntityUpdateResponse>;

  /**
   * Updates data in an entity by entity ID
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * @deprecated Use {@link updateRecords} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Records updated using updateRecordsById will not trigger Data Fabric trigger events. Use {@link updateRecord} if you need trigger events to fire for each updated record.
   *
   * @param id - UUID of the entity
   * @param data - Array of records to update. Each record MUST contain the record id.
   * @param options - Update options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to update response ({@link EntityUpdateResponse})
   * @example
   * ```typescript
   * // Basic usage
   * const result = await entities.updateRecordsById(<entityId>, [
   *   { Id: "123", name: "John Updated", age: 31 },
   *   { Id: "456", name: "Jane Updated", age: 26 }
   * ]);
   *
   * // With options
   * const result = await entities.updateRecordsById(<entityId>, [
   *   { Id: "123", name: "John Updated", age: 31 },
   *   { Id: "456", name: "Jane Updated", age: 26 }
   * ], {
   *   expansionLevel: 1,
   *   failOnFirst: true
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.updateRecordsById(<entityId>, [
   *   { Id: "123", name: "John Updated" }
   * ], { folderKey: "<folderKey>" });
   * ```
   */
  updateRecordsById(id: string, data: EntityRecord[], options?: EntityUpdateRecordsOptions): Promise<EntityUpdateResponse>;


  /**
   * Upserts a record into an entity, and to its related child records. Two payload types:
   *
   * - One record: Only case and templated entities have one; a native entity rejects this type.
   * - A tree of records: child records nested under a root entity, written as one transaction. 
   *   A nested record with an `Id` field updates that row, one without it creates a row. 
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param data - Record fields, with child records nested under their entity name
   * @param options - Upsert options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the written root record's `Id`, plus the per-record results of a tree write ({@link EntityUpsertResponse})
   * @example
   * ```typescript
   * // Single record, matched on the entity's business key
   * const result = await entities.upsert({ name: "Case" }, {
   *   caseId: "CASE-001",
   *   caseStatus: "Open"
   * });
   * ```
   * @example
   * ```typescript
   * // A report with two expenses, one of which has a line item — applied as one transaction
   * const result = await entities.upsert({ name: "Report" }, {
   *   assignee: "assignee1",
   *   totalReportAmount: 25,
   *   Expense: [
   *     { vendor: "Vendor 1", totalExpense: 20, ExpenseLineItem: [{ expenseAmount: 5 }] },
   *     { vendor: "Vendor 2", totalExpense: 5 }
   *   ]
   * }, { folderKey: "<folderKey>" });
   *
   * console.log(result.transaction!.totalRecordsAffected); // 4
   * console.log(result.transaction!.members[0].id);        // generated expense record ID
   * ```
   *
   * @experimental Writing across related entities requires the multi-entity write feature to be
   * enabled for your tenant.
   */
  upsert(
    entityRef: EntityRef,
    data: Record<string, any>,
    options?: EntityUpsertOptions
  ): Promise<EntityUpsertResponse>;

  /**
   * Updates a root record found by its business key, along with its child records.
   *
   * Only case and templated entities have a business key; for any other entity, pass the record's UUID.
   * Fails with a not-found error when no record has the key; use `upsert` to create one. Leave the
   * business key field out of `data`. Child records are nested under their entity name, and the ones
   * that do not exist yet are created.
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param key - Business key of the root record, or its UUID when the entity has no business key
   * @param data - Fields to update, with child records nested under their entity name
   * @param options - Update options
   * @returns Promise resolving to the write result, with the written child records under `children` ({@link EntityUpdateRecordByKeyResponse})
   *
   * @example
   * ```typescript
   * await entities.updateRecordByKey({ name: "Case" }, "CASE-001", { caseStatus: "Closed" });
   * ```
   *
   * @example Add a child record
   * ```typescript
   * const result = await entities.updateRecordByKey({ name: "Case" }, "CASE-001", {
   *   CaseComment: [{ commentId: "COMMENT-1", comment: "Called the customer" }]
   * }, { folderKey: "<folderKey>" });
   *
   * console.log(result.children["CaseComment"].records);
   * ```
   */
  updateRecordByKey(
    entityRef: EntityRef,
    key: string,
    data: Record<string, any>,
    options?: EntityUpdateRecordByKeyOptions
  ): Promise<EntityUpdateRecordByKeyResponse>;

  /**
   * Queries the records of a child entity through the composite entity it belongs to.
   *
   * Works only on composite entities, such as the one a case keeps its comments in. Other entities are
   * refused with a validation error; query their related entities directly with `queryRecords`.
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * @param entityRef - Composite entity ref (`{ id }` (GUID) or `{ name }`)
   * @param memberName - Name of the child entity
   * @param options - Filter, sort and pagination options
   * @returns Promise resolving to entity records ({@link EntityRecord}) — a NonPaginatedResponse, or a PaginatedResponse when pagination options are used.
   *
   * @example
   * ```typescript
   * const comments = await entities.queryMemberRecords({ name: "Case" }, "CaseComment");
   * ```
   *
   * @example Newest comments of one case
   * ```typescript
   * import { QueryFilterOperator } from '@uipath/uipath-typescript/entities';
   *
   * const page = await entities.queryMemberRecords({ name: "Case" }, "CaseComment", {
   *   filterGroup: { queryFilters: [{ fieldName: "CaseId", operator: QueryFilterOperator.Equals, value: "CASE-001" }] },
   *   sortOptions: [{ fieldName: "CreateTime", isDescending: true }],
   *   pageSize: 25,
   *   folderKey: "<folderKey>"
   * });
   * ```
   */
  queryMemberRecords<T extends EntityQueryMemberRecordsOptions = EntityQueryMemberRecordsOptions>(
    entityRef: EntityRef,
    memberName: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Deletes a record of a child entity through the composite entity it belongs to.
   *
   * The record's own child records are deleted with it. Works only on composite entities. Other
   * entities are refused with a validation error.
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * @param entityRef - Composite entity ref (`{ id }` (GUID) or `{ name }`)
   * @param memberName - Name of the child entity
   * @param recordId - UUID of the child record
   * @param options - Delete options
   * @returns Promise resolving to what was deleted; `deletedCount` is 0 when no record has the ID ({@link EntityDeleteMemberRecordResponse})
   *
   * @example
   * ```typescript
   * // First, get the record id with entities.queryMemberRecords()
   * const { deletedCount } = await entities.deleteMemberRecord({ name: "Case" }, "CaseComment", "<recordId>");
   * ```
   */
  deleteMemberRecord(
    entityRef: EntityRef,
    memberName: string,
    recordId: string,
    options?: EntityDeleteMemberRecordOptions
  ): Promise<EntityDeleteMemberRecordResponse>;

  /**
   * Deletes data from an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Note: Records deleted using deleteRecords will not trigger Data Fabric trigger events. Use {@link deleteRecord} if you need trigger events to fire for the deleted record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordIds - Array of record UUIDs to delete
   * @param options - Delete options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to delete response ({@link EntityDeleteResponse})
   * @example
   * ```typescript
   * // By id
   * const result = await entities.deleteRecords({ id: "<entityId>" }, ["<recordId-1>", "<recordId-2>"]);
   *
   * // By name
   * await entities.deleteRecords({ name: "Customer" }, ["<recordId-1>", "<recordId-2>"], { folderKey: "<folderKey>" });
   * ```
   */
  deleteRecords(entityRef: EntityRef, recordIds: string[], options?: EntityDeleteRecordsOptions): Promise<EntityDeleteResponse>;

  /**
   * Deletes data from an entity by entity ID
   *
   * @deprecated Use {@link deleteRecords} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Records deleted using deleteRecordsById will not trigger Data Fabric trigger events. Use {@link deleteRecord} if you need trigger events to fire for the deleted record.
   *
   * @param id - UUID of the entity
   * @param recordIds - Array of record UUIDs to delete
   * @param options - Delete options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to delete response ({@link EntityDeleteResponse})
   * @example
   * ```typescript
   * // Basic usage
   * const result = await entities.deleteRecordsById(<entityId>, [
   *   <recordId-1>, <recordId-2>
   * ]);
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.deleteRecordsById(<entityId>, [
   *   <recordId-1>, <recordId-2>
   * ], { folderKey: "<folderKey>" });
   * ```
   */
  deleteRecordsById(id: string, recordIds: string[], options?: EntityDeleteRecordsOptions): Promise<EntityDeleteResponse>;

  /**
   * Deletes a single record from an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * Note: Data Fabric supports trigger events only on individual deletes, not on deleting multiple records.
   * Use this method if you need trigger events to fire for the deleted record.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordId - UUID of the record to delete
   * @param options - Optional delete options such as `folderKey` for folder-scoped entities. The `folderKey` property is **experimental**.
   * @returns Promise resolving to void on success
   * @example
   * ```typescript
   * // By id
   * await entities.deleteRecord({ id: "<entityId>" }, "<recordId>");
   *
   * // By name
   * await entities.deleteRecord({ name: "Customer" }, "<recordId>", { folderKey: "<folderKey>" });
   * ```
   */
  deleteRecord(entityRef: EntityRef, recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void>;

  /**
   * Deletes a single record from an entity by entity ID and record ID
   *
   * @deprecated Use {@link deleteRecord} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * Note: Data Fabric supports trigger events only on individual deletes, not on deleting multiple records.
   * Use this method if you need trigger events to fire for the deleted record.
   *
   * @param entityId - UUID of the entity
   * @param recordId - UUID of the record to delete
   * @param options - Optional delete options such as `folderKey` for folder-scoped entities. The `folderKey` property is **experimental**.
   * @returns Promise resolving to void on success
   * @example
   * ```typescript
   * await entities.deleteRecordById("<entityId>", "<recordId>");
   * ```
   */
  deleteRecordById(entityId: string, recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void>;

  /**
   * Queries entity records with filters, sorting, aggregates, and SDK-managed pagination,
   * identified by ref (`{ id }` or `{ name }`)
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecordById} for
   * the guaranteed full value.
   *
   * Cross-entity joins are supported via the `joins` option — see {@link EntityJoin}
   * for constraints and the result-row key format.
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param options - Query options including filterGroup, selectedFields, sortOptions, aggregates, groupBy, joins, havingFilter, and pagination. The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link NonPaginatedResponse} without pagination options,
   *   or {@link PaginatedResponse} when `pageSize`, `cursor`, or `jumpToPage` are provided
   * @example
   * ```typescript
   * import { Entities, LogicalOperator, QueryFilterOperator } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * // By id, non-paginated query with a filter
   * const result = await entities.queryRecords({ id: "<entityId>" }, {
   *   filterGroup: {
   *     logicalOperator: LogicalOperator.And,
   *     queryFilters: [{ fieldName: "status", operator: QueryFilterOperator.Equals, value: "active" }]
   *   },
   *   sortOptions: [{ fieldName: "createdTime", isDescending: true }],
   * });
   *
   * // By name, with pagination
   * const page1 = await entities.queryRecords({ name: "Customer" }, { pageSize: 25 });
   * if (page1.hasNextPage) {
   *   const page2 = await entities.queryRecords({ name: "Customer" }, { cursor: page1.nextCursor });
   * }
   * ```
   */
  queryRecords<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(entityRef: EntityRef, options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Queries entity records with filters, sorting, aggregates, and SDK-managed pagination
   *
   * @deprecated Use {@link queryRecords} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecordById} for
   * the guaranteed full value.
   *
   * Cross-entity joins are supported via the `joins` option — see {@link EntityJoin}
   * for constraints and the result-row key format.
   *
   * @param id - UUID of the entity
   * @param options - Query options including filterGroup, selectedFields, sortOptions, aggregates, groupBy, joins, havingFilter, and pagination. The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link NonPaginatedResponse} without pagination options,
   *   or {@link PaginatedResponse} when `pageSize`, `cursor`, or `jumpToPage` are provided
   * @example
   * ```typescript
   * import { Entities, LogicalOperator, QueryFilterOperator, EntityAggregateFunction, EntityHavingOperator, JoinType } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * // Non-paginated query with a filter
   * const result = await entities.queryRecordsById(<id>, {
   *   filterGroup: {
   *     logicalOperator: LogicalOperator.And,
   *     queryFilters: [{ fieldName: "status", operator: QueryFilterOperator.Equals, value: "active" }]
   *   },
   *   sortOptions: [{ fieldName: "createdTime", isDescending: true }],
   * });
   * console.log(`Found ${result.totalCount} records`);
   *
   * // With pagination
   * const page1 = await entities.queryRecordsById(<id>, { pageSize: 25 });
   * if (page1.hasNextPage) {
   *   const page2 = await entities.queryRecordsById(<id>, { cursor: page1.nextCursor });
   * }
   *
   * // Aggregate: count of records per status
   * await entities.queryRecordsById(<id>, {
   *   selectedFields: ["status"],
   *   groupBy: ["status"],
   *   aggregates: [
   *     { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
   *   ],
   * });
   *
   * // Post-aggregation filter (HAVING): only statuses with more than 5 records
   * await entities.queryRecordsById(<id>, {
   *   selectedFields: ["status"],
   *   groupBy: ["status"],
   *   aggregates: [
   *     { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
   *   ],
   *   havingFilter: {
   *     aggregateFilters: [{ aggregateAlias: "total", operator: EntityHavingOperator.GreaterThan, value: "5" }],
   *   },
   * });
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entities.queryRecordsById(<id>, {
   *   filterGroup: { queryFilters: [{ fieldName: "status", operator: QueryFilterOperator.Equals, value: "active" }] },
   *   folderKey: "<folderKey>",
   * });
   *
   * // Aggregate: total sum and average across all records (no grouping)
   * await entities.queryRecordsById(<id>, {
   *   aggregates: [
   *     { function: EntityAggregateFunction.Sum, field: "amount", alias: "totalAmount" },
   *     { function: EntityAggregateFunction.Avg, field: "amount", alias: "avgAmount" },
   *   ],
   * });
   *
   * // Multi-join: pull fields from related entities into the query
   * // (result rows use entity-qualified keys).
   * await entities.queryRecordsById(<id>, {
   *   selectedFields: ["Order.amount", "Customer.name", "Region.name"],
   *   joins: [
   *     {
   *       entityName: "Order",
   *       joinType: JoinType.LeftJoin,
   *       joinFieldName: "customerId",
   *       relatedEntityName: "Customer",
   *       relatedFieldName: "Id",
   *     },
   *     {
   *       entityName: "Customer",
   *       joinType: JoinType.LeftJoin,
   *       joinFieldName: "regionId",
   *       relatedEntityName: "Region",
   *       relatedFieldName: "Id",
   *     },
   *   ],
   * });
   * ```
   */
  queryRecordsById<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(id: string, options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Imports records from a CSV file into an entity, identified by ref (`{ id }` or `{ name }`)
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param file - CSV file to import as a Blob or File or Uint8Array
   * @param options - Optional import options such as `folderKey` for folder-scoped entities. The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityImportRecordsResponse} with record counts
   * @example
   * ```typescript
   * const fileInput = document.getElementById('csv-input') as HTMLInputElement;
   *
   * // By id
   * const result = await entities.importRecords({ id: "<entityId>" }, fileInput.files[0]);
   *
   * // By name
   * await entities.importRecords({ name: "Customer" }, fileInput.files[0], { folderKey: "<folderKey>" });
   * ```
   */
  importRecords(entityRef: EntityRef, file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse>;

  /**
   * Imports records from a CSV file into an entity
   *
   * @deprecated Use {@link importRecords} with `{ id }` or `{ name }` instead. This method will be removed in a future major version.
   *
   * @param id - UUID of the entity
   * @param file - CSV file to import as a Blob or File or Uint8Array
   * @param options - Optional import options such as `folderKey` for folder-scoped entities. The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityImportRecordsResponse} with record counts
   * @example
   * ```typescript
   * const fileInput = document.getElementById('csv-input') as HTMLInputElement;
   * const result = await entities.importRecordsById(<id>, fileInput.files[0]);
   * ```
   */
  importRecordsById(id: string, file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse>;

  /**
   * Downloads an attachment stored in a File-type field of an entity record, identified by ref (`{ id }` or `{ name }`).
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordId - UUID of the record containing the attachment
   * @param fieldName - Name of the File-type field containing the attachment
   * @param options - Optional download options (e.g. `folderKey` for folder-scoped entities). The `folderKey` property is **experimental**.
   * @returns Promise resolving to Blob containing the file content
   * @example
   * ```typescript
   * import { Entities } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * // Get the entityId from getAll()
   * const allEntities = await entities.getAll();
   * const entityId = allEntities[0].id;
   *
   * // Get the recordId from getAllRecords()
   * const records = await entities.getAllRecords(entityId);
   * const recordId = records[0].Id;
   *
   * // Download attachment by id
   * const response = await entities.downloadAttachment({ id: entityId }, recordId, 'Documents');
   *
   * // Or by name
   * const byName = await entities.downloadAttachment({ name: 'Customer' }, recordId, 'Documents');
   *
   * // Or download using entity method (entityId is already known)
   * const entity = await entities.getById(entityId);
   * const blob = await entity.downloadAttachment(recordId, 'Documents');
   *
   * // Browser: Display Image
   * const url = URL.createObjectURL(response);
   * document.getElementById('image').src = url;
   * // Call URL.revokeObjectURL(url) when done
   *
   * // Browser: Display PDF in iframe
   * const url = URL.createObjectURL(response);
   * document.getElementById('pdf-viewer').src = url;
   * // Call URL.revokeObjectURL(url) when done
   *
   * // Browser: Render PDF with PDF.js
   * const arrayBuffer = await response.arrayBuffer();
   * const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
   *
   * // Node.js: Save to file
   * const buffer = Buffer.from(await response.arrayBuffer());
   * fs.writeFileSync('attachment.pdf', buffer);
   * ```
   */
  downloadAttachment(entityRef: EntityRef, recordId: string, fieldName: string, options?: EntityDownloadAttachmentOptions): Promise<Blob>;

  /**
   * Uploads an attachment to a File-type field of an entity record.
   *
   * Uses multipart/form-data to upload the file content to the specified field.
   * Identified by ref (`{ id }` or `{ name }`).
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordId - UUID of the record to upload the attachment to
   * @param fieldName - Name of the File-type field
   * @param file - File to upload (Blob, File, or Uint8Array)
   * @param options - Optional upload options (e.g. `expansionLevel`, `folderKey` for folder-scoped entities). The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityUploadAttachmentResponse}
   * @example
   * ```typescript
   * import { Entities } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * // Get the entityId from getAll()
   * const allEntities = await entities.getAll();
   * const entityId = allEntities[0].id;
   *
   * // Get the recordId from getAllRecords()
   * const records = await entities.getAllRecords(entityId);
   * const recordId = records[0].Id;
   *
   * // Browser: Upload a file from an input element
   * const fileInput = document.getElementById('file-input') as HTMLInputElement;
   * const file = fileInput.files[0];
   *
   * // By id
   * const response = await entities.uploadAttachment({ id: entityId }, recordId, 'Documents', file);
   *
   * // By name, folder-scoped
   * await entities.uploadAttachment({ name: 'Customer' }, recordId, 'Documents', file, { folderKey: "<folderKey>" });
   *
   * // Node.js: Upload a file from disk
   * const fileBuffer = fs.readFileSync('document.pdf');
   * const blob = new Blob([fileBuffer], { type: 'application/pdf' });
   * const uploaded = await entities.uploadAttachment({ id: entityId }, recordId, 'Documents', blob);
   * ```
   */
  uploadAttachment(entityRef: EntityRef, recordId: string, fieldName: string, file: EntityFileType, options?: EntityUploadAttachmentOptions): Promise<EntityUploadAttachmentResponse>;

  /**
   * Removes an attachment from a File-type field of an entity record, identified by ref (`{ id }` or `{ name }`).
   *
   * @param entityRef - Entity ref (`{ id }` (GUID) or `{ name }`)
   * @param recordId - UUID of the record containing the attachment
   * @param fieldName - Name of the File-type field containing the attachment
   * @param options - Optional delete options (e.g. `folderKey` for folder-scoped entities). The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityDeleteAttachmentResponse}
   * @example
   * ```typescript
   * import { Entities } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * // Get the entityId from getAll()
   * const allEntities = await entities.getAll();
   * const entityId = allEntities[0].id;
   *
   * // Get the recordId from getAllRecords()
   * const records = await entities.getAllRecords(entityId);
   * const recordId = records[0].Id;
   *
   * // Delete attachment by id
   * await entities.deleteAttachment({ id: entityId }, recordId, 'Documents');
   *
   * // Or by name
   * await entities.deleteAttachment({ name: 'Customer' }, recordId, 'Documents');
   *
   * // Or delete using entity method (entityId is already known)
   * const entity = await entities.getById(entityId);
   * await entity.deleteAttachment(recordId, 'Documents');
   * ```
   */
  deleteAttachment(entityRef: EntityRef, recordId: string, fieldName: string, options?: EntityDeleteAttachmentOptions): Promise<EntityDeleteAttachmentResponse>;

  /**
   * Gets entity metadata by entity name with attached operation methods.
   *
   * Sibling of {@link getById} that addresses the entity by name — useful when
   * you only have the resource name (e.g. solution binding overrides that resolve
   * resources by name and `folderKey`), avoiding a lookup to resolve the entity ID.
   *
   * @param entityName - Name of the entity
   * @param options - Optional lookup options such as `folderKey` for folder-scoped entities. The `folderKey` property is **experimental**.
   * @returns Promise resolving to entity metadata with operation methods ({@link EntityGetResponse})
   * @example
   * ```typescript
   * // Get entity metadata by name
   * const entity = await entities.getByName("Customer");
   *
   * // Folder-scoped: pass the entity's folder key
   * const folderEntity = await entities.getByName("Customer", { folderKey: "<folderKey>" });
   *
   * // Call operations directly on the entity
   * const records = await entity.getAllRecords();
   * ```
   */
  getByName(entityName: string, options?: EntityGetByNameOptions): Promise<EntityGetResponse>;

  /**
   * Retrieves entity metadata for an entity declared in `uipath_resources.ts`.
   *
   * @param entity - Handle created with `resource.entity()` from `@uipath/uipath-typescript/resources`
   * @param options - Optional lookup options; pass `folderKey` to scope the lookup to an organizational unit. The `folderKey` property is **experimental**.
   * @returns Promise resolving to the {@link EntityGetResponse} entity metadata with operation methods
   * @example
   * ```typescript
   * // uipath_resources.ts
   * import { resource } from '@uipath/uipath-typescript/resources';
   *
   * export class ProjectResources {
   *   static readonly customers = resource.entity({ name: 'Customers' });
   * }
   *
   * // anywhere in the project
   * const customers = await entities.getByName(ProjectResources.customers);
   * ```
   */
  getByName(entity: EntityResource, options?: EntityGetByNameOptions): Promise<EntityGetResponse>;

  /**
   * Creates a new Data Fabric entity with the given schema
   *
   * To create a **Federated** entity — a read-only view over one or more external (Integration
   * Service) or native sources — set `entityClass` to `Federated`, describe each source in
   * `externalFields`, and pass `[]` for `fields`. A Federated entity with N sources needs N-1
   * `sourceJoinConditionDetails`, all starting from one source, which becomes the primary source.
   *
   * @param name - Entity name — must start with a letter, letters/numbers/underscores only
   *   (e.g., `"productCatalog"`).
   * @param fields - Array of field definitions. Each field's `name` must be camelCase —
   *   start with a letter, letters and numbers only; the Data Fabric backend rejects
   *   underscores in field names.
   * @param options - Optional entity-level settings ({@link EntityCreateOptions}) The `folderKey` property is **experimental**.
   * @returns Promise resolving to the ID of the created entity
   * @example
   * ```typescript
   * import { Entities, EntityClass, DataDirectionType, EntityFieldDataType, JoinType } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * const id = await entities.create("product_catalog", [
   *   { name: "productName", type: EntityFieldDataType.STRING, isRequired: true, isUnique: true },
   *   { name: "price", type: EntityFieldDataType.DECIMAL, defaultValue: "0" },
   * ], { displayName: "Product Catalog", description: "Our product catalog", isRbacEnabled: true });
   *
   * // With advanced sqlType constraints (lengthLimit, decimalPrecision, maxValue, minValue) and defaultValue
   * const ordersId = await entities.create("orders", [
   *   { name: "productName", type: EntityFieldDataType.STRING, isRequired: true, isUnique: true, lengthLimit: 500 },
   *   { name: "price", type: EntityFieldDataType.DECIMAL, decimalPrecision: 4, maxValue: 999999, minValue: 0 },
   *   { name: "quantity", type: EntityFieldDataType.DECIMAL, decimalPrecision: 0, maxValue: 10000, minValue: 1, defaultValue: "0" },
   * ]);
   *
   * // Cross-folder references — link a folder-scoped entity to entities and
   * // system choice sets that live in another folder or at the tenant level.
   * await entities.create("orderLine", [
   *   {
   *     name: "order",
   *     type: EntityFieldDataType.RELATIONSHIP,
   *     referenceEntityId: "<orderEntityId>",
   *     referenceFieldId: "<orderEntityPkId>",
   *     referenceFolderKey: "<otherFolderKey>",     // target lives in a different folder
   *   },
   *   {
   *     name: "userType",
   *     type: EntityFieldDataType.CHOICE_SET_SINGLE,
   *     choiceSetId: "<systemUserTypeChoiceSetId>", // tenant-level system choice set
   *     // referenceFolderKey omitted → SDK looks up the target at tenant scope
   *   },
   * ], { folderKey: "<sourceFolderKey>" });
   *
   * // Federated entity — a read-only view over external and/or native sources.
   * // Native columns stay empty ([]); the schema comes from `externalFields`.
   * await entities.create("<entityName>", [], {
   *   entityClass: EntityClass.Federated,
   *   externalFields: [{
   *     externalConnectionDetail: {
   *       connectionId: "<connectionId>", connectorKey: "<connectorKey>", connectorName: "<connectorName>",
   *       elementInstanceId: 0, folderKey: "<folderKey>",
   *     },
   *     externalObjectDetail: { externalObjectName: "<objectName>", primaryKey: "<primaryKeyField>", isPrimarySource: true, method: "<operationsCatalogJson>" },
   *     fields: [{
   *       field: { name: "<internalFieldName>", type: EntityFieldDataType.STRING },
   *       externalFieldMappingDetail: { externalFieldName: "<externalFieldName>", directionType: DataDirectionType.ReadOnly },
   *     }],
   *   }],
   *   // Multi-source: add more entries to `externalFields` and join them:
   *   // sourceJoinConditionDetails: [{
   *   //   sourceObjectName: "<objectName>", sourceObjectConnectionId: "<connectionId>", sourceJoinField: "<externalFieldName>",
   *   //   joinType: JoinType.LeftJoin,
   *   //   relatedSourceObjectName: "<relatedObjectName>", relatedSourceObjectConnectionId: "<relatedConnectionId>", relatedSourceJoinField: "<relatedExternalFieldName>",
   *   // }],
   * });
   * ```
   * @experimental
   */
  create(name: string, fields: EntityCreateFieldOptions[], options?: EntityCreateOptions): Promise<string>;

  /**
   * Starts an async job that clones the entities/choicesets listed in `entityIds` (plus their full
   * dependency closure, capped at 1000 items) into a folder-scoped target, then resolves with the
   * job descriptor to poll via {@link EntityServiceModel.getCloneJob}.
   *
   * Target must be `Folder`-scoped; source may be `Tenant` or `Folder`. Mode `SchemaAndData`
   * (default) clones schema, rows, and attachments into a clean target; `DataOnly` copies rows into
   * a pre-existing, schema-compatible, empty target. Federated, composite/Case, RBAC-,
   * Insights-, or template-enabled entities and non-Legacy/Native classes are not cloneable.
   *
   * `DataOnly` mode needs only the `DataFabric.Data.*` scopes — the `DataFabric.Schema.*` scopes
   * are required only for `SchemaAndData` mode (which creates the target schema).
   *
   * @param request - Source scope, folder-scoped target, root `entityIds`, and `options` (defaults to `SchemaAndData`).
   * @returns Promise resolving to the {@link EntityCloneJob} descriptor (initial state `Queued`).
   * @example
   * ```typescript
   * import { Entities, EntityCloneScopeType, EntityCloneMode, EntityCloneJobState } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * const job = await entities.clone({
   *   source: { scopeType: EntityCloneScopeType.Tenant },
   *   target: { scopeType: EntityCloneScopeType.Folder, folderKey: "<targetFolderKey>" },
   *   entityIds: ["<rootEntityId>", "<choiceSetId>"],
   *   options: { mode: EntityCloneMode.SchemaAndData },
   * });
   *
   * // Poll to a terminal state.
   * const terminal = [
   *   EntityCloneJobState.Done, EntityCloneJobState.Failed,
   *   EntityCloneJobState.RolledBack, EntityCloneJobState.RollbackFailed,
   * ];
   * let status = await entities.getCloneJob(job.jobId);
   * while (!terminal.includes(status.state)) {
   *   await new Promise((r) => setTimeout(r, 3000));
   *   status = await entities.getCloneJob(job.jobId);
   * }
   * ```
   * @experimental
   */
  clone(request: EntityCloneRequest): Promise<EntityCloneJob>;

  /**
   * Gets the current status of a clone job started by {@link EntityServiceModel.clone}; poll until
   * `state` is terminal (`Done`, `Failed`, `RolledBack`, `RollbackFailed`). On any non-`Done`
   * terminal state, `failureReasonCode`, `failurePhase`, and `failureMessage` are populated.
   *
   * @param jobId - The `jobId` returned when the clone job was started.
   * @returns Promise resolving to the latest {@link EntityCloneJob}.
   * @example
   * ```typescript
   * import { Entities, EntityCloneJobState } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * const status = await entities.getCloneJob("<jobId>");
   * if (status.state === EntityCloneJobState.Failed) console.error(status.failureReasonCode, status.failureMessage);
   * ```
   * @experimental
   */
  getCloneJob(jobId: string): Promise<EntityCloneJob>;

  /**
   * Deletes a Data Fabric entity and all its records
   *
   * @param id - UUID of the entity to delete
   * @param options - Optional {@link EntityDeleteByIdOptions} (e.g. `folderKey` for folder-scoped entities) The `folderKey` property is **experimental**.
   * @returns Promise resolving when the entity is deleted
   * @example
   * ```typescript
   * await entities.deleteById(<id>);
   *
   * // Folder-scoped: pass the entity's folder key
   * await entities.deleteById(<id>, { folderKey: "<folderKey>" });
   * ```
   * @experimental
   */
  deleteById(id: string, options?: EntityDeleteByIdOptions): Promise<void>;

  /**
   * Updates an existing Data Fabric entity — schema and/or metadata.
   *
   * Pass any combination of schema fields (`addFields`, `removeFields`, `updateFields`) and
   * metadata fields (`displayName`, `description`, `isRbacEnabled`). Each group is applied
   * only when the corresponding fields are provided.
   *
   * For **Federated** entities, pass source/join deltas instead: `addExternalSources`,
   * `removeExternalSources`, `addExternalFields`, `removeExternalFields`, `addSourceJoins`,
   * `updateSourceJoin`, `replaceSourceJoins`, and `updateExternalConnection`.
   *
   * - **Identifying things.** A delta that targets an existing source identifies it by **both**
   *   `sourceObjectName` and `sourceConnectionId` (a connector `connectionId`, or the `entityId`
   *   for a native source), because an entity may have two sources with the same object name on
   *   different connections.
   * - **Joins.** A Federated entity with N sources has exactly N-1 joins, all starting from one
   *   source, the *primary source*. The primary source is not stored: it is the source on the
   *   left of every join. A join cannot be removed on its own, since every other source must stay
   *   joined. To change the primary source, pass the complete new join set to `replaceSourceJoins`.
   *   To add a source, pass it in `addExternalSources` together with its join in `addSourceJoins`.
   *   `updateSourceJoin` only changes the join fields of an existing join.
   * - **Fields.** `addExternalFields` maps a field that already exists on the source (a native
   *   entity's column or a connector field); it does not create the underlying field. A source must
   *   keep at least one field, and a field name must be unique across all sources. Mapping settings
   *   (direction, searchable, sortable) cannot be changed after a source is added.
   * - **Sources.** A Federated entity always has at least one source: to replace its only source, remove
   *   it and add the new one in the same call. The saved result is validated by the backend (join graph,
   *   duplicate sources, duplicate field names, empty sources).
   *
   * @param id - UUID of the entity to update
   * @param options - Changes to apply ({@link EntityUpdateByIdOptions}). At least one of `addFields`, `removeFields`, `updateFields`, `displayName`, `description`, `isRbacEnabled`, or a federated source/join delta (`addExternalSources`, `removeExternalSources`, `addExternalFields`, `removeExternalFields`, `addSourceJoins`, `updateSourceJoin`, `replaceSourceJoins`, `updateExternalConnection`) must be provided — calling with no options, `{}`, or only `folderKey` throws a `ValidationError`. Field names passed in `addFields[].name` and `removeFields[].name` must be camelCase — start with a letter, letters and numbers only; the Data Fabric backend rejects underscores in field names. The `folderKey` property is **experimental**.
   * @returns Promise resolving when the update is complete
   *
   * @example
   * ```typescript
   * import { Entities, EntityFieldDataType, DataDirectionType, JoinType } from '@uipath/uipath-typescript/entities';
   *
   * // Schema-only: add a field and remove another
   * await entities.updateById(<id>, {
   *   addFields: [{ name: "notes", type: EntityFieldDataType.MULTILINE_TEXT }],
   *   removeFields: [{ name: "oldField" }],
   * });
   *
   * // Metadata-only: rename the entity
   * await entities.updateById(<id>, {
   *   displayName: "My Updated Entity",
   *   description: "Updated description",
   * });
   *
   * // Combined: update a field and rename at the same time
   * await entities.updateById(<id>, {
   *   updateFields: [{ id: <fieldId>, displayName: "Unit Price", isRequired: true }],
   *   displayName: "Price Catalog",
   * });
   *
   * // Add a STRING/DECIMAL field with explicit advanced sqlType constraints and defaultValue
   * await entities.updateById(<id>, {
   *   addFields: [
   *     { name: "summary", type: EntityFieldDataType.STRING, lengthLimit: 500, defaultValue: "summary" },
   *     { name: "amount", type: EntityFieldDataType.DECIMAL, decimalPrecision: 4, maxValue: 999999, minValue: 0 },
   *   ],
   *   updateFields: [
   *     { id: <fieldId>, lengthLimit: 1000 },
   *   ],
   * });
   *
   * // Folder-scoped entity: add a field to an entity that lives in a non-tenant folder
   * await entities.updateById(<id>, {
   *   folderKey: "<folderKey>",
   *   addFields: [{ name: "notes", type: EntityFieldDataType.MULTILINE_TEXT }],
   * });
   *
   * // Federated: add a source joined to the existing graph. Every source is identified by
   * // (sourceObjectName, sourceConnectionId) — a connector connectionId, or a native entityId.
   * await entities.updateById(<id>, {
   *   addExternalSources: [{
   *     externalConnectionDetail: { connectionId: "<connectionId>", elementInstanceId: 0, connectorKey: "<connectorKey>", connectorName: "<connectorName>" },
   *     externalObjectDetail: { externalObjectName: "<relatedObjectName>", primaryKey: "<primaryKeyField>", method: "<operationsCatalogJson>" },
   *     fields: [{ field: { name: "<internalFieldName>", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "<externalFieldName>", directionType: DataDirectionType.ReadOnly } }],
   *   }],
   *   addSourceJoins: [{ sourceObjectName: "<objectName>", sourceObjectConnectionId: "<connectionId>", sourceJoinField: "<externalFieldName>", relatedSourceObjectName: "<relatedObjectName>", relatedSourceObjectConnectionId: "<relatedConnectionId>", relatedSourceJoinField: "<relatedExternalFieldName>", joinType: JoinType.LeftJoin }],
   * });
   *
   * // Federated: add a field to an existing source (maps a field that already exists on it)
   * await entities.updateById(<id>, {
   *   addExternalFields: [{ sourceObjectName: "<objectName>", sourceConnectionId: "<connectionId>", fields: [{ field: { name: "<internalFieldName>", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "<externalFieldName>", directionType: DataDirectionType.ReadOnly } }] }],
   * });
   *
   * // Federated: change the join fields of an existing join (its sources and direction stay the same)
   * await entities.updateById(<id>, {
   *   updateSourceJoin: [{ sourceObjectName: "<objectName>", sourceConnectionId: "<connectionId>", relatedSourceObjectName: "<relatedObjectName>", relatedSourceConnectionId: "<relatedConnectionId>", sourceJoinField: "<externalFieldName>" }],
   * });
   *
   * // Federated: change the primary source. Pass the complete new join set, rooted at the new
   * // primary source (here "<newPrimaryObject>"); every other source is the related side of one join.
   * await entities.updateById(<id>, {
   *   replaceSourceJoins: [
   *     { sourceObjectName: "<newPrimaryObject>", sourceObjectConnectionId: "<connectionId>", sourceJoinField: "<externalFieldName>", relatedSourceObjectName: "<otherObject>", relatedSourceObjectConnectionId: "<otherConnectionId>", relatedSourceJoinField: "<otherExternalFieldName>", joinType: JoinType.LeftJoin },
   *   ],
   * });
   *
   * // Federated: swap a connector source's connection id
   * await entities.updateById(<id>, {
   *   updateExternalConnection: [{ sourceObjectName: "<objectName>", sourceConnectionId: "<currentConnectionId>", newConnectionId: "<newConnectionId>" }],
   * });
   *
   * // Federated: remove a non-primary source (its join is removed with it)
   * await entities.updateById(<id>, { removeExternalSources: [{ sourceObjectName: "<relatedObjectName>", sourceConnectionId: "<relatedConnectionId>" }] });
   * ```
   * @experimental
   */
  updateById(id: string, options?: EntityUpdateByIdOptions): Promise<void>;

}

/**
 * Entity methods interface - defines operations that can be performed on an entity
 */
export interface EntityMethods {
  /**
   * Insert a single record into this entity
   *
   * Note: Data Fabric supports trigger events only on individual inserts, not on inserting multiple records.
   * Use this method if you need trigger events to fire for the inserted record.
   *
   * @param data - Record to insert
   * @param options - Insert options
   * @returns Promise resolving to the inserted record with generated record ID
   */
  insertRecord(data: Record<string, any>, options?: EntityInsertRecordOptions): Promise<EntityInsertResponse>;

  /**
   * Insert multiple records into this entity using insertRecords
   *
   * Note: Inserting multiple records do not trigger Data Fabric trigger events. Use {@link insertRecord} if you need
   * trigger events to fire for each inserted record.
   *
   * @param data - Array of records to insert
   * @param options - Insert options
   * @returns Promise resolving to batch insert response
   */
  insertRecords(data: Record<string, any>[], options?: EntityInsertRecordsOptions): Promise<EntityBatchInsertResponse>;

  /**
   * Update a single record in this entity
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * Note: Data Fabric supports trigger events only on individual updates, not on updating multiple records.
   * Use this method if you need trigger events to fire for the updated record.
   *
   * @param recordId - UUID of the record to update
   * @param data - Key-value pairs of fields to update
   * @param options - Update options
   * @returns Promise resolving to the updated record
   */
  updateRecord(recordId: string, data: Record<string, any>, options?: EntityUpdateRecordOptions): Promise<EntityUpdateRecordResponse>;

  /**
   * Update data in this entity
   *
   * Omit `MULTILINE_MAX` keys unless you intend to replace their content: a record echoed back
   * from a list or query carries only a preview, and writing that overwrites the stored value
   * (see {@link EntityFieldDataType.MULTILINE_MAX}). Those fields are not returned in the
   * response either.
   *
   * Note: Records updated using updateRecords will not trigger Data Fabric trigger events. Use {@link updateRecord} if you need
   * trigger events to fire for each updated record.
   *
   * @param data - Array of records to update. Each record MUST contain the record Id,
   *               otherwise the update will fail.
   * @param options - Update options
   * @returns Promise resolving to update response
   */
  updateRecords(data: EntityRecord[], options?: EntityUpdateRecordsOptions): Promise<EntityUpdateResponse>;

  /**
   * Upserts a record into this entity, optionally with its related child records.
   *
   * See {@link EntityServiceModel.upsert} for the two payload forms and which entities take them.
   *
   * @param data - Record fields, optionally with child records nested under their entity name
   * @param options - Upsert options
   * @returns Promise resolving to the written root record's `Id`, plus the per-record results of a tree write
   *
   * @experimental Writing across related entities requires the multi-entity write feature to be
   * enabled for your tenant.
   */
  upsert(data: Record<string, any>, options?: EntityUpsertOptions): Promise<EntityUpsertResponse>;

  /**
   * Updates a record of this entity found by its business key, along with its child records.
   *
   * Only case and templated entities have a business key; for any other entity, pass the record's UUID.
   * Fails with a not-found error when no record has the key. Leave the business key field out of
   * `data`; child records that do not exist yet are created.
   *
   * @experimental
   *
   * @param key - Business key of the record, or its UUID when the entity has no business key
   * @param data - Fields to update, with child records nested under their entity name
   * @param options - Update options
   * @returns Promise resolving to the write result
   */
  updateRecordByKey(key: string, data: Record<string, any>, options?: EntityUpdateRecordByKeyOptions): Promise<EntityUpdateRecordByKeyResponse>;

  /**
   * Queries the records of one of this entity's child entities. Works only on composite entities.
   *
   * @experimental
   *
   * @param memberName - Name of the child entity
   * @param options - Filter, sort and pagination options
   * @returns Promise resolving to the matching records
   */
  queryMemberRecords<T extends EntityQueryMemberRecordsOptions = EntityQueryMemberRecordsOptions>(
    memberName: string,
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Deletes a record of one of this entity's child entities, along with that record's own child records.
   * Works only on composite entities.
   *
   * @experimental
   *
   * @param memberName - Name of the child entity
   * @param recordId - UUID of the child record
   * @param options - Delete options
   * @returns Promise resolving to what was deleted; `deletedCount` is 0 when no record has the ID
   */
  deleteMemberRecord(memberName: string, recordId: string, options?: EntityDeleteMemberRecordOptions): Promise<EntityDeleteMemberRecordResponse>;

  /**
   * Delete data from this entity
   *
   * Note: Records deleted using deleteRecords will not trigger Data Fabric trigger events. Use {@link deleteRecord} if you need trigger events to fire for the deleted record.
   *
   * @param recordIds - Array of record UUIDs to delete
   * @param options - Delete options
   * @returns Promise resolving to delete response
   */
  deleteRecords(recordIds: string[], options?: EntityDeleteRecordsOptions): Promise<EntityDeleteResponse>;

  /**
   * Delete a single record from this entity
   *
   * Note: Data Fabric supports trigger events only on individual deletes, not on deleting multiple records.
   * Use this method if you need trigger events to fire for the deleted record.
   *
   * @param recordId - UUID of the record to delete
   * @param options - Optional {@link EntityDeleteRecordByIdOptions} (e.g. `folderKey` for folder-scoped entities)
   * @returns Promise resolving to void on success
   */
  deleteRecord(recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void>;

  /**
   * Get all records from this entity
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecord} for the
   * guaranteed full value.
   *
   * @param options - Query options. The `folderKey` property is **experimental**.
   * @returns Promise resolving to query response
   */
  getAllRecords<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Gets a single record from this entity by record ID
   *
   * Returns the full record, including the complete content of `MULTILINE_MAX` fields.
   *
   * @param recordId - UUID of the record
   * @param options - Query options including expansionLevel
   * @returns Promise resolving to the entity record
   */
  getRecord(recordId: string, options?: EntityGetRecordByIdOptions): Promise<EntityRecord>;

  /**
   * Downloads an attachment stored in a File-type field of an entity record
   *
   * @param recordId - UUID of the record containing the attachment
   * @param fieldName - Name of the File-type field containing the attachment
   * @param options - Optional {@link EntityDownloadAttachmentOptions} (e.g. folderKey) The `folderKey` property is **experimental**.
   * @returns Promise resolving to Blob containing the file content
   */
  downloadAttachment(recordId: string, fieldName: string, options?: EntityDownloadAttachmentOptions): Promise<Blob>;

  /**
   * Uploads an attachment to a File-type field of an entity record
   *
   * @param recordId - UUID of the record to upload the attachment to
   * @param fieldName - Name of the File-type field
   * @param file - File to upload (Blob, File, or Uint8Array)
   * @param options - Optional {@link EntityUploadAttachmentOptions} (e.g. expansionLevel, folderKey) The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityUploadAttachmentResponse}
   */
  uploadAttachment(recordId: string, fieldName: string, file: EntityFileType, options?: EntityUploadAttachmentOptions): Promise<EntityUploadAttachmentResponse>;

  /**
   * Deletes an attachment from a File-type field of an entity record
   *
   * @param recordId - UUID of the record containing the attachment
   * @param fieldName - Name of the File-type field containing the attachment
   * @param options - Optional {@link EntityDeleteAttachmentOptions} (e.g. folderKey) The `folderKey` property is **experimental**.
   * @returns Promise resolving to {@link EntityDeleteAttachmentResponse}
   */
  deleteAttachment(recordId: string, fieldName: string, options?: EntityDeleteAttachmentOptions): Promise<EntityDeleteAttachmentResponse>;

  /**
   * @deprecated Use {@link insertRecord} instead.
   * @hidden
   */
  insert(data: Record<string, any>, options?: EntityInsertOptions): Promise<EntityInsertResponse>;

  /**
   * @deprecated Use {@link insertRecords} instead.
   * @hidden
   */
  batchInsert(data: Record<string, any>[], options?: EntityBatchInsertOptions): Promise<EntityBatchInsertResponse>;

  /**
   * Queries records in this entity with filters, sorting, aggregates, and SDK-managed pagination
   *
   * `MULTILINE_MAX` fields are returned as a bounded preview, not necessarily the whole
   * value (see {@link EntityFieldDataType.MULTILINE_MAX}); use {@link getRecord} for the
   * guaranteed full value.
   *
   * Cross-entity joins are supported via the `joins` option — see {@link EntityJoin}
   * for constraints and the result-row key format.
   *
   * @param options - Query options including filterGroup, selectedFields, sortOptions, aggregates, groupBy, joins, havingFilter, and pagination
   * @returns Promise resolving to {@link NonPaginatedResponse} without pagination options,
   *   or {@link PaginatedResponse} when `pageSize`, `cursor`, or `jumpToPage` are provided
   * @example
   * ```typescript
   * import { Entities, LogicalOperator, QueryFilterOperator, EntityAggregateFunction, EntityHavingOperator, JoinType } from '@uipath/uipath-typescript/entities';
   *
   * const entities = new Entities(sdk);
   *
   * const entity = await entities.getById(<entityId>);
   * const result = await entity.queryRecords({
   *   filterGroup: {
   *     logicalOperator: LogicalOperator.And,
   *     queryFilters: [{ fieldName: "status", operator: QueryFilterOperator.Equals, value: "active" }]
   *   },
   *   sortOptions: [{ fieldName: "createdTime", isDescending: true }],
   * });
   * console.log(`Found ${result.totalCount} records`);
   *
   * // Aggregate: count of records per status
   * await entity.queryRecords({
   *   selectedFields: ["status"],
   *   groupBy: ["status"],
   *   aggregates: [
   *     { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
   *   ],
   * });
   *
   * // Post-aggregation filter (HAVING): only statuses with more than 5 records
   * await entity.queryRecords({
   *   selectedFields: ["status"],
   *   groupBy: ["status"],
   *   aggregates: [
   *     { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
   *   ],
   *   havingFilter: {
   *     aggregateFilters: [{ aggregateAlias: "total", operator: EntityHavingOperator.GreaterThan, value: "5" }],
   *   },
   * });
   *
   * // Aggregate: total sum and average across all records (no grouping)
   * await entity.queryRecords({
   *   aggregates: [
   *     { function: EntityAggregateFunction.Sum, field: "amount", alias: "totalAmount" },
   *     { function: EntityAggregateFunction.Avg, field: "amount", alias: "avgAmount" },
   *   ],
   * });
   *
   * // Multi-join: pull fields from related entities into the query
   * // (result rows use entity-qualified keys).
   * await entity.queryRecords({
   *   selectedFields: ["Order.amount", "Customer.name", "Region.name"],
   *   joins: [
   *     {
   *       entityName: "Order",
   *       joinType: JoinType.LeftJoin,
   *       joinFieldName: "customerId",
   *       relatedEntityName: "Customer",
   *       relatedFieldName: "Id",
   *     },
   *     {
   *       entityName: "Customer",
   *       joinType: JoinType.LeftJoin,
   *       joinFieldName: "regionId",
   *       relatedEntityName: "Region",
   *       relatedFieldName: "Id",
   *     },
   *   ],
   * });
   * ```
   */
  queryRecords<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Imports records from a CSV file into this entity
   *
   * @param file - CSV file to import as a Blob, File, or Uint8Array
   * @param options - Optional {@link EntityImportRecordsByIdOptions} (e.g. `folderKey` for folder-scoped entities)
   * @returns Promise resolving to {@link EntityImportRecordsResponse} with record counts
   * @example
   * ```typescript
   * const entity = await entities.getById(<entityId>);
   * const fileInput = document.getElementById('csv-input') as HTMLInputElement;
   * const result = await entity.importRecords(fileInput.files[0]);
   * console.log(`Inserted ${result.insertedRecords} of ${result.totalRecords} records`);
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entity.importRecords(fileInput.files[0], { folderKey: "<folderKey>" });
   * ```
   */
  importRecords(file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse>;

  /**
   * @deprecated Use {@link getAllRecords} instead.
   * @hidden
   */
  getRecords<T extends EntityGetRecordsByIdOptions = EntityGetRecordsByIdOptions>(options?: T): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<EntityRecord>
      : NonPaginatedResponse<EntityRecord>
  >;

  /**
   * Deletes this entity and all its records
   *
   * @param options - Optional {@link EntityDeleteByIdOptions} (e.g. `folderKey` for folder-scoped entities)
   * @returns Promise resolving when the entity is deleted
   * @example
   * ```typescript
   * const entity = await entities.getById(<id>);
   * await entity.delete();
   *
   * // Folder-scoped entity: pass the entity's folder key
   * await entity.delete({ folderKey: "<folderKey>" });
   * ```
   * @experimental
   */
  delete(options?: EntityDeleteByIdOptions): Promise<void>;

  /**
   * Updates this entity — schema and/or metadata.
   *
   * @param options - Changes to apply ({@link EntityUpdateByIdOptions}). At least one of `addFields`, `removeFields`, `updateFields`, `displayName`, `description`, `isRbacEnabled`, or a federated source/join delta (`addExternalSources`, `removeExternalSources`, `addExternalFields`, `removeExternalFields`, `addSourceJoins`, `updateSourceJoin`, `replaceSourceJoins`, `updateExternalConnection`) must be provided — calling with no options, `{}`, or only `folderKey` throws a `ValidationError`. Field names passed in `addFields[].name` and `removeFields[].name` must be camelCase — start with a letter, letters and numbers only; the Data Fabric backend rejects underscores in field names. The `folderKey` property is **experimental**.
   * @returns Promise resolving when the update is complete
   * @example
   * ```typescript
   * const entity = await entities.getById(<id>);
   * await entity.update({
   *   displayName: "Updated Name",
   *   addFields: [{ name: "notes", type: EntityFieldDataType.MULTILINE_TEXT }],
   * });
   *
   * // Add a STRING/DECIMAL field with explicit advanced sqlType constraints 
   * await entity.update({
   *   addFields: [
   *     { name: "summary", type: EntityFieldDataType.STRING, lengthLimit: 500, defaultValue: "string" },
   *     { name: "amount", type: EntityFieldDataType.DECIMAL, decimalPrecision: 4, maxValue: 999999, minValue: 0 },
   *   ],
   * });
   * ```
   * @experimental
   */
  update(options?: EntityUpdateByIdOptions): Promise<void>;

}

/**
 * Entity with methods combining metadata with operation methods
 */
export type EntityGetResponse = RawEntityGetResponse & EntityMethods;

/**
 * Creates entity methods that can be attached to entity data
 *
 * @param entityData - The entity metadata
 * @param service - The entity service instance
 * @returns Object containing entity methods
 */
function createEntityMethods(entityData: RawEntityGetResponse, service: EntityServiceModel): EntityMethods {
  return {
    async insertRecord(data: Record<string, any>, options?: EntityInsertRecordOptions): Promise<EntityInsertResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.insertRecord({ id: entityData.id }, data, options);
    },

    async insertRecords(data: Record<string, any>[], options?: EntityInsertRecordsOptions): Promise<EntityBatchInsertResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.insertRecords({ id: entityData.id }, data, options);
    },

    async updateRecord(recordId: string, data: Record<string, any>, options?: EntityUpdateRecordOptions): Promise<EntityUpdateRecordResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      if (!recordId) throw new Error('Record ID is undefined');
      return service.updateRecord({ id: entityData.id }, recordId, data, options);
    },

    async updateRecords(data: EntityRecord[], options?: EntityUpdateRecordsOptions): Promise<EntityUpdateResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.updateRecords({ id: entityData.id }, data, options);
    },

    async upsert(data: Record<string, any>, options?: EntityUpsertOptions): Promise<EntityUpsertResponse> {
      if (!entityData.name) throw new Error('Entity name is undefined');
      return service.upsert({ name: entityData.name }, data, options);
    },

    async updateRecordByKey(key: string, data: Record<string, any>, options?: EntityUpdateRecordByKeyOptions): Promise<EntityUpdateRecordByKeyResponse> {
      if (!entityData.name) throw new Error('Entity name is undefined');
      return service.updateRecordByKey({ name: entityData.name }, key, data, options);
    },

    async queryMemberRecords<T extends EntityQueryMemberRecordsOptions = EntityQueryMemberRecordsOptions>(memberName: string, options?: T): Promise<
      T extends HasPaginationOptions<T>
        ? PaginatedResponse<EntityRecord>
        : NonPaginatedResponse<EntityRecord>
    > {
      if (!entityData.name) throw new Error('Entity name is undefined');
      return service.queryMemberRecords({ name: entityData.name }, memberName, options);
    },

    async deleteMemberRecord(memberName: string, recordId: string, options?: EntityDeleteMemberRecordOptions): Promise<EntityDeleteMemberRecordResponse> {
      if (!entityData.name) throw new Error('Entity name is undefined');
      return service.deleteMemberRecord({ name: entityData.name }, memberName, recordId, options);
    },

    async deleteRecords(recordIds: string[], options?: EntityDeleteRecordsOptions): Promise<EntityDeleteResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.deleteRecords({ id: entityData.id }, recordIds, options);
    },

    async deleteRecord(recordId: string, options?: EntityDeleteRecordByIdOptions): Promise<void> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      if (!recordId) throw new Error('Record ID is undefined');
      return service.deleteRecord({ id: entityData.id }, recordId, options);
    },

    async getAllRecords<T extends EntityGetAllRecordsOptions = EntityGetAllRecordsOptions>(options?: T): Promise<
      T extends HasPaginationOptions<T>
        ? PaginatedResponse<EntityRecord>
        : NonPaginatedResponse<EntityRecord>
    > {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.getAllRecords<T>(entityData.id, options);
    },

    async getRecord(recordId: string, options?: EntityGetRecordByIdOptions): Promise<EntityRecord> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      if (!recordId) throw new Error('Record ID is undefined');
      return service.getRecordById(entityData.id, recordId, options);
    },

    async downloadAttachment(recordId: string, fieldName: string, options?: EntityDownloadAttachmentOptions): Promise<Blob> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.downloadAttachment({ id: entityData.id }, recordId, fieldName, options);
    },

    async uploadAttachment(recordId: string, fieldName: string, file: EntityFileType, options?: EntityUploadAttachmentOptions): Promise<EntityUploadAttachmentResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.uploadAttachment({ id: entityData.id }, recordId, fieldName, file, options);
    },

    async deleteAttachment(recordId: string, fieldName: string, options?: EntityDeleteAttachmentOptions): Promise<EntityDeleteAttachmentResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.deleteAttachment({ id: entityData.id }, recordId, fieldName, options);
    },

    async queryRecords<T extends EntityQueryRecordsOptions = EntityQueryRecordsOptions>(options?: T): Promise<
      T extends HasPaginationOptions<T>
        ? PaginatedResponse<EntityRecord>
        : NonPaginatedResponse<EntityRecord>
    > {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.queryRecords({ id: entityData.id }, options);
    },

    async importRecords(file: EntityFileType, options?: EntityImportRecordsByIdOptions): Promise<EntityImportRecordsResponse> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.importRecords({ id: entityData.id }, file, options);
    },

    async insert(data: Record<string, any>, options?: EntityInsertOptions): Promise<EntityInsertResponse> {
      return this.insertRecord(data, options);
    },

    async batchInsert(data: Record<string, any>[], options?: EntityBatchInsertOptions): Promise<EntityBatchInsertResponse> {
      return this.insertRecords(data, options);
    },


    async getRecords<T extends EntityGetRecordsByIdOptions = EntityGetRecordsByIdOptions>(options?: T): Promise<
      T extends HasPaginationOptions<T>
        ? PaginatedResponse<EntityRecord>
        : NonPaginatedResponse<EntityRecord>
    > {
      return this.getAllRecords(options);
    },

    async delete(options?: EntityDeleteByIdOptions): Promise<void> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.deleteById(entityData.id, options);
    },

    async update(options: EntityUpdateByIdOptions): Promise<void> {
      if (!entityData.id) throw new Error('Entity ID is undefined');
      return service.updateById(entityData.id, options);
    },
  };
}

/**
 * Creates an actionable entity by combining entity metadata with data and management methods
 *
 * @param entityData - The raw entity data from API
 * @param service - The entity service instance
 * @returns Entity metadata with added methods
 */
export function createEntityWithMethods(
  entityData: RawEntityGetResponse,
  service: EntityServiceModel
): EntityGetResponse {
  const methods = createEntityMethods(entityData, service);
  return Object.assign({}, entityData, methods) as EntityGetResponse;
}
