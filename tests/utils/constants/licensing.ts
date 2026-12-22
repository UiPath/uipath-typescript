/** Test constants for the Studio Web license acquired on sign-in. */
export const LICENSE_TEST_CONSTANTS = {
  USER_ID: 'user-a',
  OTHER_USER_ID: 'user-b',
  OTHER_TENANT_NAME: 'other-tenant',
  OPAQUE_TOKEN: 'opaque-personal-access-token',
} as const;

export const LICENSING_CONTEXT_TEST_CONSTANTS = {
  CAPABILITY: 'licensing',
  CAPABILITY_MAJOR: 1,
  HEADER: 'X-UiPath-Licensing-Context',
  LICENSING_CONTEXT: 'v1;transactionId=a916a2d7-394f-4f86-a7a5-2cde7a347bd9;transactionType=Vertical',
  OTHER_LICENSING_CONTEXT: 'v1;transactionId=0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0;transactionType=Generic',
  API_BASE_URL: 'https://cloud.example.com',
  API_URL: 'https://cloud.example.com/test-org/test-tenant/agenthub_/llm/api/chat/completions',
  OTHER_ORIGIN_URL: 'https://other.example.net/upload',
  UNUSABLE_VALUES: [undefined, null, '', '  ', 42],
} as const;
