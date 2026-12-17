import { DataFabricRoleRecordScope, DataFabricRoleRight } from './roles.types';
import {
  RawDataFabricRoleRecordScope,
  RawDataFabricRoleRecordScopeKey,
} from './roles.internal-types';

/** Wire code of each role right in `dataPermissions[].permissions`. */
export const DATA_FABRIC_ROLE_RIGHT_CODES: Record<DataFabricRoleRight, number> = {
  [DataFabricRoleRight.Create]: 3,
  [DataFabricRoleRight.Read]: 4,
  [DataFabricRoleRight.Edit]: 5,
  [DataFabricRoleRight.Delete]: 6,
  [DataFabricRoleRight.ReassignOwner]: 7,
};

/** Wire key of each role right in `dataPermissions[].recordLevelRbacPermissions`. */
export const DATA_FABRIC_ROLE_RECORD_SCOPE_KEYS: Record<DataFabricRoleRight, RawDataFabricRoleRecordScopeKey> = {
  [DataFabricRoleRight.Create]: 'CreateData',
  [DataFabricRoleRight.Read]: 'ReadData',
  [DataFabricRoleRight.Edit]: 'UpdateData',
  [DataFabricRoleRight.Delete]: 'DeleteData',
  [DataFabricRoleRight.ReassignOwner]: 'ReassignOwner',
};

/** Wire value of each record scope. */
export const DATA_FABRIC_ROLE_RECORD_SCOPE_VALUES: Record<DataFabricRoleRecordScope, RawDataFabricRoleRecordScope> = {
  [DataFabricRoleRecordScope.All]: 0,
  [DataFabricRoleRecordScope.Own]: 1,
};
