import {
  DataFabricRole,
  DataFabricRoleCreateOptions,
  DataFabricRoleDataPermission,
  DataFabricRoleGetAllOptions,
  DataFabricRoleGetResponse,
  DataFabricRoleOptions,
  DataFabricRoleUpdateOptions,
} from './roles.types';

/**
 * @internal
 */
export interface DataFabricRoleServiceModel {
  /**
   * Lists Data Fabric access roles.
   *
   * Returns tenant Data Fabric roles such as Admin, Designer, DataWriter, and
   * DataReader. Role IDs from this method can be passed to
   * `DataFabricDirectoryService.assignRoles()`.
   *
   * @param options - Optional query options
   * @returns Promise resolving to an array of {@link DataFabricRole}
   *
   * @example
   * ```typescript
   * import { DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * const allRoles = await roles.getAll();
   * const dataWriter = allRoles.find(role => role.name === 'DataWriter');
   * ```
   *
   * @example
   * ```typescript
   * const rolesWithoutStats = await roles.getAll({ stats: false });
   * ```
   *
   * @example
   * ```typescript
   * const folderRoles = await roles.getAll({ folderKey: '<folder-key>' });
   * ```
   *
   * @internal
   */
  getAll(options?: DataFabricRoleGetAllOptions): Promise<DataFabricRole[]>;

  /**
   * Gets one Data Fabric role with its rights per entity.
   *
   * Returns the role's name, type, and for each entity the rights it gives,
   * the record scope of each right, and any per-field rules.
   *
   * @param roleId - ID of the role. Get it from `getAll()` or `getByName()`.
   * @param options - Optional request options
   * @returns Promise resolving to the role as a {@link DataFabricRoleGetResponse}
   *
   * @example
   * ```typescript
   * import { DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * const role = await roles.getById('<roleId>');
   * for (const permission of role.dataPermissions) {
   *   console.log(permission.entityId, permission.rights);
   * }
   * ```
   *
   * @internal
   */
  getById(roleId: string, options?: DataFabricRoleOptions): Promise<DataFabricRoleGetResponse>;

  /**
   * Gets one Data Fabric role by its name, with its rights per entity.
   *
   * The name match ignores case. Fails with a not-found error when no role
   * has the name.
   *
   * @param name - Name of the role
   * @param options - Optional request options
   * @returns Promise resolving to the role as a {@link DataFabricRoleGetResponse}
   *
   * @example
   * ```typescript
   * import { DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * const role = await roles.getByName('Invoice Reviewer');
   * console.log(role.id);
   * ```
   *
   * @internal
   */
  getByName(name: string, options?: DataFabricRoleOptions): Promise<DataFabricRoleGetResponse>;

  /**
   * Creates a custom Data Fabric role.
   *
   * The role gives the listed rights on the listed entities and no
   * administrative permissions. A right with no record scope applies to all
   * records. Needs the Data Fabric Admin role. A role change can take up to two
   * minutes to apply.
   *
   * @param name - Name of the new role
   * @param dataPermissions - Rights per entity. Get entity IDs with `entities.getAll()`.
   * @param options - Optional request options
   * @returns Promise resolving to the ID of the new role
   *
   * @example
   * ```typescript
   * import { DataFabricRoleRight, DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * const roleId = await roles.create('Invoice Reviewer', [
   *   { entityId: '<entityId>', rights: [DataFabricRoleRight.Read, DataFabricRoleRight.Edit] },
   * ]);
   * ```
   *
   * @example
   * ```typescript
   * import {
   *   DataFabricRoleRecordScope,
   *   DataFabricRoleRight,
   *   DataFabricRoleService,
   * } from '@uipath/uipath-typescript/entities';
   *
   * // Read and edit only the records the user owns
   * const roleId = await roles.create('Invoice Requester', [
   *   {
   *     entityId: '<entityId>',
   *     rights: [DataFabricRoleRight.Create, DataFabricRoleRight.Read, DataFabricRoleRight.Edit],
   *     recordScopes: {
   *       [DataFabricRoleRight.Read]: DataFabricRoleRecordScope.Own,
   *       [DataFabricRoleRight.Edit]: DataFabricRoleRecordScope.Own,
   *     },
   *   },
   * ]);
   * ```
   *
   * @internal
   */
  create(
    name: string,
    dataPermissions: DataFabricRoleDataPermission[],
    options?: DataFabricRoleCreateOptions
  ): Promise<string>;

  /**
   * Updates a custom Data Fabric role.
   *
   * Reads the role, applies the given fields, and saves the whole role. Omitted
   * fields keep their current values. A given `dataPermissions` list replaces the
   * role's entity rights: an entity not in the list loses its rights.
   * Administrative permissions are kept. Needs the Data Fabric Admin role.
   *
   * @param roleId - ID of the role. Get it from `getAll()` or `getByName()`.
   * @param options - Fields to change
   * @returns Promise resolving when the role is saved
   *
   * @example
   * ```typescript
   * import { DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * await roles.updateById('<roleId>', { name: 'Invoice Approver' });
   * ```
   *
   * @example
   * ```typescript
   * import { DataFabricRoleRight, DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * // Add Delete on one entity: send every entity the role keeps
   * const role = await roles.getById('<roleId>');
   * await roles.updateById(role.id, {
   *   dataPermissions: role.dataPermissions.map(permission =>
   *     permission.entityId === '<entityId>'
   *       ? { ...permission, rights: [...permission.rights, DataFabricRoleRight.Delete] }
   *       : permission
   *   ),
   * });
   * ```
   *
   * @internal
   */
  updateById(roleId: string, options?: DataFabricRoleUpdateOptions): Promise<void>;

  /**
   * Deletes a custom Data Fabric role.
   *
   * Needs the Data Fabric Admin role.
   *
   * @param roleId - ID of the role. Get it from `getAll()` or `getByName()`.
   * @param options - Optional request options
   * @returns Promise resolving when the role is deleted
   *
   * @example
   * ```typescript
   * import { DataFabricRoleService } from '@uipath/uipath-typescript/entities';
   *
   * const roles = new DataFabricRoleService(sdk);
   * await roles.deleteById('<roleId>');
   * ```
   *
   * @internal
   */
  deleteById(roleId: string, options?: DataFabricRoleOptions): Promise<void>;
}
