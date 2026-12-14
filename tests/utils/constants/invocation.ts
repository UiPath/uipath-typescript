/**
 * Test constants for invocations and the services that act for them
 */
export const INVOCATION_TEST_CONSTANTS = {
  HOST_KEY: 'uipath.host.v1',
  CLIENTS_KEY: '@uipath/sdk-invocation-clients',

  OTHER_BASE_URL: 'https://other.uipath.com',
  OTHER_ORG_ID: 'other-org-id',
  OTHER_TENANT_ID: 'other-tenant-id',
  OTHER_FOLDER_KEY: '0f0f0f0f-1234-4321-9876-abcdef123456',
  OTHER_ROBOT_KEY: 'other-robot-key',
  OTHER_USER_ID: 'other-user-id',
  OTHER_ACCESS_TOKEN: 'other-access-token',
  ENVIRONMENT_ACCESS_TOKEN: 'environment-access-token',

  NOT_A_TENANT_ID: 42,
  NOT_A_BOOLEAN: 'true',
  HOST_ERROR_MESSAGE: 'host down',
  REPLACED_CALL_MESSAGE: 'replaced by the test',
} as const;
