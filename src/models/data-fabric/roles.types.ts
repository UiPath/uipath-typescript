/**
 * @internal
 */
export enum DataFabricRoleType {
  System = 'System',
  UserDefined = 'UserDefined',
}

/**
 * @internal
 */
export interface DataFabricRole {
  id: string;
  name: string;
  type: DataFabricRoleType;
  directoryEntityCount?: number | null;
  folderId?: string;
}

/**
 * @internal
 */
export interface DataFabricRoleGetAllOptions {
  /**
   * Include role statistics in the response.
   *
   * Defaults to true to match the Data Fabric UI and CLI role-list flow.
   */
  stats?: boolean;

  /**
   * Optional folder key for folder-aware Role V2 requests.
   *
   * Forwarded on the wire as the `X-UIPATH-FolderKey` header.
   */
  folderKey?: string;
}

/**
 * A right that a custom role gives on one entity's records.
 *
 * @internal
 */
export enum DataFabricRoleRight {
  /** Insert records. */
  Create = 'create',
  /** Read records. */
  Read = 'read',
  /** Update records. */
  Edit = 'edit',
  /** Delete records. */
  Delete = 'delete',
  /** Change the owner of a record (entities with record-level access on). */
  ReassignOwner = 'reassignOwner',
}

/**
 * Which records a right applies to.
 *
 * @internal
 */
export enum DataFabricRoleRecordScope {
  /** Every record of the entity. The default when no scope is given. */
  All = 'all',
  /** Only the records the user owns. Applies to entities with record-level access on. */
  Own = 'own',
}

/**
 * Per-field rule of a role, passed through as the Data Fabric API sends it.
 *
 * @internal
 */
export type DataFabricRoleFieldPermission = Record<string, unknown>;

/**
 * The rights a custom role gives on one entity.
 *
 * @internal
 */
export interface DataFabricRoleDataPermission {
  /** ID of the Data Fabric entity. */
  entityId: string;
  /** Rights on the entity's records. */
  rights: DataFabricRoleRight[];
  /**
   * Record scope per right. A right with no scope applies to all records.
   */
  recordScopes?: Partial<Record<DataFabricRoleRight, DataFabricRoleRecordScope>>;
  /**
   * Per-field rules. Omit for none.
   */
  fieldPermissions?: DataFabricRoleFieldPermission[];
}

/**
 * Options shared by the single-role methods.
 *
 * @internal
 */
export interface DataFabricRoleOptions {
  /**
   * Optional folder key for folder-aware Role V2 requests.
   *
   * Forwarded on the wire as the `X-UIPATH-FolderKey` header.
   */
  folderKey?: string;
}

/**
 * Optional fields of `DataFabricRoleService.create()`.
 *
 * @internal
 */
export interface DataFabricRoleCreateOptions extends DataFabricRoleOptions {}

/**
 * Fields to change on a custom role. Omitted fields keep their current values.
 *
 * @internal
 */
export interface DataFabricRoleUpdateOptions extends DataFabricRoleOptions {
  /** New role name. */
  name?: string;
  /**
   * The complete new list of entity rights. It replaces the role's current list:
   * an entity not in the list loses its rights.
   */
  dataPermissions?: DataFabricRoleDataPermission[];
}

/**
 * A Data Fabric role with its entity rights.
 *
 * @internal
 */
export interface DataFabricRoleGetResponse extends DataFabricRole {
  /** Rights per entity. */
  dataPermissions: DataFabricRoleDataPermission[];
}
