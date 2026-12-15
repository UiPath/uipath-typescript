/**
 * Form Trigger service test constants
 * Form Trigger-specific constants only
 */

const FORM_TRIGGER_KEY = '7d1c8a52-3f0e-4b6a-9c2d-5e8f1a2b3c4d';
const PROCESS_KEY = '0f9e8d7c-6b5a-4c3d-8e2f-1a0b9c8d7e6f';

const FORM_DEFINITION = {
  id: 'expense-form',
  fields: [{ id: 'Amount', type: 'number', label: 'Amount' }],
  outcomes: [{ id: 'submit', label: 'Submit' }],
  expectsResponse: true,
};

export const FORM_TRIGGER_TEST_CONSTANTS = {
  FORM_TRIGGER_KEY,
  PROCESS_KEY,
  FORM_DEFINITION,
  ENTRY_POINT_PATH: 'content/Expenses.bpmn#formTrigger1',
  INPUT_ARGUMENTS: '{"Currency":"EUR"}',
  ERROR_FORM_TRIGGER_NOT_FOUND: 'Form trigger not found',
  RAW_SCHEMA: {
    TriggerId: FORM_TRIGGER_KEY,
    Name: 'Expense request',
    FormDefinition: JSON.stringify(FORM_DEFINITION),
    ReleaseKey: PROCESS_KEY,
    FolderId: 456,
    EntryPointPath: 'content/Expenses.bpmn#formTrigger1',
    InputArguments: '{"Currency":"EUR"}',
    '@odata.context': 'https://uipath.com/odata/$metadata#UiPath.Server.Configuration.OData.FormTriggerSchemaDto',
  },
} as const;
