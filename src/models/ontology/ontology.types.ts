import type { PaginationOptions } from '@/utils/pagination/types';

/**
 * Semantic kind of an ontology artifact, independent of its media type.
 */
export enum OntologyArtifactType {
  /** Web Ontology Language (OWL) schema defining the ontology's classes and properties; one per ontology. */
  Schema = 'schema',
  /** Shapes Constraint Language (SHACL) shapes constraining the ontology's data; an ontology can have many. */
  Constraints = 'constraints',
  /**
   * Mapping that binds the schema to its data sources; one per ontology. Written in one of:
   * - R2RML: a W3C standard recommendation that uses Resource Description Framework (RDF) graphs,
   *   written in Turtle syntax, to define customized mappings from relational databases to RDF datasets.
   * - YARRRML: a YAML layer over R2RML and RML (RDF Mapping Language). Native R2RML or RML graphs in
   *   RDF/Turtle syntax are verbose and complex; YARRRML gives data engineers a clean, concise YAML
   *   format to author the same mapping rules.
   */
  Mapping = 'mapping',
  /** Business rules over the ontology's data; an ontology can have many. */
  BusinessRules = 'business-rules',
  /** Summary document for people and agents; one per ontology. */
  Summary = 'summary',
  /** Context document for agents; one per ontology. */
  Context = 'context',
}

/**
 * Severity of a single artifact validation violation.
 */
export enum OntologyValidationSeverity {
  /** The artifact is invalid; `valid` is `false`. */
  Error = 'ERROR',
  /** The artifact is valid but has a non-blocking issue. */
  Warning = 'WARNING',
}

/**
 * Lifecycle state of an ontology, driven by its artifacts.
 */
export enum OntologyState {
  /** No valid mapping has been uploaded yet. */
  Draft = 'DRAFT',
  /** A valid mapping is in place and the ontology can be queried. */
  Deployed = 'DEPLOYED',
  /** A required artifact was removed after deployment. */
  Broken = 'BROKEN',
}

/**
 * What an operation does to the ontology's data.
 */
export enum OntologyOperationKind {
  /** Reads records and answers rows; runs with `Ontology.Data.Read`. */
  Read = 'READ',
  /** Inserts, updates or deletes records and answers how many it changed; runs with `Ontology.Data.Write`. */
  Write = 'WRITE',
}

/**
 * The language an operation is written in.
 */
export enum OntologyOperationLanguage {
  /** A script, run sandboxed, that reads and writes through the ontology's objects. */
  JavaScript = 'JAVASCRIPT',
  /** SQL over the ontology's objects and properties. */
  Sql = 'SQL',
}

/**
 * Folder scoping for ontology reads. Provide `folderKey` or `folderPath`; when both are
 * given, `folderKey` wins.
 */
export interface OntologyFolderScopedOptions {
  /** Key (GUID) of the folder. */
  folderKey?: string;
  /** Slash-delimited folder path, e.g. `'Shared/Finance'`, matched without case. */
  folderPath?: string;
}

/**
 * Options for listing ontologies.
 */
export type OntologyGetAllOptions = PaginationOptions & OntologyFolderScopedOptions & {
  /** Text matched case-insensitively against the ontology's ID, name, display name or description. */
  search?: string;
  /** Only return ontologies in this lifecycle state; omit for every state. */
  state?: OntologyState;
};

/**
 * Options for reading a single ontology.
 */
export interface OntologyGetByIdOptions extends OntologyFolderScopedOptions {}

/**
 * Options for reading a single ontology by name.
 */
export interface OntologyGetByNameOptions extends OntologyFolderScopedOptions {}

/**
 * Options for validating artifact content.
 */
export interface OntologyValidateArtifactContentOptions {
  /** Semantic type; required when not inferrable from the media type. */
  type?: OntologyArtifactType;
}

/**
 * An ontology as returned by the SDK.
 */
export interface OntologyGetResponse {
  /** Ontology ID (GUID). */
  id: string;
  /** User-supplied name, unique within its folder. */
  name: string;
  /** Name shown in the UI. */
  displayName: string;
  /** Free-text description. */
  description?: string;
  /** Key (GUID) of the folder the ontology belongs to. */
  folderKey?: string;
  /** Lifecycle state. */
  state: OntologyState;
  /** User who created the ontology. */
  createdBy?: string;
  /** Creation timestamp (ISO 8601). */
  createdTime?: string;
  /** User who last updated the ontology. */
  updatedBy?: string;
  /** Last update timestamp (ISO 8601). */
  updatedTime?: string;
}

/**
 * A single problem found while validating artifact content.
 */
