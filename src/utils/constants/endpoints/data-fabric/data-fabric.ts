/**
 * Data Fabric Service Endpoints
 */

import { DATAFABRIC_BASE } from '../base';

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
    // v3 listing; returns Federated entities too. Scope is set by the folder header:
    // none = tenant + folder entities, empty GUID = tenant only, folder key = that folder.
    GET_ALL: `${DATAFABRIC_BASE}/api/v3/entities`,
    GET_ENTITY_RECORDS: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/read`,
    GET_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityId}`,
    // v3 single-record read. Returns the full record including complete MULTILINE_MAX
    // content, unlike list/query endpoints which project a size marker for those fields.
    GET_RECORD_BY_ID: (entityId: string, recordId: string) =>
      `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/read/${recordId}`,
    INSERT_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/insert`,
    BATCH_INSERT_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/insert-batch`,
    UPDATE_RECORD_BY_ID: (entityId: string, recordId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/update/${recordId}`,
    UPDATE_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/update-batch`,
    DELETE_RECORD_BY_ID: (entityId: string, recordId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/delete/${recordId}`,
    DELETE_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/delete-batch`,
    // Same URL as GET_ALL; the HTTP method (POST for create/upsert vs GET for list) is resolved at the call site.
    UPSERT: `${DATAFABRIC_BASE}/api/v3/entities`,
    // Same URL as GET_BY_ID; the HTTP method (DELETE vs GET) is resolved at the call site.
    DELETE: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityId}`,
    UPDATE_METADATA: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityId}/metadata`,
    // v3 query — Federated-capable; by-name handles joins, by-id rejects them.
    QUERY_BY_ID: (entityId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${entityId}/query`,
    QUERY_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/query`,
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
    GET_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/metadata`,
    GET_ENTITY_RECORDS_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/read`,
    // v3 single-record read by name — mirrors GET_RECORD_BY_ID (full MULTILINE_MAX content).
    GET_RECORD_BY_NAME: (entityName: string, recordId: string) =>
      `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/read/${recordId}`,
    INSERT_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/insert`,
    BATCH_INSERT_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/insert-batch`,
    UPDATE_RECORD_BY_NAME: (entityName: string, recordId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/update/${recordId}`,
    UPDATE_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/update-batch`,
    DELETE_RECORD_BY_NAME: (entityName: string, recordId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/delete/${recordId}`,
    DELETE_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/delete-batch`,
    BULK_UPLOAD_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/EntityService/${entityName}/bulk-upload`,
    // v3 record upsert. There is no by-id route; nested child records are written as one transaction.
    UPSERT_RECORD_BY_NAME: (entityName: string) => `${DATAFABRIC_BASE}/api/v3/entities/${entityName}/upsert`,
    // Write addressed by the root entity's business key; the record must already exist.
    UPDATE_BY_KEY: (entityName: string, key: string) =>
      `${DATAFABRIC_BASE}/api/v3/entities/${encodeURIComponent(entityName)}/updateByKey/${encodeURIComponent(key)}`,
    // Child entities are addressed through the root entity they belong to.
    MEMBER: {
      QUERY: (entityName: string, memberName: string) =>
        `${DATAFABRIC_BASE}/api/v3/entities/${encodeURIComponent(entityName)}/members/${encodeURIComponent(memberName)}/query`,
      DELETE_RECORD: (entityName: string, memberName: string, recordId: string) =>
        `${DATAFABRIC_BASE}/api/v3/entities/${encodeURIComponent(entityName)}/members/${encodeURIComponent(memberName)}/delete/${encodeURIComponent(recordId)}`,
    },
    // Download (GET), upload (POST), and delete (DELETE) all share this URL; the HTTP method is chosen at the call site.
    ATTACHMENT_BY_NAME: (entityName: string, recordId: string, fieldName: string) =>
      `${DATAFABRIC_BASE}/api/Attachment/${entityName}/${recordId}/${fieldName}`,

    // v3 entity clone: POST starts an async job, CLONE_JOB GET polls it by jobId. Clone is an entity operation, not a separate resource.
    CLONE: `${DATAFABRIC_BASE}/api/v3/clone/entities`,
    CLONE_JOB: (jobId: string) => `${DATAFABRIC_BASE}/api/v3/clone/entities/${jobId}`,
  },
  CHOICESETS: {
    // A choice set is an entity: UPDATE/DELETE reuse the v3 entity routes (same URLs as
    // ENTITY.UPDATE_METADATA / ENTITY.DELETE). The /choiceset create/list + value writes have
    // no v3 equivalent and stay on v1.
    GET_ALL: `${DATAFABRIC_BASE}/api/Entity/choiceset`,
    GET_BY_ID: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/v3/entities/entity/${choiceSetId}/query_expansion`,
    CREATE: `${DATAFABRIC_BASE}/api/Entity/choiceset`,
    UPDATE: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${choiceSetId}/metadata`,
    DELETE: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/v3/entities/${choiceSetId}`,
    INSERT_BY_NAME: (choiceSetName: string) => `${DATAFABRIC_BASE}/api/EntityService/${choiceSetName}/choiceset/insert`,
    UPDATE_BY_NAME: (choiceSetName: string, valueId: string) => `${DATAFABRIC_BASE}/api/EntityService/${choiceSetName}/choiceset/${valueId}/update`,
    DELETE_BY_ID: (choiceSetId: string) => `${DATAFABRIC_BASE}/api/EntityService/entity/${choiceSetId}/choiceset/delete`,
  },
  ROLES: {
    GET_ALL: `${DATAFABRIC_BASE}/api/v2/Role`,
  },
  DIRECTORY: {
    GET_ALL: `${DATAFABRIC_BASE}/api/Directory`,
    ASSIGN_ROLES: `${DATAFABRIC_BASE}/api/Directory/Role`,
    REVOKE_ROLES: `${DATAFABRIC_BASE}/api/Directory/RevokeRole`,
  },
} as const;
