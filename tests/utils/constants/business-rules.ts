/**
 * Business Rules service test constants
 */

export const BUSINESS_RULES_TEST_CONSTANTS = {
  RULE_NAME: 'LoanApproval',
  RULE_VERSION: '1.0.0',
  RULE_KEY: 'c7e4c00f-25f6-4f48-8988-b4ade6f1e978',
  EXECUTION_ID: '01a27363-db11-7578-b4a4-23203d525366',
  FOLDER_KEY: '977e7d90-2e72-4e6e-bcaf-763ff020e647',
  CONFIG_FOLDER_KEY: '11111111-2222-3333-4444-555555555555',
  TIMESTAMP: '2026-12-14T07:11:14.389Z',

  DECISION_NAME: 'LoanApproval',
  DECISION_OUTPUT: 'approved',
  FAILED_DECISION_NAME: 'RiskGrade',
  DECISION_ERROR_MESSAGE: "null arithmetic in 'amount * rate'",
  PARTIAL_SUCCESS_MESSAGE: 'some decisions could not be evaluated',

  DMN_XML: '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" name="LoanApproval"/>',
  VALIDATION_ISSUE_MESSAGE: 'Failed to compile DMN',
  VALIDATION_ELEMENT_ID: 'cell_risk_2_age',

  ERROR_RULE_NOT_FOUND: 'no business rule was found for this request',
  ERROR_RULE_NAME_CONFLICT: "a business rule named 'LoanApproval' already exists in folder",

  VERSION_KEY: 'a6d9009c-213b-40be-bed4-4fb31412afcf',
  NEXT_RULE_VERSION: '1.0.1',
  RULE_DESCRIPTION: 'Approves or rejects loan applications',
  UPDATED_RULE_NAME: 'LoanApprovalV2',
  UPDATED_DESCRIPTION: 'Updated description',
  UIRULE_FILE_NAME: 'LoanApproval-1.0.0.uirule',
  UIRULE_CONTENT: 'PK-uirule-bytes',
  USER_KEY: 'fc08ec24-e790-45dd-bd6f-9be5279822d0',
  CREATED_TIME: '2026-12-14T12:09:40.354Z',
  MODIFIED_TIME: '2026-12-14T12:09:56.567Z',
  TAG_NAME: 'team',
  TAG_VALUE: 'Lending',
  RULE_KEY_WITH_SLASH: '../other',
  RULE_KEY_WITH_SLASH_PATH: 'businessrules_/api/v1/rules/..%2Fother',
  ERROR_INVALID_DMN: 'the decision model is not well-formed XML',
  ERROR_VERSION_NOT_FOUND: 'business rule has no version 9.9.9',
  DOWNLOAD_URI: 'https://storage.example.test/rules/LoanApproval-1.0.0.uirule?sig=test',
  DOWNLOAD_EXPIRES_TIME: '2026-12-15T06:53:07.300Z',
  SEARCH: 'loan',
  LABEL: 'reviewed',
  PROPERTY: 'team:Lending',
  RULE_TYPE: 'uirule',
  ARCHIVE_SIZE_BYTES: 855,
  PAGE_SIZE: 10,
} as const;
