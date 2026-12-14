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
} as const;