export interface OntologyValidationViolation {
  /** Whether the violation makes the artifact invalid. */
  severity: OntologyValidationSeverity;
  /** Description of the problem. */
  message: string;
}

/**
 * Outcome of validating artifact content.
 */
export interface OntologyValidateArtifactContentResponse {
  /** `false` when any violation has `Error` severity. */
  valid: boolean;
  /** Artifact type the content was validated as. */
  type: OntologyArtifactType;
  /** Problems found; empty when the content is clean. */
  violations: OntologyValidationViolation[];
}

/**
 * Options for listing an ontology's operations.
 */
export interface OntologyGetOperationsOptions extends OntologyFolderScopedOptions {}

/**
 * Options for reading one operation.
 */
export interface OntologyGetOperationOptions extends OntologyFolderScopedOptions {}

/**
 * Options for running an operation.
 */
export interface OntologyInvokeOperationOptions extends OntologyFolderScopedOptions {}

/**
 * One property of an operation's input or output schema.
 */
export interface OntologyOperationSchemaProperty {
  /** JSON Schema type, such as `string`, `number`, `integer`, `boolean` or `array`. */
  type?: string;
  /** JSON Schema format, such as `date` or `date-time`. */
  format?: string;
  /** What the property holds. */
  description?: string;
  /** For an `array` parameter, the type of each value it takes. */
  items?: OntologyOperationSchemaProperty;
}

/**
 * The JSON Schema of an operation's parameters or of the row it answers.
 */
export interface OntologyOperationSchema {
  /** Always `object`. */
  type: string;
  /** Each parameter or column, by name. */
  properties: Record<string, OntologyOperationSchemaProperty>;
  /** The names that must be given (parameters) or are always set (columns). */
  required?: string[];
}

/**
 * An operation deployed with an ontology.
 */
export interface OntologyOperationGetResponse {
  /** Operation name, unique within the ontology. */
  name: string;
  /** Name shown to people. */
  label: string | null;
  /** What the operation does. */
  description: string | null;
  /** Whether it reads or writes records. */
  kind: OntologyOperationKind;
  /** The language it is written in. */
  language: OntologyOperationLanguage;
  /** Its parameters, as JSON Schema; pass them to `invokeOperation()` as `params`. */
  inputSchema: OntologyOperationSchema | null;
  /** What it answers, as JSON Schema: the row of a read, or the `rowsAffected` of a write. */
  outputSchema: OntologyOperationSchema | null;
  /** What the service runs: the compiled script, or the SQL statement. */
  statement: string | null;
  /** The ontology objects a SQL operation writes to. */
  targets: unknown[];
  /** The ontology objects a SQL operation reads. */
  objects: unknown[];
  /** The relationships a SQL operation follows. */
  relationships: unknown[];
}

/**
 * One column of the rows a read answers.
 */
export interface OntologyOperationColumn {
  /** Column name, as the operation declares it. */
  name: string;
  /** Column type, as an XML Schema type such as `xsd:string`, `xsd:decimal` or `xsd:date`; absent when the operation does not declare it. */
  type?: string;
}

/**
 * What a read operation answers when it returns rows.
 */
export interface OntologyInvokeReadOperationResponse {
  /** The columns, in order; absent when the operation declares none. */
  columns?: OntologyOperationColumn[];
  /** The rows, each keyed by column name, exactly as the operation answers them; a null value is left out of its row. */
  rows: Record<string, unknown>[];
  /** How many rows there are. */
  rowCount: number;
  /** Identifier of the run, for support and tracing. */
  traceId: string;
}

/**
 * What a read operation that returns one row answers. No match is a 404, several a 422.
 */
export interface OntologyInvokeReadOneOperationResponse {
  /** The columns, in order; absent when the operation declares none. */
  columns?: OntologyOperationColumn[];
  /** The row, keyed by column name, exactly as the operation answers it; a null value is left out. */
  row: Record<string, unknown>;
  /** Identifier of the run, for support and tracing. */
  traceId: string;
}

/**
 * What a write operation answers.
 */
export interface OntologyInvokeWriteOperationResponse {
  /** How many records the write inserted, updated or deleted. */
  rowsAffected: number;
  /** Identifier of the run, for support and tracing. */
  traceId: string;
}

/**
 * What running an operation answers: rows for a read, one row for a read that returns one,
 * the count of changed records for a write.
 */
export type OntologyInvokeOperationResponse =
  | OntologyInvokeReadOperationResponse
  | OntologyInvokeReadOneOperationResponse
  | OntologyInvokeWriteOperationResponse;
