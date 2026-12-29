/**
 * Test constants for Orchestrator services
 */

export const PROCESS_TEST_CONSTANTS = {
  // Process identifiers
  PROCESS_ID: 462118,
  PROCESS_KEY: '123e4567-e89b-12d3-a456-426614174000',
  PROCESS_NAME: 'process-name',
  PACKAGE_KEY: '123e4567-e89b-12d3-a456-426614174000',
  PACKAGE_VERSION: '1.0.5',
  PACKAGE_KEY_WITH_QUOTE: "O'Brien.Invoices",
  FEED_ID: '2f8c1f0e-5d3b-4b8e-9a77-0c6d4e1b2a93',
  ENTRY_POINT_ID: 'd1f0c7a2-6b3e-4c59-8a1d-9e2f7b4c5d60',
  ENTRY_POINT_PATH: 'Main.xaml',
  ENTRY_POINT_INPUT: '[{"name":"invoiceId","type":"System.String","required":true}]',
  ERROR_PACKAGE_NOT_FOUND: 'Package not found',
  PROJECT_KEY: 'b13e8e8d-3623-4714-8dcf-9cc59901614a',
  
  // Job identifiers
  JOB_KEY: '123e4567-e89b-12d3-a456-426614174000',
  JOB_ID: 1,
  
  EXPAND_ARGUMENTS: 'Arguments',
  EXPAND_ROBOT: 'Robot',
  
  // Process properties
  DESCRIPTION: 'description',
  
  // Job properties
  BATCH_EXECUTION_KEY: 'test-batch-key',
  REFERENCE: 'test-reference',
  TIME: '2025-02-19T18:13:25.27Z',
  
  // Arguments and Environment
  ARGUMENTS: { "test": "input" },
  ROBOT: { "id": 1, "name": "TestRobot", "username": "test-robot" },
  
  // Process start request
  PROCESS_START_REQUEST: {
    processKey: '123e4567-e89b-12d3-a456-426614174000',
    jobPriority: 'Normal',
    inputArguments: '{"test": "input"}'
  },
  
  // Process start request with name
  PROCESS_START_REQUEST_WITH_NAME: {
    processName: 'process-name',
    jobPriority: 'High',
    inputArguments: '{"test": "input"}'
  },

  // getByName
  FOLDER_PATH: 'Shared/Finance',
  // base64-of-UTF-16-LE encoded value matching encodeFolderPathHeader().
  // Reference: Buffer.from(<path>, 'utf16le').toString('base64').
  FOLDER_PATH_ENCODED: 'UwBoAGEAcgBlAGQALwBGAGkAbgBhAG4AYwBlAA==',
  FOLDER_KEY: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  PROCESS_NAME_WITH_QUOTE: "Joe's Process",
  PROCESS_NAME_WITH_QUOTE_ESCAPED: "Joe''s Process",
  MISSING_PROCESS_NAME: 'MissingProcess',
} as const;
