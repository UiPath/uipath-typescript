import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import {
  getServices,
  getTestConfig,
  describeIntegration,
  cleanupTestEntityRecords,
  InitMode,
} from '../../config/unified-setup';
import { registerResource } from '../../utils/cleanup';
import { awaitRecordVisible, createEntityAwaitingReady, generateRandomString, generateRandomInt, generateRandomFloat, hasValidPagination, wait } from '../../utils/helpers';
import {
  EntityCreateFieldOptions,
  EntityFieldDataType,
  EntityMultiEntityWriteOperation,
  EntityMultiEntityWriteResponseNode,
  EntityRecord,
  FieldDisplayType,
  FieldMetaData,
  QueryFilterOperator,
  RawEntityGetResponse,
} from '../../../../src/models/data-fabric/entities.types';
import { EntityGetResponse } from '../../../../src/models/data-fabric/entities.models';
import { DATA_FABRIC_TENANT_FOLDER_ID } from '../../../../src/utils/constants/endpoints';
import { isNotFoundError } from '../../../../src/core/errors/guards';
import { resource } from '@/resources';

/** How long a write gets to show in, or leave, a query. */
const INDEX_WAIT = { timeout: 30_000, interval: 1000 };

// Cache for choice set values to avoid repeated API calls within a test run
const choiceSetValueCache = new Map<string, any[]>();

/**
 * Fetches and caches choice set values for a given choice set ID.
 * When the target choice set lives in a folder (not tenant-level), pass that
 * folder's key so the lookup carries the X-UIPATH-FolderKey header — otherwise
 * the server returns empty values and required CS fields end up undefined.
 */
async function getChoiceSetValues(choiceSetId: string, folderKey?: string): Promise<any[]> {
  const cacheKey = `${folderKey ?? ''}::${choiceSetId}`;
  if (choiceSetValueCache.has(cacheKey)) {
    return choiceSetValueCache.get(cacheKey)!;
  }
  const { choiceSets } = getServices();
  const result = await choiceSets.getById(choiceSetId, folderKey ? { folderKey } : undefined);
  const values = result.items || [];
  choiceSetValueCache.set(cacheKey, values);
  return values;
}

/**
 * Generates a dummy value for a given entity field based on its data type.
 * Handles all EntityFieldDataType values so tests work regardless of entity schema.
 */
function generateFieldValue(field: FieldMetaData): any {
  const { fieldDataType } = field;

  if (!fieldDataType) return `Test_${generateRandomString(6)}`;

  switch (fieldDataType.name) {
    case EntityFieldDataType.STRING:
      return `Test_${generateRandomString(8)}`;
    case EntityFieldDataType.MULTILINE_TEXT:
      return `Test multiline\n${generateRandomString(12)}`;
    case EntityFieldDataType.MULTILINE_MAX:
      return `Test multiline max\n${generateRandomString(64)}`;
    case EntityFieldDataType.INTEGER: {
      const max = fieldDataType.maxValue ?? 10000;
      const min = fieldDataType.minValue ?? 0;
      return generateRandomInt(min, max);
    }
    case EntityFieldDataType.BIG_INTEGER: {
      const max = fieldDataType.maxValue ?? 100000;
      const min = fieldDataType.minValue ?? 0;
      return generateRandomInt(min, max);
    }
    case EntityFieldDataType.FLOAT:
    case EntityFieldDataType.DOUBLE: {
      const max = fieldDataType.maxValue ?? 1000;
      const min = fieldDataType.minValue ?? 0;
      return generateRandomFloat(min, max);
    }
    case EntityFieldDataType.DECIMAL: {
      const precision = fieldDataType.decimalPrecision ?? 2;
      const max = fieldDataType.maxValue ?? 1000;
      const min = fieldDataType.minValue ?? 0;
      return generateRandomFloat(min, max, precision);
    }
    case EntityFieldDataType.BOOLEAN:
      return true;
    case EntityFieldDataType.DATE:
      return new Date().toISOString().split('T')[0];
    case EntityFieldDataType.DATETIME:
    case EntityFieldDataType.DATETIME_WITH_TZ:
      return new Date().toISOString();
    case EntityFieldDataType.UUID:
      return undefined; // UUIDs are typically auto-generated
    default:
      return `Test_${generateRandomString(6)}`;
  }
}

/**
 * Returns only the fields that are safe to write to when inserting a record.
 * Filters out system fields, primary keys, auto-numbers, relationships, and UUIDs.
 * File fields are excluded because the SDK does not expose a file upload API.
 */
function getWritableFields(fields: FieldMetaData[]): FieldMetaData[] {
  return fields.filter(
    (f) =>
      !f.isSystemField &&
      !f.isPrimaryKey &&
      !f.isHiddenField &&
      f.fieldDisplayType !== FieldDisplayType.AutoNumber &&
      f.fieldDisplayType !== FieldDisplayType.Relationship &&
      f.fieldDisplayType !== FieldDisplayType.File &&
      // A choice-set value must be an existing choice id; a generated string is
      // rejected ("Single choiceset value Test_x is not integer")
      f.fieldDisplayType !== FieldDisplayType.ChoiceSetSingle &&
      f.fieldDisplayType !== FieldDisplayType.ChoiceSetMultiple &&
      f.fieldDataType?.name !== EntityFieldDataType.UUID
  );
}

/**
 * Builds a dummy record object that conforms to the entity's schema.
 * Discovers the schema dynamically and generates appropriate values, including
 * looking up valid choice set values for ChoiceSetSingle/ChoiceSetMultiple fields.
 */
async function buildDummyRecord(entityMetadata: RawEntityGetResponse): Promise<Record<string, any>> {
  const writableFields = getWritableFields(entityMetadata.fields);
  const record: Record<string, any> = {};

  for (const field of writableFields) {
    if (
      field.fieldDisplayType === FieldDisplayType.ChoiceSetSingle ||
      field.fieldDisplayType === FieldDisplayType.ChoiceSetMultiple
    ) {
      const choiceSetId = field.choiceSetId || field.referenceChoiceSet?.id;
      if (!choiceSetId) continue;

      // When the target CS lives in a folder, the lookup needs that folder's
      // key to return values. Tenant-level CS targets carry the all-zeros
      // folderId — treat that as "no folder header".
      const csFolderId = field.referenceChoiceSet?.folderId;
      const csFolderKey = csFolderId && csFolderId !== DATA_FABRIC_TENANT_FOLDER_ID ? csFolderId : undefined;
      const values = await getChoiceSetValues(choiceSetId, csFolderKey);
      if (values.length === 0) continue;

      if (field.fieldDisplayType === FieldDisplayType.ChoiceSetSingle) {
        record[field.name] = values[0].numberId;
      } else {
        record[field.name] = [values[0].numberId];
      }
    } else {
      const value = generateFieldValue(field);
      if (value !== undefined) {
        record[field.name] = value;
      }
    }
  }

  return record;
}

