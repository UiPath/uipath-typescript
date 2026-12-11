import { NotFoundError, ServerError, ValidationError } from '@/core/errors';
import { track } from '@/core/telemetry';
import { DataFabricRoleServiceModel } from '@/models/data-fabric/roles.models';
import {
  DATA_FABRIC_ROLE_RECORD_SCOPE_KEYS,
  DATA_FABRIC_ROLE_RECORD_SCOPE_VALUES,
  DATA_FABRIC_ROLE_RIGHT_CODES,
} from '@/models/data-fabric/roles.constants';
import {
  DataFabricRole,
  DataFabricRoleCreateOptions,
  DataFabricRoleDataPermission,
  DataFabricRoleGetAllOptions,
  DataFabricRoleGetResponse,
  DataFabricRoleOptions,
  DataFabricRoleRecordScope,
  DataFabricRoleRight,
  DataFabricRoleType,
  DataFabricRoleUpdateOptions,
} from '@/models/data-fabric/roles.types';
import {
  DataFabricRoleWritePayload,
  RawDataFabricRoleCreateResponse,
  RawDataFabricRoleDataPermission,
  RawDataFabricRoleGetResponse,
  RawDataFabricRoleRecordScope,
  RawDataFabricRoleRecordScopeKey,
} from '@/models/data-fabric/roles.internal-types';
import { FOLDER_KEY } from '@/utils/constants/headers';
import { DATA_FABRIC_ENDPOINTS } from '@/utils/constants/endpoints';
import { createHeaders } from '@/utils/http/headers';
import { createParams } from '@/utils/http/params';
import { BaseService } from '../base';

const ROLE_RIGHTS: readonly DataFabricRoleRight[] = Object.values(DataFabricRoleRight);
const ROLE_RECORD_SCOPES: readonly DataFabricRoleRecordScope[] = Object.values(DataFabricRoleRecordScope);
// Typed as unknown so the type guards below can test any value.
const ROLE_RIGHT_SET: ReadonlySet<unknown> = new Set(ROLE_RIGHTS);
const ROLE_RECORD_SCOPE_SET: ReadonlySet<unknown> = new Set(ROLE_RECORD_SCOPES);

