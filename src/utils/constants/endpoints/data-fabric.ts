/**
 * Data Fabric Service Endpoints
 */

import { DATAFABRIC_BASE } from './base';

/**
 * Default folder key used for tenant-level Data Fabric entities.
 * Tenant-level entities are not scoped to a folder; this is the
 * conventional placeholder value the API expects.
 */
export const DATA_FABRIC_TENANT_FOLDER_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Data Fabric Entity Service Endpoints
 */
export const DATA_FABRIC_ENDPOINTS = {
  ENTITY: {
    GET_ALL: `${DATAFABRIC_BASE}/api/Entity`,
    // Lists tenant-level and folder-level entities together.
    // Used by getAll when includeFolderEntities is true.
    GET_ALL_V2: `${DATAFABRIC_BASE}/api/v2/Entity`,
    GET_ENTITY_RECORDS: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/read`,
    GET_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/Entity/${entityId}`,
    // v2 single-record read. Returns the full record including complete MULTILINE_MAX
    // content, unlike list/query endpoints which project only a preview for those fields.
    GET_RECORD_BY_ID: (entityId: string, recordId: string) =>
      `${DATAFABRIC_BASE}/api/v2/EntityService/entity/${entityId}/read/${recordId}`,
    INSERT_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/insert`,
    BATCH_INSERT_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/insert-batch`,
    UPDATE_RECORD_BY_ID: (entityId: string, recordId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/update/${recordId}`,
    UPDATE_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/update-batch`,
    DELETE_RECORD_BY_ID: (entityId: string, recordId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/delete/${recordId}`,
    DELETE_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/delete-batch`,
    UPSERT: `${DATAFABRIC_BASE}/api/Entity`,
    DELETE: (entityId: string) => `${DATAFABRIC_BASE}/api/Entity/${entityId}`,
    UPDATE: (entityId: string) => `${DATAFABRIC_BASE}/api/Entity/${entityId}/metadata`,
    QUERY_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/query`,
    // Name-based structured query. The multi-entity (joins) contract is only
    // implemented on this route — QUERY_BY_ID silently drops the `joins` body key.
    QUERY_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/query`,
    BULK_UPLOAD_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${entityId}/bulk-upload`,
    DOWNLOAD_ATTACHMENT: (entityId: string, recordId: string, fieldName: string) =>
      `${DATAFABRIC_BASE}/api/Attachment/entity/${entityId}/${recordId}/${fieldName}`,
    UPLOAD_ATTACHMENT: (entityId: string, recordId: string, fieldName: string) =>
      `${DATAFABRIC_BASE}/api/Attachment/entity/${entityId}/${recordId}/${fieldName}`,
    DELETE_ATTACHMENT: (entityId: string, recordId: string, fieldName: string) =>
      `${DATAFABRIC_BASE}/api/Attachment/entity/${entityId}/${recordId}/${fieldName}`,

    // ---- By-name variants ----
    // The Data Fabric API exposes a parallel `{entityName}/...` route for every
    // record operation, letting callers address an entity by name instead of id
    // (used by solution binding overrides, which resolve resources by name + folderKey).
    GET_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/Entity/${entityName}/metadata`,
    GET_ENTITY_RECORDS_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/read`,
    // v2 single-record read by name — mirrors GET_RECORD_BY_ID (full MULTILINE_MAX content).
    GET_RECORD_BY_NAME: (entityName: string, recordId: string) =>
      `${DATAFABRIC_BASE}/api/v2/EntityService/${entityName}/read/${recordId}`,
    INSERT_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/insert`,
    BATCH_INSERT_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/insert-batch`,
    UPDATE_RECORD_BY_NAME: (entityName: string, recordId: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/update/${recordId}`,
    UPDATE_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/update-batch`,
    DELETE_RECORD_BY_NAME: (entityName: string, recordId: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/delete/${recordId}`,
    DELETE_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/delete-batch`,
    BULK_UPLOAD_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/bulk-upload`,
    // Download (GET), upload (POST), and delete (DELETE) all share this URL; the HTTP method is chosen at the call site.
    ATTACHMENT_BY_NAME: (entityName: string, recordId: string, fieldName: string) =>
      `${DATAFABRIC_BASE}/api/Attachment/${entityName}/${recordId}/${fieldName}`,
  },
  CHOICESETS: {
    GET_ALL: `${DATAFABRIC_BASE}/api/Entity/choiceset`,
    GET_BY_ID: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${choiceSetId}/query_expansion`,
    CREATE: `${DATAFABRIC_BASE}/api/Entity/choiceset`,
    UPDATE: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/Entity/${choiceSetId}/metadata`,
    DELETE: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/Entity/${choiceSetId}/delete`,
    INSERT_BY_NAME: (choiceSetName: string) => `${DATAFABRIC_BASE}/api/EntityService/${choiceSetName}/choiceset/insert`,
    UPDATE_BY_NAME: (choiceSetName: string, valueId: string) => `${DATAFABRIC_BASE}/api/EntityService/${choiceSetName}/choiceset/${valueId}/update`,
    DELETE_BY_ID: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${choiceSetId}/choiceset/delete`,
  },
  ROLES: {
    GET_ALL: `${DATAFABRIC_BASE}/api/v2/Role`,
    // Same URL as GET_ALL: POST creates a custom role.
    CREATE: `${DATAFABRIC_BASE}/api/v2/Role`,
    // GET reads, POST replaces the whole role, DELETE deletes; PUT and PATCH return 405.
    BY_ID: (roleId: string) => `${DATAFABRIC_BASE}/api/v2/Role/${encodeURIComponent(roleId)}`,
  },
  DIRECTORY: {
    GET_ALL: `${DATAFABRIC_BASE}/api/Directory`,
    ASSIGN_ROLES: `${DATAFABRIC_BASE}/api/Directory/Role`,
    REVOKE_ROLES: `${DATAFABRIC_BASE}/api/Directory/RevokeRole`,
  },
} as const;
