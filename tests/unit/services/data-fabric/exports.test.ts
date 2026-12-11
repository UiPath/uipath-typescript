import { describe, it, expect } from 'vitest';
import {
  DataFabricDirectoryEntityType,
  DataFabricDirectoryEntityTypeName,
  DataFabricDirectoryService,
  DataFabricRoleRecordScope,
  DataFabricRoleRight,
  DataFabricRoleService,
  DataFabricRoleType,
  type DataFabricDirectoryAssignOptions,
  type DataFabricDirectoryAssignmentResult,
  type DataFabricDirectoryEntityTypeInput,
  type DataFabricDirectoryEntry,
  type DataFabricDirectoryGetAllOptions,
  type DataFabricDirectoryListOptions,
  type DataFabricDirectoryListResponse,
  type DataFabricDirectoryServiceModel,
  type DataFabricRole,
  type DataFabricRoleCreateOptions,
  type DataFabricRoleDataPermission,
  type DataFabricRoleFieldPermission,
  type DataFabricRoleGetAllOptions,
  type DataFabricRoleGetResponse,
  type DataFabricRoleOptions,
  type DataFabricRoleUpdateOptions,
  type DataFabricRoleServiceModel,
} from '../../../../src/services/data-fabric';

describe('Data Fabric barrel exports', () => {
  it('should export roles and directory runtime values from the entities subpath barrel', () => {
    expect(DataFabricDirectoryService).toBeTypeOf('function');
    expect(DataFabricRoleService).toBeTypeOf('function');
    expect(DataFabricDirectoryEntityType.Group).toBe(1);
    expect(DataFabricDirectoryEntityTypeName.Group).toBe('Group');
    expect(DataFabricRoleType.System).toBe('System');
    expect(DataFabricRoleRight.ReassignOwner).toBe('reassignOwner');
    expect(DataFabricRoleRecordScope.Own).toBe('own');
  });

  it('should export roles and directory types usable in consumer signatures', () => {
    // Compile-time check: assigning to the exported types verifies they are
    // re-exported through the barrel; a removal breaks typecheck, not runtime.
    const principalType: DataFabricDirectoryEntityTypeInput =
      DataFabricDirectoryEntityTypeName.User;
    const assignOptions: DataFabricDirectoryAssignOptions = { preserveExisting: false };
    const listOptions: DataFabricDirectoryListOptions = { top: 1 };
    const getAllOptions: DataFabricDirectoryGetAllOptions = { pageSize: 1 };
    const roleOptions: DataFabricRoleGetAllOptions = { stats: false };
    const role: DataFabricRole = {
      id: 'role-id',
      name: 'DataWriter',
      type: DataFabricRoleType.UserDefined,
    };
    const entry: DataFabricDirectoryEntry = {
      externalId: 'external-id',
      name: 'Automation Users',
      type: DataFabricDirectoryEntityTypeName.Group,
      roles: [{ id: role.id, name: role.name }],
      isUIEnabled: true,
    };
    const listResponse: DataFabricDirectoryListResponse = {
      totalCount: 1,
      results: [entry],
    };
    const assignmentResult: DataFabricDirectoryAssignmentResult = {
      principalId: entry.externalId,
      roleIds: [role.id],
    };
    const fieldPermission: DataFabricRoleFieldPermission = { fieldId: 'field-id' };
    const dataPermission: DataFabricRoleDataPermission = {
      entityId: 'entity-id',
      rights: [DataFabricRoleRight.Read],
      recordScopes: { [DataFabricRoleRight.Read]: DataFabricRoleRecordScope.Own },
      fieldPermissions: [fieldPermission],
    };
    const roleDetail: DataFabricRoleGetResponse = { ...role, dataPermissions: [dataPermission] };
    const singleRoleOptions: DataFabricRoleOptions = { folderKey: 'folder-key' };
    const createOptions: DataFabricRoleCreateOptions = singleRoleOptions;
    const updateOptions: DataFabricRoleUpdateOptions = { name: 'Reviewer', dataPermissions: [dataPermission] };
    const directoryModel: DataFabricDirectoryServiceModel | undefined = undefined;
    const roleModel: DataFabricRoleServiceModel | undefined = undefined;

    expect(principalType).toBe(DataFabricDirectoryEntityTypeName.User);
    expect(assignOptions.preserveExisting).toBe(false);
    expect(listOptions.top).toBe(1);
    expect(getAllOptions.pageSize).toBe(1);
    expect(roleOptions.stats).toBe(false);
    expect(listResponse.results[0]).toBe(entry);
    expect(assignmentResult.roleIds).toEqual([role.id]);
    expect(roleDetail.dataPermissions[0]).toBe(dataPermission);
    expect(createOptions.folderKey).toBe('folder-key');
    expect(updateOptions.dataPermissions).toHaveLength(1);
    expect(directoryModel).toBeUndefined();
    expect(roleModel).toBeUndefined();
  });
});
