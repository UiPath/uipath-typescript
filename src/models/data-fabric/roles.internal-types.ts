import { DataFabricRoleType } from './roles.types';

/** Record scope on the wire: 0 = all records, 1 = own records. */
export type RawDataFabricRoleRecordScope = 0 | 1;

/** Keys of `recordLevelRbacPermissions` on the wire. */
export type RawDataFabricRoleRecordScopeKey =
  | 'CreateData'
  | 'ReadData'
  | 'UpdateData'
  | 'DeleteData'
  | 'ReassignOwner';

export interface RawDataFabricRoleDataPermission {
  entityId: string;
  /** Right codes: 3 Create, 4 Read, 5 Edit, 6 Delete, 7 Reassign owner. */
  permissions: number[];
  fieldPermissions?: Record<string, unknown>[] | null;
  recordLevelRbacPermissions?: Partial<Record<RawDataFabricRoleRecordScopeKey, RawDataFabricRoleRecordScope>> | null;
}

export interface RawDataFabricRoleGetResponse {
  id: string;
  name: string;
  type: DataFabricRoleType;
  adminPermissions: unknown[];
  dataPermissions: RawDataFabricRoleDataPermission[];
  directoryEntityCount?: number | null;
  folderId?: string;
}

/** Body of POST v2/Role (create) and, with `id`, POST v2/Role/{id} (replace). */
export interface DataFabricRoleWritePayload {
  id?: string;
  name: string;
  type: DataFabricRoleType;
  adminPermissions: unknown[];
  dataPermissions: RawDataFabricRoleDataPermission[];
}

export interface RawDataFabricRoleCreateResponse {
  id: string;
}