/**
 * Collects all non-root record IDs, starting with the deepest children.
 * Cleanup deletes children before parents, since referenced parents can’t be deleted.
 */
function collectDescendantIds(node: EntityMultiEntityWriteResponseNode): string[] {
  return node.members.flatMap((m) => [...collectDescendantIds(m), m.id]);
}

/**
 * Returns the named entity, creating it if the tenant does not already have it, so the upsert suite can run on a fresh tenant. 
 * If it already exists, it is used as-is; fields only define what to create.
 */
async function ensureEntity(
  name: string,
  fields: EntityCreateFieldOptions[],
): Promise<EntityGetResponse> {
  const { entities } = getServices();
  try {
    return await entities.getByName(name);
  } catch (error) {
    // An unknown entity comes back as a 400, not a 404, so the status alone cannot tell "absent" from "malformed request".
    const absent = isNotFoundError(error)
      || (error instanceof Error && /not found/i.test(error.message));
    if (!absent) throw error;
  }

  try {
    const entityId = await createEntityAwaitingReady(entities, name, fields);
    return await entities.getById(entityId);
  } catch (createError) {
    console.warn(createError);
    try {
      return await entities.getByName(name);
    } catch (retryError) {
      console.warn(retryError);
      throw createError;
    }
  }
}

const modes: InitMode[] = ['v0', 'v1'];

/**
 * The import response carries counts, not record IDs — resolve the IDs of the
 * rows an import created so the afterAll cleanup can delete them. Untracked
 * imports accumulate on the shared test entity forever. The query index lags
 * the import, so poll briefly until every value is queryable; rows that never
 * surface are reported rather than silently left behind.
 */
async function resolveImportedRecordIds(
  entityId: string,
  fieldName: string,
  values: string[],
  label: string,
): Promise<string[]> {
  const { entities } = getServices();
  let ids: string[] = [];
  for (let attempt = 1; attempt <= 5 && ids.length < values.length; attempt++) {
    if (attempt > 1) {
      await wait(1500);
    }
    const found = await Promise.all(
      values.map((value) =>
        entities.queryRecordsById(entityId, {
          filterGroup: { queryFilters: [{ fieldName, operator: QueryFilterOperator.Equals, value }] },
        }),
      ),
    );
    ids = found.flatMap((r) => r.items.map((item) => item.Id));
  }
  if (ids.length < values.length) {
    console.warn(`${label}: only ${ids.length}/${values.length} imported rows became queryable — untracked rows may remain on the test entity`);
  }
  return ids;
}

