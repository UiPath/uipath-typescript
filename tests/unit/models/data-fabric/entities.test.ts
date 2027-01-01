// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createEntityWithMethods } from "../../../../src/models/data-fabric/entities.models";
import type { EntityServiceModel } from "../../../../src/models/data-fabric/entities.models";
import {
  createBasicEntity,
  createMockEntityRecord,
  createMockEntityRecords,
  createMockSingleInsertResponse,
  createMockInsertResponse,
  createMockSingleUpdateResponse,
  createMockUpdateResponse,
  createMockDeleteResponse,
  createMockBlob,
  createMockUpsertTreeResponse,
} from "../../../utils/mocks/entities";
import { ENTITY_TEST_CONSTANTS } from "../../../utils/constants/entities";
import { EntityAggregateFunction } from "../../../../src/models/data-fabric/entities.types";
import type { EntityUpdateByIdOptions } from "../../../../src/models/data-fabric/entities.types";

// ===== TEST SUITE =====
describe("Entity Models", () => {
  let mockService: EntityServiceModel;

  beforeEach(() => {
    // Create a mock service
    mockService = {
      getAll: vi.fn(),
      getById: vi.fn(),
      getByName: vi.fn(),
      getAllRecords: vi.fn(),
      getRecordsByName: vi.fn(),
      getRecordsById: vi.fn(),
      getRecordById: vi.fn(),
      getRecordByName: vi.fn(),
      insertRecord: vi.fn(),
      insertRecordById: vi.fn(),
      insertById: vi.fn(),
      insertRecords: vi.fn(),
      insertRecordsById: vi.fn(),
      batchInsertById: vi.fn(),
      updateRecord: vi.fn(),
      updateRecordById: vi.fn(),
      updateRecords: vi.fn(),
      updateRecordsById: vi.fn(),
      upsert: vi.fn(),
      updateRecordByKey: vi.fn(),
      queryMemberRecords: vi.fn(),
      deleteMemberRecord: vi.fn(),
      deleteRecords: vi.fn(),
      deleteRecordsById: vi.fn(),
      queryRecords: vi.fn(),
      queryRecordsById: vi.fn(),
      importRecords: vi.fn(),
      importRecordsById: vi.fn(),
      deleteRecord: vi.fn(),
      deleteRecordById: vi.fn(),
      downloadAttachment: vi.fn(),
      uploadAttachment: vi.fn(),
      deleteAttachment: vi.fn(),
      create: vi.fn(),
      deleteById: vi.fn(),
      updateById: vi.fn(),
    } as EntityServiceModel;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("bound methods on entity", () => {
    describe("entity.insertRecord()", () => {
      it("should call entity.insertRecord with entity id and single record", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA;
        const mockResponse = createMockSingleInsertResponse(testData);
        mockService.insertRecord = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insertRecord(testData);

        expect(mockService.insertRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.Id).toBeDefined();
      });

      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.insertRecord(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call entity.insertRecord with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA;
        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        };
        const mockResponse = createMockSingleInsertResponse(testData, {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        });
        mockService.insertRecord = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insertRecord(testData, options);

        expect(mockService.insertRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          options,
        );
        expect(result).toEqual(mockResponse);
      });
    });

    describe("entity.insertRecords()", () => {
      it("should call entity.insertRecords with entity id and data array", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2,
        ];
        const mockResponse = createMockInsertResponse(testData);
        mockService.insertRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insertRecords(testData);

        expect(mockService.insertRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.successRecords).toHaveLength(2);
        expect(result.failureRecords).toHaveLength(0);
      });

      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.insertRecords([ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA]),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call entity.insertRecords with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA];
        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
        };
        const mockResponse = createMockInsertResponse(testData, {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        });
        mockService.insertRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insertRecords(testData, options);

        expect(mockService.insertRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          options,
        );
        expect(result).toEqual(mockResponse);
      });

      it("should handle partial failures in insertRecords", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
          { name: ENTITY_TEST_CONSTANTS.TEST_INVALID_RECORD_NAME, age: null }, // Missing required field
        ];
        const mockResponse = createMockInsertResponse(testData, {
          successCount: 1,
        });
        mockService.insertRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insertRecords(testData);

        expect(result.successRecords).toHaveLength(1);
        expect(result.failureRecords).toHaveLength(1);

        // Validate successful record data
        expect(result.successRecords[0]).toHaveProperty("Id");
        expect(result.successRecords[0].name).toBe(testData[0].name);
        expect(result.successRecords[0].age).toBe(testData[0].age);

        // Validate failure record structure
        expect(result.failureRecords[0]).toHaveProperty("error");
        expect(result.failureRecords[0]).toHaveProperty("record");
        expect(result.failureRecords[0].record).toEqual(testData[1]);
        expect(typeof result.failureRecords[0].error).toBe("string");
      });
    });

    describe("entity.updateRecord()", () => {
      it("should call entity.updateRecord with entity id, record id, and data", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = {
          name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
        };
        const mockResponse = createMockSingleUpdateResponse({
          Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
          ...testData,
        });
        mockService.updateRecord = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.updateRecord(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          testData,
        );

        expect(mockService.updateRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          testData,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.Id).toBe(ENTITY_TEST_CONSTANTS.RECORD_ID);
      });

      it("should call entity.updateRecord with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = {
          name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
          age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
        };
        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        };
        const mockResponse = createMockSingleUpdateResponse(
          { Id: ENTITY_TEST_CONSTANTS.RECORD_ID, ...testData },
          {
            expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          },
        );
        mockService.updateRecord = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.updateRecord(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          testData,
          options,
        );

        expect(mockService.updateRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          testData,
          options,
        );
        expect(result).toEqual(mockResponse);
      });

      it("should throw error if record id is undefined", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.updateRecord(undefined as any, {
            name: ENTITY_TEST_CONSTANTS.TEST_UPDATED_NAME,
          }),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_RECORD_ID_UNDEFINED,
        );
      });
    });

    describe("entity.updateRecords()", () => {
      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.updateRecords([{ Id: ENTITY_TEST_CONSTANTS.RECORD_ID }]),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call entity.updateRecords with entity id and data", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [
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
        mockService.updateRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.updateRecords(testData);

        expect(mockService.updateRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.successRecords).toHaveLength(2);
        expect(result.failureRecords).toHaveLength(0);
      });

      it("should call entity.updateRecords with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [
          {
            Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
            name: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_NAME,
            age: ENTITY_TEST_CONSTANTS.TEST_JOHN_UPDATED_AGE,
          },
        ];
        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
          failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
        };
        const mockResponse = createMockUpdateResponse(testData, {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        });
        mockService.updateRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.updateRecords(testData, options);

        expect(mockService.updateRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          testData,
          options,
        );
        expect(result).toEqual(mockResponse);

        // Validate response structure and data
        expect(result.successRecords).toHaveLength(1);
        expect(result.failureRecords).toHaveLength(0);
        expect(result.successRecords[0].Id).toBe(testData[0].Id);
        expect(result.successRecords[0].name).toBe(testData[0].name);
        expect(result.successRecords[0].age).toBe(testData[0].age);

        // Verify expansion level affected the data (reference fields should be objects)
        if (result.successRecords[0].updatedBy) {
          expect(typeof result.successRecords[0].updatedBy).toBe("object");
          expect(result.successRecords[0].updatedBy).toHaveProperty("id");
        }
      });

      it("should handle partial failures in update", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const testData = [
          {
            Id: ENTITY_TEST_CONSTANTS.RECORD_ID,
            name: ENTITY_TEST_CONSTANTS.TEST_VALID_UPDATE_NAME,
          },
          {
            Id: ENTITY_TEST_CONSTANTS.TEST_INVALID_ID,
            name: ENTITY_TEST_CONSTANTS.TEST_INVALID_UPDATE_NAME,
          },
        ];
        const mockResponse = createMockUpdateResponse(testData, {
          successCount: 1,
        });
        mockService.updateRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.updateRecords(testData);

        expect(result.successRecords).toHaveLength(1);
        expect(result.failureRecords).toHaveLength(1);

        // Validate successful record data
        expect(result.successRecords[0].Id).toBe(testData[0].Id);
        expect(result.successRecords[0].name).toBe(testData[0].name);

        // Validate failure record structure
        expect(result.failureRecords[0]).toHaveProperty("error");
        expect(result.failureRecords[0]).toHaveProperty("record");
        expect(result.failureRecords[0].record).toEqual(testData[1]);
        expect(typeof result.failureRecords[0].error).toBe("string");
      });
    });

    describe("methods for records addressed through this entity", () => {
      const options = { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID };
      const ref = { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME };
      const member = ENTITY_TEST_CONSTANTS.TREE_CHILD_ENTITY_NAME;
      const key = ENTITY_TEST_CONSTANTS.RECORD_BUSINESS_KEY;
      const recordId = ENTITY_TEST_CONSTANTS.TREE_CHILD_RECORD_ID;
      const data = ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA;

      it("should delegate with a name ref", async () => {
        const entity = createEntityWithMethods(createBasicEntity(), mockService);

        await entity.updateRecordByKey(key, data, options);
        await entity.queryMemberRecords(member, options);
        await entity.deleteMemberRecord(member, recordId, options);

        expect(mockService.updateRecordByKey).toHaveBeenCalledWith(ref, key, data, options);
        expect(mockService.queryMemberRecords).toHaveBeenCalledWith(ref, member, options);
        expect(mockService.deleteMemberRecord).toHaveBeenCalledWith(ref, member, recordId, options);
      });

      it("should throw when the entity has no name", async () => {
        const entity = createEntityWithMethods(createBasicEntity({ name: "" }), mockService);
        const message = ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_NAME_UNDEFINED;

        await expect(entity.updateRecordByKey(key, data)).rejects.toThrow(message);
        await expect(entity.queryMemberRecords(member)).rejects.toThrow(message);
        await expect(entity.deleteMemberRecord(member, recordId)).rejects.toThrow(message);
      });
    });

    describe("entity.upsert()", () => {
      it("should throw error if entity name is undefined", async () => {
        const entityData = createBasicEntity({ name: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.upsert(
            ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
          ),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_NAME_UNDEFINED,
        );
      });

      it("should call entity.upsert with a name ref and data", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockResponse = createMockUpsertTreeResponse();
        mockService.upsert = vi
          .fn()
          .mockResolvedValue(mockResponse);

        const result = await entity.upsert(
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
        );

        expect(mockService.upsert).toHaveBeenCalledWith(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
          undefined,
        );
        expect(result).toEqual(mockResponse);
      });

      it("should call entity.upsert with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const options = { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID };
        mockService.upsert = vi
          .fn()
          .mockResolvedValue(createMockUpsertTreeResponse());

        await entity.upsert(
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
          options,
        );

        expect(mockService.upsert).toHaveBeenCalledWith(
          { name: ENTITY_TEST_CONSTANTS.ENTITY_NAME },
          ENTITY_TEST_CONSTANTS.TEST_TREE_RECORD_DATA,
          options,
        );
      });
    });

    describe("entity.deleteRecords()", () => {
      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.deleteRecords([ENTITY_TEST_CONSTANTS.RECORD_ID]),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call entity.deleteRecords with entity id and record ids", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const recordIds = [
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID_2,
        ];
        const mockResponse = createMockDeleteResponse(recordIds);
        mockService.deleteRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.deleteRecords(recordIds);

        expect(mockService.deleteRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          recordIds,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.successRecords).toHaveLength(2);
        expect(result.failureRecords).toHaveLength(0);
      });

      it("should call entity.deleteRecords with options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const recordIds = [ENTITY_TEST_CONSTANTS.RECORD_ID];
        const options = {
          failOnFirst: ENTITY_TEST_CONSTANTS.FAIL_ON_FIRST,
        };
        const mockResponse = createMockDeleteResponse(recordIds);
        mockService.deleteRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.deleteRecords(recordIds, options);

        expect(mockService.deleteRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          recordIds,
          options,
        );
        expect(result).toEqual(mockResponse);

        // Validate response structure and data
        expect(result.successRecords).toHaveLength(1);
        expect(result.failureRecords).toHaveLength(0);
        expect(result.successRecords[0]).toHaveProperty("Id");
        expect(result.successRecords[0].Id).toBe(recordIds[0]);
      });

      it("should handle partial failures in delete", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const recordIds = [
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.TEST_INVALID_ID,
        ];
        const mockResponse = createMockDeleteResponse(recordIds, {
          successCount: 1,
        });
        mockService.deleteRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.deleteRecords(recordIds);

        expect(result.successRecords).toHaveLength(1);
        expect(result.failureRecords).toHaveLength(1);

        // Validate successful deletion
        expect(result.successRecords[0]).toHaveProperty("Id");
        expect(result.successRecords[0].Id).toBe(recordIds[0]);

        // Validate failure record structure
        expect(result.failureRecords[0]).toHaveProperty("error");
        expect(result.failureRecords[0]).toHaveProperty("record");
        expect(result.failureRecords[0].record?.Id).toBe(recordIds[1]);
        expect(typeof result.failureRecords[0].error).toBe("string");
      });
    });

    describe('entity.deleteRecord()', () => {
      it('should call service.deleteRecordById with entity id and record id', async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        mockService.deleteRecord = vi.fn().mockResolvedValue(undefined);

        await entity.deleteRecord(ENTITY_TEST_CONSTANTS.RECORD_ID);

        expect(mockService.deleteRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          undefined,
        );
      });

      it('should throw error if entity id is undefined', async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(entity.deleteRecord(ENTITY_TEST_CONSTANTS.RECORD_ID)).rejects.toThrow(ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED);
      });

      it('should throw error if record id is empty', async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(entity.deleteRecord('')).rejects.toThrow(ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_RECORD_ID_UNDEFINED);
      });
    });

    describe("entity.getAllRecords()", () => {
      it("should call entity.getAllRecords without options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockRecords = createMockEntityRecords(5);
        const mockResponse = {
          items: mockRecords,
          totalCount: 5,
        };
        mockService.getAllRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.getAllRecords();

        expect(mockService.getAllRecords).toHaveBeenCalledWith(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          undefined,
        );
        expect(result).toEqual(mockResponse);
        expect(result.items).toHaveLength(5);
      });

      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(entity.getAllRecords()).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call entity.getAllRecords with expansion level", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        };
        const mockRecords = createMockEntityRecords(3, {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        });
        const mockResponse = {
          items: mockRecords,
          totalCount: 3,
        };
        mockService.getAllRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.getAllRecords(options);

        expect(mockService.getAllRecords).toHaveBeenCalledWith(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          options,
        );
        expect(result).toEqual(mockResponse);

        // Validate response structure and data
        expect(result.items).toHaveLength(3);
        expect(result.totalCount).toBe(3);

        // Verify expansion level affected the data (reference fields should be objects)
        result.items.forEach((record) => {
          expect(record).toHaveProperty("Id");
          if (record.RecordOwner) {
            expect(typeof record.RecordOwner).toBe("object");
            expect(record.RecordOwner).toHaveProperty("id");
          }
        });
      });
    });

    describe("entity.queryRecords()", () => {
      it("should call queryRecordsById with entity id and no options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockResponse = { items: createMockEntityRecords(2), totalCount: 2 };
        mockService.queryRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.queryRecords();

        expect(mockService.queryRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          undefined,
        );
        expect(result).toEqual(mockResponse);
      });

      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(entity.queryRecords()).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });

      it("should call queryRecordsById with aggregates and groupBy options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const options = {
          selectedFields: ["status"],
          groupBy: ["status"],
          aggregates: [
            { function: EntityAggregateFunction.Count, field: "Id", alias: "total" },
          ],
        };
        const mockResponse = {
          items: [{ status: "active", total: 12 }, { status: "closed", total: 5 }],
          totalCount: 2,
        };
        mockService.queryRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.queryRecords(options);

        expect(mockService.queryRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          options,
        );
        expect(result).toEqual(mockResponse);
      });
    });

    describe("entity.getRecord()", () => {
      it("should call getRecordById with entity id, recordId, and no options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockRecord = createMockEntityRecord();
        mockService.getRecordById = vi.fn().mockResolvedValue(mockRecord);

        const result = await entity.getRecord(ENTITY_TEST_CONSTANTS.RECORD_ID);

        expect(mockService.getRecordById).toHaveBeenCalledWith(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          undefined,
        );
        expect(result).toEqual(mockRecord);
      });

      it("should call getRecordById with entity id, recordId, and options", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const options = {
          expansionLevel: ENTITY_TEST_CONSTANTS.EXPANSION_LEVEL,
        };
        const mockRecord = createMockEntityRecord({ name: "Expanded Record" });
        mockService.getRecordById = vi.fn().mockResolvedValue(mockRecord);

        const result = await entity.getRecord(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          options,
        );

        expect(mockService.getRecordById).toHaveBeenCalledWith(
          ENTITY_TEST_CONSTANTS.ENTITY_ID,
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          options,
        );
        expect(result).toEqual(mockRecord);
        expect(result.name).toBe("Expanded Record");
      });

      it("should throw error if record id is undefined", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(entity.getRecord(undefined as any)).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_RECORD_ID_UNDEFINED,
        );
      });
    });

    describe("entity.downloadAttachment()", () => {
      it("should call downloadAttachment with entity id, recordId, and fieldName", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockBlob = createMockBlob();
        mockService.downloadAttachment = vi.fn().mockResolvedValue(mockBlob);

        const result = await entity.downloadAttachment(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        );

        expect(mockService.downloadAttachment).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          undefined,
        );
        expect(result).toBe(mockBlob);
      });

      it("should return blob with correct content type", async () => {
        const entityData = createBasicEntity();
        const entity = createEntityWithMethods(entityData, mockService);

        const mockBlob = createMockBlob("image data", "image/png");
        mockService.downloadAttachment = vi.fn().mockResolvedValue(mockBlob);

        const result = await entity.downloadAttachment(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          "ImageField",
        );

        expect(result).toBeInstanceOf(Blob);
        expect(result.type).toBe("image/png");
      });

      it("should throw error if entity id is undefined", async () => {
        const entityData = createBasicEntity({ id: undefined as any });
        const entity = createEntityWithMethods(entityData, mockService);

        await expect(
          entity.downloadAttachment(
            ENTITY_TEST_CONSTANTS.RECORD_ID,
            ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          ),
        ).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
      });
    });
  });

  describe("entity.uploadAttachment()", () => {
    it("should call uploadAttachment with entity id, recordId, fieldName, and file", async () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);

      const file = new Blob(["file content"], { type: "application/pdf" });
      const mockResponse = { id: ENTITY_TEST_CONSTANTS.RECORD_ID };
      mockService.uploadAttachment = vi.fn().mockResolvedValue(mockResponse);

      const result = await entity.uploadAttachment(
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        file,
      );

      expect(mockService.uploadAttachment).toHaveBeenCalledWith(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        file,
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should throw error if entity id is undefined", async () => {
      const entityData = createBasicEntity({ id: undefined as any });
      const entity = createEntityWithMethods(entityData, mockService);

      await expect(
        entity.uploadAttachment(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
          new Blob(),
        ),
      ).rejects.toThrow(
        ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
      );
    });
  });

  describe("entity.deleteAttachment()", () => {
    it("should call deleteAttachment with entity id, recordId, and fieldName", async () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);

      const mockResponse = {};
      mockService.deleteAttachment = vi.fn().mockResolvedValue(mockResponse);

      const result = await entity.deleteAttachment(
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
      );

      expect(mockService.deleteAttachment).toHaveBeenCalledWith(
        { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
        ENTITY_TEST_CONSTANTS.RECORD_ID,
        ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should throw error if entity id is undefined", async () => {
      const entityData = createBasicEntity({ id: undefined as any });
      const entity = createEntityWithMethods(entityData, mockService);

      await expect(
        entity.deleteAttachment(
          ENTITY_TEST_CONSTANTS.RECORD_ID,
          ENTITY_TEST_CONSTANTS.ATTACHMENT_FIELD_NAME,
        ),
      ).rejects.toThrow(
        ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
      );
    });
  });

  describe("Entity data and methods are combined correctly", () => {
    it("should preserve all entity properties", () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);

      expect(entity.id).toBe(ENTITY_TEST_CONSTANTS.ENTITY_ID);
      expect(entity.name).toBe(ENTITY_TEST_CONSTANTS.ENTITY_NAME);
      expect(entity.displayName).toBe(
        ENTITY_TEST_CONSTANTS.ENTITY_DISPLAY_NAME,
      );
      expect(entity.description).toBe(ENTITY_TEST_CONSTANTS.ENTITY_DESCRIPTION);
      expect(entity.fields).toBeDefined();
      expect(entity.fields.length).toBeGreaterThan(0);
    });

    it("should have all methods available", () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);

      // Data methods
      expect(typeof entity.insertRecord).toBe("function");
      expect(typeof entity.insertRecords).toBe("function");
      expect(typeof entity.updateRecord).toBe("function");
      expect(typeof entity.updateRecords).toBe("function");
      expect(typeof entity.upsert).toBe("function");
      expect(typeof entity.deleteRecords).toBe("function");
      expect(typeof entity.deleteRecord).toBe("function");
      expect(typeof entity.getAllRecords).toBe("function");
      expect(typeof entity.getRecord).toBe("function");
      expect(typeof entity.downloadAttachment).toBe("function");

      // Schema methods
      expect(typeof entity.delete).toBe("function");
      expect(typeof entity.update).toBe("function");
    });
  });

  describe("bound schema methods on entity", () => {
    it("entity.delete() should delegate to service.deleteById using entity's own id", async () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);
      mockService.deleteById = vi.fn().mockResolvedValue(undefined);

      await entity.delete();

      expect(mockService.deleteById).toHaveBeenCalledWith(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        undefined,
      );
    });

    it("entity.delete() should forward folderKey to service.deleteById", async () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);
      mockService.deleteById = vi.fn().mockResolvedValue(undefined);

      await entity.delete({ folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID });

      expect(mockService.deleteById).toHaveBeenCalledWith(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        { folderKey: ENTITY_TEST_CONSTANTS.FIELD_ID },
      );
    });

    it("entity.delete() should throw if entity id is undefined", async () => {
      const entityData = createBasicEntity({ id: undefined as any });
      const entity = createEntityWithMethods(entityData, mockService);

      await expect(entity.delete()).rejects.toThrow(
        ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
      );
    });

    it("entity.updateById() should delegate to service.updateById using entity's own id", async () => {
      const entityData = createBasicEntity();
      const entity = createEntityWithMethods(entityData, mockService);
      const options: EntityUpdateByIdOptions = {
        addFields: [{ name: "notes" }],
      };
      mockService.updateById = vi.fn().mockResolvedValue(undefined);

      await entity.update(options);

      expect(mockService.updateById).toHaveBeenCalledWith(
        ENTITY_TEST_CONSTANTS.ENTITY_ID,
        options,
      );
    });

    it("entity.updateById() should throw if entity id is undefined", async () => {
      const entityData = createBasicEntity({ id: undefined as any });
      const entity = createEntityWithMethods(entityData, mockService);

      await expect(
        entity.update({ addFields: [{ name: "notes" }] }),
      ).rejects.toThrow(
        ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
      );
    });
  });

  describe("entity id guards and deprecated aliases", () => {
    it("should throw if entity id is undefined when calling entity.updateRecord()", async () => {
      // @ts-expect-error -- deliberately malformed: entity without an id
      const entity = createEntityWithMethods(createBasicEntity({ id: undefined }), mockService);

      await expect(
        entity.updateRecord(ENTITY_TEST_CONSTANTS.RECORD_ID, ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA),
      ).rejects.toThrow(ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED);
      expect(mockService.updateRecord).not.toHaveBeenCalled();
    });

    it("should throw if entity id is undefined when calling entity.getRecord()", async () => {
      // @ts-expect-error -- deliberately malformed: entity without an id
      const entity = createEntityWithMethods(createBasicEntity({ id: undefined }), mockService);

      await expect(entity.getRecord(ENTITY_TEST_CONSTANTS.RECORD_ID)).rejects.toThrow(
        ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
      );
      expect(mockService.getRecordById).not.toHaveBeenCalled();
    });

    describe("entity.importRecords()", () => {
      it("should call service.importRecords with the entity id ref, file and options", async () => {
        const entity = createEntityWithMethods(createBasicEntity(), mockService);
        const file = createMockBlob();
        const mockResponse = { totalRecords: 2, insertedRecords: 2 };
        mockService.importRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.importRecords(file);

        expect(mockService.importRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          file,
          undefined,
        );
        expect(result).toEqual(mockResponse);
      });

      it("should throw error if entity id is undefined", async () => {
        // @ts-expect-error -- deliberately malformed: entity without an id
        const entity = createEntityWithMethods(createBasicEntity({ id: undefined }), mockService);

        await expect(entity.importRecords(createMockBlob())).rejects.toThrow(
          ENTITY_TEST_CONSTANTS.ERROR_MESSAGE_ENTITY_ID_UNDEFINED,
        );
        expect(mockService.importRecords).not.toHaveBeenCalled();
      });
    });

    describe("entity.insert()", () => {
      it("should delegate to service.insertRecord with the entity id ref", async () => {
        const entity = createEntityWithMethods(createBasicEntity(), mockService);
        const mockResponse = createMockSingleInsertResponse(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA);
        mockService.insertRecord = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.insert(ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA);

        expect(mockService.insertRecord).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA,
          undefined,
        );
        expect(result).toEqual(mockResponse);
      });
    });

    describe("entity.batchInsert()", () => {
      it("should delegate to service.insertRecords with the entity id ref", async () => {
        const entity = createEntityWithMethods(createBasicEntity(), mockService);
        const data = [ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA, ENTITY_TEST_CONSTANTS.TEST_RECORD_DATA_2];
        const mockResponse = createMockInsertResponse(data);
        mockService.insertRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.batchInsert(data);

        expect(mockService.insertRecords).toHaveBeenCalledWith(
          { id: ENTITY_TEST_CONSTANTS.ENTITY_ID },
          data,
          undefined,
        );
        expect(result).toEqual(mockResponse);
      });
    });

    describe("entity.getRecords()", () => {
      it("should delegate to service.getAllRecords with the entity id", async () => {
        const entity = createEntityWithMethods(createBasicEntity(), mockService);
        const mockResponse = { items: createMockEntityRecords(3), totalCount: 3 };
        mockService.getAllRecords = vi.fn().mockResolvedValue(mockResponse);

        const result = await entity.getRecords();

        expect(mockService.getAllRecords).toHaveBeenCalledWith(ENTITY_TEST_CONSTANTS.ENTITY_ID, undefined);
        expect(result).toEqual(mockResponse);
      });
    });
  });
});
