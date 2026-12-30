/**
 * Ontology service test constants
 */

export const ONTOLOGY_TEST_CONSTANTS = {
  ONTOLOGY_ID: 'a1b2c3d4-0000-0000-0000-000000000001',
  ONTOLOGY_NAME: 'ecommerce',
  ONTOLOGY_NAME_WITH_SPACE: 'Sales Ops',
  ONTOLOGY_NAME_WITH_SPACE_PATH: 'ontology_/api/v1/ontology/Sales%20Ops',
  ONTOLOGY_DISPLAY_NAME: 'E-Commerce',
  ONTOLOGY_DESCRIPTION: 'Sales pipeline ontology',

  CREATE_TIME: '2026-07-01T10:00:00Z',
  UPDATE_TIME: '2026-07-02T11:30:00Z',
  CREATED_BY: 'user@acme.com',

  ARTIFACT_FILE_NAME: 'po-shapes.ttl',
  ARTIFACT_FILE_NAME_SPECIAL: 'my file#1.ttl',
  ARTIFACT_MEDIA_TYPE_TURTLE: 'text/turtle',
  ARTIFACT_CONTENT_SHACL: '@prefix sh: <http://www.w3.org/ns/shacl#> .',
  ARTIFACT_CONTENT_YAML_FLOW: '{a: 1}\n',

  ERROR_NOT_FOUND: 'Ontology not found',

  PAGE_SIZE: 10,
  MAX_PAGE_SIZE: 100,

  FOLDER_KEY: 'test-folder-key',
  OTHER_FOLDER_KEY: 'other-folder-key',

  /** A folder path, and its `X-UIPATH-FolderPath-Encoded` form (base64 of UTF-16LE). */
  FOLDER_PATH: 'Shared/Finance',
  FOLDER_PATH_ENCODED: 'UwBoAGEAcgBlAGQALwBGAGkAbgBhAG4AYwBlAA==',

  OPERATION_NAME: 'unpaidInvoices',
  OPERATION_NAME_WITH_SPACE: 'unpaid invoices',
  OPERATION_LABEL: 'Unpaid invoices of a supplier',
  OPERATION_DESCRIPTION: "A supplier's unpaid invoices, earliest due date first.",
  OPERATION_STATEMENT: 'export default { name: "unpaidInvoices" };',
  WRITE_OPERATION_NAME: 'escalateStaleExceptions',
  PARAM_NAME: 'supplierId',
  ARRAY_PARAM_NAME: 'statuses',
  ROWS_AFFECTED: 'rowsAffected',
  PARAM_VALUE: 'SUP-014',
  ROW_ID: 'INV-1001',
  TRACE_ID: 'ed4ad94d-0000-0000-0000-000000000001',
  ERROR_OPERATION_NOT_FOUND: 'Operation not found',
  ERROR_PARAMS_REFUSED: 'supplierId is required',
  ERROR_FORBIDDEN: 'Ontology.Data.Write is required to run a write operation',
};