const RIGHT_BY_CODE = new Map<number, DataFabricRoleRight>(
  ROLE_RIGHTS.map(right => [DATA_FABRIC_ROLE_RIGHT_CODES[right], right])
);
const RIGHT_BY_RECORD_SCOPE_KEY = new Map<string, DataFabricRoleRight>(
  ROLE_RIGHTS.map(right => [DATA_FABRIC_ROLE_RECORD_SCOPE_KEYS[right], right])
);
const RECORD_SCOPE_BY_VALUE = new Map<number, DataFabricRoleRecordScope>(
  ROLE_RECORD_SCOPES.map(scope => [DATA_FABRIC_ROLE_RECORD_SCOPE_VALUES[scope], scope])
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isRoleRight(value: unknown): value is DataFabricRoleRight {
  return ROLE_RIGHT_SET.has(value);
}

function isRoleRecordScope(value: unknown): value is DataFabricRoleRecordScope {
  return ROLE_RECORD_SCOPE_SET.has(value);
}

function isDataFabricRole(value: unknown): value is DataFabricRole {
  if (!isRecord(value)) {
    return false;
  }
  const { id, name, type, directoryEntityCount, folderId } = value;
  const hasValidDirectoryEntityCount = directoryEntityCount === undefined ||
    directoryEntityCount === null ||
    typeof directoryEntityCount === 'number';
  const hasValidFolderId = folderId === undefined || typeof folderId === 'string';
  return typeof id === 'string' &&
    typeof name === 'string' &&
    (type === DataFabricRoleType.System || type === DataFabricRoleType.UserDefined) &&
    hasValidDirectoryEntityCount &&
    hasValidFolderId;
}

function isRawDataPermission(value: unknown): value is RawDataFabricRoleDataPermission {
  if (!isRecord(value)) {
    return false;
  }
  const { entityId, permissions, fieldPermissions, recordLevelRbacPermissions } = value;
  return typeof entityId === 'string' &&
    Array.isArray(permissions) &&
    permissions.every(code => typeof code === 'number') &&
    (fieldPermissions === undefined || fieldPermissions === null ||
      (Array.isArray(fieldPermissions) && fieldPermissions.every(isRecord))) &&
    (recordLevelRbacPermissions === undefined || recordLevelRbacPermissions === null ||
      isRecord(recordLevelRbacPermissions));
}

function validateRolesResponse(data: unknown): DataFabricRole[] {
  if (Array.isArray(data) && data.every(isDataFabricRole)) {
    return data;
  }
  throw new ServerError({
    message: 'Invalid Data Fabric roles response format.',
  });
}

function validateRoleResponse(data: unknown): RawDataFabricRoleGetResponse {
  if (
    isDataFabricRole(data) &&
    isRecord(data) &&
    Array.isArray(data.dataPermissions) &&
    data.dataPermissions.every(isRawDataPermission) &&
    (data.adminPermissions === undefined || data.adminPermissions === null || Array.isArray(data.adminPermissions))
  ) {
    return {
      ...data,
      adminPermissions: data.adminPermissions ?? [],
      dataPermissions: data.dataPermissions,
    };
  }
  throw new ServerError({
    message: 'Invalid Data Fabric role response format.',
  });
}

function fromRawDataPermission(raw: RawDataFabricRoleDataPermission): DataFabricRoleDataPermission {
  const rights = raw.permissions.map(code => {
    const right = RIGHT_BY_CODE.get(code);
    if (!right) {
      throw new ServerError({
        message: `Unknown Data Fabric role permission code ${code} on entity ${raw.entityId}.`,
      });
    }
    return right;
  });

  const recordScopes: Partial<Record<DataFabricRoleRight, DataFabricRoleRecordScope>> = {};
  for (const [key, value] of Object.entries(raw.recordLevelRbacPermissions ?? {})) {
    if (value === undefined || value === null) {
      continue;
    }
    const right = RIGHT_BY_RECORD_SCOPE_KEY.get(key);
    const scope = typeof value === 'number' ? RECORD_SCOPE_BY_VALUE.get(value) : undefined;
    if (!right || !scope) {
      throw new ServerError({
        message: `Unknown Data Fabric role record scope ${key}=${String(value)} on entity ${raw.entityId}.`,
      });
    }
    recordScopes[right] = scope;
  }

  const permission: DataFabricRoleDataPermission = {
    entityId: raw.entityId,
    rights,
    fieldPermissions: raw.fieldPermissions ?? [],
  };
  if (Object.keys(recordScopes).length > 0) {
    permission.recordScopes = recordScopes;
  }
  return permission;
}

function toRoleResponse(raw: RawDataFabricRoleGetResponse): DataFabricRoleGetResponse {
  const role: DataFabricRoleGetResponse = {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    dataPermissions: raw.dataPermissions.map(fromRawDataPermission),
  };
  if (raw.directoryEntityCount !== undefined) {
    role.directoryEntityCount = raw.directoryEntityCount;
  }
  if (raw.folderId !== undefined) {
    role.folderId = raw.folderId;
  }
  return role;
}

function toRawDataPermission(permission: DataFabricRoleDataPermission): RawDataFabricRoleDataPermission {
  const entityId = isRecord(permission) && typeof permission.entityId === 'string' ? permission.entityId.trim() : '';
  if (!entityId) {
    throw new ValidationError({ message: 'Each Data Fabric role permission needs an entity ID.' });
  }
  const { rights, recordScopes, fieldPermissions } = permission;
  if (!Array.isArray(rights) || rights.length === 0) {
    throw new ValidationError({ message: `Data Fabric role permission for entity ${entityId} needs at least one right.` });
  }
  const codes = new Set<number>();
  for (const right of rights) {
    if (!isRoleRight(right)) {
      throw new ValidationError({
        message: `Unknown Data Fabric role right "${String(right)}" for entity ${entityId}. Use one of: ${ROLE_RIGHTS.join(', ')}.`,
      });
    }
    codes.add(DATA_FABRIC_ROLE_RIGHT_CODES[right]);
  }

  const scopes: Partial<Record<RawDataFabricRoleRecordScopeKey, RawDataFabricRoleRecordScope>> = {};
  for (const [right, scope] of Object.entries(recordScopes ?? {})) {
    if (scope === undefined) {
      continue;
    }
    if (!isRoleRight(right) || !isRoleRecordScope(scope)) {
      throw new ValidationError({
        message: `Unknown Data Fabric role record scope ${right}=${String(scope)} for entity ${entityId}.`,
      });
    }
    scopes[DATA_FABRIC_ROLE_RECORD_SCOPE_KEYS[right]] = DATA_FABRIC_ROLE_RECORD_SCOPE_VALUES[scope];
  }

  const raw: RawDataFabricRoleDataPermission = {
    entityId,
    permissions: [...codes].sort((a, b) => a - b),
    fieldPermissions: fieldPermissions ?? [],
  };
  // An omitted scope means all records, as on the wire.
  if (Object.keys(scopes).length > 0) {
    raw.recordLevelRbacPermissions = scopes;
  }
  return raw;
}

function toRawDataPermissions(dataPermissions: DataFabricRoleDataPermission[]): RawDataFabricRoleDataPermission[] {
  if (!Array.isArray(dataPermissions)) {
    throw new ValidationError({ message: 'Data Fabric role permissions must be an array.' });
  }
  const raw = dataPermissions.map(toRawDataPermission);
  const seen = new Set<string>();
  for (const { entityId } of raw) {
    const key = entityId.toLowerCase();
    if (seen.has(key)) {
      throw new ValidationError({ message: `Entity ${entityId} appears more than once in the Data Fabric role permissions.` });
    }
    seen.add(key);
  }
  return raw;
}

function requireRoleId(roleId: string): string {
  const trimmedId = typeof roleId === 'string' ? roleId.trim() : '';
  if (!trimmedId) {
    throw new ValidationError({ message: 'A Data Fabric role ID is required.' });
  }
  return trimmedId;
}

function requireRoleName(name: string): string {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName) {
    throw new ValidationError({ message: 'A Data Fabric role name is required.' });
  }
  return trimmedName;
}

