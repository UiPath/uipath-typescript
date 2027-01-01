// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resource } from "../../../../src/resources";
import { EntityService } from "../../../../src/services/data-fabric/entities";
import { ApiClient } from "../../../../src/core/http/api-client";
import { PaginationHelpers } from "../../../../src/utils/pagination/helpers";
import {
  createMockEntityResponse,
  createMockEntities,
  createMockEntityRecords,
  createMockSingleInsertResponse,
  createMockInsertResponse,
  createMockSingleUpdateResponse,
  createMockUpdateResponse,
  createMockDeleteResponse,
  createMockEntityWithExternalFields,
  createMockEntityWithNestedReferences,
  createMockEntityWithSqlFieldTypes,
  createMockEntityWithDisplayTypeFields,
  createMockUpsertTreeResponse,
  createMockUpsertRecordResponse,
} from "../../../utils/mocks/entities";
import {
  createServiceTestDependencies,
  createMockApiClient,
} from "../../../utils/setup";
import { createMockError } from "../../../utils/mocks/core";
import type {
  EntityGetRecordByIdOptions,
  EntityInsertRecordOptions,
  EntityInsertRecordsOptions,
  EntityUpdateRecordOptions,
  EntityUpdateRecordsOptions,
  EntityDeleteRecordsOptions,
  EntityRecord,
  EntityGetAllRecordsOptions,
  EntityUpdateByIdOptions,
  EntityGetRecordByNameOptions,
  EntityRef,
  EntityCloneRequest,
} from "../../../../src/models/data-fabric/entities.types";
import {
  EntityCloneScopeType,
  EntityCloneMode,
  EntityCloneJobState,
  EntityFieldDataType,
  EntityAggregateFunction,
  EntityHavingOperator,
  EntityMultiEntityWriteOperation,
  EntityType,
  FieldDisplayType,
  JoinType,
  LogicalOperator,
  QueryFilterOperator,
  RawEntityGetResponse,
  EntityClass,
  DataDirectionType,
} from "../../../../src/models/data-fabric/entities.types";
import {
  EntityFieldTypeMap,
  EntitySchemaFieldTypeMap,
  FieldDisplayTypeToDataType,
  ENTITY_TYPE_IDS,
} from "../../../../src/models/data-fabric/entities.constants";
import { ENTITY_TEST_CONSTANTS } from "../../../utils/constants/entities";
import { TEST_CONSTANTS } from "../../../utils/constants/common";
import { OVERRIDE_TEST_CONSTANTS } from "../../../utils/constants/overrides";
import { DATA_FABRIC_ENDPOINTS, DATA_FABRIC_TENANT_FOLDER_ID } from "../../../../src/utils/constants/endpoints";
import { ValidationError } from "../../../../src/core/errors";
import { SqlFieldType, FieldSchemaPayload, EntityClassId } from "@/models/data-fabric/entities.internal-types";

// ===== MOCKING =====
// Mock the dependencies
vi.mock("../../../../src/core/http/api-client");

// Import mock objects using vi.hoisted() - this ensures they're available before vi.mock() calls
const mocks = vi.hoisted(() => {
  // Import/re-export the mock utilities from core
  return import("../../../utils/mocks/core");
});

// Setup mocks at module level
// NOTE: We do NOT mock transformData - we want to test the actual transformation logic!
vi.mock(
  "../../../../src/utils/pagination/helpers",
  async () => (await mocks).mockPaginationHelpers,
);

// ===== TEST SUITE =====
const nameOf = (s: { externalObjectDetail?: { externalObjectName?: string } }) => s.externalObjectDetail?.externalObjectName;

