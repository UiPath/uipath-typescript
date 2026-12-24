import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ApiClient } from '@/core/http/api-client';
import { NotFoundError, ServerError, ValidationError } from '@/core/errors';
import { DataFabricRoleService } from '@/services/data-fabric/roles';
import {
  DataFabricRoleDataPermission,
  DataFabricRoleRecordScope,
  DataFabricRoleRight,
  DataFabricRoleType,
} from '@/models/data-fabric/roles.types';
import { DATA_FABRIC_ENDPOINTS } from '@/utils/constants/endpoints';
import {
  createMockApiClient,
  createServiceTestDependencies,
} from '@tests/utils/setup';
import { DATA_FABRIC_ROLE_TEST_CONSTANTS, TEST_CONSTANTS } from '@tests/utils/constants';

vi.mock('@/core/http/api-client');

describe('DataFabricRoleService Unit Tests', () => {
  let rolesService: DataFabricRoleService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies();
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient as unknown as ApiClient; });
    rolesService = new DataFabricRoleService(instance);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getAll', () => {
    it('should list Data Fabric roles with stats enabled by default', async () => {
      mockApiClient.get.mockResolvedValue([
        { id: 'role-1', name: 'Administrator', type: 'System', directoryEntityCount: 2 },
        { id: 'role-2', name: 'Data Writer', type: 'System', directoryEntityCount: 4 },
      ]);

      const result = await rolesService.getAll();

      expect(result).toEqual([
        { id: 'role-1', name: 'Administrator', type: 'System', directoryEntityCount: 2 },
        { id: 'role-2', name: 'Data Writer', type: 'System', directoryEntityCount: 4 },
      ]);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.GET_ALL,
        { params: { stats: true }, headers: {} }
      );
    });

    it('should support disabling role stats', async () => {
      mockApiClient.get.mockResolvedValue([
        { id: 'role-1', name: 'Administrator', type: 'System' },
      ]);

      const result = await rolesService.getAll({ stats: false });

      expect(result).toEqual([{ id: 'role-1', name: 'Administrator', type: 'System' }]);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.GET_ALL,
        { params: { stats: false }, headers: {} }
      );
    });

    it('should pass folderKey via X-UIPATH-FolderKey header when provided', async () => {
      mockApiClient.get.mockResolvedValue([
        { id: 'role-1', name: 'Folder Role', type: 'UserDefined', folderId: 'folder-key' },
      ]);

      const result = await rolesService.getAll({ folderKey: 'folder-key' });

      expect(result).toEqual([
        { id: 'role-1', name: 'Folder Role', type: 'UserDefined', folderId: 'folder-key' },
      ]);
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.GET_ALL,
        {
          params: { stats: true },
          headers: { 'X-UIPATH-FolderKey': 'folder-key' },
        }
      );
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(new Error(TEST_CONSTANTS.ERROR_MESSAGE));

      await expect(rolesService.getAll()).rejects.toThrow(TEST_CONSTANTS.ERROR_MESSAGE);
    });

    it('should reject invalid role response formats', async () => {
      mockApiClient.get.mockResolvedValue({ results: [] });
      const result = rolesService.getAll();

      await expect(result).rejects.toBeInstanceOf(ServerError);
      await expect(result).rejects.toThrow(
        'Invalid Data Fabric roles response format.'
      );
    });
  });

  const C = DATA_FABRIC_ROLE_TEST_CONSTANTS;

  const rawRole = (overrides: Record<string, unknown> = {}) => ({
    id: C.ROLE_ID,
    name: C.ROLE_NAME,
    type: 'UserDefined',
    adminPermissions: [],
    dataPermissions: [
      {
        entityId: C.ENTITY_ID,
        permissions: [3, 4, 5],
        fieldPermissions: [],
        recordLevelRbacPermissions: { CreateData: 0, ReadData: 1, UpdateData: 1 },
      },
      {
        entityId: C.OTHER_ENTITY_ID,
        permissions: [4],
        fieldPermissions: [C.FIELD_PERMISSION],
      },
    ],
    ...overrides,
  });

  describe('getById', () => {
    it('should map right codes and record scopes to names', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({ directoryEntityCount: 3 }));

      const result = await rolesService.getById(C.ROLE_ID);

      expect(result).toEqual({
        id: C.ROLE_ID,
        name: C.ROLE_NAME,
        type: DataFabricRoleType.UserDefined,
        directoryEntityCount: 3,
        dataPermissions: [
          {
            entityId: C.ENTITY_ID,
            rights: [DataFabricRoleRight.Create, DataFabricRoleRight.Read, DataFabricRoleRight.Edit],
            recordScopes: {
              [DataFabricRoleRight.Create]: DataFabricRoleRecordScope.All,
              [DataFabricRoleRight.Read]: DataFabricRoleRecordScope.Own,
              [DataFabricRoleRight.Edit]: DataFabricRoleRecordScope.Own,
            },
            fieldPermissions: [],
          },
          {
            entityId: C.OTHER_ENTITY_ID,
            rights: [DataFabricRoleRight.Read],
            fieldPermissions: [C.FIELD_PERMISSION],
          },
        ],
      });
      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
    });

    it('should not expose raw wire fields', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({ adminPermissions: C.ADMIN_PERMISSIONS }));

      const result = await rolesService.getById(C.ROLE_ID);

      expect(result).not.toHaveProperty('adminPermissions');
      const [permission] = result.dataPermissions;
      expect(permission).not.toHaveProperty('permissions');
      expect(permission).not.toHaveProperty('recordLevelRbacPermissions');
    });

    it('should map delete and reassign-owner codes', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({
        dataPermissions: [{
          entityId: C.ENTITY_ID,
          permissions: [6, 7],
          fieldPermissions: null,
          recordLevelRbacPermissions: { DeleteData: 1, ReassignOwner: 0 },
        }],
      }));

      const result = await rolesService.getById(C.ROLE_ID);

      expect(result.dataPermissions).toEqual([{
        entityId: C.ENTITY_ID,
        rights: [DataFabricRoleRight.Delete, DataFabricRoleRight.ReassignOwner],
        recordScopes: {
          [DataFabricRoleRight.Delete]: DataFabricRoleRecordScope.Own,
          [DataFabricRoleRight.ReassignOwner]: DataFabricRoleRecordScope.All,
        },
        fieldPermissions: [],
      }]);
    });

    it('should pass folderKey via X-UIPATH-FolderKey header and encode the role ID', async () => {
      mockApiClient.get.mockResolvedValue(rawRole());

      await rolesService.getById('a/b', { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v2\/Role\/a%2Fb$/),
        { headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
    });

    it('should reject an empty role ID before calling the API', async () => {
      await expect(rolesService.getById(' ')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should send the trimmed role ID', async () => {
      mockApiClient.get.mockResolvedValue(rawRole());

      await rolesService.getById(`  ${C.ROLE_ID}  `);

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
    });

    it('should reject a response without dataPermissions', async () => {
      mockApiClient.get.mockResolvedValue({ id: C.ROLE_ID, name: C.ROLE_NAME, type: 'UserDefined' });

      await expect(rolesService.getById(C.ROLE_ID)).rejects.toBeInstanceOf(ServerError);
    });

    it('should reject an unknown right code', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({
        dataPermissions: [{ entityId: C.ENTITY_ID, permissions: [99], fieldPermissions: [] }],
      }));

      await expect(rolesService.getById(C.ROLE_ID)).rejects.toBeInstanceOf(ServerError);
    });

    it('should reject an unknown record scope value', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({
        dataPermissions: [{
          entityId: C.ENTITY_ID,
          permissions: [4],
          fieldPermissions: [],
          recordLevelRbacPermissions: { ReadData: 9 },
        }],
      }));

      await expect(rolesService.getById(C.ROLE_ID)).rejects.toBeInstanceOf(ServerError);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_ROLE_NOT_FOUND }));

      await expect(rolesService.getById(C.ROLE_ID)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('getByName', () => {
    const roleList = [
      { id: C.OTHER_ROLE_ID, name: 'DataReader', type: 'System' },
      { id: C.ROLE_ID, name: C.ROLE_NAME, type: 'UserDefined' },
    ];

    it('should resolve the name case-insensitively and read the role by ID', async () => {
      mockApiClient.get
        .mockResolvedValueOnce(roleList)
        .mockResolvedValueOnce(rawRole());

      const result = await rolesService.getByName(` ${C.ROLE_NAME.toUpperCase()} `, { folderKey: C.FOLDER_KEY });

      expect(result.id).toBe(C.ROLE_ID);
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        1,
        DATA_FABRIC_ENDPOINTS.ROLES.GET_ALL,
        { params: { stats: false }, headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
      expect(mockApiClient.get).toHaveBeenNthCalledWith(
        2,
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
    });

    it('should prefer the exact-case match when names differ only in case', async () => {
      mockApiClient.get
        .mockResolvedValueOnce([
          { id: C.OTHER_ROLE_ID, name: C.ROLE_NAME.toUpperCase(), type: 'UserDefined' },
          { id: C.ROLE_ID, name: C.ROLE_NAME, type: 'UserDefined' },
        ])
        .mockResolvedValueOnce(rawRole());

      await rolesService.getByName(C.ROLE_NAME);

      expect(mockApiClient.get).toHaveBeenLastCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
    });

    it('should reject a name that matches several roles with no exact-case match', async () => {
      mockApiClient.get.mockResolvedValueOnce([
        { id: C.OTHER_ROLE_ID, name: C.ROLE_NAME.toUpperCase(), type: 'UserDefined' },
        { id: C.ROLE_ID, name: C.ROLE_NAME.toLowerCase(), type: 'UserDefined' },
      ]);

      await expect(rolesService.getByName(C.ROLE_NAME)).rejects.toBeInstanceOf(ValidationError);
    });

    it('should throw NotFoundError when no role has the name', async () => {
      mockApiClient.get.mockResolvedValueOnce(roleList);

      await expect(rolesService.getByName(C.NEW_ROLE_NAME)).rejects.toBeInstanceOf(NotFoundError);
      expect(mockApiClient.get).toHaveBeenCalledTimes(1);
    });

    it('should reject an empty name before calling the API', async () => {
      await expect(rolesService.getByName('')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(new ServerError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(rolesService.getByName(C.ROLE_NAME)).rejects.toBeInstanceOf(ServerError);
    });
  });

  describe('create', () => {
    it('should post a UserDefined role with right codes and return its ID', async () => {
      mockApiClient.post.mockResolvedValue({ id: C.ROLE_ID });
      const dataPermissions: DataFabricRoleDataPermission[] = [
        {
          entityId: C.ENTITY_ID,
          rights: [DataFabricRoleRight.Read, DataFabricRoleRight.Create, DataFabricRoleRight.Read],
        },
        {
          entityId: C.OTHER_ENTITY_ID,
          rights: [DataFabricRoleRight.Delete, DataFabricRoleRight.ReassignOwner, DataFabricRoleRight.Edit],
          recordScopes: {
            [DataFabricRoleRight.Edit]: DataFabricRoleRecordScope.Own,
            [DataFabricRoleRight.Delete]: DataFabricRoleRecordScope.All,
          },
          fieldPermissions: [C.FIELD_PERMISSION],
        },
      ];

      const result = await rolesService.create(C.ROLE_NAME, dataPermissions);

      expect(result).toBe(C.ROLE_ID);
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.CREATE,
        {
          name: C.ROLE_NAME,
          type: 'UserDefined',
          adminPermissions: [],
          dataPermissions: [
            { entityId: C.ENTITY_ID, permissions: [3, 4], fieldPermissions: [] },
            {
              entityId: C.OTHER_ENTITY_ID,
              permissions: [5, 6, 7],
              fieldPermissions: [C.FIELD_PERMISSION],
              recordLevelRbacPermissions: { UpdateData: 1, DeleteData: 0 },
            },
          ],
        },
        { headers: {} }
      );
    });

    it('should pass folderKey via X-UIPATH-FolderKey header', async () => {
      mockApiClient.post.mockResolvedValue({ id: C.ROLE_ID });

      await rolesService.create(C.ROLE_NAME, [], { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.CREATE,
        expect.objectContaining({ dataPermissions: [] }),
        { headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
    });

    it.each([
      ['an empty name', '', [{ entityId: C.ENTITY_ID, rights: [DataFabricRoleRight.Read] }]],
      ['an empty entity ID', C.ROLE_NAME, [{ entityId: '', rights: [DataFabricRoleRight.Read] }]],
      ['an entity with no rights', C.ROLE_NAME, [{ entityId: C.ENTITY_ID, rights: [] }]],
      ['an unknown right', C.ROLE_NAME, [{ entityId: C.ENTITY_ID, rights: ['write'] }]],
      ['an unknown record scope', C.ROLE_NAME, [{
        entityId: C.ENTITY_ID,
        rights: [DataFabricRoleRight.Read],
        recordScopes: { [DataFabricRoleRight.Read]: 'team' },
      }]],
      ['a duplicate entity', C.ROLE_NAME, [
        { entityId: C.ENTITY_ID, rights: [DataFabricRoleRight.Read] },
        { entityId: C.ENTITY_ID.toUpperCase(), rights: [DataFabricRoleRight.Edit] },
      ]],
    ])('should reject %s before calling the API', async (_label, name, dataPermissions) => {
      await expect(
        rolesService.create(name, dataPermissions as DataFabricRoleDataPermission[])
      ).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should send the trimmed name and entity IDs', async () => {
      mockApiClient.post.mockResolvedValue({ id: C.ROLE_ID });

      await rolesService.create(`  ${C.ROLE_NAME}  `, [
        { entityId: `  ${C.ENTITY_ID}  `, rights: [DataFabricRoleRight.Read] },
      ]);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.CREATE,
        expect.objectContaining({
          name: C.ROLE_NAME,
          dataPermissions: [{ entityId: C.ENTITY_ID, permissions: [4], fieldPermissions: [] }],
        }),
        { headers: {} }
      );
    });

    it('should reject a create response without an ID', async () => {
      mockApiClient.post.mockResolvedValue({});

      await expect(rolesService.create(C.ROLE_NAME, [])).rejects.toBeInstanceOf(ServerError);
    });

    it('should propagate API errors', async () => {
      mockApiClient.post.mockRejectedValue(new ServerError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(rolesService.create(C.ROLE_NAME, [])).rejects.toBeInstanceOf(ServerError);
    });
  });

  describe('updateById', () => {
    it('should keep current fields and replace the name only', async () => {
      const current = rawRole({ adminPermissions: C.ADMIN_PERMISSIONS, directoryEntityCount: 2 });
      mockApiClient.get.mockResolvedValue(current);
      mockApiClient.post.mockResolvedValue(undefined);

      await rolesService.updateById(C.ROLE_ID, { name: C.NEW_ROLE_NAME });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        {
          id: C.ROLE_ID,
          name: C.NEW_ROLE_NAME,
          type: 'UserDefined',
          adminPermissions: C.ADMIN_PERMISSIONS,
          dataPermissions: current.dataPermissions,
        },
        { headers: {} }
      );
    });

    it('should replace dataPermissions and keep the name and admin permissions', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({ adminPermissions: C.ADMIN_PERMISSIONS }));
      mockApiClient.post.mockResolvedValue(undefined);

      await rolesService.updateById(C.ROLE_ID, {
        folderKey: C.FOLDER_KEY,
        dataPermissions: [{ entityId: C.OTHER_ENTITY_ID, rights: [DataFabricRoleRight.Read] }],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        {
          id: C.ROLE_ID,
          name: C.ROLE_NAME,
          type: 'UserDefined',
          adminPermissions: C.ADMIN_PERMISSIONS,
          dataPermissions: [{ entityId: C.OTHER_ENTITY_ID, permissions: [4], fieldPermissions: [] }],
        },
        { headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
    });

    it('should send an empty adminPermissions list when the server omits it', async () => {
      mockApiClient.get.mockResolvedValue(rawRole({ adminPermissions: undefined }));
      mockApiClient.post.mockResolvedValue(undefined);

      await rolesService.updateById(C.ROLE_ID);

      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        expect.objectContaining({ adminPermissions: [] }),
        { headers: {} }
      );
    });

    it('should use the trimmed role ID and name', async () => {
      mockApiClient.get.mockResolvedValue(rawRole());
      mockApiClient.post.mockResolvedValue(undefined);

      await rolesService.updateById(` ${C.ROLE_ID} `, { name: ` ${C.NEW_ROLE_NAME} ` });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
      expect(mockApiClient.post).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        expect.objectContaining({ name: C.NEW_ROLE_NAME }),
        { headers: {} }
      );
    });

    it('should reject invalid input before reading the role', async () => {
      await expect(rolesService.updateById('')).rejects.toBeInstanceOf(ValidationError);
      await expect(rolesService.updateById(C.ROLE_ID, { name: ' ' })).rejects.toBeInstanceOf(ValidationError);
      await expect(rolesService.updateById(C.ROLE_ID, {
        dataPermissions: [{ entityId: C.ENTITY_ID, rights: [] }],
      })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should not write when the role cannot be read', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_ROLE_NOT_FOUND }));

      await expect(rolesService.updateById(C.ROLE_ID, { name: C.NEW_ROLE_NAME })).rejects.toBeInstanceOf(NotFoundError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should propagate write errors', async () => {
      mockApiClient.get.mockResolvedValue(rawRole());
      mockApiClient.post.mockRejectedValue(new ServerError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(rolesService.updateById(C.ROLE_ID, { name: C.NEW_ROLE_NAME })).rejects.toBeInstanceOf(ServerError);
    });
  });

  describe('deleteById', () => {
    it('should delete the role by ID', async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await rolesService.deleteById(C.ROLE_ID);

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
    });

    it('should pass folderKey via X-UIPATH-FolderKey header', async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await rolesService.deleteById(C.ROLE_ID, { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: { 'X-UIPATH-FolderKey': C.FOLDER_KEY } }
      );
    });

    it('should send the trimmed role ID', async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      await rolesService.deleteById(` ${C.ROLE_ID} `);

      expect(mockApiClient.delete).toHaveBeenCalledWith(
        DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(C.ROLE_ID),
        { headers: {} }
      );
    });

    it('should reject an empty role ID before calling the API', async () => {
      await expect(rolesService.deleteById('')).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.delete).not.toHaveBeenCalled();
    });

    it('should propagate API errors', async () => {
      mockApiClient.delete.mockRejectedValue(new NotFoundError({ message: C.ERROR_ROLE_NOT_FOUND }));

      await expect(rolesService.deleteById(C.ROLE_ID)).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