/**
 * @internal
 */
export class DataFabricRoleService extends BaseService implements DataFabricRoleServiceModel {
  @track('DataFabricRoles.GetAll')
  async getAll(options: DataFabricRoleGetAllOptions = {}): Promise<DataFabricRole[]> {
    return this.fetchAll(options);
  }

  @track('DataFabricRoles.GetById')
  async getById(roleId: string, options: DataFabricRoleOptions = {}): Promise<DataFabricRoleGetResponse> {
    const id = requireRoleId(roleId);
    return toRoleResponse(await this.fetchRawById(id, options.folderKey));
  }

  @track('DataFabricRoles.GetByName')
  async getByName(name: string, options: DataFabricRoleOptions = {}): Promise<DataFabricRoleGetResponse> {
    const wanted = requireRoleName(name);
    const roles = await this.fetchAll({ stats: false, folderKey: options.folderKey });
    const matches = roles.filter(role => role.name.trim().toLowerCase() === wanted.toLowerCase());
    const match = matches.length > 1 ? matches.find(role => role.name.trim() === wanted) : matches[0];
    if (!match) {
      if (matches.length > 1) {
        throw new ValidationError({
          message: `More than one Data Fabric role is named "${wanted}" (${matches.map(role => role.id).join(', ')}). Use the role ID.`,
        });
      }
      throw new NotFoundError({ message: `Data Fabric role "${wanted}" not found.` });
    }
    return toRoleResponse(await this.fetchRawById(match.id, options.folderKey));
  }

  @track('DataFabricRoles.Create')
  async create(
    name: string,
    dataPermissions: DataFabricRoleDataPermission[],
    options: DataFabricRoleCreateOptions = {}
  ): Promise<string> {
    const trimmedName = requireRoleName(name);
    const payload: DataFabricRoleWritePayload = {
      name: trimmedName,
      type: DataFabricRoleType.UserDefined,
      adminPermissions: [],
      dataPermissions: toRawDataPermissions(dataPermissions),
    };
    const response = await this.post<RawDataFabricRoleCreateResponse>(
      DATA_FABRIC_ENDPOINTS.ROLES.CREATE,
      payload,
      { headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
    const data: unknown = response.data;
    if (!isRecord(data) || typeof data.id !== 'string' || !data.id) {
      throw new ServerError({
        message: 'Invalid Data Fabric role create response format.',
      });
    }
    return data.id;
  }

  @track('DataFabricRoles.UpdateById')
  async updateById(roleId: string, options: DataFabricRoleUpdateOptions = {}): Promise<void> {
    const id = requireRoleId(roleId);
    const { folderKey, name, dataPermissions } = options;
    const newName = name === undefined ? undefined : requireRoleName(name);
    const newDataPermissions = dataPermissions === undefined ? undefined : toRawDataPermissions(dataPermissions);

    // POST v2/Role/{id} replaces the whole role, so start from the current one.
    const current = await this.fetchRawById(id, folderKey);
    const payload: DataFabricRoleWritePayload = {
      id: current.id,
      name: newName ?? current.name,
      type: current.type,
      adminPermissions: current.adminPermissions,
      dataPermissions: newDataPermissions ?? current.dataPermissions,
    };
    await this.post(
      DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(id),
      payload,
      { headers: createHeaders({ [FOLDER_KEY]: folderKey }) }
    );
  }

  @track('DataFabricRoles.DeleteById')
  async deleteById(roleId: string, options: DataFabricRoleOptions = {}): Promise<void> {
    const id = requireRoleId(roleId);
    await this.delete(
      DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(id),
      { headers: createHeaders({ [FOLDER_KEY]: options.folderKey }) }
    );
  }

  private async fetchAll(options: DataFabricRoleGetAllOptions): Promise<DataFabricRole[]> {
    const params = createParams({
      stats: options.stats ?? true,
    });
    const headers = createHeaders({ [FOLDER_KEY]: options.folderKey });
    const response = await this.get<DataFabricRole[]>(
      DATA_FABRIC_ENDPOINTS.ROLES.GET_ALL,
      { params, headers }
    );
    return validateRolesResponse(response.data);
  }

  private async fetchRawById(roleId: string, folderKey?: string): Promise<RawDataFabricRoleGetResponse> {
    const response = await this.get<RawDataFabricRoleGetResponse>(
      DATA_FABRIC_ENDPOINTS.ROLES.BY_ID(roleId),
      { headers: createHeaders({ [FOLDER_KEY]: folderKey }) }
    );
    return validateRoleResponse(response.data);
  }
}
