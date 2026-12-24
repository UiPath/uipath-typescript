import {
  OntologyArtifactType,
  OntologyOperationKind,
  OntologyOperationLanguage,
  OntologyState,
  OntologyValidationSeverity,
  OntologyValidateArtifactContentResponse,
  OntologyInvokeReadOneOperationResponse,
  OntologyInvokeReadOperationResponse,
  OntologyInvokeWriteOperationResponse,
} from '@/models/ontology/ontology.types';
import type { RawOntologyGetResponse, RawOntologyOperationGetResponse } from '@/models/ontology/ontology.internal-types';
import { ONTOLOGY_TEST_CONSTANTS } from '@tests/utils/constants/ontology';

export const createMockRawOntology = (overrides: Partial<RawOntologyGetResponse> = {}): RawOntologyGetResponse => ({
  id: ONTOLOGY_TEST_CONSTANTS.ONTOLOGY_ID,
  name: ONTOLOGY_TEST_CONSTANTS.ONTOLOGY_NAME,
  displayName: ONTOLOGY_TEST_CONSTANTS.ONTOLOGY_DISPLAY_NAME,
  description: ONTOLOGY_TEST_CONSTANTS.ONTOLOGY_DESCRIPTION,
  folderId: ONTOLOGY_TEST_CONSTANTS.FOLDER_KEY,
  state: OntologyState.Draft,
  createdBy: ONTOLOGY_TEST_CONSTANTS.CREATED_BY,
  createTime: ONTOLOGY_TEST_CONSTANTS.CREATE_TIME,
  ...overrides,
});

export const createMockValidationResult = (overrides: Partial<OntologyValidateArtifactContentResponse> = {}): OntologyValidateArtifactContentResponse => ({
  valid: true,
  type: OntologyArtifactType.Schema,
  violations: [],
  ...overrides,
});

export const createMockValidationFailure = (): OntologyValidateArtifactContentResponse => ({
  valid: false,
  type: OntologyArtifactType.Constraints,
  violations: [
    { severity: OntologyValidationSeverity.Error, message: "Undefined prefix 'shx' at line 12" },
  ],
});

export const createMockRawOperation = (overrides: Partial<RawOntologyOperationGetResponse> = {}): RawOntologyOperationGetResponse => ({
  name: ONTOLOGY_TEST_CONSTANTS.OPERATION_NAME,
  label: ONTOLOGY_TEST_CONSTANTS.OPERATION_LABEL,
  description: ONTOLOGY_TEST_CONSTANTS.OPERATION_DESCRIPTION,
  kind: OntologyOperationKind.Read,
  language: OntologyOperationLanguage.JavaScript,
  input_schema: {
    type: 'object',
    properties: { [ONTOLOGY_TEST_CONSTANTS.PARAM_NAME]: { type: 'string', description: 'For example SUP-014.' } },
    required: [ONTOLOGY_TEST_CONSTANTS.PARAM_NAME],
  },
  output_schema: {
    type: 'object',
    properties: { invoice_id: { type: 'string' }, due_date: { type: 'string', format: 'date' } },
    required: ['invoice_id'],
  },
  statement: ONTOLOGY_TEST_CONSTANTS.OPERATION_STATEMENT,
  targets: [],
  objects: [],
  relationships: [],
  ...overrides,
});

export const createMockReadAnswer = (): OntologyInvokeReadOperationResponse => ({
  columns: [
    { name: 'invoice_id', type: 'xsd:string' },
    { name: 'Amount', type: 'xsd:decimal' },
  ],
  rows: [{ invoice_id: ONTOLOGY_TEST_CONSTANTS.ROW_ID, Amount: 1250.5 }],
  rowCount: 1,
  traceId: ONTOLOGY_TEST_CONSTANTS.TRACE_ID,
});

export const createMockReadOneAnswer = (): OntologyInvokeReadOneOperationResponse => ({
  columns: [
    { name: 'invoice_id', type: 'xsd:string' },
    { name: 'Amount', type: 'xsd:decimal' },
  ],
  row: { invoice_id: ONTOLOGY_TEST_CONSTANTS.ROW_ID, Amount: 1250.5 },
  traceId: ONTOLOGY_TEST_CONSTANTS.TRACE_ID,
});

export const createMockWriteAnswer = (): OntologyInvokeWriteOperationResponse => ({
  rowsAffected: 1,
  traceId: ONTOLOGY_TEST_CONSTANTS.TRACE_ID,
});