describe("EntityService Unit Tests", () => {
  let entityService: EntityService;
  let mockApiClient: any;

  beforeEach(() => {
    // Create mock instances using centralized setup
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();

    // Mock the ApiClient constructor
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });

    // Reset pagination helpers mock before each test
    vi.mocked(PaginationHelpers.getAll).mockReset();

    entityService = new EntityService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("getById", () => {
    it("should get entity by ID successfully with all fields mapped correctly", async () => {
      const mockResponse = createMockEntityResponse();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      // Verify the result
      expect(result).toBeDefined();
      expect(result.id).toBe(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.ENTITY_NAME);
      expect(result.displayName).toBe(
        ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME,
      );
      expect(result.fields).toBeDefined();
      expect(result.fields.length).toBe(3);

      // Verify the API call has correct endpoint
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: {} },
      );

      // Verify entity has methods attached
      expect(typeof result.insertRecord).toBe("function");
      expect(typeof result.insertRecords).toBe("function");
      expect(typeof result.updateRecord).toBe("function");
      expect(typeof result.updateRecords).toBe("function");
      expect(typeof result.deleteRecords).toBe("function");
      expect(typeof result.deleteRecord).toBe("function");
      expect(typeof result.getAllRecords).toBe("function");
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      const mockResponse = createMockEntityResponse();
      mockApiClient.get.mockResolvedValue(mockResponse);

      await entityService.getById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should expose the wire isInsightsEnabled as isAnalyticsEnabled and drop the raw key", async () => {
      const mockResponse = createMockEntityResponse({ isInsightsEnabled: true });
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      expect(result.isAnalyticsEnabled).toBe(true);
      expect(result).not.toHaveProperty("isInsightsEnabled");
    });

    it("should get entity with external fields successfully and transform field metadata", async () => {
      const mockResponse = createMockEntityWithExternalFields();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      expect(result).toBeDefined();
      expect(result.externalFields).toBeDefined();
      expect(result.externalFields?.length).toBeGreaterThan(0);
      expect(result.externalFields![0].externalObjectDetail).toBeDefined();
      expect(result.externalFields![0].externalConnectionDetail).toBeDefined();

      // Verify external field metadata field name transformation (fieldDefinition → fieldMetaData)
      const externalField = result.externalFields![0].fields![0];
      expect(externalField.fieldMetaData).toBeDefined();
      expect(externalField.fieldMetaData.id).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_ID,
      );
      expect(externalField.fieldMetaData.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_EXTERNAL_FIELD,
      );

      // NOTE: External fields currently do NOT transform SQL types to friendly names
      // They only transform field names (sqlType → fieldDataType, createTime → createdTime)
      // This tests the ACTUAL current behavior
      expect(externalField.fieldMetaData.fieldDataType).toBeDefined();
      expect(externalField.fieldMetaData.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_NVARCHAR,
      ); // Stays as SQL type
    });

    it("should transform nested reference fields correctly", async () => {
      const mockResponse = createMockEntityWithNestedReferences();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      expect(result).toBeDefined();
      expect(result.fields).toBeDefined();
      expect(result.fields.length).toBe(3);

      // Verify referenceEntity field is transformed
      const refEntityField = result.fields.find((f) => f.name === "customerId");
      expect(refEntityField).toBeDefined();
      expect(refEntityField?.referenceEntity).toBeDefined();
      expect(refEntityField?.referenceEntity?.id).toBe("ref-entity-id");
      expect(refEntityField?.referenceEntity?.name).toBe(
        ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_CUSTOMER,
      );

      // Verify referenceChoiceSet field is transformed
      const refChoiceSetField = result.fields.find((f) => f.name === "status");
      expect(refChoiceSetField).toBeDefined();
      expect(refChoiceSetField?.referenceChoiceSet).toBeDefined();
      expect(refChoiceSetField?.referenceChoiceSet?.id).toBe(
        "ref-choiceset-id",
      );
      expect(refChoiceSetField?.referenceChoiceSet?.name).toBe(
        ENTITY_TEST_CONSTANTS.REFERENCE_CHOICESET_STATUS,
      );

      // Verify referenceField.definition is transformed
      const refFieldField = result.fields.find(
        (f) => f.name === "relatedField",
      );
      expect(refFieldField).toBeDefined();
      expect(refFieldField?.referenceField).toBeDefined();
      expect(refFieldField?.referenceField?.definition).toBeDefined();
      expect(refFieldField?.referenceField?.definition?.id).toBe(
        "ref-field-def-id",
      );
      expect(refFieldField?.referenceField?.definition?.name).toBe(
        ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_DEF,
      );
    });

    it("should transform SQL field types to friendly names", async () => {
      const mockResponse = createMockEntityWithSqlFieldTypes();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      expect(result).toBeDefined();
      expect(result.fields).toBeDefined();
      expect(result.fields.length).toBe(6);

      // Verify UNIQUEIDENTIFIER -> UUID
      const uuidField = result.fields.find((f) => f.name === "id");
      expect(uuidField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_UUID,
      );

      // Verify NVARCHAR -> STRING
      const stringField = result.fields.find((f) => f.name === "name");
      expect(stringField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_STRING,
      );
      expect(stringField?.fieldDataType.lengthLimit).toBe(255);

      // Verify INT -> INTEGER
      const intField = result.fields.find((f) => f.name === "age");
      expect(intField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_INTEGER,
      );

      // Verify DATETIME2 -> DATETIME
      const datetimeField = result.fields.find((f) => f.name === "createdDate");
      expect(datetimeField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_DATETIME,
      );

      // Verify BIT -> BOOLEAN
      const boolField = result.fields.find((f) => f.name === "isActive");
      expect(boolField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_BOOLEAN,
      );

      // Verify DECIMAL -> DECIMAL (stays the same)
      const decimalField = result.fields.find((f) => f.name === "price");
      expect(decimalField?.fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_DECIMAL,
      );
      expect(decimalField?.fieldDataType.decimalPrecision).toBe(2);
    });

    it("should return an entity with an empty field list when the API returns no fields", async () => {
      mockApiClient.get.mockResolvedValue({ ...createMockEntityResponse(), fields: [] });

      const result = await entityService.getById(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      expect(result.id).toBe(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      expect(result.fields).toEqual([]);
    });

    it("should map display types (File, ChoiceSet, AutoNumber) over SQL type during read", async () => {
      const mockResponse = createMockEntityWithDisplayTypeFields();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      expect(result.fields).toHaveLength(5);

      const fileField = result.fields.find((f) => f.name === "attachment");
      expect(fileField?.fieldDataType?.name).toBe(EntityFieldDataType.FILE);

      const csField = result.fields.find((f) => f.name === "category");
      expect(csField?.fieldDataType?.name).toBe(
        EntityFieldDataType.CHOICE_SET_SINGLE,
      );

      const csMultiField = result.fields.find((f) => f.name === "tags");
      expect(csMultiField?.fieldDataType?.name).toBe(
        EntityFieldDataType.CHOICE_SET_MULTIPLE,
      );

      const autoNumField = result.fields.find((f) => f.name === "seq_no");
      expect(autoNumField?.fieldDataType?.name).toBe(
        EntityFieldDataType.AUTO_NUMBER,
      );

      const relField = result.fields.find((f) => f.name === "customer_id");
      expect(relField?.fieldDataType?.name).toBe(
        EntityFieldDataType.RELATIONSHIP,
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.getById(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("getAll", () => {
    it("should return all entities with methods attached", async () => {
      const mockEntities = createMockEntities(3);
      mockApiClient.get.mockResolvedValue(mockEntities);

      const result = await entityService.getAll();

      // Verify the result
      expect(result).toBeDefined();
      expect(result.length).toBe(3);

      // Verify each entity has methods
      result.forEach((entity) => {
        expect(typeof entity.insertRecord).toBe("function");
        expect(typeof entity.insertRecords).toBe("function");
        expect(typeof entity.updateRecords).toBe("function");
        expect(typeof entity.deleteRecords).toBe("function");
        expect(typeof entity.deleteRecord).toBe("function");
        expect(typeof entity.getAllRecords).toBe("function");
      });

      // Verify the API call — default tenant-only via the tenant-marker folder key
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: { "X-UIPATH-FolderKey": DATA_FABRIC_TENANT_FOLDER_ID } },
      );

      expect(result[0].fields).toBeDefined();
      expect(result[0].fields.length).toBe(3);
      expect(result[0].fields[0].name).toBe("id");
      expect(result[0].fields[0].fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_UUID,
      );
      expect(result[0].fields[1].name).toBe("name");
      expect(result[0].fields[1].fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_STRING,
      );
      expect(result[0].fields[2].name).toBe("age");
      expect(result[0].fields[2].fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_INTEGER,
      );
    });

    it("should apply EntityMap transformations correctly to all entities", async () => {
      // Create mock with RAW API field names (before transformation)
      const mockEntitiesRaw = createMockEntities(2);
      mockApiClient.get.mockResolvedValue(mockEntitiesRaw);

      const result = await entityService.getAll();

      expect(result).toBeDefined();
      expect(result.length).toBe(2);

      result.forEach((entity) => {
        // Verify EntityMap transformations on entity level
        // createTime -> createdTime
        expect(entity.createdTime).toBeDefined();
        expect(entity.createdTime).toBe(ENTITY_TEST_CONSTANTS.CREATED_TIME);
        expect(entity).not.toHaveProperty("createTime"); // Raw field should not exist

        // updateTime -> updatedTime
        expect(entity.updatedTime).toBeDefined();
        expect(entity.updatedTime).toBe(ENTITY_TEST_CONSTANTS.UPDATED_TIME);
        expect(entity).not.toHaveProperty("updateTime"); // Raw field should not exist

        // Verify field-level transformations
        entity.fields.forEach((field) => {
          // sqlType -> fieldDataType
          expect(field.fieldDataType).toBeDefined();
          expect(field.fieldDataType.name).toBeDefined();
          expect(field).not.toHaveProperty("sqlType"); // Raw field should not exist

          // Use type assertion to check for any remaining raw field names
          const fieldAsAny = field as any;
          expect(fieldAsAny.fieldDefinition).toBeUndefined(); // Raw field should not exist
          expect(fieldAsAny.createTime).toBeUndefined(); // Raw field should not exist
          expect(fieldAsAny.updateTime).toBeUndefined(); // Raw field should not exist
        });
      });

      // Verify the API call — default tenant-only via the tenant-marker folder key
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: { "X-UIPATH-FolderKey": DATA_FABRIC_TENANT_FOLDER_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(entityService.getAll()).rejects.toThrow(
        TEST_CONSTANTS.ERROR_MESSAGE,
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.get.mockResolvedValue([createMockEntityResponse()]);

      await entityService.getAll({ folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should send no folder header when includeFolderEntities is true (cross-scope)", async () => {
      mockApiClient.get.mockResolvedValue([createMockEntityResponse()]);

      await entityService.getAll({ includeFolderEntities: true });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: {} },
      );
    });

    it("should send the tenant-marker folder key when includeFolderEntities is false (tenant-only)", async () => {
      mockApiClient.get.mockResolvedValue([createMockEntityResponse()]);

      await entityService.getAll({ includeFolderEntities: false });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: { "X-UIPATH-FolderKey": DATA_FABRIC_TENANT_FOLDER_ID } },
      );
    });

    it("should prefer folderKey when both folderKey and includeFolderEntities are provided", async () => {
      mockApiClient.get.mockResolvedValue([createMockEntityResponse()]);

      await entityService.getAll({
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        includeFolderEntities: true,
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ALL,
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });
  });

  describe("getAllRecords", () => {
    beforeEach(() => {
      // Reset the mock before each test
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it("should return all records without pagination", async () => {
      const mockRecords = createMockEntityRecords(5);
      const mockResponse = {
        items: mockRecords,
        totalCount: 5,
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await entityService.getAllRecords(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          pagination: expect.any(Object),
          excludeFromPrefix: ["expansionLevel"],
        }),
        undefined,
      );

      expect(result).toEqual(mockResponse);
      expect(result.items).toHaveLength(5);
    });

    it("should return paginated records when pagination options provided", async () => {
      const mockRecords = createMockEntityRecords(10);
      const mockResponse = {
        items: mockRecords,
        totalCount: 100,
        hasNextPage: true,
        nextCursor: TEST_CONSTANTS.NEXT_CURSOR,
        previousCursor: null,
        currentPage: 1,
        totalPages: 10,
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options: EntityGetAllRecordsOptions = {
        pageSize: TEST_CONSTANTS.PAGE_SIZE,
      } as EntityGetAllRecordsOptions;

      const result = (await entityService.getAllRecords(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        options,
      )) as any;

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          pagination: expect.any(Object),
        }),
        expect.objectContaining({
          pageSize: TEST_CONSTANTS.PAGE_SIZE,
        }),
      );

      expect(result).toEqual(mockResponse);
      expect(result.hasNextPage).toBe(true);
    });

    it("should forward folderKey as X-UIPATH-FolderKey header but NOT pass it to PaginationHelpers (avoids $folderKey query param)", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.getAllRecords(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        pageSize: TEST_CONSTANTS.PAGE_SIZE,
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID },
        }),
        // folderKey must be stripped — only pageSize survives
        { pageSize: TEST_CONSTANTS.PAGE_SIZE },
      );
    });

    it("should handle expansion level option", async () => {
      // With expansionLevel, reference fields should be expanded to objects
      const mockRecords = createMockEntityRecords(3, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      const mockResponse = {
        items: mockRecords,
        totalCount: 3,
      };

      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const options: EntityGetAllRecordsOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      } as EntityGetAllRecordsOptions;

      await entityService.getAllRecords(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        options,
      );

      // Verify PaginationHelpers.getAll was called with correct parameters
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          pagination: expect.any(Object),
          excludeFromPrefix: ["expansionLevel"],
        }),
        expect.objectContaining({
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        }),
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(
        entityService.getAllRecords(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("getRecordById", () => {
    it("should get a single record by entity ID and record ID successfully", async () => {
      const mockRecord = {
        Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
        name: ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.name,
        age: ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.age,
        email: ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.email,
      };
      mockApiClient.get.mockResolvedValue(mockRecord);

      const result = await entityService.getRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
      );

      expect(result).toBeDefined();
      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.RECORD_ID);
      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.name);
      expect(result.age).toBe(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.age);
      expect(result.email).toBe(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.email);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        { params: {}, headers: {} },
      );
    });

    it("should get a record with expansion level option", async () => {
      const mockRecord = {
        Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
        name: ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.name,
      };
      mockApiClient.get.mockResolvedValue(mockRecord);

      const options: EntityGetRecordByIdOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      };

      const result = await entityService.getRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        options,
      );

      expect(result).toBeDefined();
      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.RECORD_ID);
      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.name);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        {
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
          headers: {},
        },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.getRecordById(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("insertRecordById", () => {
    it("should insert a single record successfully", async () => {
      const testData = ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA;

      const mockResponse = createMockSingleInsertResponse(testData);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.insertRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
      );

      // Verify the result is the inserted record with generated record ID
      expect(result).toBeDefined();
      expect(result.name).toBe(testData.name);
      expect(result.age).toBe(testData.age);
      expect(result).toHaveProperty("Id");

      // Verify the API call has correct endpoint and body (single object, not array)
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        testData,
        expect.objectContaining({
          params: expect.any(Object),
        }),
      );
    });

    it("should insert a record with options", async () => {
      const testData = {
        ...ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        RecordOwner: ENTITY_TEST_CONSTANTS.USER_ID,
        CreatedBy: ENTITY_TEST_CONSTANTS.USER_ID,
      };
      const options: EntityInsertRecordOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      };

      // With expansionLevel, reference fields should be expanded in the response
      const mockResponse = createMockSingleInsertResponse(testData, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.insertRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
        options,
      );

      // Verify options are passed in params
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        testData,
        expect.objectContaining({
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
        }),
      );

      // Verify reference fields are expanded in the response
      expect(result.RecordOwner).toEqual({ id: ENTITY_TEST_CONSTANTS.USER_ID });
      expect(result.CreatedBy).toEqual({ id: ENTITY_TEST_CONSTANTS.USER_ID });
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.insertRecordById(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("deprecated by-id aliases", () => {
    beforeEach(() => {
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it("should getRecordsById by delegating to getAllRecords with the entity id", async () => {
      const mockResponse = { items: createMockEntityRecords(2), totalCount: 2 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await entityService.getRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({ excludeFromPrefix: ["expansionLevel"] }),
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should propagate errors from getRecordsById", async () => {
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(entityService.getRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID)).rejects.toThrow(
        TEST_CONSTANTS.ERROR_MESSAGE,
      );
    });

    it("should insertById by posting a single record to the insert-by-id endpoint", async () => {
      const testData = ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA;
      mockApiClient.post.mockResolvedValue(createMockSingleInsertResponse(testData));

      const result = await entityService.insertById(ENTITY_TEST_CONSTANTS.ENTITY_ID, testData);

      expect(result.name).toBe(testData.name);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        testData,
        expect.objectContaining({ params: expect.any(Object) }),
      );
    });

    it("should propagate errors from insertById", async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        entityService.insertById(ENTITY_TEST_CONSTANTS.ENTITY_ID, ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should batchInsertById by posting records to the batch-insert-by-id endpoint", async () => {
      const testData = [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA, ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2];
      mockApiClient.post.mockResolvedValue(createMockInsertResponse(testData));

      const result = await entityService.batchInsertById(ENTITY_TEST_CONSTANTS.ENTITY_ID, testData);

      expect(result.successRecords).toHaveLength(2);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        testData,
        expect.objectContaining({ params: expect.any(Object) }),
      );
    });

    it("should propagate errors from batchInsertById", async () => {
      mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(
        entityService.batchInsertById(ENTITY_TEST_CONSTANTS.ENTITY_ID, [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("insertRecordsById", () => {
    it("should insert records successfully", async () => {
      const testData = [
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2,
      ];

      const mockResponse = createMockInsertResponse(testData);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.insertRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
      );

      // Verify the result
      expect(result).toBeDefined();
      expect(result.successRecords).toHaveLength(2);
      expect(result.failureRecords).toHaveLength(0);
      // Verify the response contains the data we sent (with IDs added)
      expect(result.successRecords[0].name).toBe(testData[0].name);
      expect(result.successRecords[0].age).toBe(testData[0].age);
      expect(result.successRecords[0]).toHaveProperty("Id");
      expect(result.successRecords[1].name).toBe(testData[1].name);
      expect(result.successRecords[1]).toHaveProperty("Id");

      // Verify the API call has correct endpoint and body
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        testData,
        expect.objectContaining({
          params: expect.any(Object),
        }),
      );
    });

    it("should insert records with options", async () => {
      const testData = [
        {
          ...ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
          RecordOwner: ENTITY_TEST_CONSTANTS.USER_ID,
          CreatedBy: ENTITY_TEST_CONSTANTS.USER_ID,
        },
      ];
      const options: EntityInsertRecordsOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
      };

      // With expansionLevel, reference fields should be expanded in the response
      const mockResponse = createMockInsertResponse(testData, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.insertRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
        options,
      );

      // Verify options are passed in params
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Array),
        expect.objectContaining({
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
            failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
          }),
        }),
      );

      // Verify reference fields are expanded in the response
      expect(result.successRecords[0].RecordOwner).toEqual({
        id: ENTITY_TEST_CONSTANTS.USER_ID,
      });
      expect(result.successRecords[0].CreatedBy).toEqual({
        id: ENTITY_TEST_CONSTANTS.USER_ID,
      });
    });

    it("should handle partial insert failures", async () => {
      const testData = [
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        { name: ENTITY_TEST_CONSTANTS.TEST_INVALID_RECORD_NAME, age: null }, // Invalid data
      ];

      // First record succeeds, second fails (1 success, 1 failure from testData)
      const mockResponse = createMockInsertResponse(testData, {
        successCount: 1,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.insertRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
      expect(result.failureRecords[0]).toHaveProperty("error");
      expect(result.failureRecords[0]).toHaveProperty("record");
      // Verify the failure contains the record we tried to insert
      expect(result.failureRecords[0].record).toEqual(testData[1]);
      // Verify the success record has the data plus generated record ID
      expect(result.successRecords[0].name).toBe(testData[0].name);
      expect(result.successRecords[0].age).toBe(testData[0].age);
      expect(result.successRecords[0]).toHaveProperty("Id");
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.insertRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, [
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("updateRecordById", () => {
    it("should update a single record successfully", async () => {
      const testData = {
        name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
        age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
      };

      const mockResponse = createMockSingleUpdateResponse({
        Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
        ...testData,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.updateRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        testData,
      );

      // Verify the result is the updated record
      expect(result).toBeDefined();
      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.RECORD_ID);
      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME);
      expect(result.age).toBe(ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE);

      // Verify the API call has correct endpoint and body without record ID
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        {
          name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
        },
        expect.objectContaining({
          params: expect.any(Object),
        }),
      );
    });

    it("should update a record with options", async () => {
      const testData = {
        name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
        age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
        RecordOwner: ENTITY_TEST_CONSTANTS.USER_ID,
        UpdatedBy: ENTITY_TEST_CONSTANTS.USER_ID,
      };
      const options: EntityUpdateRecordOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      };

      // With expansionLevel, reference fields should be expanded in the response
      const mockResponse = createMockSingleUpdateResponse(
        { Id: ENTITY_TEST_CONSTANTS.RECORD_ID, ...testData },
        {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        },
      );
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.updateRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        testData,
        options,
      );

      // Verify options are passed in params
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        testData,
        expect.objectContaining({
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
        }),
      );

      // Verify reference fields are expanded in the response
      expect(result.RecordOwner).toEqual({ id: ENTITY_TEST_CONSTANTS.USER_ID });
      expect(result.UpdatedBy).toEqual({ id: ENTITY_TEST_CONSTANTS.USER_ID });
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.updateRecordById(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          { name: ENTITY_TEST_CONSTANTS.TEST_UPDATED_NAME },
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("updateRecordsById", () => {
    it("should update records successfully", async () => {
      const testData: EntityRecord[] = [
        {
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
          name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
        },
        {
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID_2,
          name: ENTITY_TEST_CONSTANTS.TEST_JANE_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JANE_UPDATED_AGE,
        },
      ];

      const mockResponse = createMockUpdateResponse(testData);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.updateRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
      );

      // Verify the result
      expect(result).toBeDefined();
      expect(result.successRecords).toHaveLength(2);
      expect(result.failureRecords).toHaveLength(0);
      // Verify the response contains the data we sent
      expect(result.successRecords).toEqual(testData);

      // Verify the API call has correct endpoint and body
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        testData,
        expect.objectContaining({
          params: expect.any(Object),
        }),
      );
    });

    it("should update records with options", async () => {
      const testData: EntityRecord[] = [
        {
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
          name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
          RecordOwner: ENTITY_TEST_CONSTANTS.USER_ID,
          UpdatedBy: ENTITY_TEST_CONSTANTS.USER_ID,
        },
      ];
      const options: EntityUpdateRecordsOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
      } as EntityUpdateRecordsOptions;

      // With expansionLevel, reference fields should be expanded in the response
      const mockResponse = createMockUpdateResponse(testData, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.updateRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
        options,
      );

      // Verify options are passed in params
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Array),
        expect.objectContaining({
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
            failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
          }),
        }),
      );

      // Verify reference fields are expanded in the response
      expect(result.successRecords[0].RecordOwner).toEqual({
        id: ENTITY_TEST_CONSTANTS.USER_ID,
      });
      expect(result.successRecords[0].UpdatedBy).toEqual({
        id: ENTITY_TEST_CONSTANTS.USER_ID,
      });
    });

    it("should handle partial update failures", async () => {
      const testData: EntityRecord[] = [
        {
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
          name: ENTITY_TEST_CONSTANTS.TEST_VALID_UPDATE_NAME,
        },
        {
          Id: ENTITY_TEST_CONSTANTS.TEST_INVALID_ID,
          name: ENTITY_TEST_CONSTANTS.TEST_INVALID_UPDATE_NAME,
        },
      ];

      // First record succeeds, second fails (1 success, 1 failure from testData)
      const mockResponse = createMockUpdateResponse(testData, {
        successCount: 1,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.updateRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        testData,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
      expect(result.failureRecords[0]).toHaveProperty("error");
      expect(result.failureRecords[0]).toHaveProperty("record");
      // Verify the failure contains the record we tried to update
      expect(result.failureRecords[0].record).toEqual(testData[1]);
      expect(result.successRecords[0]).toEqual(testData[0]);
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.updateRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, [
          {
            Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
            name: ENTITY_TEST_CONSTANTS.TEST_UPDATED_NAME,
          },
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("deleteRecordsById", () => {
    it("should delete records successfully", async () => {
      const recordIds = [
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID_2,
      ];

      const mockResponse = createMockDeleteResponse(recordIds);
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.deleteRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        recordIds,
      );

      // Verify the result
      expect(result).toBeDefined();
      expect(result.successRecords).toHaveLength(2);
      expect(result.failureRecords).toHaveLength(0);
      // Verify the response contains the IDs we sent
      expect(result.successRecords[0].Id).toBe(recordIds[0]);
      expect(result.successRecords[1].Id).toBe(recordIds[1]);

      // Verify the API call has correct endpoint and body
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        recordIds,
        expect.objectContaining({
          params: expect.any(Object),
        }),
      );
    });

    it("should delete records with options", async () => {
      const recordIds = [ENTITY_TEST_CONSTANTS.RECORD_ID];
      const options: EntityDeleteRecordsOptions = {
        failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
      } as EntityDeleteRecordsOptions;

      const mockResponse = createMockDeleteResponse(recordIds);
      mockApiClient.post.mockResolvedValue(mockResponse);

      await entityService.deleteRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        recordIds,
        options,
      );

      // Verify options are passed in params
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Array),
        expect.objectContaining({
          params: expect.objectContaining({
            failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
          }),
        }),
      );
    });

    it("should handle partial delete failures", async () => {
      const recordIds = [
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.TEST_INVALID_ID,
      ];

      // First record deleted successfully, second fails (1 success, 1 failure from recordIds)
      const mockResponse = createMockDeleteResponse(recordIds, {
        successCount: 1,
      });
      mockApiClient.post.mockResolvedValue(mockResponse);

      const result = await entityService.deleteRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        recordIds,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
      expect(result.failureRecords[0]).toHaveProperty("error");
      // Verify the failure contains the ID we tried to delete
      expect(result.failureRecords[0].record?.Id).toBe(recordIds[1]);
      // Verify the success record contains the ID we deleted
      expect(result.successRecords[0].Id).toBe(recordIds[0]);
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.deleteRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, [
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe('deleteRecordById', () => {
    it('should delete a single record successfully', async () => {
      mockApiClient.delete.mockResolvedValue(true);

      await entityService.deleteRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID
        ),
        { headers: {} }
      );
    });

    it('should pass folderKey via X-UIPATH-FolderKey header when provided', async () => {
      mockApiClient.delete.mockResolvedValue(true);

      await entityService.deleteRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID
        ),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } }
      );
    });

    it('should handle API errors', async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.delete.mockRejectedValue(error);

      await expect(entityService.deleteRecordById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID
      )).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("downloadAttachment", () => {
    it("should download attachment successfully", async () => {
      const mockBlob = new Blob(["test content"], { type: "application/pdf" });
      mockApiClient.get.mockResolvedValue(mockBlob);

      const result = await entityService.downloadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      // Verify the result is a Blob
      expect(result).toBeDefined();
      expect(result).toBeInstanceOf(Blob);
      expect(result.size).toBeGreaterThan(0);

      // Verify the API call has correct endpoint and responseType
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DOWNLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { responseType: "blob", headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      const mockBlob = new Blob(["test content"], { type: "application/pdf" });
      mockApiClient.get.mockResolvedValue(mockBlob);

      await entityService.downloadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DOWNLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { responseType: "blob", headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.downloadAttachment(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("uploadAttachment", () => {
    it.each([
      {
        type: "Blob",
        file: new Blob(["test file content"], { type: "application/pdf" }),
        response: { id: ENTITY_TEST_CONSTANTS.RECORD_ID, status: "uploaded" },
      },
      {
        type: "Uint8Array",
        file: new Uint8Array([72, 101, 108, 108, 111]),
        response: { id: ENTITY_TEST_CONSTANTS.RECORD_ID },
      },
    ])(
      "should upload attachment successfully with $type",
      async ({ file, response }) => {
        mockApiClient.post.mockResolvedValue(response);

        const result = await entityService.uploadAttachment(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          file,
        );

        expect(result).toEqual(response);
        expect(mockApiClient.post).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.UPLOAD_ATTACHMENT(
            ENTITY_TEST_CONSTANTS.ENTITY_ID,
            ENTITY_TEST_CONSTANTS.RECORD_ID,
            ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          ),
          expect.any(FormData),
          { params: {}, headers: {} },
        );
      },
    );

    it("should include expansionLevel query parameter when provided", async () => {
      const mockUploadResponse = { id: ENTITY_TEST_CONSTANTS.RECORD_ID };
      mockApiClient.post.mockResolvedValue(mockUploadResponse);

      const file = new Blob(["test"]);

      await entityService.uploadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        file,
        { expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        expect.any(FormData),
        { params: { expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL }, headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.post.mockResolvedValue({ id: ENTITY_TEST_CONSTANTS.RECORD_ID });

      const file = new Blob(["test"]);

      await entityService.uploadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        file,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        expect.any(FormData),
        { params: {}, headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      const file = new Blob(["test"]);

      await expect(
        entityService.uploadAttachment(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          file,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("deleteAttachment", () => {
    it("should delete attachment successfully", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.delete.mockRejectedValue(error);

      await expect(
        entityService.deleteAttachment(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("queryRecordsById", () => {
    // The join path resolves the base entity name via an untracked raw GET
    // (no public getById delegation — that would double-fire @track).
    const mockEntityNameLookup = (name: string) =>
      mockApiClient.get.mockResolvedValue({ name });

    beforeEach(() => {
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it("should delegate to PaginationHelpers.getAll with POST method and correct pagination config", async () => {
      const mockRecords = createMockEntityRecords(2);
      const mockResponse = { items: mockRecords, totalCount: 2 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await entityService.queryRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
      );

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          method: "POST",
          pagination: expect.objectContaining({
            itemsField: "value",
            totalCountField: "totalRecordCount",
          }),
          excludeFromPrefix: expect.arrayContaining(["filterGroup", "sortOptions"]),
        }),
        undefined,
      );
      expect(result.items).toHaveLength(2);
      expect(result.totalCount).toBe(2);
    });

    it("should forward folderKey as X-UIPATH-FolderKey header but NOT include it in the POST body", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      const options = {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        filterGroup: {
          logicalOperator: 0 as const,
          queryFilters: [{ fieldName: "isActive", operator: QueryFilterOperator.Equals, value: "true" }],
        },
      };

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, options);

      const [config, downstreamOptions] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as { headers: Record<string, string> }).headers).toEqual({
        "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID,
      });
      // folderKey must be stripped from the options passed downstream — otherwise it lands in the POST body
      expect(downstreamOptions).not.toHaveProperty("folderKey");
      expect(downstreamOptions).toHaveProperty("filterGroup");
    });

    it("should pass filter and sort options through to PaginationHelpers.getAll", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      const options = {
        filterGroup: {
          logicalOperator: 0 as const,
          queryFilters: [{ fieldName: "name", operator: QueryFilterOperator.Equals, value: "Alice" }],
        },
        sortOptions: [{ fieldName: "name", isDescending: false }],
      };

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, options);

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          filterGroup: options.filterGroup,
          sortOptions: options.sortOptions,
        }),
      );
    });

    it("should route expansionLevel to queryParams and strip it from the body options", async () => {
      let capturedConfig: any;
      let capturedDownstream: any;
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (config, downstream) => {
        capturedConfig = config;
        capturedDownstream = downstream;
        return { items: [], totalCount: 0 };
      });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });

      expect(capturedConfig.getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      );
      // expansionLevel is hoisted into queryParams (URL) — same pattern as insertRecordById / updateRecordById.
      expect(capturedConfig.queryParams).toEqual({
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      // It must not also appear in the downstream (body) options.
      expect(capturedDownstream).not.toHaveProperty("expansionLevel");
      expect(capturedConfig.processParametersFn).toBeUndefined();
    });

    it("should return paginated response when pageSize is provided", async () => {
      const mockRecords = createMockEntityRecords(10);
      const mockPaginatedResponse = {
        items: mockRecords,
        totalCount: 100,
        hasNextPage: true,
        nextCursor: { value: TEST_CONSTANTS.NEXT_CURSOR },
        supportsPageJump: true,
      };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockPaginatedResponse);

      const result = (await entityService.queryRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        { pageSize: TEST_CONSTANTS.PAGE_SIZE },
      )) as typeof mockPaginatedResponse;

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ pageSize: TEST_CONSTANTS.PAGE_SIZE }),
      );
      expect(result.hasNextPage).toBe(true);
      expect(result.nextCursor?.value).toBe(TEST_CONSTANTS.NEXT_CURSOR);
      expect(result.items).toHaveLength(10);
    });

    it("should support jumpToPage for direct page navigation", async () => {
      const mockPaginatedResponse = {
        items: [],
        totalCount: 50,
        hasNextPage: false,
        supportsPageJump: true,
        currentPage: 3,
        totalPages: 5,
      };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockPaginatedResponse);

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        jumpToPage: 3,
        pageSize: TEST_CONSTANTS.PAGE_SIZE,
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ jumpToPage: 3, pageSize: TEST_CONSTANTS.PAGE_SIZE }),
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(
        entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should pass aggregates and groupBy through to PaginationHelpers.getAll", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({
        items: [{ status: "active", total: 12 }, { status: "closed", total: 5 }],
        totalCount: 2,
      });

      const options = {
        selectedFields: ["status"],
        groupBy: ["status"],
        aggregates: [
          { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
        ],
      };

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, options);

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          selectedFields: options.selectedFields,
          groupBy: options.groupBy,
          aggregates: options.aggregates,
        }),
      );
    });

    it("should include aggregates and groupBy in excludeFromPrefix so OData $ prefix is not added", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        aggregates: [
          { function: EntityAggregateFunction.Sum, field: "amount", alias: "totalAmount" },
        ],
        groupBy: ["region"],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          excludeFromPrefix: expect.arrayContaining(["aggregates", "groupBy"]),
        }),
        expect.anything(),
      );
    });

    it("should send aggregate function values as uppercase enum strings", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        aggregates: [
          { function: EntityAggregateFunction.Count, field: "Id" },
          { function: EntityAggregateFunction.Avg, field: "score", alias: "avgScore" },
          { function: EntityAggregateFunction.Min, field: "score" },
          { function: EntityAggregateFunction.Max, field: "score" },
          { function: EntityAggregateFunction.Sum, field: "amount" },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          aggregates: [
            { function: "COUNT", field: "Id" },
            { function: "AVG",   field: "score", alias: "avgScore" },
            { function: "MIN",   field: "score" },
            { function: "MAX",   field: "score" },
            { function: "SUM",   field: "amount" },
          ],
        }),
      );
    });

    it("should translate joins to the wire contract and route to the name-based query endpoint", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Order.amount", "Customer.name", "Region.name"],
        joins: [
          {
            entityName: "Order",
            joinType: JoinType.LeftJoin,
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
          {
            entityName: "Customer",
            joinType: JoinType.LeftJoin,
            joinFieldName: "regionId",
            relatedEntityName: "Region",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: {} },
      );
      const [config, downstream] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      // The v3 by-id route rejects joins, so join queries resolve the name and address by name.
      expect(config.getEndpoint()).toBe(DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_NAME("Order"));
      expect(downstream).toMatchObject({
        selectedFields: ["Order.amount", "Customer.name", "Region.name"],
        joins: [
          { type: "LEFT", entity: "Customer", on: { left: "Order.customerId", right: "Customer.Id" } },
          { type: "LEFT", entity: "Region", on: { left: "Customer.regionId", right: "Region.Id" } },
        ],
      });
    });

    it("should default the base entity and join type when omitted", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Customer.name"],
        joins: [
          {
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          joins: [
            { type: "LEFT", entity: "Customer", on: { left: "Order.customerId", right: "Customer.Id" } },
          ],
        }),
      );
    });

    it("should map JoinType.InnerJoin to the INNER wire value", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Customer.name"],
        joins: [
          {
            joinType: JoinType.InnerJoin,
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          joins: [expect.objectContaining({ type: "INNER" })],
        }),
      );
    });

    it("should not re-qualify join fields the caller already qualified", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Customer.name"],
        joins: [
          {
            joinFieldName: "Order.customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Customer.Id",
          },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          joins: [
            expect.objectContaining({ on: { left: "Order.customerId", right: "Customer.Id" } }),
          ],
        }),
      );
    });

    it("should pass folderKey through to the entity-name lookup", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        selectedFields: ["Customer.name"],
        joins: [
          {
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should keep the ID-based endpoint and skip the metadata lookup when no joins are supplied", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Id"],
      });

      expect(mockApiClient.get).not.toHaveBeenCalled();
      const [config] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect(config.getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      );
    });

    it("should include joins in excludeFromPrefix so OData $ prefix is not added", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        selectedFields: ["Customer.name"],
        joins: [
          {
            entityName: "Order",
            joinType: JoinType.LeftJoin,
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          excludeFromPrefix: expect.arrayContaining(["joins"]),
        }),
        expect.anything(),
      );
    });

    it("should target the v3 by-id query endpoint for non-join queries", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        filterGroup: {
          logicalOperator: LogicalOperator.And,
          queryFilters: [{ fieldName: "isActive", operator: QueryFilterOperator.Equals, value: "true" }],
        },
      });

      const config = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      expect(config.getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      );
      expect(config.getEndpoint()).toContain("/api/v3/entities/entity/");
    });

    it("should throw ValidationError when more than 3 joins are supplied", async () => {
      const join = {
        joinType: JoinType.LeftJoin,
        joinFieldName: "customerId",
        relatedEntityName: "Customer",
        relatedFieldName: "Id",
      };

      await expect(
        entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          joins: [join, join, join, join],
        }),
      ).rejects.toThrow(/A maximum of 3 joins is supported per query \(received 4\)/);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it("should throw ValidationError when joins are supplied without selectedFields or aggregates", async () => {
      await expect(
        entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          joins: [
            {
              joinFieldName: "customerId",
              relatedEntityName: "Customer",
              relatedFieldName: "Id",
            },
          ],
        }),
      ).rejects.toThrow(/Join queries require selectedFields or aggregates/);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it("should forward havingFilter verbatim and include it in excludeFromPrefix", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        aggregates: [
          { function: EntityAggregateFunction.Count, field: "Id", alias: "cnt" },
        ],
        groupBy: ["region"],
        havingFilter: {
          logicalOperator: LogicalOperator.Or,
          aggregateFilters: [
            { aggregateAlias: "cnt", operator: EntityHavingOperator.GreaterThan, value: "5" },
            { aggregateAlias: "cnt", operator: EntityHavingOperator.LessThanOrEqual, value: "100" },
          ],
        },
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          excludeFromPrefix: expect.arrayContaining(["havingFilter"]),
        }),
        expect.objectContaining({
          havingFilter: {
            logicalOperator: LogicalOperator.Or,
            aggregateFilters: [
              { aggregateAlias: "cnt", operator: EntityHavingOperator.GreaterThan, value: "5" },
              { aggregateAlias: "cnt", operator: EntityHavingOperator.LessThanOrEqual, value: "100" },
            ],
          },
        }),
      );
    });

    it("should throw ValidationError when havingFilter is supplied without aggregates", async () => {
      await expect(
        entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          groupBy: ["region"],
          havingFilter: {
            aggregateFilters: [{ aggregateAlias: "cnt", operator: EntityHavingOperator.GreaterThan, value: "5" }],
          },
        }),
      ).rejects.toThrow(/havingFilter requires aggregates and groupBy/);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it("should throw ValidationError when havingFilter is supplied without groupBy", async () => {
      await expect(
        entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          aggregates: [
            { function: EntityAggregateFunction.Count, field: "Id", alias: "cnt" },
          ],
          havingFilter: {
            aggregateFilters: [{ aggregateAlias: "cnt", operator: EntityHavingOperator.GreaterThan, value: "5" }],
          },
        }),
      ).rejects.toThrow(/havingFilter requires aggregates and groupBy/);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it("should accept joins with aggregates and no selectedFields", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      mockEntityNameLookup("Order");

      await entityService.queryRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        aggregates: [{ function: EntityAggregateFunction.Count, field: "Order.Id", alias: "total" }],
        joins: [
          {
            joinFieldName: "customerId",
            relatedEntityName: "Customer",
            relatedFieldName: "Id",
          },
        ],
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalled();
    });
  });

  describe("importRecordsById", () => {
    it("should post FormData to bulk upload endpoint with a File and return result", async () => {
      const mockResponse = {
        totalRecords: 3,
        insertedRecords: 3,
        errorFileLink: null,
      };
      mockApiClient.post.mockResolvedValue(mockResponse);

      const file = new File(
        ["name,age\nAlice,30\nBob,25\nCharlie,40"],
        "import.csv",
        { type: "text/csv" },
      );

      const result = await entityService.importRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        file,
      );

      expect(result).toEqual(mockResponse);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        expect.any(FormData),
        { headers: {} },
      );
    });

    it("should accept a plain Blob", async () => {
      mockApiClient.post.mockResolvedValue({
        totalRecords: 2,
        insertedRecords: 2,
        errorFileLink: null,
      });

      const blob = new Blob(["name\nAlice\nBob"], { type: "text/csv" });

      await entityService.importRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        blob,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        expect.any(FormData),
        { headers: {} },
      );
    });

    it("should accept a Uint8Array", async () => {
      mockApiClient.post.mockResolvedValue({
        totalRecords: 1,
        insertedRecords: 1,
        errorFileLink: null,
      });

      const csv = new TextEncoder().encode("name\nAlice");

      await entityService.importRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        csv,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        expect.any(FormData),
        { headers: {} },
      );
    });

    it("should return errorFileLink when some records fail", async () => {
      const mockResponse = {
        totalRecords: 3,
        insertedRecords: 2,
        errorFileLink: "error-file-abc123",
      };
      mockApiClient.post.mockResolvedValue(mockResponse);

      const file = new File(["name\nAlice\nBob\nCharlie"], "import.csv", {
        type: "text/csv",
      });

      const result = await entityService.importRecordsById(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        file,
      );

      expect(result.errorFileLink).toBe("error-file-abc123");
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      const file = new File(["name\nAlice"], "import.csv", {
        type: "text/csv",
      });

      await expect(
        entityService.importRecordsById(ENTITY_TEST_CONSTANTS.ENTITY_ID, file),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  // ===== By-name method tests =====

  describe("getByName", () => {
    it("should accept a uipath_resources.ts handle and look the entity up by its declared name", async () => {
      mockApiClient.get.mockResolvedValue(createMockEntityResponse());

      await entityService.getByName(resource.entity({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }));

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(ENTITY_TEST_CONSTANTS.ENTITY_NAME),
        { headers: {} },
      );
    });

    it("applies a runtime override when called with a handle", async () => {
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`entity.${ENTITY_TEST_CONSTANTS.ENTITY_NAME}`]: { name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME },
      });
      try {
        mockApiClient.get.mockResolvedValue(createMockEntityResponse());

        await entityService.getByName(resource.entity({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }));

        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(OVERRIDE_TEST_CONSTANTS.TARGET_NAME),
          expect.anything(),
        );
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });

    it("should get entity by name with fields transformed and methods attached", async () => {
      const mockResponse = createMockEntityResponse();
      mockApiClient.get.mockResolvedValue(mockResponse);

      const result = await entityService.getByName(
        ENTITY_TEST_CONSTANTS.ENTITY_NAME,
      );

      expect(result).toBeDefined();
      expect(result.id).toBe(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.ENTITY_NAME);
      expect(result.fields.length).toBe(3);

      // Transform validation: camelCase present, raw PascalCase/API names absent
      expect(result.createdTime).toBe(ENTITY_TEST_CONSTANTS.CREATED_TIME);
      expect(result).not.toHaveProperty("createTime");
      expect(result.fields[0].fieldDataType.name).toBe(
        ENTITY_TEST_CONSTANTS.FIELD_TYPE_UUID,
      );
      expect(result.fields[0]).not.toHaveProperty("sqlType");

      // Bound methods attached (same as getById)
      expect(typeof result.insertRecord).toBe("function");
      expect(typeof result.getAllRecords).toBe("function");
      expect(typeof result.deleteRecord).toBe("function");

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      const mockResponse = createMockEntityResponse();
      mockApiClient.get.mockResolvedValue(mockResponse);

      await entityService.getByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.getByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("redirects the URL entity name when a runtime override matches (unscoped entity.<name> key)", async () => {
      // DF doesn't accept folderPath so the override's folderPath field is intentionally ignored;
      // only the redirected name lands in the URL.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`entity.${ENTITY_TEST_CONSTANTS.ENTITY_NAME}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        mockApiClient.get.mockResolvedValue(createMockEntityResponse());

        await entityService.getByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME);

        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_NAME(OVERRIDE_TEST_CONSTANTS.TARGET_NAME),
          expect.anything(),
        );
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });
  });

  describe("getRecordsByName", () => {
    beforeEach(() => {
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it("should delegate to PaginationHelpers.getAll with the by-name read endpoint", async () => {
      const mockResponse = { items: createMockEntityRecords(5), totalCount: 5 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await entityService.getRecordsByName(
        ENTITY_TEST_CONSTANTS.ENTITY_NAME,
      );

      const [config] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as any).getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_ENTITY_RECORDS_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
      );
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceAccess: expect.any(Object),
          getEndpoint: expect.any(Function),
          pagination: expect.any(Object),
          excludeFromPrefix: ["expansionLevel"],
        }),
        undefined,
      );
      expect(result.items).toHaveLength(5);
    });

    it("should forward folderKey as header but strip it from PaginationHelpers options", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.getRecordsByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        pageSize: TEST_CONSTANTS.PAGE_SIZE,
      });

      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID },
        }),
        { pageSize: TEST_CONSTANTS.PAGE_SIZE },
      );
    });

    it("should return paginated records when pagination options provided", async () => {
      const mockResponse = {
        items: createMockEntityRecords(10),
        totalCount: 100,
        hasNextPage: true,
        nextCursor: TEST_CONSTANTS.NEXT_CURSOR,
      };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = (await entityService.getRecordsByName(
        ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        { pageSize: TEST_CONSTANTS.PAGE_SIZE } as EntityGetAllRecordsOptions,
      )) as any;

      expect(result.hasNextPage).toBe(true);
      expect(result.items).toHaveLength(10);
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(
        entityService.getRecordsByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("redirects the URL entity name when a runtime override matches (unscoped entity.<name> key)", async () => {
      // Each public byName read applies applyEntityNameOverride independently — this guards the
      // path that reaches the paginated records-by-name endpoint via getRecordsImpl(false, ...).
      const mockResponse = { items: createMockEntityRecords(3), totalCount: 3 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`entity.${ENTITY_TEST_CONSTANTS.ENTITY_NAME}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        await entityService.getRecordsByName(ENTITY_TEST_CONSTANTS.ENTITY_NAME);

        const [config] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
        expect(config.getEndpoint()).toBe(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_ENTITY_RECORDS_BY_NAME(OVERRIDE_TEST_CONSTANTS.TARGET_NAME),
        );
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });
  });

  describe("getRecordByName", () => {
    it("should get a single record by entity name and record ID successfully", async () => {
      const mockRecord = {
        Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
        name: ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA.name,
      };
      mockApiClient.get.mockResolvedValue(mockRecord);

      const result = await entityService.getRecordByName(
        ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
      );

      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.RECORD_ID);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        { params: {}, headers: {} },
      );
    });

    it("should send expansionLevel query param and folderKey header when provided", async () => {
      mockApiClient.get.mockResolvedValue({ Id: ENTITY_TEST_CONSTANTS.RECORD_ID });

      const options: EntityGetRecordByNameOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      };

      await entityService.getRecordByName(
        ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        options,
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        {
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
          headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID },
        },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.getRecordByName(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("redirects the URL entity name when a runtime override matches (unscoped entity.<name> key)", async () => {
      // Sibling to the getByName / getRecordsByName override tests — each public byName read
      // applies applyEntityNameOverride independently, so each needs its own guard.
      mockApiClient.get.mockResolvedValue({ Id: ENTITY_TEST_CONSTANTS.RECORD_ID });

      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`entity.${ENTITY_TEST_CONSTANTS.ENTITY_NAME}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        await entityService.getRecordByName(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        );

        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_RECORD_BY_NAME(
            OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
            ENTITY_TEST_CONSTANTS.RECORD_ID,
          ),
          expect.anything(),
        );
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });
  });

  describe("insertRecord (by name ref)", () => {
    it("should insert a single record successfully", async () => {
      const response = createMockSingleInsertResponse(
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
      );
      mockApiClient.post.mockResolvedValue(response);

      const result = await entityService.insertRecord(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
      );

      expect(result).toEqual(response);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        { params: {}, headers: {} },
      );
    });

    it("should send expansionLevel param and folderKey header when provided", async () => {
      mockApiClient.post.mockResolvedValue(
        createMockSingleInsertResponse(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA),
      );

      const options: EntityInsertRecordOptions = {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      };

      await entityService.insertRecord(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        options,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        {
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
          headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID },
        },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.insertRecord(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      const response = createMockSingleInsertResponse(
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
      );
      mockApiClient.post.mockResolvedValue(response);

      await entityService.insertRecord(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.insertRecord(
          {} as EntityRef,
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("should reject with a ValidationError when the ref supplies both id and name", async () => {
      await expect(
        entityService.insertRecord(
          {
            id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
            name: ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          } as EntityRef,
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("redirects the URL entity name when a runtime override matches the {name} ref (representative for all operational byName paths)", async () => {
      // unwrapEntityRef routes every operational byName call through applyEntityNameOverride;
      // insertRecord stands in for the whole family (insertRecords, updateRecord(s),
      // deleteRecord(s), queryRecords, importRecords, downloadAttachment, uploadAttachment,
      // deleteAttachment). One representative test guards the shared code path.
      const OVERRIDE_KEY = Symbol.for(OVERRIDE_TEST_CONSTANTS.CHANNEL_KEY);
      (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY] = () => ({
        [`entity.${ENTITY_TEST_CONSTANTS.ENTITY_NAME}`]: {
          name: OVERRIDE_TEST_CONSTANTS.TARGET_NAME,
        },
      });

      try {
        mockApiClient.post.mockResolvedValue(
          createMockSingleInsertResponse(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA),
        );

        await entityService.insertRecord(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        );

        expect(mockApiClient.post).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.INSERT_BY_NAME(OVERRIDE_TEST_CONSTANTS.TARGET_NAME),
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
          expect.any(Object),
        );
      } finally {
        delete (globalThis as Record<symbol, unknown>)[OVERRIDE_KEY];
      }
    });
  });

  describe("records addressed through a root entity", () => {
    const rootName = ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME;
    const memberName = ENTITY_TEST_CONSTANTS.TREE_CHILD_ENTITY_NAME;
    const key = ENTITY_TEST_CONSTANTS.RECORD_BUSINESS_KEY;
    const recordId = ENTITY_TEST_CONSTANTS.TREE_CHILD_RECORD_ID;
    const data = ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA;
    const folderKey = TEST_CONSTANTS.FOLDER_KEY;
    const folderHeader = { "X-UIPATH-FolderKey": folderKey };

    describe("updateRecordByKey", () => {
      it("should post the data to the encoded key and return the children as sent", async () => {
        const response = { children: { [memberName]: { records: [{ Id: recordId, UserColumn: 1 }], hasMore: false } } };
        mockApiClient.post.mockResolvedValue(response);

        const result = await entityService.updateRecordByKey({ name: rootName }, key, data, { folderKey });

        expect(DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_KEY(rootName, key)).toMatch(/\/updateByKey\/CASE%2F001$/);
        expect(mockApiClient.post).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_KEY(rootName, key),
          data,
          { headers: folderHeader },
        );
        expect(result).toEqual(response);
      });

      it("should look the name up for an id ref, in the same folder", async () => {
        mockApiClient.get.mockResolvedValue({ name: rootName });
        mockApiClient.post.mockResolvedValue({});

        await entityService.updateRecordByKey({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, key, data, { folderKey });

        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
          expect.objectContaining({ headers: folderHeader }),
        );
        expect(mockApiClient.post).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_KEY(rootName, key), data, expect.any(Object),
        );
      });

      it("should propagate API errors", async () => {
        mockApiClient.post.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

        await expect(entityService.updateRecordByKey({ name: rootName }, key, data)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      });
    });

    describe("queryMemberRecords", () => {
      it("should post the query to the member route with the folder in the header only", async () => {
        const page = { items: createMockEntityRecords(1), totalCount: 1 };
        vi.mocked(PaginationHelpers.getAll).mockResolvedValue(page);
        const query = {
          filterGroup: { queryFilters: [{ fieldName: "CaseId", operator: QueryFilterOperator.Equals, value: key }] },
          sortOptions: [{ fieldName: "CreateTime", isDescending: true }],
          pageSize: TEST_CONSTANTS.PAGE_SIZE,
        };

        const result = await entityService.queryMemberRecords({ name: rootName }, memberName, { ...query, folderKey });

        const [config, options] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
        expect(config.getEndpoint()).toBe(DATA_FABRIC_ENDPOINTS.ENTITY.MEMBER.QUERY(rootName, memberName));
        expect(config).toMatchObject({
          method: "POST",
          headers: folderHeader,
          excludeFromPrefix: ["filterGroup", "sortOptions"],
          pagination: { itemsField: "value", totalCountField: "totalRecordCount" },
        });
        expect(options).toEqual(query);
        expect(result).toEqual(page);
      });

      it("should pass no options through when none are given", async () => {
        vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

        await entityService.queryMemberRecords({ name: rootName }, memberName);

        expect(PaginationHelpers.getAll).toHaveBeenCalledWith(expect.any(Object), undefined);
      });

      it("should propagate API errors", async () => {
        vi.mocked(PaginationHelpers.getAll).mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

        await expect(entityService.queryMemberRecords({ name: rootName }, memberName)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      });
    });

    describe("deleteMemberRecord", () => {
      it("should delete the record through the member route", async () => {
        const response = { recordId, deletedCount: 1, cascadeDeletedChildren: { [memberName]: 2 } };
        mockApiClient.delete.mockResolvedValue(response);

        const result = await entityService.deleteMemberRecord({ name: rootName }, memberName, recordId, { folderKey });

        expect(result).toEqual(response);

        expect(mockApiClient.delete).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.MEMBER.DELETE_RECORD(rootName, memberName, recordId),
          { headers: folderHeader },
        );
      });

      it("should propagate API errors", async () => {
        mockApiClient.delete.mockRejectedValue(createMockError(TEST_CONSTANTS.ERROR_MESSAGE));

        await expect(entityService.deleteMemberRecord({ name: rootName }, memberName, recordId)).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
      });
    });

    it.each<[string, () => Promise<unknown>]>([
      ["updateRecordByKey without a key", () => entityService.updateRecordByKey({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, "", data)],
      ["queryMemberRecords without a member", () => entityService.queryMemberRecords({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, "")],
      ["deleteMemberRecord without a member", () => entityService.deleteMemberRecord({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, "", recordId)],
      ["deleteMemberRecord without a record id", () => entityService.deleteMemberRecord({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, memberName, "")],
      ["updateRecordByKey with a dot-segment key", () => entityService.updateRecordByKey({ name: rootName }, "..", data)],
      ["deleteMemberRecord with a dot-segment record id", () => entityService.deleteMemberRecord({ name: rootName }, memberName, "..")],
      ["queryMemberRecords with a dot-segment member", () => entityService.queryMemberRecords({ name: rootName }, "..")],
      ["deleteMemberRecord with a dot-segment member", () => entityService.deleteMemberRecord({ name: rootName }, "..", recordId)],
      ["queryMemberRecords with a dot-segment entity name", () => entityService.queryMemberRecords({ name: "." }, memberName)],
      ["updateRecordByKey with a dot-segment entity name", () => entityService.updateRecordByKey({ name: "." }, "key", data)],
      ["deleteMemberRecord with a dot-segment entity name", () => entityService.deleteMemberRecord({ name: "." }, memberName, recordId)],
      ["queryMemberRecords with an empty entity ref", () => entityService.queryMemberRecords({} as EntityRef, memberName)],
      ["updateRecordByKey with an empty entity ref", () => entityService.updateRecordByKey({} as EntityRef, "key", data)],
      ["deleteMemberRecord with an empty entity ref", () => entityService.deleteMemberRecord({} as EntityRef, memberName, recordId)],
    ])("should reject %s before any request", async (_name, call) => {
      await expect(call()).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.post).not.toHaveBeenCalled();
      expect(mockApiClient.delete).not.toHaveBeenCalled();
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });
  });

  describe("upsert", () => {

    const mockEntityNameLookup = (name: string) =>
      mockApiClient.get.mockResolvedValue({ name });

    it("should write a record tree successfully", async () => {
      mockApiClient.post.mockResolvedValue(
        createMockUpsertTreeResponse(),
      );

      const result = await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        { params: {}, headers: {} },
      );
      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.TREE_ROOT_RECORD_ID);
      expect(result.transaction).toBeDefined();
      expect(result.transaction!.totalRecordsAffected).toBe(3);
    });

    it("should return the transaction tree intact at every nesting level", async () => {
      const raw = createMockUpsertTreeResponse();
      mockApiClient.post.mockResolvedValue(raw);

      const result = await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
      );
      expect(result.transaction).toBeDefined();
      const tx = result.transaction!;

      // The API already sends camelCase here, so the tree passes through unchanged
      expect(tx).toEqual(raw.transaction);

      // Root node
      expect(tx.entityName).toBe(
        ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME,
      );
      expect(tx.op).toBe(EntityMultiEntityWriteOperation.Insert);
      expect(tx.affectedRows).toBe(1);
      expect(tx.noOp).toBe(false);
      expect(tx.version).toBe(
        ENTITY_TEST_CONSTANTS.TREE_ROOT_VERSION,
      );

      // Child and grandchild survive with their own ids
      const child = tx.members[0];
      expect(child.entityName).toBe(ENTITY_TEST_CONSTANTS.TREE_CHILD_ENTITY_NAME);
      expect(child.id).toBe(ENTITY_TEST_CONSTANTS.TREE_CHILD_RECORD_ID);
      expect(child.members[0].entityName).toBe(
        ENTITY_TEST_CONSTANTS.TREE_GRANDCHILD_ENTITY_NAME,
      );
      expect(child.members[0].id).toBe(
        ENTITY_TEST_CONSTANTS.TREE_GRANDCHILD_RECORD_ID,
      );
      // A leaf sends an empty array, never an omitted key
      expect(child.members[0].members).toEqual([]);
    });

    it("should return the API response without reshaping it", async () => {
      // A straight passthrough: the service must not pick or drop anything the server sent.
      const raw = createMockUpsertTreeResponse();
      mockApiClient.post.mockResolvedValue(raw);

      const result = await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
      );

      expect(result).toEqual(raw);
    });

    it("should upsert a single record from a flat payload", async () => {
      // No client-side validation.
      mockApiClient.post.mockResolvedValue(createMockUpsertRecordResponse());

      const result = await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        { params: {}, headers: {} },
      );
      // The written Id is the payload for this form; no field values come back
      expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.TREE_ROOT_RECORD_ID);
      expect(result.transaction).toBeUndefined();
    });

    it("should send expansionLevel as a query param", async () => {
      mockApiClient.post.mockResolvedValue(
        createMockUpsertRecordResponse(),
      );

      await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        { expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        expect.objectContaining({
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
        }),
      );
    });

    it("should send the folderKey header when provided", async () => {
      mockApiClient.post.mockResolvedValue(
        createMockUpsertTreeResponse(),
      );

      await entityService.upsert(
        { name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        { params: {}, headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should resolve the entity name before writing when given an id ref", async () => {
      mockEntityNameLookup(ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME);
      mockApiClient.post.mockResolvedValue(
        createMockUpsertTreeResponse(),
      );

      await entityService.upsert(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        expect.any(Object),
      );
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME,
        ),
        ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        expect.any(Object),
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.upsert(
          { name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.upsert(
          {} as EntityRef,
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it("should reject with a ValidationError when the ref supplies both id and name", async () => {
      await expect(
        entityService.upsert(
          {
            id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
            name: ENTITY_TEST_CONSTANTS.TREE_ROOT_ENTITY_NAME,
          } as EntityRef,
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("insertRecords (by name ref)", () => {
    it("should insert records successfully", async () => {
      const data = [
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2,
      ];
      const response = createMockInsertResponse(data);
      mockApiClient.post.mockResolvedValue(response);

      const result = await entityService.insertRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        data,
      );

      expect(result.successRecords).toHaveLength(2);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        data,
        { params: {}, headers: {} },
      );
    });

    it("should send failOnFirst param when provided and handle partial failures", async () => {
      const data = [
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2,
      ];
      mockApiClient.post.mockResolvedValue(
        createMockInsertResponse(data, { successCount: 1 }),
      );

      const options: EntityInsertRecordsOptions = {
        failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
      };

      const result = await entityService.insertRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        data,
        options,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        data,
        {
          params: expect.objectContaining({
            failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
          }),
          headers: {},
        },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.insertRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, [
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      const data = [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA];
      mockApiClient.post.mockResolvedValue(createMockInsertResponse(data));

      await entityService.insertRecords({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, data);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BATCH_INSERT_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        data,
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.insertRecords({} as EntityRef, [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA]),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("updateRecord (by name ref)", () => {
    it("should update a single record successfully", async () => {
      const updateData = {
        name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
        age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
      };
      mockApiClient.post.mockResolvedValue(
        createMockSingleUpdateResponse({
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
          ...updateData,
        }),
      );

      const result = await entityService.updateRecord(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        updateData,
      );

      expect(result.name).toBe(ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        updateData,
        { params: {}, headers: {} },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.updateRecord(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          { name: ENTITY_TEST_CONSTANTS.TEST_UPDATED_NAME },
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      const updateData = { name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME };
      mockApiClient.post.mockResolvedValue(
        createMockSingleUpdateResponse({ Id: ENTITY_TEST_CONSTANTS.RECORD_ID, ...updateData }),
      );

      await entityService.updateRecord(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        updateData,
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        updateData,
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.updateRecord({} as EntityRef, ENTITY_TEST_CONSTANTS.RECORD_ID, {}),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("updateRecords (by name ref)", () => {
    it("should update records successfully", async () => {
      const data: EntityRecord[] = [
        { Id: ENTITY_TEST_CONSTANTS.RECORD_ID, name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME },
        { Id: ENTITY_TEST_CONSTANTS.RECORD_ID_2, name: ENTITY_TEST_CONSTANTS.TEST_JANE_UPDATED_NAME },
      ];
      mockApiClient.post.mockResolvedValue(createMockUpdateResponse(data));

      const result = await entityService.updateRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        data,
      );

      expect(result.successRecords).toHaveLength(2);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        data,
        { params: {}, headers: {} },
      );
    });

    it("should handle partial update failures", async () => {
      const data: EntityRecord[] = [
        { Id: ENTITY_TEST_CONSTANTS.RECORD_ID, name: ENTITY_TEST_CONSTANTS.TEST_VALID_UPDATE_NAME },
        { Id: ENTITY_TEST_CONSTANTS.RECORD_ID_2, name: ENTITY_TEST_CONSTANTS.TEST_INVALID_UPDATE_NAME },
      ];
      mockApiClient.post.mockResolvedValue(
        createMockUpdateResponse(data, { successCount: 1 }),
      );

      const result = await entityService.updateRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        data,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.updateRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, [
          { Id: ENTITY_TEST_CONSTANTS.RECORD_ID },
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      const data: EntityRecord[] = [{ Id: ENTITY_TEST_CONSTANTS.RECORD_ID }];
      mockApiClient.post.mockResolvedValue(createMockUpdateResponse(data));

      await entityService.updateRecords({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, data);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        data,
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.updateRecords({} as EntityRef, [{ Id: ENTITY_TEST_CONSTANTS.RECORD_ID }]),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("deleteRecords (by name ref)", () => {
    it("should delete records successfully", async () => {
      const ids = [
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID_2,
      ];
      mockApiClient.post.mockResolvedValue(createMockDeleteResponse(ids));

      const result = await entityService.deleteRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ids,
      );

      expect(result.successRecords).toHaveLength(2);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        ids,
        { params: {}, headers: {} },
      );
    });

    it("should handle partial delete failures", async () => {
      const ids = [
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.RECORD_ID_2,
      ];
      mockApiClient.post.mockResolvedValue(
        createMockDeleteResponse(ids, { successCount: 1 }),
      );

      const result = await entityService.deleteRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ids,
      );

      expect(result.successRecords).toHaveLength(1);
      expect(result.failureRecords).toHaveLength(1);
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.deleteRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, [
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ]),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      const ids = [ENTITY_TEST_CONSTANTS.RECORD_ID];
      mockApiClient.post.mockResolvedValue(createMockDeleteResponse(ids));

      await entityService.deleteRecords({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID }, ids);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        ids,
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.deleteRecords({} as EntityRef, [ENTITY_TEST_CONSTANTS.RECORD_ID]),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("deleteRecord (by name ref)", () => {
    it("should delete a single record successfully", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteRecord(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteRecord(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.delete.mockRejectedValue(error);

      await expect(
        entityService.deleteRecord(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteRecord(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_RECORD_BY_ID(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
        ),
        { headers: {} },
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.deleteRecord({} as EntityRef, ENTITY_TEST_CONSTANTS.RECORD_ID),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("queryRecords (by name ref)", () => {
    beforeEach(() => {
      vi.mocked(PaginationHelpers.getAll).mockReset();
    });

    it("should delegate to PaginationHelpers.getAll with POST and the v3 by-name query endpoint for non-join queries", async () => {
      const mockResponse = { items: createMockEntityRecords(2), totalCount: 2 };
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue(mockResponse);

      const result = await entityService.queryRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
      );

      // Non-join by-name queries use the v3 route so Federated entities are queryable.
      const [config] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as any).getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
      );
      expect(PaginationHelpers.getAll).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          excludeFromPrefix: expect.arrayContaining(["filterGroup", "sortOptions"]),
        }),
        undefined,
      );
      expect(result.items).toHaveLength(2);
    });

    it("should forward folderKey as header and strip it from the POST body", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        filterGroup: {
          logicalOperator: 0 as const,
          queryFilters: [{ fieldName: "isActive", operator: QueryFilterOperator.Equals, value: "true" }],
        },
      });

      const [config, downstreamOptions] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as { headers: Record<string, string> }).headers).toEqual({
        "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID,
      });
      expect(downstreamOptions).not.toHaveProperty("folderKey");
      expect(downstreamOptions).toHaveProperty("filterGroup");
    });

    it("should route expansionLevel to queryParams and strip it from the body options", async () => {
      let capturedConfig: any;
      let capturedDownstream: any;
      vi.mocked(PaginationHelpers.getAll).mockImplementation(async (config, downstream) => {
        capturedConfig = config;
        capturedDownstream = downstream;
        return { items: [], totalCount: 0 };
      });

      await entityService.queryRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, {
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });

      expect(capturedConfig.queryParams).toEqual({
        expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
      });
      expect(capturedDownstream).not.toHaveProperty("expansionLevel");
    });

    it("should translate joins to the wire contract using the ref name, without a metadata lookup", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        {
          selectedFields: ["Customer.name"],
          // entityName omitted → the base entity defaults to the ref name.
          joins: [
            {
              joinType: JoinType.LeftJoin,
              joinFieldName: "customerId",
              relatedEntityName: "Customer",
              relatedFieldName: "Id",
            },
          ],
        },
      );

      // A by-name ref already carries the name, so the joins path must NOT trigger the
      // id → name lookup (unlike the by-id path).
      expect(mockApiClient.get).not.toHaveBeenCalled();

      const [config, downstream] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as any).getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_NAME(ENTITY_TEST_CONSTANTS.ENTITY_NAME),
      );
      expect(downstream).toMatchObject({
        joins: [
          {
            type: "LEFT",
            entity: "Customer",
            on: {
              left: `${ENTITY_TEST_CONSTANTS.ENTITY_NAME}.customerId`,
              right: "Customer.Id",
            },
          },
        ],
      });
    });

    it("should throw ValidationError when more than 3 joins are supplied", async () => {
      const joins = Array.from({ length: 4 }, () => ({
        joinFieldName: "customerId",
        relatedEntityName: "Customer",
        relatedFieldName: "Id",
        joinType: JoinType.LeftJoin,
      }));

      await expect(
        entityService.queryRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }, { joins }),
      ).rejects.toThrow(/A maximum of 3 joins is supported per query \(received 4\)/);

      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(error);

      await expect(
        entityService.queryRecords({ name: ENTITY_TEST_CONSTANTS.ENTITY_NAME }),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id query endpoint when given an id ref", async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await entityService.queryRecords({ id: ENTITY_TEST_CONSTANTS.ENTITY_ID });

      const [config] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect((config as any).getEndpoint()).toBe(
        DATA_FABRIC_ENDPOINTS.ENTITY.QUERY_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.queryRecords({} as EntityRef),
      ).rejects.toBeInstanceOf(ValidationError);

      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });
  });

  describe("importRecords (by name ref)", () => {
    it.each([
      { type: "Blob", file: new Blob(["a,b\n1,2"], { type: "text/csv" }) },
      { type: "Uint8Array", file: new Uint8Array([97, 44, 98]) },
    ])("should import records successfully with $type", async ({ file }) => {
      const response = { totalRecords: 1, insertedRecords: 1, errorFileLink: null };
      mockApiClient.post.mockResolvedValue(response);

      const result = await entityService.importRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        file,
      );

      expect(result).toEqual(response);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        expect.any(FormData),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.post.mockResolvedValue({ totalRecords: 0, insertedRecords: 0 });

      await entityService.importRecords(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        new Blob(["a,b\n1,2"], { type: "text/csv" }),
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
        ),
        expect.any(FormData),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.importRecords(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          new Blob(["a,b\n1,2"], { type: "text/csv" }),
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      mockApiClient.post.mockResolvedValue({ totalRecords: 1, insertedRecords: 1 });

      await entityService.importRecords(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        new Blob(["a,b\n1,2"], { type: "text/csv" }),
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.BULK_UPLOAD_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        expect.any(FormData),
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.importRecords({} as EntityRef, new Blob(["a,b\n1,2"], { type: "text/csv" })),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("downloadAttachment (by name ref)", () => {
    it("should download attachment successfully", async () => {
      const mockBlob = new Blob(["test content"], { type: "application/pdf" });
      mockApiClient.get.mockResolvedValue(mockBlob);

      const result = await entityService.downloadAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(result).toBeInstanceOf(Blob);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { responseType: "blob", headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.get.mockResolvedValue(new Blob(["x"]));

      await entityService.downloadAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { responseType: "blob", headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.downloadAttachment(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      mockApiClient.get.mockResolvedValue(new Blob(["x"]));

      await entityService.downloadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DOWNLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { responseType: "blob", headers: {} },
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.downloadAttachment(
          {} as EntityRef,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("uploadAttachment (by name ref)", () => {
    it.each([
      { type: "Blob", file: new Blob(["test file content"], { type: "application/pdf" }) },
      { type: "Uint8Array", file: new Uint8Array([72, 101, 108, 108, 111]) },
    ])("should upload attachment successfully with $type", async ({ file }) => {
      const response = { id: ENTITY_TEST_CONSTANTS.RECORD_ID, status: "uploaded" };
      mockApiClient.post.mockResolvedValue(response);

      const result = await entityService.uploadAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        file,
      );

      expect(result).toEqual(response);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        expect.any(FormData),
        { params: {}, headers: {} },
      );
    });

    it("should include expansionLevel query parameter when provided", async () => {
      mockApiClient.post.mockResolvedValue({ id: ENTITY_TEST_CONSTANTS.RECORD_ID });

      await entityService.uploadAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        new Blob(["test"]),
        { expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL },
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        expect.any(FormData),
        {
          params: expect.objectContaining({
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          }),
          headers: {},
        },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(
        entityService.uploadAttachment(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          new Blob(["test"]),
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      mockApiClient.post.mockResolvedValue({ id: ENTITY_TEST_CONSTANTS.RECORD_ID });

      await entityService.uploadAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        new Blob(["test"]),
      );

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPLOAD_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        expect.any(FormData),
        expect.any(Object),
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.uploadAttachment(
          {} as EntityRef,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          new Blob(["test"]),
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("deleteAttachment (by name ref)", () => {
    it("should delete attachment successfully", async () => {
      const response = { status: "deleted" };
      mockApiClient.delete.mockResolvedValue(response);

      const result = await entityService.deleteAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(result).toEqual(response);
      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.delete.mockResolvedValue({ status: "deleted" });

      await entityService.deleteAttachment(
        { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.ATTACHMENT_BY_NAME(
          ENTITY_TEST_CONSTANTS.ENTITY_NAME,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.delete.mockRejectedValue(error);

      await expect(
        entityService.deleteAttachment(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should route to the by-id endpoint when given an id ref", async () => {
      mockApiClient.delete.mockResolvedValue({ status: "deleted" });

      await entityService.deleteAttachment(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE_ATTACHMENT(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
        { headers: {} },
      );
    });

    it("should reject with a ValidationError when the ref supplies neither id nor name", async () => {
      await expect(
        entityService.deleteAttachment(
          {} as EntityRef,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("create", () => {
    it("should post entity schema and return created entity ID", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      const result = await entityService.create(
        "my_entity",
        [{ name: "title", type: EntityFieldDataType.STRING }],
        { displayName: "My Entity", description: "A test entity", isRbacEnabled: true },
      );

      expect(result).toBe(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          description: "A test entity",
          displayName: "My Entity",
          entityDefinition: expect.objectContaining({
            name: "my_entity",
            folderId: "00000000-0000-0000-0000-000000000000",
            isRbacEnabled: true,
            isInsightsEnabled: false,
          }),
        }),
        { headers: {} },
      );
    });

    it("should use name as displayName when displayName is not provided", async () => {
      mockApiClient.post.mockResolvedValue("new-id");

      await entityService.create("my_new_entity", []);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          displayName: "my_new_entity",
          entityDefinition: expect.objectContaining({ name: "my_new_entity" }),
        }),
        { headers: {} },
      );
    });

    it("should pass custom folderKey to the entity definition and the X-UIPATH-FolderKey header", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      await entityService.create("my_entity", [], {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({
            folderId: ENTITY_TEST_CONSTANTS.FIELD_ID,
          }),
        }),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should map isAnalyticsEnabled to the wire isInsightsEnabled when provided", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      await entityService.create("my_entity", [], {
        isAnalyticsEnabled: true,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({
            isInsightsEnabled: true,
          }),
        }),
        { headers: {} },
      );
    });

    it("should send entityClassId and built externalFields for a federated entity", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      await entityService.create("sf_accounts", [], {
        entityClass: EntityClass.Federated,
        externalFields: [
          {
            externalConnectionDetail: {
              connectionId: ENTITY_TEST_CONSTANTS.EXTERNAL_CONNECTION_ID,
              connectorKey: "uipath-salesforce",
              connectorName: "Salesforce",
              elementInstanceId: 123,
            },
            externalObjectDetail: { externalObjectName: "Account", primaryKey: "Id", isPrimarySource: true },
            fields: [
              {
                field: { name: "accountName", type: EntityFieldDataType.STRING },
                externalFieldMappingDetail: { externalFieldName: "Name", directionType: DataDirectionType.ReadOnly },
              },
            ],
          },
        ],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({
            entityClassId: EntityClassId.Federated,
            externalFields: [
              expect.objectContaining({
                externalObjectDetail: expect.objectContaining({ externalObjectName: "Account", isPrimarySource: true }),
                externalConnectionDetail: expect.objectContaining({ connectionId: ENTITY_TEST_CONSTANTS.EXTERNAL_CONNECTION_ID }),
                // internal column runs through the native field-build pipeline (fieldName -> wire `name`)
                fields: [
                  expect.objectContaining({
                    fieldDefinition: expect.objectContaining({ name: "accountName" }),
                    externalFieldMappingDetail: expect.objectContaining({
                      externalFieldName: "Name",
                      directionType: DataDirectionType.ReadOnly,
                    }),
                  }),
                ],
              }),
            ],
          }),
        }),
        { headers: {} },
      );
    });

    it("should throw when a federated entity has no external sources", async () => {
      await expect(
        entityService.create("bad_federated", [], { entityClass: EntityClass.Federated }),
      ).rejects.toThrow(/require at least one external source/);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("should send entityClassId Native when entityClass is Native", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      await entityService.create("my_entity", [], { entityClass: EntityClass.Native });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({ entityClassId: EntityClassId.Native }),
        }),
        { headers: {} },
      );
    });

    it("should omit entityClassId for a default (native) create", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      await entityService.create("my_entity", []);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.not.objectContaining({ entityClassId: expect.anything() }),
        }),
        { headers: {} },
      );
    });

    it("should reject a non-creatable entityClass", async () => {
      await expect(
        entityService.create("bad_class", [], { entityClass: EntityClass.Case }),
      ).rejects.toThrow(/not creatable/);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("should pass sourceJoinConditionDetails through for a multi-source federated entity", async () => {
      mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      const sourceJoinConditionDetails = [
        {
          sourceObjectName: "Account",
          sourceJoinField: "Id",
          joinType: JoinType.LeftJoin,
          relatedSourceObjectName: "Contact",
          relatedSourceJoinField: "AccountId",
        },
      ];

      await entityService.create("acc_contacts", [], {
        entityClass: EntityClass.Federated,
        externalFields: [
          {
            externalObjectDetail: { externalObjectName: "Account", isPrimarySource: true },
            fields: [
              {
                field: { name: "accountName", type: EntityFieldDataType.STRING },
                externalFieldMappingDetail: { externalFieldName: "Name", directionType: DataDirectionType.ReadOnly },
              },
            ],
          },
        ],
        sourceJoinConditionDetails,
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({ sourceJoinConditionDetails }),
        }),
        { headers: {} },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.post.mockRejectedValue(error);

      await expect(entityService.create("test_entity", [])).rejects.toThrow(
        TEST_CONSTANTS.ERROR_MESSAGE,
      );
    });

    describe("advanced field options", () => {
      beforeEach(() => {
        mockApiClient.post.mockResolvedValue(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      });

      const getCreatedFields = (): FieldSchemaPayload[] =>
        mockApiClient.post.mock.calls[0][1].entityDefinition.fields;

      it("should default STRING lengthLimit to 200", async () => {
        await entityService.create("my_entity", [
          { name: "str_field", type: EntityFieldDataType.STRING },
        ]);
        const f = getCreatedFields().find((x) => x.name === "str_field");
        expect(f?.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 200 });
      });

      it("should use user-provided lengthLimit for STRING fields", async () => {
        await entityService.create("my_entity", [
          { name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 500 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "str_field");
        expect(f?.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 500 });
      });

      it("should default MULTILINE_TEXT lengthLimit to 200", async () => {
        await entityService.create("my_entity", [
          { name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT },
        ]);
        const f = getCreatedFields().find((x) => x.name === "ml_field");
        expect(f?.sqlType).toEqual({ name: "MULTILINE", lengthLimit: 200 });
      });

      it("should default MULTILINE_MAX lengthLimit to 128 KB", async () => {
        await entityService.create("my_entity", [
          { name: "mlmax_field", type: EntityFieldDataType.MULTILINE_MAX },
        ]);
        const f = getCreatedFields().find((x) => x.name === "mlmax_field");
        expect(f?.sqlType).toEqual({ name: "MULTILINE_MAX", lengthLimit: 128 * 1024 });
      });

      it("should use user-provided lengthLimit for MULTILINE_MAX fields", async () => {
        await entityService.create("my_entity", [
          { name: "mlmax_field", type: EntityFieldDataType.MULTILINE_MAX, lengthLimit: 5000 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "mlmax_field");
        expect(f?.sqlType).toEqual({ name: "MULTILINE_MAX", lengthLimit: 5000 });
      });

      it("should default DECIMAL constraints to default values", async () => {
        await entityService.create("my_entity", [
          { name: "dec_field", type: EntityFieldDataType.DECIMAL },
        ]);
        const f = getCreatedFields().find((x) => x.name === "dec_field");
        expect(f?.sqlType).toEqual({
          name: "DECIMAL",
          lengthLimit: 1000,
          decimalPrecision: 2,
          maxValue: 1000000000000,
          minValue: -1000000000000,
        });
      });

      it("should allow user to override DECIMAL decimalPrecision, maxValue and minValue", async () => {
        await entityService.create("my_entity", [
          {
            name: "dec_field",
            type: EntityFieldDataType.DECIMAL,
            decimalPrecision: 4,
            maxValue: 9999,
            minValue: -9999,
          },
        ]);
        const f = getCreatedFields().find((x) => x.name === "dec_field");
        expect(f?.sqlType.decimalPrecision).toBe(4);
        expect(f?.sqlType.maxValue).toBe(9999);
        expect(f?.sqlType.minValue).toBe(-9999);
      });

      it("should default INTEGER min/max to default values", async () => {
        await entityService.create("my_entity", [
          { name: "int_field", type: EntityFieldDataType.INTEGER },
        ]);
        const f = getCreatedFields().find((x) => x.name === "int_field");
        expect(f?.sqlType).toEqual({ name: "INT", maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should allow user to override INTEGER min/max", async () => {
        await entityService.create("my_entity", [
          { name: "int_field", type: EntityFieldDataType.INTEGER, maxValue: 500, minValue: -500 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "int_field");
        expect(f?.sqlType).toEqual({ name: "INT", maxValue: 500, minValue: -500 });
      });

      it("should default BIG_INTEGER min/max to default values", async () => {
        await entityService.create("my_entity", [
          { name: "bigint_field", type: EntityFieldDataType.BIG_INTEGER },
        ]);
        const f = getCreatedFields().find((x) => x.name === "bigint_field");
        expect(f?.sqlType).toEqual({ name: "BIGINT", maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should throw ValidationError when STRING lengthLimit exceeds 4000", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 4001 },
          ]),
        ).rejects.toThrow(/lengthLimit 4001 out of range \[1, 4000\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when STRING lengthLimit is less than 1", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 0 },
          ]),
        ).rejects.toThrow(/lengthLimit 0 out of range \[1, 4000\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when MULTILINE_TEXT lengthLimit exceeds 10000", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT, lengthLimit: 10001 },
          ]),
        ).rejects.toThrow(/lengthLimit 10001 out of range \[1, 10000\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when MULTILINE_MAX lengthLimit exceeds 128 KB", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "mlmax_field", type: EntityFieldDataType.MULTILINE_MAX, lengthLimit: 131073 },
          ]),
        ).rejects.toThrow(/lengthLimit 131073 out of range \[1, 131072\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when DECIMAL decimalPrecision exceeds 10", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "dec_field", type: EntityFieldDataType.DECIMAL, decimalPrecision: 11 },
          ]),
        ).rejects.toThrow(/decimalPrecision 11 out of range \[0, 10\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when DECIMAL decimalPrecision is negative", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "dec_field", type: EntityFieldDataType.DECIMAL, decimalPrecision: -1 },
          ]),
        ).rejects.toThrow(/decimalPrecision -1 out of range \[0, 10\]/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when INTEGER maxValue exceeds Number.MAX_SAFE_INTEGER", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "int_field", type: EntityFieldDataType.INTEGER, maxValue: Number.MAX_SAFE_INTEGER + 1 },
          ]),
        ).rejects.toThrow(/maxValue .* out of range/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when user passes lengthLimit for BOOLEAN", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "bool_field", type: EntityFieldDataType.BOOLEAN, lengthLimit: 50 },
          ]),
        ).rejects.toThrow(/does not accept lengthLimit/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when user passes lengthLimit for INTEGER", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "int_field", type: EntityFieldDataType.INTEGER, lengthLimit: 50 },
          ]),
        ).rejects.toThrow(/does not accept lengthLimit/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when user passes maxValue for STRING", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "str_field", type: EntityFieldDataType.STRING, maxValue: 100 },
          ]),
        ).rejects.toThrow(/does not accept maxValue/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when user passes decimalPrecision for INTEGER", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "int_field", type: EntityFieldDataType.INTEGER, decimalPrecision: 2 },
          ]),
        ).rejects.toThrow(/does not accept decimalPrecision/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when user passes lengthLimit for DECIMAL (not user-configurable)", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "dec_field", type: EntityFieldDataType.DECIMAL, lengthLimit: 500 },
          ]),
        ).rejects.toThrow(/does not accept lengthLimit/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should accept STRING lengthLimit at the boundary value 4000", async () => {
        await entityService.create("my_entity", [
          { name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 4000 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "str_field");
        expect(f?.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 4000 });
      });

      it("should accept MULTILINE_TEXT lengthLimit at the boundary value 10000", async () => {
        await entityService.create("my_entity", [
          { name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT, lengthLimit: 10000 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "ml_field");
        expect(f?.sqlType).toEqual({ name: "MULTILINE", lengthLimit: 10000 });
      });

      it("should accept FLOAT with user-supplied decimalPrecision in range", async () => {
        await entityService.create("my_entity", [
          { name: "float_field", type: EntityFieldDataType.FLOAT, decimalPrecision: 5 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "float_field");
        expect(f?.sqlType.decimalPrecision).toBe(5);
      });

      it("should throw ValidationError when INTEGER minValue is greater than maxValue", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "int_field", type: EntityFieldDataType.INTEGER, minValue: 100, maxValue: 50 },
          ]),
        ).rejects.toThrow(/minValue 100 >= maxValue 50.*minValue must be strictly less than maxValue/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when DECIMAL minValue equals maxValue", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "dec_field", type: EntityFieldDataType.DECIMAL, minValue: 10, maxValue: 10 },
          ]),
        ).rejects.toThrow(/minValue 10 >= maxValue 10/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw ValidationError when FLOAT minValue is greater than maxValue", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "float_field", type: EntityFieldDataType.FLOAT, minValue: 5, maxValue: -5 },
          ]),
        ).rejects.toThrow(/minValue 5 >= maxValue -5/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should accept INTEGER when minValue is strictly less than maxValue", async () => {
        await entityService.create("my_entity", [
          { name: "int_field", type: EntityFieldDataType.INTEGER, minValue: -100, maxValue: 100 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "int_field");
        expect(f?.sqlType.minValue).toBe(-100);
        expect(f?.sqlType.maxValue).toBe(100);
      });

      it("should not enforce minValue < maxValue when only one is user-supplied (other comes from defaults)", async () => {
        // Only minValue is provided; maxValue is filled from defaults — no cross-field check triggers.
        await entityService.create("my_entity", [
          { name: "int_field", type: EntityFieldDataType.INTEGER, minValue: -50 },
        ]);
        const f = getCreatedFields().find((x) => x.name === "int_field");
        expect(f?.sqlType.minValue).toBe(-50);
      });

      it("should emit nested referenceEntity / referenceField objects and isForeignKey/referenceType on RELATIONSHIP fields", async () => {
        await entityService.create("my_entity", [{
          name: "rel_field",
          type: EntityFieldDataType.RELATIONSHIP,
          referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
          referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
        }]);
        const f = getCreatedFields().find((x) => x.name === "rel_field");
        expect(f?.referenceEntity).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID });
        expect(f?.referenceField).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID });
        expect(f?.isForeignKey).toBe(true);
        expect(f?.referenceType).toBe("ManyToOne");
      });

      it("should throw ValidationError when RELATIONSHIP field is missing reference IDs", async () => {
        await expect(
          entityService.create("my_entity", [
            { name: "rel_field", type: EntityFieldDataType.RELATIONSHIP },
          ]),
        ).rejects.toThrow(/requires both referenceEntityId and referenceFieldId/);
      });

      it("should embed { id, folderId } in referenceEntity for cross-folder RELATIONSHIP when referenceFolderKey is set", async () => {
        await entityService.create("my_entity", [{
          name: "rel_field",
          type: EntityFieldDataType.RELATIONSHIP,
          referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
          referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
          referenceFolderKey: ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY,
        }]);

        // No GET — payload is built from caller inputs only
        expect(mockApiClient.get).not.toHaveBeenCalled();

        const f = getCreatedFields().find((x) => x.name === "rel_field");
        expect(f?.referenceEntity).toEqual({
          id: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
          folderId: ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY,
        });
        expect(f?.referenceField).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID });
        expect(f?.isForeignKey).toBe(true);
        expect(f?.referenceType).toBe("ManyToOne");
      });

      it("should look up name for cross-folder CHOICE_SET target (API requires name, not folderId)", async () => {
        // Choice-set endpoint resolves the target by name, so the SDK fetches it
        mockApiClient.get.mockResolvedValue({
          id: ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID,
          name: "UserType",
          folderId: DATA_FABRIC_TENANT_FOLDER_ID,
        });

        await entityService.create("my_entity", [{
          name: "userType",
          type: EntityFieldDataType.CHOICE_SET_SINGLE,
          choiceSetId: ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID,
          referenceFolderKey: DATA_FABRIC_TENANT_FOLDER_ID,
        }]);

        // Tenant marker → no folder header on the lookup
        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID),
          { headers: {} },
        );

        const f = getCreatedFields().find((x) => x.name === "userType");
        expect(f?.referenceChoiceSet).toEqual({
          id: ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID,
          name: "UserType",
          folderId: DATA_FABRIC_TENANT_FOLDER_ID,
          entityType: EntityType.ChoiceSet,
          entityTypeId: ENTITY_TYPE_IDS[EntityType.ChoiceSet],
        });
        expect(f?.choiceSetId).toBe(ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID);
      });

      it("should use folder header on choice-set lookup when referenceFolderKey is a folder UUID", async () => {
        mockApiClient.get.mockResolvedValue({
          id: ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID,
          name: "FolderCS",
          folderId: ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY,
        });

        await entityService.create("my_entity", [{
          name: "cat",
          type: EntityFieldDataType.CHOICE_SET_SINGLE,
          choiceSetId: ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID,
          referenceFolderKey: ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY,
        }]);

        expect(mockApiClient.get).toHaveBeenCalledWith(
          DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.CHOICE_SET_TARGET_ID),
          { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY } },
        );

        const f = getCreatedFields().find((x) => x.name === "cat");
        expect(f?.referenceChoiceSet?.name).toBe("FolderCS");
      });

      it("should emit a bare { id } reference when referenceFolderKey is omitted (same-scope default)", async () => {
        await entityService.create("my_entity", [{
          name: "rel_field",
          type: EntityFieldDataType.RELATIONSHIP,
          referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
          referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
        }]);

        expect(mockApiClient.get).not.toHaveBeenCalled();

        const f = getCreatedFields().find((x) => x.name === "rel_field");
        expect(f?.referenceEntity).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID });
      });

      it("should skip reference resolution when referenceFolderKey is set but no referenceEntityId or choiceSetId is given", async () => {
        await entityService.create("my_entity", [{
          name: "plain_field",
          type: EntityFieldDataType.STRING,
          referenceFolderKey: ENTITY_TEST_CONSTANTS.REFERENCE_TARGET_FOLDER_KEY,
        }]);

        expect(mockApiClient.get).not.toHaveBeenCalled();

        const f = getCreatedFields().find((x) => x.name === "plain_field");
        expect(f?.referenceEntity).toBeUndefined();
        expect(f?.referenceChoiceSet).toBeUndefined();
      });

      it("should emit only fieldDisplayType=File on FILE fields, omitting isForeignKey/referenceEntity/referenceField/referenceType (server auto-wires the attachment)", async () => {
        await entityService.create("my_entity", [{
          name: "file_field",
          type: EntityFieldDataType.FILE,
        }]);
        const f = getCreatedFields().find((x) => x.name === "file_field");
        expect(f?.fieldDisplayType).toBe("File");
        expect(f?.isForeignKey).toBeUndefined();
        expect(f?.referenceEntity).toBeUndefined();
        expect(f?.referenceField).toBeUndefined();
        expect(f?.referenceType).toBeUndefined();
      });

      it("should strip caller-provided referenceEntityId/referenceFieldId on FILE (server discards them anyway)", async () => {
        await entityService.create("my_entity", [{
          name: "file_field",
          type: EntityFieldDataType.FILE,
          referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
          referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
        }]);
        const f = getCreatedFields().find((x) => x.name === "file_field");
        expect(f?.referenceEntity).toBeUndefined();
        expect(f?.referenceField).toBeUndefined();
      });
    });
  });

  describe("deleteById", () => {
    it("should call DELETE on the entity soft delete endpoint", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteById(ENTITY_TEST_CONSTANTS.ENTITY_ID);

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header when provided", async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await entityService.deleteById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
      });

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.DELETE(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } },
      );
    });

    it("should handle API errors", async () => {
      const error = createMockError(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.delete.mockRejectedValue(error);

      await expect(
        entityService.deleteById(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("updateById", () => {
    const mockRawEntity = {
      id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
      name: "my_entity",
      displayName: "My Entity",
      description: "Test entity",
      isRbacEnabled: false,
      fields: [
        {
          id: ENTITY_TEST_CONSTANTS.FIELD_ID,
          name: "title",
          displayName: "Title",
          description: "",
          isRequired: false,
          isUnique: false,
          isRbacEnabled: false,
          isSystemField: false,
          isPrimaryKey: false,
          fieldDisplayType: "Basic",
          sqlType: { name: "NVARCHAR", lengthLimit: 200 },
        },
      ],
    };

    it("should GET entity and POST full schema with added field", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [{ name: "count", type: EntityFieldDataType.INTEGER }],
      });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { headers: {} },
      );
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({
            id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
            name: "my_entity",
            fields: expect.arrayContaining([
              expect.objectContaining({ name: "title" }),
              expect.objectContaining({
                name: "count",
                sqlType: { name: "INT", maxValue: 1000000000000, minValue: -1000000000000 },
              }),
            ]),
          }),
        }),
        { headers: {} },
      );
    });

    it("should carry forward the entity's Insights setting from the wire GET response", async () => {
      mockApiClient.get.mockResolvedValue({ ...mockRawEntity, isInsightsEnabled: true });
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [{ name: "count", type: EntityFieldDataType.INTEGER }],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({ isInsightsEnabled: true }),
        }),
        { headers: {} },
      );
    });

    it("should remove specified fields from the schema", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        removeFields: [{ name: "title" }],
      });

      const call = mockApiClient.post.mock.calls[0][1];
      expect(call.entityDefinition.fields).toHaveLength(0);
    });

    describe("federated sources & joins", () => {
      // Mirrors the shape a real v3 GET returns for a federated entity:
      // read-shape joins (`sourceJoinCriterias`, object/field IDs), sources with
      // `externalObjectDetail.id` + connection details, `entityClass` string.
      const federatedRaw = {
        id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
        name: "SalesforceAccount",
        displayName: "Salesforce Account",
        description: "",
        isRbacEnabled: false,
        isInsightsEnabled: false,
        entityClass: EntityClass.Federated,
        fields: [],
        externalFields: [
          {
            externalObjectDetail: { id: "obj-account", externalObjectName: "Account", externalConnectionId: "extconn-account", primaryKey: "Id", isPrimarySource: true, method: '{"GET":{}}' },
            externalConnectionDetail: { connectionId: "conn-sf", elementInstanceId: 357401, folderKey: "folder-sf", connectorKey: "uipath-salesforce-sfdc" },
            fields: [
              { fieldDefinition: { name: "IdField", displayName: "IdField", isPrimaryKey: false, sqlType: { name: "NVARCHAR", lengthLimit: 512 } }, externalFieldMappingDetail: { externalFieldName: "Id", externalFieldType: "string", directionType: DataDirectionType.ReadOnly, sortable: true } },
            ],
          },
          {
            externalObjectDetail: { id: "obj-invoice", externalObjectName: "Invoice", isPrimarySource: false },
            nativeConnectionDetail: { entityId: "conn-native", folderKey: "folder-native" },
            fields: [
              { fieldDefinition: { name: "invoiceId", displayName: "invoiceId", isPrimaryKey: false, sqlType: { name: "NVARCHAR", lengthLimit: 512 } }, externalFieldMappingDetail: { externalFieldName: "invoiceId", externalFieldType: "text", directionType: DataDirectionType.ReadOnly, sortable: false } },
            ],
          },
        ],
        sourceJoinCriterias: [
          { id: "join-1", entityId: ENTITY_TEST_CONSTANTS.ENTITY_ID, sourceObjectId: "obj-account", joinFieldName: "Id", joinType: JoinType.LeftJoin, relatedSourceObjectId: "obj-invoice", relatedSourceFieldName: "invoiceId" },
        ],
      };

      beforeEach(() => {
        mockApiClient.get.mockResolvedValue(federatedRaw);
        mockApiClient.post.mockResolvedValue(undefined);
      });

      const contactSource = {
        externalConnectionDetail: { connectionId: "conn-sf", elementInstanceId: 357401, folderKey: "folder-sf", connectorKey: "uipath-salesforce-sfdc", connectorName: "Salesforce" },
        externalObjectDetail: { externalObjectName: "Contact", primaryKey: "Id", method: "{}" },
        fields: [
          { field: { name: "ContactName", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "Name", externalFieldType: "string", directionType: DataDirectionType.ReadOnly } },
        ],
      };
      const accountToContact = {
        sourceObjectName: "Account",
        sourceJoinField: "Id",
        sourceObjectConnectionId: "conn-sf",
        joinType: JoinType.LeftJoin,
        relatedSourceObjectName: "Contact",
        relatedSourceJoinField: "AccountId",
        relatedSourceObjectConnectionId: "conn-sf",
      };
      const accountToInvoice = {
        sourceObjectName: "Account",
        sourceJoinField: "Id",
        sourceObjectConnectionId: "conn-sf",
        joinType: JoinType.LeftJoin,
        relatedSourceObjectName: "Invoice",
        relatedSourceJoinField: "invoiceId",
        relatedSourceObjectConnectionId: "conn-native",
      };

      it("should preserve external sources and translate joins when updating native fields (bug fix: don't drop joins)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "note", type: EntityFieldDataType.STRING }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.entityClassId).toBe(EntityClassId.Federated);
        expect(def.externalFields).toHaveLength(2);
        expect(def.externalFields[0].externalObjectDetail.externalObjectName).toBe("Account");
        // The GET omits fieldDisplayType; the repost must default it (the upsert requires it).
        expect(def.externalFields[0].fields[0].fieldDefinition.fieldDisplayType).toBe(FieldDisplayType.Basic);
        // sourceJoinCriterias (id-based) → sourceJoinConditionDetails (names + conn ids),
        // joinType string passed through, native source connId = its entityId.
        expect(def.sourceJoinConditionDetails).toEqual([
          {
            sourceObjectName: "Account",
            sourceJoinField: "Id",
            sourceObjectConnectionId: "conn-sf",
            joinType: JoinType.LeftJoin, // passed through from the read shape (string form accepted)
            relatedSourceObjectName: "Invoice",
            relatedSourceJoinField: "invoiceId",
            relatedSourceObjectConnectionId: "conn-native",
          },
        ]);
      });

      it("should add a source together with its join (existing join preserved)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addExternalSources: [contactSource],
          addSourceJoins: [accountToContact],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.externalFields.map(nameOf)).toEqual(["Account", "Invoice", "Contact"]);
        expect(def.externalFields[2].fields[0].fieldDefinition.name).toBe("ContactName");
        expect(def.sourceJoinConditionDetails).toHaveLength(2);
        expect(def.sourceJoinConditionDetails[0].relatedSourceObjectName).toBe("Invoice");
        expect(def.sourceJoinConditionDetails[1].relatedSourceObjectName).toBe("Contact");
      });

      it("should replace a join-key field in one call, re-supplying the joins the removal dropped", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          removeExternalFields: [{ sourceObjectName: "Invoice", sourceConnectionId: "conn-native", fieldNames: ["invoiceId"] }],
          addExternalFields: [{
            sourceObjectName: "Invoice",
            sourceConnectionId: "conn-native",
            fields: [{ field: { name: "invoiceKey", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "invoiceId", externalFieldType: "text", directionType: DataDirectionType.ReadOnly } }],
          }],
          replaceSourceJoins: [accountToInvoice],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        const invoice = def.externalFields.find((s: { externalObjectDetail?: { externalObjectName?: string } }) => nameOf(s) === "Invoice");
        expect(invoice.fields).toHaveLength(1);
        expect(invoice.fields[0].fieldDefinition.name).toBe("invoiceKey");
        expect(def.sourceJoinConditionDetails).toEqual([accountToInvoice]);
      });

      it("should drop a join when its key field is removed (join fields are external names, removal is by column name)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          removeExternalFields: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", fieldNames: ["IdField"] }],
          addExternalFields: [{
            sourceObjectName: "Account",
            sourceConnectionId: "conn-sf",
            fields: [{ field: { name: "AccountName", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "Name", directionType: DataDirectionType.ReadOnly } }],
          }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails).toBeUndefined();
      });

      it("should keep a valid single-source entity when the primary source is removed", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          removeExternalSources: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.externalFields.map(nameOf)).toEqual(["Invoice"]);
        expect(def.sourceJoinConditionDetails).toBeUndefined();
      });

      it("should change the primary source via replaceSourceJoins", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          replaceSourceJoins: [{
            sourceObjectName: "Invoice",
            sourceJoinField: "invoiceId",
            sourceObjectConnectionId: "conn-native",
            joinType: JoinType.LeftJoin,
            relatedSourceObjectName: "Account",
            relatedSourceJoinField: "Id",
            relatedSourceObjectConnectionId: "conn-sf",
          }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails).toHaveLength(1);
        expect(def.sourceJoinConditionDetails[0].sourceObjectName).toBe("Invoice");
        expect(def.sourceJoinConditionDetails[0].relatedSourceObjectName).toBe("Account");
      });

      it("should re-root a three-source entity in one call with a new source and a full join set", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addExternalSources: [contactSource],
          replaceSourceJoins: [
            { ...accountToInvoice, sourceObjectName: "Invoice", sourceObjectConnectionId: "conn-native", sourceJoinField: "invoiceId", relatedSourceObjectName: "Account", relatedSourceObjectConnectionId: "conn-sf", relatedSourceJoinField: "Id" },
            { ...accountToContact, sourceObjectName: "Invoice", sourceObjectConnectionId: "conn-native", sourceJoinField: "invoiceId" },
          ],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails.map((j: { sourceObjectName: string; relatedSourceObjectName: string }) => `${j.sourceObjectName}>${j.relatedSourceObjectName}`)).toEqual(["Invoice>Account", "Invoice>Contact"]);
      });

      it("should reject replaceSourceJoins combined with addSourceJoins or updateSourceJoin", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, { replaceSourceJoins: [accountToInvoice], addSourceJoins: [accountToInvoice] }),
        ).rejects.toThrow(/cannot be combined with addSourceJoins or updateSourceJoin/);
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            replaceSourceJoins: [accountToInvoice],
            updateSourceJoin: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", relatedSourceObjectName: "Invoice", relatedSourceConnectionId: "conn-native", sourceJoinField: "X" }],
          }),
        ).rejects.toThrow(/cannot be combined with addSourceJoins or updateSourceJoin/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should apply updateExternalConnection last, re-pointing joins passed in replaceSourceJoins", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          replaceSourceJoins: [accountToInvoice],
          updateExternalConnection: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", newConnectionId: "conn-sf2" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails[0].sourceObjectConnectionId).toBe("conn-sf2");
      });

      it("should update an existing join in place via updateSourceJoin", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateSourceJoin: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", relatedSourceObjectName: "Invoice", relatedSourceConnectionId: "conn-native", sourceJoinField: "AltKey" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails).toHaveLength(1);
        expect(def.sourceJoinConditionDetails[0].sourceJoinField).toBe("AltKey");
        expect(def.sourceJoinConditionDetails[0].joinType).toBe(JoinType.LeftJoin);
        // Untouched fields on the join are preserved.
        expect(def.sourceJoinConditionDetails[0].relatedSourceJoinField).toBe("invoiceId");
      });

      it("should cascade-remove joins when a source is removed (a join can't outlive its source)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          removeExternalSources: [{ sourceObjectName: "Invoice", sourceConnectionId: "conn-native" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.externalFields.map((s: { externalObjectDetail?: { externalObjectName?: string } }) => s.externalObjectDetail?.externalObjectName)).toEqual(["Account"]);
        // The Account→Invoice join is dropped with the source.
        expect(def.sourceJoinConditionDetails).toBeUndefined();
      });

      it("should add a field to an existing source via addExternalFields", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addExternalFields: [
            {
              sourceObjectName: "Account",
              sourceConnectionId: "conn-sf",
              fields: [
                {
                  field: { name: "Phone", type: EntityFieldDataType.STRING },
                  externalFieldMappingDetail: { externalFieldName: "Phone", directionType: DataDirectionType.ReadOnly },
                },
              ],
            },
          ],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        const account = def.externalFields.find((s: { externalObjectDetail?: { externalObjectName?: string } }) => s.externalObjectDetail?.externalObjectName === "Account");
        const names = account.fields.map((f: { fieldDefinition?: { name?: string } }) => f.fieldDefinition?.name);
        expect(names).toContain("IdField");
        expect(names).toContain("Phone");
      });

      it("should throw when addExternalFields targets a source that doesn't exist", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addExternalFields: [
              {
                sourceObjectName: "Nonexistent",
                sourceConnectionId: "conn-x",
                fields: [
                  {
                    field: { name: "X", type: EntityFieldDataType.STRING },
                    externalFieldMappingDetail: { externalFieldName: "X", directionType: DataDirectionType.ReadOnly },
                  },
                ],
              },
            ],
          }),
        ).rejects.toThrow(/no source 'Nonexistent' with connection 'conn-x'/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw when removeExternalFields targets a source that doesn't exist", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            removeExternalFields: [{ sourceObjectName: "Nonexistent", sourceConnectionId: "conn-x", fieldNames: ["X"] }],
          }),
        ).rejects.toThrow(/no source 'Nonexistent' with connection 'conn-x'/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should throw when updateSourceJoin targets a join that doesn't exist", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            updateSourceJoin: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", relatedSourceObjectName: "Nonexistent", relatedSourceConnectionId: "conn-x", sourceJoinField: "X" }],
          }),
        ).rejects.toThrow(/no join between 'Account'/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should send isPrimarySource false on every source so the backend derives the primary from the joins", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateSourceJoin: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", relatedSourceObjectName: "Invoice", relatedSourceConnectionId: "conn-native", sourceJoinField: "AltKey" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        for (const s of def.externalFields) {
          expect(s.externalObjectDetail.isPrimarySource).toBe(false);
        }
        expect(federatedRaw.externalFields[0].externalObjectDetail.isPrimarySource).toBe(true);
      });

      it("should replace a connector source's connection via updateExternalConnection", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateExternalConnection: [
            {
              sourceObjectName: "Account",
              sourceConnectionId: "conn-sf",
              newConnectionId: "conn-sf2",
              newElementInstanceId: 777,
              newFolderKey: "fk-2",
              newConnectionName: "Salesforce 2",
            },
          ],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        const account = def.externalFields.find((s: { externalObjectDetail?: { externalObjectName?: string } }) => s.externalObjectDetail?.externalObjectName === "Account");
        expect(account.externalConnectionDetail.connectionId).toBe("conn-sf2");
        expect(account.externalConnectionDetail.elementInstanceId).toBe(777);
        expect(account.externalConnectionDetail.folderKey).toBe("fk-2");
        expect(account.externalConnectionDetail.connectionName).toBe("Salesforce 2");
        // The join's Account-side connection id is re-pointed at the new connection.
        expect(def.sourceJoinConditionDetails[0].sourceObjectConnectionId).toBe("conn-sf2");
      });

      it("should throw when updateExternalConnection targets a native source", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            updateExternalConnection: [
              { sourceObjectName: "Invoice", sourceConnectionId: "conn-native", newConnectionId: "x" },
            ],
          }),
        ).rejects.toThrow(/native \(entity-backed\) source/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });


      it("should throw when updateExternalConnection targets a source that doesn't exist", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            updateExternalConnection: [
              { sourceObjectName: "Nonexistent", sourceConnectionId: "conn-x", newConnectionId: "x" },
            ],
          }),
        ).rejects.toThrow(/no source 'Nonexistent' with connection 'conn-x'/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });

      it("should update relatedSourceJoinField in place via updateSourceJoin", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateSourceJoin: [{ sourceObjectName: "Account", sourceConnectionId: "conn-sf", relatedSourceObjectName: "Invoice", relatedSourceConnectionId: "conn-native", relatedSourceJoinField: "AltInvoiceKey" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.sourceJoinConditionDetails[0].relatedSourceJoinField).toBe("AltInvoiceKey");
        // The other side of the join is left untouched.
        expect(def.sourceJoinConditionDetails[0].sourceJoinField).toBe("Id");
      });

      it("should re-point the related side of joins when updateExternalConnection replaces that source's connection", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addExternalSources: [contactSource],
          addSourceJoins: [accountToContact],
          updateExternalConnection: [{ sourceObjectName: "Contact", sourceConnectionId: "conn-sf", newConnectionId: "conn-sf2" }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        const contactJoin = def.sourceJoinConditionDetails.find((j: { relatedSourceObjectName: string }) => j.relatedSourceObjectName === "Contact");
        const invoiceJoin = def.sourceJoinConditionDetails.find((j: { relatedSourceObjectName: string }) => j.relatedSourceObjectName === "Invoice");
        expect(contactJoin.relatedSourceObjectConnectionId).toBe("conn-sf2");
        expect(contactJoin.sourceObjectConnectionId).toBe("conn-sf");
        expect(invoiceJoin.relatedSourceObjectConnectionId).toBe("conn-native");
      });

      it("should keep translating joins when an existing source has no object id", async () => {
        mockApiClient.get.mockResolvedValue({
          ...federatedRaw,
          externalFields: [
            ...federatedRaw.externalFields,
            { externalObjectDetail: { externalObjectName: "Orphan", isPrimarySource: false }, fields: [] },
          ],
        });

        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "note", type: EntityFieldDataType.STRING }],
        });

        const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
        expect(def.externalFields.map(nameOf)).toEqual(["Account", "Invoice", "Orphan"]);
        expect(def.sourceJoinConditionDetails).toEqual([
          expect.objectContaining({ sourceObjectName: "Account", relatedSourceObjectName: "Invoice" }),
        ]);
      });

      describe("duplicate object names (same name, different connections)", () => {
        // A valid federated entity CAN have two sources with the same object name on
        // different connections — the backend keys sources by (connectionId, objectName).
        // So a delta must identify the source by BOTH, not by name alone.
        const dupRaw = {
          id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
          name: "TwoAccounts",
          displayName: "Two Accounts",
          description: "",
          isRbacEnabled: false,
          isInsightsEnabled: false,
          entityClass: EntityClass.Federated,
          fields: [],
          externalFields: [
            {
              externalObjectDetail: { id: "obj-a", externalObjectName: "Account", primaryKey: "Id", isPrimarySource: true },
              externalConnectionDetail: { connectionId: "conn-a", elementInstanceId: 1, connectorKey: "uipath-salesforce-sfdc" },
              fields: [{ fieldDefinition: { name: "AId", displayName: "AId", sqlType: { name: "NVARCHAR", lengthLimit: 512 } }, externalFieldMappingDetail: { externalFieldName: "Id", externalFieldType: "string", directionType: DataDirectionType.ReadOnly } }],
            },
            {
              externalObjectDetail: { id: "obj-b", externalObjectName: "Account", primaryKey: "Id", isPrimarySource: false },
              externalConnectionDetail: { connectionId: "conn-b", elementInstanceId: 2, connectorKey: "uipath-salesforce-sfdc" },
              fields: [{ fieldDefinition: { name: "BId", displayName: "BId", sqlType: { name: "NVARCHAR", lengthLimit: 512 } }, externalFieldMappingDetail: { externalFieldName: "Id", externalFieldType: "string", directionType: DataDirectionType.ReadOnly } }],
            },
          ],
          sourceJoinCriterias: [
            { id: "j1", entityId: ENTITY_TEST_CONSTANTS.ENTITY_ID, sourceObjectId: "obj-a", joinFieldName: "Id", joinType: JoinType.LeftJoin, relatedSourceObjectId: "obj-b", relatedSourceFieldName: "Id" },
          ],
        };

        it("adds fields to the source matching (objectName, connectionId), not just the name", async () => {
          mockApiClient.get.mockResolvedValueOnce(dupRaw);
          await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addExternalFields: [
              {
                sourceObjectName: "Account",
                sourceConnectionId: "conn-b",
                fields: [{ field: { name: "BName", type: EntityFieldDataType.STRING }, externalFieldMappingDetail: { externalFieldName: "Name", directionType: DataDirectionType.ReadOnly } }],
              },
            ],
          });
          const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
          const namesFor = (connId: string) => def.externalFields
            .find((s: { externalConnectionDetail?: { connectionId?: string } }) => s.externalConnectionDetail?.connectionId === connId)
            .fields.map((f: { fieldDefinition?: { name?: string } }) => f.fieldDefinition?.name);
          // Only the conn-b Account got the new field; conn-a is untouched.
          expect(namesFor("conn-b")).toContain("BName");
          expect(namesFor("conn-a")).not.toContain("BName");
        });

        it("removes only the targeted duplicate, keeping the same-named source on the other connection", async () => {
          mockApiClient.get.mockResolvedValueOnce(dupRaw);
          await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            removeExternalSources: [{ sourceObjectName: "Account", sourceConnectionId: "conn-b" }],
          });
          const def = mockApiClient.post.mock.calls[0][1].entityDefinition;
          expect(def.externalFields).toHaveLength(1);
          expect(def.externalFields[0].externalConnectionDetail.connectionId).toBe("conn-a");
        });

        it("throws when the (objectName, connectionId) pair matches no source", async () => {
          mockApiClient.get.mockResolvedValueOnce(dupRaw);
          await expect(
            entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
              removeExternalFields: [{ sourceObjectName: "Account", sourceConnectionId: "conn-zzz", fieldNames: ["AId"] }],
            }),
          ).rejects.toThrow(/no source 'Account' with connection 'conn-zzz'/);
          expect(mockApiClient.post).not.toHaveBeenCalled();
        });
      });
    });

    it("should update field metadata in-place", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        updateFields: [
          {
            id: ENTITY_TEST_CONSTANTS.FIELD_ID,
            displayName: "Product Title",
            isRequired: true,
          },
        ],
      });

      const call = mockApiClient.post.mock.calls[0][1];
      const titleField = call.entityDefinition.fields[0];
      expect(titleField.displayName).toBe("Product Title");
      expect(titleField.isRequired).toBe(true);
    });

    it("should apply isHiddenField on updateFields", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        updateFields: [
          { id: ENTITY_TEST_CONSTANTS.FIELD_ID, isHiddenField: true },
        ],
      });

      const call = mockApiClient.post.mock.calls[0][1];
      const titleField = call.entityDefinition.fields[0];
      expect(titleField.isHiddenField).toBe(true);
    });

    it("should preserve existing entity metadata when updating fields", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [{ name: "status", type: EntityFieldDataType.STRING }],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          displayName: mockRawEntity.displayName,
          description: mockRawEntity.description,
        }),
        { headers: {} },
      );
    });

    it("should apply combined add, remove, and update in one call", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [
          { name: "notes", type: EntityFieldDataType.MULTILINE_TEXT },
        ],
        removeFields: [{ name: "title" }],
        updateFields: [],
      });

      const call = mockApiClient.post.mock.calls[0][1];
      const fields = call.entityDefinition.fields;
      expect(fields.find((f: any) => f.name === "title")).toBeUndefined();
      expect(fields.find((f: any) => f.name === "notes")).toBeDefined();
      expect(fields.find((f: any) => f.name === "notes").sqlType.name).toBe(
        "MULTILINE",
      );
    });

    it.each([
      { type: EntityFieldDataType.STRING, expectedSqlType: "NVARCHAR" },
      {
        type: EntityFieldDataType.MULTILINE_TEXT,
        expectedSqlType: "MULTILINE",
      },
      {
        type: EntityFieldDataType.MULTILINE_MAX,
        expectedSqlType: "MULTILINE_MAX",
      },
      { type: EntityFieldDataType.INTEGER, expectedSqlType: "INT" },
      { type: EntityFieldDataType.BOOLEAN, expectedSqlType: "BIT" },
      {
        type: EntityFieldDataType.DATETIME_WITH_TZ,
        expectedSqlType: "DATETIMEOFFSET",
      },
      { type: EntityFieldDataType.DATE, expectedSqlType: "DATE" },
      { type: EntityFieldDataType.DECIMAL, expectedSqlType: "DECIMAL" },
      { type: EntityFieldDataType.FILE, expectedSqlType: "UNIQUEIDENTIFIER" },
      { type: EntityFieldDataType.CHOICE_SET_SINGLE, expectedSqlType: "INT" },
      {
        type: EntityFieldDataType.CHOICE_SET_MULTIPLE,
        expectedSqlType: "NVARCHAR",
      },
      { type: EntityFieldDataType.AUTO_NUMBER, expectedSqlType: "DECIMAL" },
      {
        type: EntityFieldDataType.RELATIONSHIP,
        expectedSqlType: "UNIQUEIDENTIFIER",
      },
    ])(
      "should map EntityFieldDataType.$type to sqlType '$expectedSqlType' for added fields",
      async ({ type, expectedSqlType }) => {
        mockApiClient.get.mockResolvedValue(mockRawEntity);
        mockApiClient.post.mockResolvedValue(undefined);

        const referenceIds =
          type === EntityFieldDataType.RELATIONSHIP
            ? {
                referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
                referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
              }
            : {};
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "new_field", type, ...referenceIds }],
        });

        const call = mockApiClient.post.mock.calls[0][1];
        const newField = call.entityDefinition.fields.find(
          (f: any) => f.name === "new_field",
        );
        expect(newField).toBeDefined();
        expect(newField.sqlType.name).toBe(expectedSqlType);
      },
    );

    it("should set isEncrypted on an added field when specified", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [
          {
            name: "secret_field",
            type: EntityFieldDataType.STRING,
            isEncrypted: true,
          },
        ],
      });

      const call = mockApiClient.post.mock.calls[0][1];
      const secretField = call.entityDefinition.fields.find(
        (f: any) => f.name === "secret_field",
      );
      expect(secretField?.isEncrypted).toBe(true);
    });

    describe("sqlType constraint defaults", () => {
      beforeEach(() => {
        mockApiClient.get.mockResolvedValue(mockRawEntity);
        mockApiClient.post.mockResolvedValue(undefined);
      });

      it("should default STRING lengthLimit to 200", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "str_field", type: EntityFieldDataType.STRING }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "str_field");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 200 });
      });

      it("should use user-provided lengthLimit for STRING fields", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 500 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "str_field");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 500 });
      });

      it("should default MULTILINE_TEXT lengthLimit to 200", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "ml_field");
        expect(f.sqlType).toEqual({ name: "MULTILINE", lengthLimit: 200 });
      });

      it("should default DECIMAL constraints to default values", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "dec_field", type: EntityFieldDataType.DECIMAL }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "dec_field");
        expect(f.sqlType).toEqual({
          name: "DECIMAL",
          lengthLimit: 1000,
          decimalPrecision: 2,
          maxValue: 1000000000000,
          minValue: -1000000000000,
        });
      });

      it("should allow user to override DECIMAL constraints", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "dec_field", type: EntityFieldDataType.DECIMAL, decimalPrecision: 4, maxValue: 9999, minValue: -9999 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "dec_field");
        expect(f.sqlType.decimalPrecision).toBe(4);
        expect(f.sqlType.maxValue).toBe(9999);
        expect(f.sqlType.minValue).toBe(-9999);
      });

      it("should set BOOLEAN lengthLimit to fixed value 100", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "bool_field", type: EntityFieldDataType.BOOLEAN }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "bool_field");
        expect(f.sqlType).toEqual({ name: "BIT", lengthLimit: 100 });
      });

      it("should set DATE lengthLimit to fixed value 1000", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "date_field", type: EntityFieldDataType.DATE }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "date_field");
        expect(f.sqlType).toEqual({ name: "DATE", lengthLimit: 1000 });
      });

      it("should set DATETIME_WITH_TZ lengthLimit to fixed value 1000", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "dtz_field", type: EntityFieldDataType.DATETIME_WITH_TZ }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "dtz_field");
        expect(f.sqlType).toEqual({ name: "DATETIMEOFFSET", lengthLimit: 1000 });
      });

      it("should default INTEGER min/max to default values", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "int_field");
        expect(f.sqlType).toEqual({ name: "INT", maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should allow user to override INTEGER min/max", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER, maxValue: 500, minValue: -500 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "int_field");
        expect(f.sqlType).toEqual({ name: "INT", maxValue: 500, minValue: -500 });
      });

      it("should default BIG_INTEGER min/max to default values", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "bigint_field", type: EntityFieldDataType.BIG_INTEGER }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "bigint_field");
        expect(f.sqlType).toEqual({ name: "BIGINT", maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should default FLOAT to defaults including decimalPrecision", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "float_field", type: EntityFieldDataType.FLOAT }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "float_field");
        expect(f.sqlType).toEqual({ name: "FLOAT", decimalPrecision: 2, maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should default DOUBLE to defaults including decimalPrecision", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "double_field", type: EntityFieldDataType.DOUBLE }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "double_field");
        expect(f.sqlType).toEqual({ name: "REAL", decimalPrecision: 2, maxValue: 1000000000000, minValue: -1000000000000 });
      });

      it("should set CHOICE_SET_SINGLE sqlType to plain INT (no constraints)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "css_field", type: EntityFieldDataType.CHOICE_SET_SINGLE }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "css_field");
        expect(f.sqlType).toEqual({ name: "INT" });
      });

      it("should set FILE lengthLimit to fixed value 300 (UNIQUEIDENTIFIER)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{
            name: "file_field",
            type: EntityFieldDataType.FILE,
          }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "file_field");
        expect(f.sqlType).toEqual({ name: "UNIQUEIDENTIFIER", lengthLimit: 300 });
      });

      it("should emit only fieldDisplayType=File on FILE fields, omitting isForeignKey/referenceEntity/referenceField/referenceType (server auto-wires the attachment)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{
            name: "file_field",
            type: EntityFieldDataType.FILE,
          }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "file_field");
        expect(f.fieldDisplayType).toBe("File");
        expect(f.isForeignKey).toBeUndefined();
        expect(f.referenceEntity).toBeUndefined();
        expect(f.referenceField).toBeUndefined();
        expect(f.referenceType).toBeUndefined();
      });

      it("should strip caller-provided referenceEntityId/referenceFieldId on FILE (server discards them anyway)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{
            name: "file_field",
            type: EntityFieldDataType.FILE,
            referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
            referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
          }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "file_field");
        expect(f.referenceEntity).toBeUndefined();
        expect(f.referenceField).toBeUndefined();
      });

      it("should set RELATIONSHIP lengthLimit to fixed value 300 (UNIQUEIDENTIFIER)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{
            name: "rel_field",
            type: EntityFieldDataType.RELATIONSHIP,
            referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
            referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
          }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "rel_field");
        expect(f.sqlType).toEqual({ name: "UNIQUEIDENTIFIER", lengthLimit: 300 });
      });

      it("should emit nested referenceEntity / referenceField objects and isForeignKey/referenceType on RELATIONSHIP fields", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{
            name: "rel_field",
            type: EntityFieldDataType.RELATIONSHIP,
            referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
            referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
          }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "rel_field");
        expect(f.referenceEntity).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID });
        expect(f.referenceField).toEqual({ id: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID });
        expect(f.isForeignKey).toBe(true);
        expect(f.referenceType).toBe("ManyToOne");
      });

      it("should throw ValidationError when RELATIONSHIP field is missing reference IDs", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "rel_field", type: EntityFieldDataType.RELATIONSHIP }],
          }),
        ).rejects.toThrow(/requires both referenceEntityId and referenceFieldId/);
      });

      it("should set CHOICE_SET_MULTIPLE lengthLimit to fixed value 4000 (NVARCHAR)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "csm_field", type: EntityFieldDataType.CHOICE_SET_MULTIPLE }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "csm_field");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 4000 });
      });

      it("should set AUTO_NUMBER sqlType to plain DECIMAL (no constraints)", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "an_field", type: EntityFieldDataType.AUTO_NUMBER }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "an_field");
        expect(f.sqlType).toEqual({ name: "DECIMAL" });
      });

    });

    describe("sqlType constraint validation", () => {
      beforeEach(() => {
        mockApiClient.get.mockResolvedValue(mockRawEntity);
        mockApiClient.post.mockResolvedValue(undefined);
      });

      it("should throw ValidationError when user passes lengthLimit for BOOLEAN", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "bool_field", type: EntityFieldDataType.BOOLEAN, lengthLimit: 50 }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when user passes lengthLimit for INTEGER", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER, lengthLimit: 50 }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when user passes maxValue for STRING", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "str_field", type: EntityFieldDataType.STRING, maxValue: 100 }],
          }),
        ).rejects.toThrow(/does not accept maxValue/);
      });

      it("should throw ValidationError when user passes decimalPrecision for INTEGER", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER, decimalPrecision: 2 }],
          }),
        ).rejects.toThrow(/does not accept decimalPrecision/);
      });

      it("should throw ValidationError when updateFields targets a field with missing sqlType", async () => {
        const entityWithMissingSqlType = {
          ...mockRawEntity,
          fields: [
            {
              ...mockRawEntity.fields[0],
              sqlType: undefined,
            },
          ],
        };
        mockApiClient.get.mockResolvedValue(entityWithMissingSqlType);

        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, lengthLimit: 500 }],
          }),
        ).rejects.toThrow(/missing sqlType metadata/);
      });

      it("should throw ValidationError when user passes lengthLimit for FILE", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{
              name: "file_field",
              type: EntityFieldDataType.FILE,
              lengthLimit: 500,
            }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when user passes lengthLimit for RELATIONSHIP", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{
              name: "rel_field",
              type: EntityFieldDataType.RELATIONSHIP,
              referenceEntityId: ENTITY_TEST_CONSTANTS.REFERENCE_ENTITY_ID,
              referenceFieldId: ENTITY_TEST_CONSTANTS.REFERENCE_FIELD_ID,
              lengthLimit: 500,
            }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when user passes maxValue for CHOICE_SET_SINGLE", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "css_field", type: EntityFieldDataType.CHOICE_SET_SINGLE, maxValue: 100 }],
          }),
        ).rejects.toThrow(/does not accept maxValue/);
      });

      it("should throw ValidationError when user passes lengthLimit for DATE", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "date_field", type: EntityFieldDataType.DATE, lengthLimit: 500 }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when STRING lengthLimit exceeds 4000", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 4001 }],
          }),
        ).rejects.toThrow(/lengthLimit 4001 out of range \[1, 4000\]/);
      });

      it("should throw ValidationError when STRING lengthLimit is less than 1", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 0 }],
          }),
        ).rejects.toThrow(/lengthLimit 0 out of range \[1, 4000\]/);
      });

      it("should throw ValidationError when MULTILINE_TEXT lengthLimit exceeds 10000", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT, lengthLimit: 10001 }],
          }),
        ).rejects.toThrow(/lengthLimit 10001 out of range \[1, 10000\]/);
      });

      it("should throw ValidationError when DECIMAL is given lengthLimit by user (not user-configurable)", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "dec_field", type: EntityFieldDataType.DECIMAL, lengthLimit: 500 }],
          }),
        ).rejects.toThrow(/does not accept lengthLimit/);
      });

      it("should throw ValidationError when DECIMAL decimalPrecision exceeds 10", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "dec_field", type: EntityFieldDataType.DECIMAL, decimalPrecision: 11 }],
          }),
        ).rejects.toThrow(/decimalPrecision 11 out of range \[0, 10\]/);
      });

      it("should throw ValidationError when DECIMAL decimalPrecision is negative", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "dec_field", type: EntityFieldDataType.DECIMAL, decimalPrecision: -1 }],
          }),
        ).rejects.toThrow(/decimalPrecision -1 out of range \[0, 10\]/);
      });

      it("should throw ValidationError when INTEGER maxValue exceeds Number.MAX_SAFE_INTEGER", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER, maxValue: Number.MAX_SAFE_INTEGER + 1 }],
          }),
        ).rejects.toThrow(/maxValue .* out of range/);
      });

      it("should throw ValidationError when addFields INTEGER minValue >= maxValue", async () => {
        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            addFields: [{ name: "int_field", type: EntityFieldDataType.INTEGER, minValue: 100, maxValue: 50 }],
          }),
        ).rejects.toThrow(/minValue 100 >= maxValue 50.*minValue must be strictly less than maxValue/);
      });

      it("should throw ValidationError when updateFields targets a numeric field with minValue >= maxValue", async () => {
        const numericRawEntity = {
          ...mockRawEntity,
          fields: [
            {
              ...mockRawEntity.fields[0],
              name: "int_field",
              sqlType: { name: "INT", maxValue: 1000, minValue: -1000 },
            },
          ],
        };
        mockApiClient.get.mockResolvedValue(numericRawEntity);

        await expect(
          entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
            updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, minValue: 200, maxValue: 100 }],
          }),
        ).rejects.toThrow(/minValue 200 >= maxValue 100/);
      });

      it("should accept FLOAT with user-supplied decimalPrecision in range", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "float_field", type: EntityFieldDataType.FLOAT, decimalPrecision: 5 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "float_field");
        expect(f.sqlType.decimalPrecision).toBe(5);
      });

      it("should accept STRING lengthLimit at the boundary value 4000", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "str_field", type: EntityFieldDataType.STRING, lengthLimit: 4000 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "str_field");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 4000 });
      });

      it("should accept MULTILINE_TEXT lengthLimit at the boundary value 10000", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "ml_field", type: EntityFieldDataType.MULTILINE_TEXT, lengthLimit: 10000 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "ml_field");
        expect(f.sqlType).toEqual({ name: "MULTILINE", lengthLimit: 10000 });
      });

      it("should preserve existing sqlType on updateFields when no constraint is provided", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, displayName: "Renamed Title" }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "title");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 200 });
        expect(f.displayName).toBe("Renamed Title");
      });

      it("should overlay only user-provided constraints onto existing sqlType in updateFields", async () => {
        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, lengthLimit: 1000 }],
        });
        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        const f = fields.find((x: FieldSchemaPayload) => x.name === "title");
        expect(f.sqlType).toEqual({ name: "NVARCHAR", lengthLimit: 1000 });
      });

      it("should leave fields that are not targeted by updateFields unchanged", async () => {
        const untouchedField = {
          ...mockRawEntity.fields[0],
          id: ENTITY_TEST_CONSTANTS.SECOND_FIELD_ID,
          name: "notes",
          displayName: "Notes",
        };
        mockApiClient.get.mockResolvedValue({
          ...mockRawEntity,
          fields: [mockRawEntity.fields[0], untouchedField],
        });

        await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, displayName: "Renamed Title" }],
        });

        const fields = mockApiClient.post.mock.calls[0][1].entityDefinition.fields;
        expect(fields.find((x: FieldSchemaPayload) => x.name === "title").displayName).toBe("Renamed Title");
        expect(fields.find((x: FieldSchemaPayload) => x.name === "notes")).toEqual(
          expect.objectContaining({ displayName: "Notes", sqlType: untouchedField.sqlType }),
        );
      });

      it("should throw ValidationError when a constraint update targets a field whose type cannot be resolved", async () => {
        mockApiClient.get.mockResolvedValue({
          ...mockRawEntity,
          fields: [{
            ...mockRawEntity.fields[0],
            fieldDisplayType: "UnknownDisplayType",
            sqlType: { name: "UNKNOWN_SQL_TYPE" },
          }],
        });

        const result = entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateFields: [{ id: ENTITY_TEST_CONSTANTS.FIELD_ID, lengthLimit: 500 }],
        });

        await expect(result).rejects.toBeInstanceOf(ValidationError);
        await expect(result).rejects.toThrow(/Cannot determine field type for 'title'/);
        expect(mockApiClient.post).not.toHaveBeenCalled();
      });
    });

    it("should call UPDATE_METADATA endpoint when only metadata options are provided", async () => {
      mockApiClient.patch.mockResolvedValue(undefined);

      const options: EntityUpdateByIdOptions = {
        displayName: ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME,
        description: ENTITY_TEST_CONSTANTS.ENTITY_DESCRIPTION,
        isRbacEnabled: true,
      };

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, options);

      expect(mockApiClient.patch).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        {
          displayName: ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME,
          description: ENTITY_TEST_CONSTANTS.ENTITY_DESCRIPTION,
          isRbacEnabled: true,
        },
        { headers: {} },
      );
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it("should update only displayName when only displayName is provided", async () => {
      mockApiClient.patch.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        displayName: ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME,
      });

      expect(mockApiClient.patch).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        { displayName: ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME },
        { headers: {} },
      );
    });

    it("should pass folderKey via X-UIPATH-FolderKey header on both schema GET/POST and metadata PATCH", async () => {
      const mockRawEntity: RawEntityGetResponse = {
        name: "my_entity",
        displayName: "My Entity",
        description: "",
        isRbacEnabled: false,
        fields: [],
        id: ENTITY_TEST_CONSTANTS.ENTITY_ID,
        entityType: EntityType.Entity,
        externalFields: [],
        createdBy: "u",
        createdTime: "t",
      } as RawEntityGetResponse;
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);
      mockApiClient.patch.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID,
        addFields: [{ name: "newcol", type: EntityFieldDataType.STRING }],
        displayName: "renamed",
      });

      const folderHeaders = { headers: { "X-UIPATH-FolderKey": ENTITY_TEST_CONSTANTS.FIELD_ID } };
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.GET_BY_ID(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        folderHeaders,
      );
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.any(Object),
        folderHeaders,
      );
      expect(mockApiClient.patch).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(ENTITY_TEST_CONSTANTS.ENTITY_ID),
        { displayName: "renamed" },
        folderHeaders,
      );
    });

    it("should update only isRbacEnabled when only isRbacEnabled is provided", async () => {
      mockApiClient.patch.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        isRbacEnabled: false,
      });

      expect(mockApiClient.patch).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        { isRbacEnabled: false },
        { headers: {} },
      );
    });

    it("should apply both schema and metadata changes when both are provided", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);
      mockApiClient.post.mockResolvedValue(undefined);
      mockApiClient.patch.mockResolvedValue(undefined);

      await entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
        addFields: [{ name: "count", type: EntityFieldDataType.INTEGER }],
        displayName: "New Display Name",
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPSERT,
        expect.objectContaining({
          entityDefinition: expect.objectContaining({
            fields: expect.arrayContaining([
              expect.objectContaining({ name: "count" }),
            ]),
          }),
        }),
        { headers: {} },
      );
      expect(mockApiClient.patch).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ENTITY.UPDATE_METADATA(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
        ),
        { displayName: "New Display Name" },
        { headers: {} },
      );
    });

    it("should handle API errors from schema update", async () => {
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.get.mockRejectedValue(error);

      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          addFields: [{ name: "new_field", type: EntityFieldDataType.STRING }],
        }),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should handle API errors from metadata update", async () => {
      const error = new Error(TEST_CONSTANTS.ERROR_MESSAGE);
      mockApiClient.patch.mockRejectedValue(error);

      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          displayName: "X",
        }),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it("should throw ValidationError when called with no options", async () => {
      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID),
      ).rejects.toThrow(/updateById requires at least one change/);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.post).not.toHaveBeenCalled();
      expect(mockApiClient.patch).not.toHaveBeenCalled();
    });

    it("should throw ValidationError when options is empty", async () => {
      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {}),
      ).rejects.toThrow(/updateById requires at least one change/);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.post).not.toHaveBeenCalled();
      expect(mockApiClient.patch).not.toHaveBeenCalled();
    });

    it("should throw ValidationError when removeFields targets a name that does not exist", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);

      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          removeFields: [{ name: "does_not_exist" }],
        }),
      ).rejects.toThrow(/Cannot remove field\(s\).*does_not_exist/);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("should throw ValidationError when updateFields targets an id that does not exist", async () => {
      mockApiClient.get.mockResolvedValue(mockRawEntity);

      await expect(
        entityService.updateById(ENTITY_TEST_CONSTANTS.ENTITY_ID, {
          updateFields: [{ id: "non-existent-id", displayName: "X" }],
        }),
      ).rejects.toThrow(/Cannot update field\(s\).*non-existent-id/);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });
  });

  describe("clone", () => {
    const TARGET_FOLDER = "b1b1b1b1-0000-0000-0000-000000000001";
    const SOURCE_FOLDER = "c1c1c1c1-0000-0000-0000-000000000001";
    const ENTITY_A = "e1e1e1e1-0000-0000-0000-000000000001";
    const JOB_ID = "a1a1a1a1-0000-0000-0000-000000000001";

    const cloneRequest: EntityCloneRequest = {
      source: { scopeType: EntityCloneScopeType.Tenant },
      target: { scopeType: EntityCloneScopeType.Folder, folderKey: TARGET_FOLDER },
      entityIds: [ENTITY_A],
      options: { mode: EntityCloneMode.SchemaAndData },
    };

    // Wire shape as returned by the API (createdAt); the SDK renames it to createdTime.
    const queuedJob = {
      jobId: JOB_ID,
      state: EntityCloneJobState.Queued,
      createdAt: "2026-09-25T14:30:00Z",
      failureReasonCode: null,
      failurePhase: null,
      failureMessage: null,
    };

    const queuedJobResult = {
      jobId: JOB_ID,
      state: EntityCloneJobState.Queued,
      createdTime: "2026-09-25T14:30:00Z",
      failureReasonCode: null,
      failurePhase: null,
      failureMessage: null,
    };

    it("starts a clone job and returns the job descriptor with createdTime", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);

      const result = await entityService.clone(cloneRequest);

      expect(result).toEqual(queuedJobResult);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.stringContaining("/api/v3/clone/entities"),
        expect.objectContaining({
          entityIds: [ENTITY_A],
          target: { scopeType: EntityCloneScopeType.Folder, folderId: TARGET_FOLDER },
          options: { mode: EntityCloneMode.SchemaAndData },
        }),
        expect.any(Object),
      );
    });

    it("defaults mode to SchemaAndData when options are omitted", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);
      const { options: _options, ...withoutOptions } = cloneRequest;

      await entityService.clone(withoutOptions);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ options: { mode: EntityCloneMode.SchemaAndData } }),
        expect.any(Object),
      );
    });

    it("forwards a caller-supplied DataOnly mode", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);

      await entityService.clone({ ...cloneRequest, options: { mode: EntityCloneMode.DataOnly } });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ options: { mode: EntityCloneMode.DataOnly } }),
        expect.any(Object),
      );
    });

    it("rejects when the target is not folder-scoped", async () => {
      await expect(
        entityService.clone({
          ...cloneRequest,
          target: { scopeType: EntityCloneScopeType.Tenant, folderKey: TARGET_FOLDER } as any,
        }),
      ).rejects.toThrow(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("rejects when the target folderKey is missing", async () => {
      await expect(
        entityService.clone({
          ...cloneRequest,
          target: { scopeType: EntityCloneScopeType.Folder } as any,
        }),
      ).rejects.toThrow(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("rejects when the target folderKey is whitespace-only", async () => {
      await expect(
        entityService.clone({
          ...cloneRequest,
          target: { scopeType: EntityCloneScopeType.Folder, folderKey: "   " },
        }),
      ).rejects.toThrow(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("remaps the target folderKey to the wire folderId, trimmed, when it has surrounding whitespace", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);

      await entityService.clone({
        ...cloneRequest,
        target: { scopeType: EntityCloneScopeType.Folder, folderKey: `  ${TARGET_FOLDER}  ` },
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          target: { scopeType: EntityCloneScopeType.Folder, folderId: TARGET_FOLDER },
        }),
        expect.any(Object),
      );
    });

    it("remaps a folder-scoped source folderKey to the wire folderId, trimmed", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);

      await entityService.clone({
        ...cloneRequest,
        source: { scopeType: EntityCloneScopeType.Folder, folderKey: `  ${SOURCE_FOLDER}  ` },
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          source: { scopeType: EntityCloneScopeType.Folder, folderId: SOURCE_FOLDER },
        }),
        expect.any(Object),
      );
    });

    it("omits folderId from a tenant-scoped source on the wire", async () => {
      mockApiClient.post.mockResolvedValue(queuedJob);

      await entityService.clone(cloneRequest);

      const [, sentPayload] = mockApiClient.post.mock.calls[0];
      expect(sentPayload.source).toEqual({ scopeType: EntityCloneScopeType.Tenant });
      expect(sentPayload.source).not.toHaveProperty("folderId");
    });

    it("rejects when no entity ids are supplied", async () => {
      await expect(
        entityService.clone({ ...cloneRequest, entityIds: [] }),
      ).rejects.toThrow(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it("propagates API errors", async () => {
      mockApiClient.post.mockRejectedValue(
        createMockError(TEST_CONSTANTS.ERROR_MESSAGE),
      );

      await expect(
        entityService.clone(cloneRequest),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });

  describe("getCloneJob", () => {
    const JOB_ID = "a1a1a1a1-0000-0000-0000-000000000001";

    // Wire shape as returned by the API (createdAt); the SDK renames it to createdTime.
    const doneJob = {
      jobId: JOB_ID,
      state: EntityCloneJobState.Done,
      createdAt: "2026-09-25T14:30:00Z",
      failureReasonCode: null,
      failurePhase: null,
      failureMessage: null,
    };

    const doneJobResult = {
      jobId: JOB_ID,
      state: EntityCloneJobState.Done,
      createdTime: "2026-09-25T14:30:00Z",
      failureReasonCode: null,
      failurePhase: null,
      failureMessage: null,
    };

    it("fetches a clone job status by id and returns createdTime", async () => {
      mockApiClient.get.mockResolvedValue(doneJob);

      const result = await entityService.getCloneJob(JOB_ID);

      expect(result).toEqual(doneJobResult);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v3/clone/entities/${JOB_ID}`),
        expect.any(Object),
      );
    });

    it("rejects when the job id is empty", async () => {
      await expect(
        entityService.getCloneJob("  "),
      ).rejects.toThrow(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it("sends the job id trimmed when it has surrounding whitespace", async () => {
      mockApiClient.get.mockResolvedValue(doneJob);

      await entityService.getCloneJob(`  ${JOB_ID}  `);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v3/clone/entities/${JOB_ID}`),
        expect.any(Object),
      );
      const [sentUrl] = mockApiClient.get.mock.calls[0];
      expect(sentUrl).not.toContain(" ");
    });

    it("propagates API errors", async () => {
      mockApiClient.get.mockRejectedValue(
        createMockError(TEST_CONSTANTS.ERROR_MESSAGE),
      );

      await expect(
        entityService.getCloneJob(JOB_ID),
      ).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });
  });
});

// ===== MAP SYNC TESTS =====
describe("Entity field type map synchronization", () => {
  it("every EntityFieldDataType in EntitySchemaFieldTypeMap has a round-trip via EntityFieldTypeMap and FieldDisplayTypeToDataType", () => {
    for (const [dataType, { sqlTypeName, fieldDisplayType }] of Object.entries(
      EntitySchemaFieldTypeMap,
    ) as [
      EntityFieldDataType,
      { sqlTypeName: SqlFieldType; fieldDisplayType: FieldDisplayType },
    ][]) {
      if (fieldDisplayType === FieldDisplayType.Basic) {
        // Basic types must be recoverable via EntityFieldTypeMap
        expect(EntityFieldTypeMap[sqlTypeName]).toBe(dataType);
      } else {
        // Non-basic types must be recoverable via FieldDisplayTypeToDataType
        expect(FieldDisplayTypeToDataType[fieldDisplayType]).toBe(dataType);
      }
    }
  });

  it("every entry in FieldDisplayTypeToDataType has a matching entry in EntitySchemaFieldTypeMap", () => {
    for (const [displayType, dataType] of Object.entries(
      FieldDisplayTypeToDataType,
    ) as [FieldDisplayType, EntityFieldDataType][]) {
      const schemaEntry = EntitySchemaFieldTypeMap[dataType];
      expect(schemaEntry).toBeDefined();
      expect(schemaEntry.fieldDisplayType).toBe(displayType);
    }
  });

  it("every SqlFieldType used in EntitySchemaFieldTypeMap for Basic display type is covered by EntityFieldTypeMap", () => {
    const basicSqlTypes = new Set(
      (
        Object.values(EntitySchemaFieldTypeMap) as {
          sqlTypeName: SqlFieldType;
          fieldDisplayType: FieldDisplayType;
        }[]
      )
        .filter(
          ({ fieldDisplayType }) => fieldDisplayType === FieldDisplayType.Basic,
        )
        .map(({ sqlTypeName }) => sqlTypeName),
    );

    for (const sqlType of basicSqlTypes) {
      expect(EntityFieldTypeMap[sqlType]).toBeDefined();
    }
  });

  it("every SqlFieldType value has an entry in EntityFieldTypeMap", () => {
    for (const sqlType of Object.values(SqlFieldType)) {
      expect(EntityFieldTypeMap[sqlType]).toBeDefined();
    }
  });
});