describeIntegration('Data Fabric Entities Records - Integration Tests', 'both', modes, (mode) => {

  let testEntityId: string | null = null;
  let entityMetadata: RawEntityGetResponse | null = null;
  const createdRecordIds: string[] = [];

  describe('getAll', () => {
    it('should retrieve all entities', async () => {
      const { entities } = getServices();

      const result = await entities.getAll();

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);

      if (result.length > 0) {
        // Prefer a stable entity for the fallback id — the entities-schema file
        // runs on a parallel worker and can delete its transient sdk* entities
        // mid-run.
        testEntityId = result.find((e) => !e.name.startsWith('sdk'))?.id ?? result[0].id;
      }
    });

    it('should have valid entity structure', async () => {
      const { entities } = getServices();

      const result = await entities.getAll();

      if (result.length === 0) {
        throw new Error('No entities available to validate structure');
      }

      const entity = result[0];
      expect(entity.id).toBeDefined();
      expect(entity.name).toBeDefined();
      expect(typeof entity.id).toBe('string');
      expect(typeof entity.name).toBe('string');
    });

    it('should return entities with entity methods attached', async () => {
      const { entities } = getServices();

      const result = await entities.getAll();

      if (result.length === 0) {
        throw new Error('No entities available to validate methods');
      }

      const entity = result[0];
      expect(typeof entity.insertRecord).toBe('function');
      expect(typeof entity.insertRecords).toBe('function');
      expect(typeof entity.updateRecords).toBe('function');
      expect(typeof entity.deleteRecords).toBe('function');
      expect(typeof entity.deleteRecord).toBe('function');
      expect(typeof entity.getAllRecords).toBe('function');
      expect(typeof entity.getRecord).toBe('function');
      expect(typeof entity.downloadAttachment).toBe('function');
    });

    // The Data Fabric entity list is scoped exclusively: omitting folderKey returns
    // only tenant entities; passing folderKey returns only entities in that folder.
    // The two sets are disjoint.
    it('should return only folder-scoped entities when folderKey is provided', async () => {
      const { entities } = getServices();
      const folderKey = getTestConfig().folderKey;

      if (!folderKey) {
        throw new Error('INTEGRATION_TEST_FOLDER_KEY is required to exercise folder-scoped getAll');
      }

      const [tenantEntities, folderEntities] = await Promise.all([
        entities.getAll(),
        entities.getAll({ folderKey }),
      ]);

      expect(Array.isArray(folderEntities)).toBe(true);

      // Every folder-scoped entity carries the requested folder key
      for (const entity of folderEntities) {
        expect(entity.folderId).toBe(folderKey);
      }

      // Tenant scope and folder scope are disjoint — no entity appears in both
      const folderIds = new Set(folderEntities.map((e) => e.id));
      for (const tenantEntity of tenantEntities) {
        expect(folderIds.has(tenantEntity.id)).toBe(false);
      }
    });

    // includeFolderEntities switches to the v2 endpoint, which returns tenant-level and
    // folder-level entities together — a superset of the default tenant-only result.
    // Requires the OR.Users OAuth scope on the integration token.
    it('should return tenant and folder entities together when includeFolderEntities is true', async () => {
      const { entities } = getServices();

      const [tenantEntities, allEntities] = await Promise.all([
        entities.getAll(),
        entities.getAll({ includeFolderEntities: true }),
      ]);

      expect(Array.isArray(allEntities)).toBe(true);

      // The entities-schema file runs on a parallel worker and creates/deletes
      // transient sdk* entities; one deleted between the two list calls above
      // would break the superset check, so compare stable entities only.
      const stableTenantEntities = tenantEntities.filter((e) => !e.name.startsWith('sdk'));

      // The combined list is a superset of the tenant-only list
      expect(allEntities.length).toBeGreaterThanOrEqual(stableTenantEntities.length);

      const allIds = new Set(allEntities.map((e) => e.id));
      for (const tenantEntity of stableTenantEntities) {
        expect(allIds.has(tenantEntity.id)).toBe(true);
      }

      // Each entity still carries metadata with methods attached
      for (const entity of allEntities) {
        expect(entity.id).toBeDefined();
        expect(typeof entity.getAllRecords).toBe('function');
      }
    });
  });

  describe('getById', () => {
    it('should retrieve entity metadata by ID', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const result = await entities.getById(entityId);

      expect(result).toBeDefined();
      expect(result.id).toBe(entityId);
      expect(result.name).toBeDefined();

      testEntityId = entityId;
      entityMetadata = result;
    });

    it('should return entity with fields metadata', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const result = await entities.getById(entityId);

      expect(result.fields).toBeDefined();
      expect(Array.isArray(result.fields)).toBe(true);
      expect(result.fields.length).toBeGreaterThan(0);

      const field = result.fields[0];
      expect(field.name).toBeDefined();
      expect(field.fieldDataType).toBeDefined();
      expect(field.fieldDataType?.name).toBeDefined();
      expect(typeof field.isSystemField).toBe('boolean');
      expect(typeof field.isRequired).toBe('boolean');

      entityMetadata = result;
    });

    it('should have entity methods attached', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const result = await entities.getById(entityId);

      expect(typeof result.insertRecord).toBe('function');
      expect(typeof result.insertRecords).toBe('function');
      expect(typeof result.updateRecords).toBe('function');
      expect(typeof result.deleteRecords).toBe('function');
      expect(typeof result.deleteRecord).toBe('function');
      expect(typeof result.getAllRecords).toBe('function');
      expect(typeof result.getRecord).toBe('function');
      expect(typeof result.downloadAttachment).toBe('function');
    });
  });

  describe('getAllRecords', () => {
    it('should retrieve entity records', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const result = await entities.getAllRecords(entityId);

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
    });

    it('should retrieve records with pageSize', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const result = await entities.getAllRecords(entityId, {
        pageSize: 5,
      });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(result.items.length).toBeLessThanOrEqual(5);
    });

    it('should handle pagination with cursor', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const firstPage = await entities.getAllRecords(entityId, {
        pageSize: 2,
      });

      expect(firstPage).toBeDefined();
      expect(firstPage.items).toBeDefined();

      if (firstPage.hasNextPage && firstPage.nextCursor) {
        const secondPage = await entities.getAllRecords(entityId, {
          pageSize: 2,
          cursor: firstPage.nextCursor,
        });

        expect(secondPage).toBeDefined();
        expect(secondPage.items).toBeDefined();
        expect(secondPage.items).not.toEqual(firstPage.items);
      }
    });
  });

  describe('getRecordById', () => {
    it('should retrieve a single record by entity ID and record ID', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const records = await entities.getAllRecords(entityId, { pageSize: 1 });

      if (records.items.length === 0) {
        throw new Error('No records available to test getRecordById');
      }

      const recordId = records.items[0].Id;
      const record = await entities.getRecordById(entityId, recordId);

      expect(record).toBeDefined();
      expect(record.Id).toBe(recordId);
    });
  });

  describe('Record CRUD operations (service-level)', () => {
    const serviceLevelRecordIds: string[] = [];

    it('should insert a single record using insertRecordById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing. Set DATA_FABRIC_TEST_ENTITY_ID.');
      }

      // Fetch schema dynamically if not already loaded
      if (entityMetadata?.id !== entityId) {
        entityMetadata = await entities.getById(entityId);
      }

      const testData = await buildDummyRecord(entityMetadata);

      const result = await entities.insertRecordById(entityId, testData);

      expect(result).toBeDefined();
      expect(result.Id).toBeDefined();
      // Later tests read and update this record; a fresh record is not
      // addressable until it has propagated (the platform reports 403, not 404).
      await awaitRecordVisible(entities, entityId, result.Id);

      serviceLevelRecordIds.push(result.Id);
      createdRecordIds.push(result.Id);
      registerResource('entityRecords', {
        entityId,
        recordIds: [result.Id],
      });
    }, 90_000);

    it('should verify inserted record via getRecordById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId || serviceLevelRecordIds.length === 0) {
        throw new Error('No inserted record available to verify');
      }

      const recordId = serviceLevelRecordIds[0];
      const record = await entities.getRecordById(entityId, recordId);

      expect(record).toBeDefined();
      expect(record.Id).toBe(recordId);
    });

    it('should batch insert multiple records using insertRecordsById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      if (entityMetadata?.id !== entityId) {
        entityMetadata = await entities.getById(entityId);
      }

      const testData = await Promise.all([buildDummyRecord(entityMetadata), buildDummyRecord(entityMetadata)]);

      const result = await entities.insertRecordsById(entityId, testData);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();
      expect(Array.isArray(result.successRecords)).toBe(true);

      const insertedIds = result.successRecords
        .filter((r) => r.Id)
        .map((r) => r.Id);
      await Promise.all(insertedIds.map((id) => awaitRecordVisible(entities, entityId, id)));
      serviceLevelRecordIds.push(...insertedIds);
      createdRecordIds.push(...insertedIds);
      registerResource('entityRecords', {
        entityId,
        recordIds: insertedIds,
      });
    }, 90_000);

    it('should update records using updateRecordsById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId || serviceLevelRecordIds.length === 0) {
        throw new Error('No records available to update');
      }

      if (entityMetadata?.id !== entityId) {
        entityMetadata = await entities.getById(entityId);
      }

      // Build update payloads: each must include `Id` plus at least one updated field.
      // Skip ChoiceSet fields — they need a numeric CS-value id, not the string
      // that generateFieldValue would fall back to; buildDummyRecord already covers
      // that path for full-record inserts.
      const updateField = getWritableFields(entityMetadata.fields).find(
        (f) =>
          f.fieldDisplayType !== FieldDisplayType.ChoiceSetSingle &&
          f.fieldDisplayType !== FieldDisplayType.ChoiceSetMultiple,
      );
      const updateData: EntityRecord[] = serviceLevelRecordIds.map((id) => {
        const updates = { Id: id } as EntityRecord;
        if (updateField) {
          updates[updateField.name] = generateFieldValue(updateField);
        }
        return updates;
      });

      const result = await entities.updateRecordsById(entityId, updateData);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();
      expect(Array.isArray(result.successRecords)).toBe(true);
    }, 90_000);

    it('should delete records using deleteRecordsById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId || serviceLevelRecordIds.length === 0) {
        throw new Error('No records available to delete');
      }

      const result = await entities.deleteRecordsById(entityId, serviceLevelRecordIds);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();

      // Remove deleted IDs from the global tracking list
      for (const id of serviceLevelRecordIds) {
        const idx = createdRecordIds.indexOf(id);
        if (idx !== -1) {
          createdRecordIds.splice(idx, 1);
        }
      }
      serviceLevelRecordIds.length = 0;
    }, 90_000);
  });

  describe('Entity-level methods (via getById)', () => {
    const entityMethodRecordIds: string[] = [];
    let entity!: EntityGetResponse;
    let entityId!: string;

    // One shared getById for the whole block (rules.md: shared lookups belong in
    // beforeAll). Re-fetching inside each test also spent part of every write
    // test's timeout budget on a read that can itself hit a tenant stall.
    beforeAll(async () => {
      const { entities } = getServices();
      const config = getTestConfig();
      const resolved = config.dataFabricTestEntityId || testEntityId;
      if (!resolved) {
        throw new Error('No entity ID available for testing');
      }
      entityId = resolved;
      entity = await entities.getById(entityId);
      entityMetadata = entity;
    }, 90_000);

    it('should insert a single record via entity.insertRecord', async () => {
      const testData = await buildDummyRecord(entity);
      const result = await entity.insertRecord(testData);

      expect(result).toBeDefined();
      expect(result.Id).toBeDefined();
      await awaitRecordVisible(getServices().entities, entityId, result.Id);

      entityMethodRecordIds.push(result.Id);
      createdRecordIds.push(result.Id);
      registerResource('entityRecords', {
        entityId,
        recordIds: [result.Id],
      });
    }, 90_000);

    it('should insert multiple records via entity.insertRecords', async () => {
      const testData = await Promise.all([buildDummyRecord(entity), buildDummyRecord(entity)]);
      const result = await entity.insertRecords(testData);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();
      expect(Array.isArray(result.successRecords)).toBe(true);

      const insertedIds = result.successRecords
        .filter((r) => r.Id)
        .map((r) => r.Id);
      await Promise.all(insertedIds.map((id) => awaitRecordVisible(getServices().entities, entityId, id)));
      entityMethodRecordIds.push(...insertedIds);
      createdRecordIds.push(...insertedIds);
      registerResource('entityRecords', {
        entityId,
        recordIds: insertedIds,
      });
    }, 90_000);

    it('should retrieve all records via entity.getAllRecords', async () => {
      const result = await entity.getAllRecords({ pageSize: 5 });

      expect(result).toBeDefined();
      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeLessThanOrEqual(5);
    });

    it('should retrieve a single record via entity.getRecord', async () => {
      if (entityMethodRecordIds.length === 0) {
        throw new Error('No records available to test getRecord');
      }

      const recordId = entityMethodRecordIds[0];
      const record = await entity.getRecord(recordId);

      expect(record).toBeDefined();
      expect(record.Id).toBe(recordId);
    });

    it('should update records via entity.updateRecords', async () => {
      if (entityMethodRecordIds.length === 0) {
        throw new Error('No records available to update');
      }

      const updateField = getWritableFields(entity.fields).find(
        (f) =>
          f.fieldDisplayType !== FieldDisplayType.ChoiceSetSingle &&
          f.fieldDisplayType !== FieldDisplayType.ChoiceSetMultiple,
      );
      const updateData: EntityRecord[] = entityMethodRecordIds.map((id) => {
        const updates = { Id: id } as EntityRecord;
        if (updateField) {
          updates[updateField.name] = generateFieldValue(updateField);
        }
        return updates;
      });

      const result = await entity.updateRecords(updateData);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();
      expect(Array.isArray(result.successRecords)).toBe(true);
    }, 90_000);

    it('should delete records via entity.deleteRecords', async () => {
      if (entityMethodRecordIds.length === 0) {
        throw new Error('No records available to delete');
      }

      const result = await entity.deleteRecords(entityMethodRecordIds);

      expect(result).toBeDefined();
      expect(result.successRecords).toBeDefined();

      for (const id of entityMethodRecordIds) {
        const idx = createdRecordIds.indexOf(id);
        if (idx !== -1) {
          createdRecordIds.splice(idx, 1);
        }
      }
      entityMethodRecordIds.length = 0;
    }, 90_000);
  });

  describe('updateRecordById', () => {
    it('should update a single record', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing. Set DATA_FABRIC_TEST_ENTITY_ID.');
      }

      // Insert a record to update
      const insertData = {
        name: `IntegrationTest_${mode}_updateRecordById_${generateRandomString(8)}`,
        description: 'Before update',
      };

      const inserted = await entities.insertRecordById(entityId, insertData);
      const updateTestRecordId = inserted.Id;

      if (!updateTestRecordId) {
        throw new Error('Could not get inserted record ID');
      }
      await awaitRecordVisible(entities, entityId, updateTestRecordId);

      createdRecordIds.push(updateTestRecordId);
      registerResource('entityRecords', {
        entityId,
        recordIds: [updateTestRecordId],
      });

      // Update the record using updateRecordById
      const result = await entities.updateRecordById(entityId, updateTestRecordId, {
        Description: 'After update',
      });

      expect(result).toBeDefined();
      expect(result.Id).toBe(updateTestRecordId);
    });

    it('should handle API errors for non-existent record', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      await expect(
        entities.updateRecordById(entityId, 'non-existent-record-id', { description: 'No ID' })
      ).rejects.toThrow();
    });
  });

  describe('importRecordsById', () => {
    it('should import records from a CSV blob', async () => {
      const { entities } = getServices();
      const config = getTestConfig();
      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing. Set DATA_FABRIC_TEST_ENTITY_ID.');
      }

      if (entityMetadata?.id !== entityId) {
        entityMetadata = await entities.getById(entityId);
      }

      // Build CSV from writable string fields
      const writableFields = getWritableFields(entityMetadata.fields).filter(
        f => f.fieldDataType?.name === EntityFieldDataType.STRING
      );

      if (writableFields.length === 0) {
        throw new Error('No string fields available for bulk import test');
      }

      const fieldName = writableFields[0].name;
      const importedValues = [`BulkImport_${generateRandomString(8)}`, `BulkImport_${generateRandomString(8)}`];
      const csvContent = `${fieldName}\n${importedValues.join('\n')}`;
      const csvBlob = new Blob([csvContent], { type: 'text/csv' });
      const result = await entities.importRecordsById(entityId, csvBlob);

      expect(result).toBeDefined();
      expect(typeof result.totalRecords).toBe('number');
      expect(typeof result.insertedRecords).toBe('number');
      expect(result.totalRecords).toBeGreaterThanOrEqual(0);

      const importedIds = await resolveImportedRecordIds(entityId, fieldName, importedValues, 'importRecordsById test');
      createdRecordIds.push(...importedIds);
      registerResource('entityRecords', { entityId, recordIds: importedIds });
    }, 90_000);
  });

  // ─── Single Record Delete ─────────────────────────────────────────────────

  describe('deleteRecordById (service-level)', () => {
    it('should delete a single record using deleteRecordById', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing. Set DATA_FABRIC_TEST_ENTITY_ID.');
      }

      if (entityMetadata?.id !== entityId) {
        entityMetadata = await entities.getById(entityId);
      }

      const testData = await buildDummyRecord(entityMetadata);
      const inserted = await entities.insertRecordById(entityId, testData);

      expect(inserted).toBeDefined();
      expect(inserted.Id).toBeDefined();
      createdRecordIds.push(inserted.Id);
      registerResource('entityRecords', { entityId, recordIds: [inserted.Id] });
      await awaitRecordVisible(entities, entityId, inserted.Id);

      await entities.deleteRecordById(entityId, inserted.Id);

      const idx = createdRecordIds.indexOf(inserted.Id);
      if (idx !== -1) createdRecordIds.splice(idx, 1);
    });

    it('should throw for a non-existent record', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      await expect(
        entities.deleteRecordById(entityId, '00000000-0000-0000-0000-000000000000')
      ).rejects.toThrow();
    });
  });

  describe('deleteRecord (entity-level method)', () => {
    it('should delete a single record via entity.deleteRecord', async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;

      if (!entityId) {
        throw new Error('No entity ID available for testing');
      }

      const entity = await entities.getById(entityId);

      const testData = await buildDummyRecord(entity);
      const inserted = await entity.insertRecord(testData);

      expect(inserted).toBeDefined();
      expect(inserted.Id).toBeDefined();
      createdRecordIds.push(inserted.Id);
      registerResource('entityRecords', { entityId, recordIds: [inserted.Id] });

      // Deleting straight after the insert races record propagation, which the
      // platform surfaces as a 403 rather than a 404.
      await awaitRecordVisible(entities, entityId, inserted.Id);
      await entity.deleteRecord(inserted.Id);

      const idx = createdRecordIds.indexOf(inserted.Id);
      if (idx !== -1) createdRecordIds.splice(idx, 1);
    }, 90_000);
  });

  // ─── Folder-scoped record CRUD ────────────────────────────────────────────
  // Mirrors the tenant-scope record CRUD block above, but against a folder-scoped
  // entity (DATA_FABRIC_TEST_FOLDER_ENTITY_ID + INTEGRATION_TEST_FOLDER_KEY).
  // Record CRUD works with PAT auth; schema create/delete on the folder entity
  // is NOT exercised here (lives in entities-schema.integration.test.ts).
  describe('Folder-scoped record CRUD', () => {
    let folderEntityId!: string;
    let folderKey!: string;
    let folderEntityMetadata!: RawEntityGetResponse;
    const folderRecordIds: string[] = [];

    beforeAll(async () => {
      const config = getTestConfig();
      if (!config.folderKey) {
        throw new Error('INTEGRATION_TEST_FOLDER_KEY is required for folder-scoped record CRUD tests');
      }
      if (!config.dataFabricTestFolderEntityId) {
        throw new Error('DATA_FABRIC_TEST_FOLDER_ENTITY_ID is required — set to the UUID of a folder-scoped entity in the same folder');
      }
      folderKey = config.folderKey;
      folderEntityId = config.dataFabricTestFolderEntityId;

      // Fetch schema once so per-test record bodies match the entity's shape.
      const { entities } = getServices();
      folderEntityMetadata = await entities.getById(folderEntityId, { folderKey });
      // A single live read, but hooks have stalled past the default 30s on the
      // shared tenant — give it the same headroom as the schema cleanup hook.
    }, 90_000);

    it('should insert a single record with folderKey via insertRecordById', async () => {
      const { entities } = getServices();
      const data = await buildDummyRecord(folderEntityMetadata);
      const result = await entities.insertRecordById(folderEntityId, data, { folderKey });

      expect(result).toBeDefined();
      expect(result.Id).toBeDefined();
      folderRecordIds.push(result.Id);

      // Later tests read this record immediately; wait out the write-to-read
      // propagation so they exercise their own subject, not index lag.
      await awaitRecordVisible(entities, folderEntityId, result.Id, { folderKey });
    }, 90_000);

    it('should batch-insert records with folderKey via insertRecordsById', async () => {
      const { entities } = getServices();
      const batch = await Promise.all([
        buildDummyRecord(folderEntityMetadata),
        buildDummyRecord(folderEntityMetadata),
      ]);

      const result = await entities.insertRecordsById(folderEntityId, batch, { folderKey });

      expect(result.successRecords).toBeDefined();
      expect(result.successRecords.length).toBe(batch.length);

      const ids = result.successRecords.map((r) => r.Id).filter(Boolean) as string[];
      folderRecordIds.push(...ids);

      await Promise.all(ids.map((id) => awaitRecordVisible(entities, folderEntityId, id, { folderKey })));
    }, 90_000);

    it('should get a single record with folderKey via getRecordById', async () => {
      const { entities } = getServices();
      const record = await entities.getRecordById(folderEntityId, folderRecordIds[0], { folderKey });

      expect(record).toBeDefined();
      expect(record.Id).toBe(folderRecordIds[0]);
    });

    it('should list paginated records with folderKey via getAllRecords', async () => {
      const { entities } = getServices();
      const result = await entities.getAllRecords(folderEntityId, { folderKey, pageSize: 10 });

      expect(result.items).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      expect(hasValidPagination(result)).toBe(true);
    });

    it('should query records with folderKey via queryRecordsById', async () => {
      const { entities } = getServices();
      const result = await entities.queryRecordsById(folderEntityId, {
        folderKey,
        filterGroup: {
          queryFilters: [
            { fieldName: 'Id', operator: QueryFilterOperator.Equals, value: folderRecordIds[0] },
          ],
        },
      });

      expect(Array.isArray(result.items)).toBe(true);
      // The folder header must reach the server for the row to be retrievable; the
      // filter narrows to the record we just inserted in this run.
      expect(result.items.some((r) => r.Id === folderRecordIds[0])).toBe(true);
    });

    it('should update a record with folderKey via updateRecordById', async () => {
      const { entities } = getServices();
      const patch = await buildDummyRecord(folderEntityMetadata);
      const result = await entities.updateRecordById(folderEntityId, folderRecordIds[0], patch, { folderKey });

      expect(result).toBeDefined();
      expect(result.Id).toBe(folderRecordIds[0]);
    }, 90_000);

    it('should batch-update records with folderKey via updateRecordsById', async () => {
      const { entities } = getServices();
      const updates: EntityRecord[] = await Promise.all(
        folderRecordIds.slice(1).map(async (id) => {
          const patch = await buildDummyRecord(folderEntityMetadata);
          return { Id: id, ...patch } as EntityRecord;
        }),
      );
      if (updates.length === 0) {
        throw new Error('No batch-inserted records to update — prior insert test must have failed');
      }

      const result = await entities.updateRecordsById(folderEntityId, updates, { folderKey });

      expect(result.successRecords).toBeDefined();
      expect(result.successRecords.length).toBe(updates.length);
    }, 90_000);

    it('should delete a single record with folderKey via deleteRecordById', async () => {
      const { entities } = getServices();
      const idToDelete = folderRecordIds.pop()!;

      await entities.deleteRecordById(folderEntityId, idToDelete, { folderKey });

      // Verify gone via queryRecordsById — the deleted Id should not appear.
      const result = await entities.queryRecordsById(folderEntityId, {
        folderKey,
        filterGroup: {
          queryFilters: [
            { fieldName: 'Id', operator: QueryFilterOperator.Equals, value: idToDelete },
          ],
        },
      });
      expect(result.items.some((r) => r.Id === idToDelete)).toBe(false);
    }, 90_000);

    it('should batch-delete records with folderKey via deleteRecordsById', async () => {
      const { entities } = getServices();
      if (folderRecordIds.length === 0) {
        throw new Error('No folder records to batch-delete — prior insert tests may have failed to track IDs');
      }

      const result = await entities.deleteRecordsById(
        folderEntityId,
        [...folderRecordIds],
        { folderKey },
      );

      expect(result.successRecords).toBeDefined();
      folderRecordIds.length = 0;
    }, 90_000);

    afterAll(async () => {
      const config = getTestConfig();
      if (config.skipCleanup) return;
      const { entities } = getServices();

      // Records only — the test entity is owned by the tenant, not created here.
      if (folderRecordIds.length > 0) {
        await entities
          .deleteRecordsById(folderEntityId, folderRecordIds, { folderKey })
          .catch(() => undefined);
      }
    });
  });

  // ─── By-name methods ──────────────────────────────────────────────────────

  describe('By-name methods', () => {
    let byNameEntityId!: string;
    let byNameEntityName!: string;
    let byNameMetadata!: RawEntityGetResponse;

    beforeAll(async () => {
      const { entities } = getServices();
      const config = getTestConfig();

      const entityId = config.dataFabricTestEntityId || testEntityId;
      if (!entityId) {
        throw new Error('No entity ID available for by-name tests. Set DATA_FABRIC_TEST_ENTITY_ID.');
      }

      // Resolve the entity name from its id so by-name calls have a real name to address.
      byNameMetadata = await entities.getById(entityId);
      byNameEntityId = byNameMetadata.id;
      byNameEntityName = byNameMetadata.name;
    });

    describe('getByName', () => {
      it('should retrieve entity metadata by name with methods attached', async () => {
        const { entities } = getServices();

        const result = await entities.getByName(byNameEntityName);

        expect(result).toBeDefined();
        expect(result.id).toBe(byNameEntityId);
        expect(result.name).toBe(byNameEntityName);
        expect(Array.isArray(result.fields)).toBe(true);
        expect(result.fields.length).toBeGreaterThan(0);
        expect(typeof result.insertRecord).toBe('function');
        expect(typeof result.getAllRecords).toBe('function');
      });

      it('should retrieve entity metadata by a uipath_resources.ts handle', async () => {
        const { entities } = getServices();

        const result = await entities.getByName(resource.entity({ name: byNameEntityName }));

        expect(result).toBeDefined();
        expect(result.id).toBe(byNameEntityId);
        expect(result.name).toBe(byNameEntityName);
        expect(Array.isArray(result.fields)).toBe(true);
        expect(result.fields.length).toBeGreaterThan(0);
      });
    });

    describe('getRecordsByName', () => {
      it('should retrieve records by entity name', async () => {
        const { entities } = getServices();

        const result = await entities.getRecordsByName(byNameEntityName, { pageSize: 5 });

        expect(result).toBeDefined();
        expect(Array.isArray(result.items)).toBe(true);
        expect(typeof result.totalCount).toBe('number');
      });
    });

    describe('queryRecords (by name ref)', () => {
      it('should query records by entity name', async () => {
        const { entities } = getServices();

        const result = await entities.queryRecords({ name: byNameEntityName }, { pageSize: 5 });

        expect(result).toBeDefined();
        expect(Array.isArray(result.items)).toBe(true);
        expect(typeof result.totalCount).toBe('number');
      });
    });

    describe('Record CRUD operations (by name)', () => {
      const byNameRecordIds: string[] = [];

      it('should insert a single record using insertRecord with a name ref', async () => {
        const { entities } = getServices();

        const testData = await buildDummyRecord(byNameMetadata);
        const result = await entities.insertRecord({ name: byNameEntityName }, testData);

        expect(result).toBeDefined();
        expect(result.Id).toBeDefined();

        await awaitRecordVisible(entities, byNameEntityId, result.Id);
        byNameRecordIds.push(result.Id);
        createdRecordIds.push(result.Id);
        registerResource('entityRecords', { entityId: byNameEntityId, recordIds: [result.Id] });
      });

      it('should verify the inserted record via getRecordByName', async () => {
        const { entities } = getServices();

        if (byNameRecordIds.length === 0) {
          throw new Error('No record inserted to verify via getRecordByName');
        }

        const recordId = byNameRecordIds[0];
        const record = await entities.getRecordByName(byNameEntityName, recordId);

        expect(record).toBeDefined();
        expect(record.Id).toBe(recordId);
      });

      it('should batch insert records using insertRecords with a name ref', async () => {
        const { entities } = getServices();

        const testData = await Promise.all([
          buildDummyRecord(byNameMetadata),
          buildDummyRecord(byNameMetadata),
        ]);
        const result = await entities.insertRecords({ name: byNameEntityName }, testData);

        expect(result).toBeDefined();
        expect(Array.isArray(result.successRecords)).toBe(true);

        const insertedIds = result.successRecords.filter((r) => r.Id).map((r) => r.Id);
        await Promise.all(insertedIds.map((id) => awaitRecordVisible(entities, byNameEntityId, id)));
        byNameRecordIds.push(...insertedIds);
        createdRecordIds.push(...insertedIds);
        registerResource('entityRecords', { entityId: byNameEntityId, recordIds: insertedIds });
      });

      it('should update a single record using updateRecord with a name ref', async () => {
        const { entities } = getServices();

        if (byNameRecordIds.length === 0) {
          throw new Error('No record available to update via updateRecord (by name ref)');
        }

        // Skip ChoiceSet fields — they need a numeric CS-value id, not the string generateFieldValue falls back to.
        const updateField = getWritableFields(byNameMetadata.fields).find(
          (f) =>
            f.fieldDisplayType !== FieldDisplayType.ChoiceSetSingle &&
            f.fieldDisplayType !== FieldDisplayType.ChoiceSetMultiple,
        );
        const updates: Record<string, any> = {};
        if (updateField) {
          updates[updateField.name] = generateFieldValue(updateField);
        }

        const result = await entities.updateRecord({ name: byNameEntityName }, byNameRecordIds[0], updates);

        expect(result).toBeDefined();
        expect(result.Id).toBe(byNameRecordIds[0]);
      });

      it('should update records using updateRecords with a name ref', async () => {
        const { entities } = getServices();

        if (byNameRecordIds.length === 0) {
          throw new Error('No records available to update via updateRecords (by name ref)');
        }

        // Skip ChoiceSet fields — they need a numeric CS-value id, not the string generateFieldValue falls back to.
        const updateField = getWritableFields(byNameMetadata.fields).find(
          (f) =>
            f.fieldDisplayType !== FieldDisplayType.ChoiceSetSingle &&
            f.fieldDisplayType !== FieldDisplayType.ChoiceSetMultiple,
        );
        const updateData: EntityRecord[] = byNameRecordIds.map((id) => {
          const updates = { Id: id } as EntityRecord;
          if (updateField) {
            updates[updateField.name] = generateFieldValue(updateField);
          }
          return updates;
        });

        const result = await entities.updateRecords({ name: byNameEntityName }, updateData);

        expect(result).toBeDefined();
        expect(Array.isArray(result.successRecords)).toBe(true);
      });

      it('should delete records using deleteRecords with a name ref', async () => {
        const { entities } = getServices();

        if (byNameRecordIds.length === 0) {
          throw new Error('No records available to delete via deleteRecords (by name ref)');
        }

        const result = await entities.deleteRecords({ name: byNameEntityName }, byNameRecordIds);

        expect(result).toBeDefined();
        expect(Array.isArray(result.successRecords)).toBe(true);

        // Deleted here — drop from the shared tracking list so afterAll doesn't re-delete.
        for (const id of byNameRecordIds) {
          const idx = createdRecordIds.indexOf(id);
          if (idx !== -1) createdRecordIds.splice(idx, 1);
        }
        byNameRecordIds.length = 0;
      });
    });

    describe('deleteRecord (by name ref)', () => {
      it('should insert then delete a single record by name', async () => {
        const { entities } = getServices();

        const testData = await buildDummyRecord(byNameMetadata);
        const inserted = await entities.insertRecord({ name: byNameEntityName }, testData);
        expect(inserted.Id).toBeDefined();
        createdRecordIds.push(inserted.Id);

        await awaitRecordVisible(entities, byNameEntityId, inserted.Id);
        await entities.deleteRecord({ name: byNameEntityName }, inserted.Id);

        // Removed — drop from the shared tracking list so afterAll doesn't re-delete.
        const idx = createdRecordIds.indexOf(inserted.Id);
        if (idx !== -1) createdRecordIds.splice(idx, 1);
      });
    });

    describe('importRecords (by name ref)', () => {
      it('should import records from a CSV blob by entity name', async () => {
        const { entities } = getServices();

        const writableFields = getWritableFields(byNameMetadata.fields).filter(
          (f) => f.fieldDataType?.name === EntityFieldDataType.STRING,
        );

        if (writableFields.length === 0) {
          throw new Error('No string fields available for by-name bulk import test');
        }

        const fieldName = writableFields[0].name;
        const importedValues = [`BulkImport_${generateRandomString(8)}`, `BulkImport_${generateRandomString(8)}`];
        const csvContent = `${fieldName}\n${importedValues.join('\n')}`;
        const csvBlob = new Blob([csvContent], { type: 'text/csv' });

        const result = await entities.importRecords({ name: byNameEntityName }, csvBlob);

        expect(result).toBeDefined();
        expect(typeof result.totalRecords).toBe('number');
        expect(typeof result.insertedRecords).toBe('number');

        const importedIds = await resolveImportedRecordIds(byNameEntityId, fieldName, importedValues, 'importRecords by-name test');
        createdRecordIds.push(...importedIds);
        registerResource('entityRecords', { entityId: byNameEntityId, recordIds: importedIds });
      }, 90_000);
    });
  });

  // ─── Multi-entity transactional upsert ────────────────────────────────────

  describe('upsert', () => {
    let treeEntityName!: string;
    let treeChildEntityName!: string;
    let treeMetadata!: EntityGetResponse;
    let treeChildMetadata!: EntityGetResponse;
    const treeRootRecordIds: string[] = [];
    const treeChildRecordIds: string[] = [];

    beforeAll(async () => {
      const config = getTestConfig();

      if (!config.dataFabricTestTreeEntityName || !config.dataFabricTestTreeChildEntityName) {
        throw new Error(
          'DATA_FABRIC_TEST_TREE_ENTITY_NAME and DATA_FABRIC_TEST_TREE_CHILD_ENTITY_NAME '
          + 'must be set to run the upsert integration tests',
        );
      }

      treeEntityName = config.dataFabricTestTreeEntityName;
      treeChildEntityName = config.dataFabricTestTreeChildEntityName;

      treeMetadata = await ensureEntity(treeEntityName, [
        { name: 'subject', type: EntityFieldDataType.STRING },
        { name: 'totalAmount', type: EntityFieldDataType.DECIMAL },
      ]);

      // There should be a valid parent-child relation to make it work
      const parentPk = treeMetadata.fields.find((f) => f.isPrimaryKey);
      if (!parentPk?.id) {
        throw new Error(`Entity ${treeEntityName} has no primary-key field to bind a foreign key to`);
      }

      treeChildMetadata = await ensureEntity(treeChildEntityName, [
        { name: 'vendor', type: EntityFieldDataType.STRING },
        { name: 'totalAmount', type: EntityFieldDataType.DECIMAL },
        {
          name: 'parent',
          type: EntityFieldDataType.RELATIONSHIP,
          referenceEntityId: treeMetadata.id,
          referenceFieldId: parentPk.id,
        },
      ]);
    });

    it('should write a parent and its children in one transaction', async () => {
      const { entities } = getServices();

      const rootData = await buildDummyRecord(treeMetadata);
      const childData = await buildDummyRecord(treeChildMetadata);

      const result = await entities.upsert(
        { name: treeEntityName },
        { ...rootData, [treeChildEntityName]: [childData] },
      );
      expect(result.transaction).toBeDefined();
      const tx = result.transaction!;

      expect(result.Id).toBeDefined();
      expect(tx.entityName).toBe(treeEntityName);
      expect(tx.op).toBe(EntityMultiEntityWriteOperation.Insert);
      expect(tx.id).toBe(result.Id);
      // Root plus one child
      expect(tx.totalRecordsAffected).toBe(2);

      expect(tx.members).toHaveLength(1);
      const child = tx.members[0];
      expect(child.entityName).toBe(treeChildEntityName);
      expect(child.op).toBe(EntityMultiEntityWriteOperation.Insert);
      expect(child.id).toBeDefined();
      expect(Array.isArray(child.members)).toBe(true);
      expect(child.members).toHaveLength(0);

      // Tracked here, later used to clean up test output.
      treeRootRecordIds.push(result.Id);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [result.Id] });
      registerResource('entityRecords', { entityId: treeChildMetadata.id, recordIds: [child.id] });
      treeChildRecordIds.push(...collectDescendantIds(tx));
    }, 90_000);

    it('should update the root and insert another child in the same transaction', async () => {
      const { entities } = getServices();

      // Seeding to make test independent of previous tests.
      const seed = await entities.upsert(
        { name: treeEntityName },
        {
          ...(await buildDummyRecord(treeMetadata)),
          [treeChildEntityName]: [await buildDummyRecord(treeChildMetadata)],
        },
      );
      treeRootRecordIds.push(seed.Id);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [seed.Id] });
      registerResource('entityRecords', {
        entityId: treeChildMetadata.id,
        recordIds: [seed.transaction!.members[0].id],
      });
      treeChildRecordIds.push(...collectDescendantIds(seed.transaction!));

      const rootRecordId = seed.Id;

      const rootData = await buildDummyRecord(treeMetadata);
      const childData = await buildDummyRecord(treeChildMetadata);

      // An Id on the root makes it an update; the child carries none, so it is created.
      const result = await entities.upsert(
        { name: treeEntityName },
        { Id: rootRecordId, ...rootData, [treeChildEntityName]: [childData] },
      );
      expect(result.transaction).toBeDefined();
      const tx = result.transaction!;

      expect(result.Id).toBe(rootRecordId);
      expect(tx.op).toBe(EntityMultiEntityWriteOperation.Update);
      expect(tx.members[0].op).toBe(EntityMultiEntityWriteOperation.Insert);
      expect(tx.totalRecordsAffected).toBe(2);

      registerResource('entityRecords', {
        entityId: treeChildMetadata.id,
        recordIds: [tx.members[0].id],
      });
      treeChildRecordIds.push(...collectDescendantIds(tx));
      // Two tree writes in one test, and the first suite cell runs with cold caches.
    }, 120_000);

    it('should return typed transaction fields for every node', async () => {
      const { entities } = getServices();

      const rootData = await buildDummyRecord(treeMetadata);
      const childData = await buildDummyRecord(treeChildMetadata);

      const result = await entities.upsert(
        { name: treeEntityName },
        { ...rootData, [treeChildEntityName]: [childData] },
      );
      expect(result.transaction).toBeDefined();
      const tx = result.transaction!;

      // Transformed fields are present
      expect(typeof tx.entityName).toBe('string');
      expect(typeof tx.affectedRows).toBe('number');
      expect(typeof tx.totalRecordsAffected).toBe('number');
      expect(Array.isArray(tx.members)).toBe(true);

      // Every node reports its own outcome
      expect(typeof tx.members[0].entityName).toBe('string');
      expect(typeof tx.members[0].affectedRows).toBe('number');

      // `noOp` is typed as required - the service always sets it, never omits it
      expect(typeof tx.noOp).toBe('boolean');
      expect(typeof tx.members[0].noOp).toBe('boolean');

      // A tree write reports outcomes, not field values
      expect(tx.members[0].id).toBeDefined();

      treeRootRecordIds.push(result.Id);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [result.Id] });
      registerResource('entityRecords', {
        entityId: treeChildMetadata.id,
        recordIds: [tx.members[0].id],
      });
      treeChildRecordIds.push(...collectDescendantIds(tx));
    }, 90_000);

    it('should query and delete a child record through its root entity', async () => {
      const { entities } = getServices();
      const written = await entities.upsert(
        { name: treeEntityName },
        { ...(await buildDummyRecord(treeMetadata)), [treeChildEntityName]: [await buildDummyRecord(treeChildMetadata)] },
      );
      const childId = written.transaction!.members[0].id;
      treeRootRecordIds.push(written.Id);
      treeChildRecordIds.push(childId);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [written.Id] });
      registerResource('entityRecords', { entityId: treeChildMetadata.id, recordIds: [childId] });

      const query = {
        filterGroup: { queryFilters: [{ fieldName: 'Id', operator: QueryFilterOperator.Equals, value: childId }] },
        pageSize: 5,
      };
      // A write reaches the query index a moment after it returns
      const queriedIds = async () =>
        (await entities.queryMemberRecords({ name: treeEntityName }, treeChildEntityName, query)).items.map((record) => record.Id);
      await expect.poll(queriedIds, INDEX_WAIT).toEqual([childId]);

      await entities.deleteMemberRecord({ name: treeEntityName }, treeChildEntityName, childId);
      treeChildRecordIds.splice(treeChildRecordIds.indexOf(childId), 1);
      await expect.poll(queriedIds, INDEX_WAIT).toEqual([]);
    }, 120_000);

    // A test cannot create an entity with a business key. Without one, the key is the record's own ID.
    it('should update the record a key names', async () => {
      const { entities } = getServices();
      const field = treeMetadata.fields.find(
        ({ name, fieldDataType }) => name === 'subject' && fieldDataType?.name === EntityFieldDataType.STRING,
      );
      if (!field) throw new Error(`Entity ${treeEntityName} needs a text field named subject`);

      const { Id: recordId } = await entities.upsert({ name: treeEntityName }, await buildDummyRecord(treeMetadata));
      treeRootRecordIds.push(recordId);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [recordId] });

      const value = generateFieldValue(field);
      await entities.updateRecordByKey({ name: treeEntityName }, recordId, { [field.name]: value });

      const storedValue = async () => (await entities.getRecordById(treeMetadata.id, recordId))[field.name];
      await expect.poll(storedValue, INDEX_WAIT).toBe(value);
    }, 90_000);

    it('should write a tree through the bound method on the entity', async () => {
      const rootData = await buildDummyRecord(treeMetadata);
      const childData = await buildDummyRecord(treeChildMetadata);

      // treeMetadata already carries the bound methods — no need to re-fetch
      const result = await treeMetadata.upsert({
        ...rootData,
        [treeChildEntityName]: [childData],
      });
      expect(result.transaction).toBeDefined();
      const tx = result.transaction!;

      expect(result.Id).toBeDefined();
      expect(tx.entityName).toBe(treeEntityName);

      treeRootRecordIds.push(result.Id);
      registerResource('entityRecords', { entityId: treeMetadata.id, recordIds: [result.Id] });
      registerResource('entityRecords', {
        entityId: treeChildMetadata.id,
        recordIds: [tx.members[0].id],
      });
      treeChildRecordIds.push(...collectDescendantIds(tx));
    }, 90_000);

    afterAll(async () => {
      const config = getTestConfig();
      if (config.skipCleanup) return;
      const { entities } = getServices();

      // Deleting child records first before parent ones.
      if (treeChildRecordIds.length > 0) {
        await entities
          .deleteRecords({ name: treeChildEntityName }, treeChildRecordIds)
          .catch((error) => console.warn(error));
      }
      if (treeRootRecordIds.length > 0) {
        await entities
          .deleteRecords({ name: treeEntityName }, treeRootRecordIds)
          .catch((error) => console.warn(error));
      }
    });
  });

  // ─── Cleanup ──────────────────────────────────────────────────────────────

  afterAll(async () => {
    const config = getTestConfig();
    // Resolve the entity the same way the tests do — depending on a variable that
    // an earlier test sets would silently skip cleanup in filtered runs.
    const entityId = config.dataFabricTestEntityId || testEntityId;
    if (!config.skipCleanup && createdRecordIds.length > 0 && entityId) {
      await cleanupTestEntityRecords(entityId, createdRecordIds);
    }
  }, 90_000);
}, { timeout: 90_000 });
