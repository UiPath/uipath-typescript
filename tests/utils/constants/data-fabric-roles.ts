/**
 * Data Fabric role test constants
 */
export const DATA_FABRIC_ROLE_TEST_CONSTANTS = {
  ROLE_ID: '7c1d2e3f-0000-4000-8000-000000000001',
  OTHER_ROLE_ID: '7c1d2e3f-0000-4000-8000-000000000002',
  ROLE_NAME: 'SDK-test-Invoice Reviewer',
  NEW_ROLE_NAME: 'SDK-test-Invoice Approver',
  ENTITY_ID: '5a6b7c8d-0000-4000-8000-000000000001',
  OTHER_ENTITY_ID: '5a6b7c8d-0000-4000-8000-000000000002',
  FOLDER_KEY: '9e8d7c6b-0000-4000-8000-000000000001',
  FIELD_PERMISSION: { fieldId: 'field-1', permission: 'Hidden' },
  ADMIN_PERMISSIONS: [1, 2],
  ERROR_ROLE_NOT_FOUND: 'Data Fabric role not found',
} as const;
