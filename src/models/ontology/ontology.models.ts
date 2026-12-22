import type {
  OntologyGetResponse,
  OntologyValidateArtifactContentResponse,
  OntologyValidateArtifactContentOptions,
  OntologyGetAllOptions,
  OntologyGetByIdOptions,
  OntologyGetByNameOptions,
  OntologyGetOperationsOptions,
  OntologyGetOperationOptions,
  OntologyInvokeOperationOptions,
  OntologyInvokeOperationResponse,
  OntologyOperationGetResponse,
} from './ontology.types';
import type { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '@/utils/pagination/types';

/**
 *
 * @experimental
 *
 * /// warning
 * Preview: This service is experimental and may change or be removed in future releases.
 * ///
 *
 * Read-only access to deployed UiPath Ontologies and stateless validation of
 * ontology artifact content. Ontologies are authored as solution resources, so
 * the SDK does not create, change or delete them.
 */
export interface OntologyServiceModel {
  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Lists ontologies across every folder, or in one folder when `folderKey` or `folderPath`
   * is given, with optional search, state filter and pagination. Without pagination options,
   * every ontology is returned.
   *
   * Each ontology includes its name, display name, lifecycle state, folder and audit fields.
   *
   * @param options - Optional folder (omit to list every folder), search, state filter and pagination options
   * @returns Promise resolving to the {@link OntologyGetResponse} list, or a paginated response when pagination options are provided
   *
   * @example
   * ```typescript
   * import { Ontologies, OntologyState } from '@uipath/uipath-typescript/ontologies';
   *
   * const ontologies = new Ontologies(sdk);
   *
   * // Get all, across every folder
   * const all = await ontologies.getAll();
   *
   * // In one folder
   * const inFolder = await ontologies.getAll({ folderKey: '<folderKey>' });
   *
   * // In one folder, by its path
   * const byPath = await ontologies.getAll({ folderPath: 'Shared/Finance' });
   *
   * // Search by name
   * const filtered = await ontologies.getAll({ search: 'ecommerce' });
   *
   * // Only deployed ontologies
   * const deployed = await ontologies.getAll({ state: OntologyState.Deployed });
   *
   * // Paginated
   * const page = await ontologies.getAll({ pageSize: 10 });
   * if (page.hasNextPage) {
   *   const next = await ontologies.getAll({ cursor: page.nextCursor });
   * }
   * ```
   */
  getAll<T extends OntologyGetAllOptions>(options?: T): Promise<T extends HasPaginationOptions<T> ? PaginatedResponse<OntologyGetResponse> : NonPaginatedResponse<OntologyGetResponse>>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a single ontology by its ID.
   *
   * First, get ontology IDs with `ontologies.getAll()`.
   *
   * @param id - Ontology ID (GUID)
   * @param options - Optional folder to read from (`folderKey` or `folderPath`; a key wins); defaults to the configured folder
   * @returns Promise resolving to the {@link OntologyGetResponse}, including the key of the folder it belongs to
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getById('<ontologyId>');
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getById('<ontologyId>', { folderKey: '<folderKey>' });
   * console.log(ontology.state, ontology.folderKey);
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getById('<ontologyId>', { folderPath: 'Shared/Finance' });
   * ```
   */
  getById(id: string, options?: OntologyGetByIdOptions): Promise<OntologyGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets a single ontology by its name.
   *
   * In an app deployed with a solution, the name is redirected to the ontology the
   * solution's resource overrides point to, so code can use the design-time name. An
   * override that names a folder path reads from that folder.
   *
   * @param name - Ontology name (case-sensitive)
   * @param options - Optional folder to read from (`folderKey` or `folderPath`; a key wins); defaults to the configured folder
   * @returns Promise resolving to the {@link OntologyGetResponse}, including the key of the folder it belongs to
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getByName('<ontologyName>');
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getByName('<ontologyName>', { folderKey: '<folderKey>' });
   * console.log(ontology.id, ontology.state);
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const ontology = await ontologies.getByName('<ontologyName>', { folderPath: 'Shared/Finance' });
   * ```
   */
  getByName(name: string, options?: OntologyGetByNameOptions): Promise<OntologyGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Validates artifact content without an ontology and without storing anything.
   *
   * Invalid content does not throw; check `valid` and `violations` in the result.
   *
   * @param fileName - Artifact filename (extension required, e.g. `po-shapes.ttl`)
   * @param content - Raw artifact content to validate
   * @param mediaType - MIME type of the content (e.g. `text/turtle`)
   * @param options - Optional semantic type hint
   * @returns Promise resolving to the {@link OntologyValidateArtifactContentResponse}, including any violations
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const result = await ontologies.validateArtifactContent('<fileName>.owl', '<content>', 'text/owl-functional');
   * console.log(result.valid);
   * ```
   *
   * @example
   * ```typescript
   * import { Ontologies, OntologyArtifactType } from '@uipath/uipath-typescript/ontologies';
   *
   * const ontologies = new Ontologies(sdk);
   * const result = await ontologies.validateArtifactContent(
   *   'po-shapes.ttl',
   *   '@prefix sh: … ',
   *   'text/turtle',
   *   { type: OntologyArtifactType.Constraints }
   * );
   * if (!result.valid) {
   *   result.violations.forEach(v => console.error(v.severity, v.message));
   * }
   * ```
   */
  validateArtifactContent(fileName: string, content: string, mediaType: string, options?: OntologyValidateArtifactContentOptions): Promise<OntologyValidateArtifactContentResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Lists the operations deployed with an ontology.
   *
   * Each operation includes its name, label, description, kind (read or write), language, and the
   * JSON Schema of its parameters and of the rows a read answers.
   *
   * In an app deployed with a solution, the ontology name is redirected to the ontology the
   * solution's resource overrides point to, and an override that names a folder path reads from
   * that folder instead of the one given.
   *
   * First, get ontology names with `ontologies.getAll()`.
   *
   * @param ontologyName - Name of the ontology
   * @param options - Optional folder to read from (`folderKey` or `folderPath`; a key wins); defaults to the configured folder
   * @returns Promise resolving to the {@link OntologyOperationGetResponse} list
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const operations = await ontologies.getOperations('<ontologyName>');
   * ```
   *
   * @example
   * ```typescript
   * import { Ontologies, OntologyOperationKind } from '@uipath/uipath-typescript/ontologies';
   *
   * const ontologies = new Ontologies(sdk);
   * const operations = await ontologies.getOperations('<ontologyName>', { folderPath: 'Shared/Finance' });
   * const reads = operations.filter((operation) => operation.kind === OntologyOperationKind.Read);
   * ```
   */
  getOperations(ontologyName: string, options?: OntologyGetOperationsOptions): Promise<OntologyOperationGetResponse[]>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Gets one operation deployed with an ontology.
   *
   * Returns its name, label, description, kind, language, and the JSON Schema of its parameters
   * and of the rows a read answers. First, get operation names with `ontologies.getOperations()`.
   *
   * In an app deployed with a solution, the ontology name is redirected to the ontology the
   * solution's resource overrides point to, and an override that names a folder path reads from
   * that folder instead of the one given.
   *
   * @param ontologyName - Name of the ontology
   * @param operationName - Name of the operation
   * @param options - Optional folder to read from (`folderKey` or `folderPath`; a key wins); defaults to the configured folder
   * @returns Promise resolving to the {@link OntologyOperationGetResponse}
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const operation = await ontologies.getOperation('<ontologyName>', '<operationName>');
   * console.log(operation.kind, operation.inputSchema);
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const operation = await ontologies.getOperation('<ontologyName>', '<operationName>', { folderKey: '<folderKey>' });
   * ```
   */
  getOperation(ontologyName: string, operationName: string, options?: OntologyGetOperationOptions): Promise<OntologyOperationGetResponse>;

  /**
   *
   * @experimental
   *
   * /// warning
   * Preview: This method is experimental and may change or be removed in future releases.
   * ///
   *
   * Runs an operation deployed with an ontology, as the signed-in caller, and returns its answer.
   *
   * A read answers `columns`, `rows` (each row keyed by column name) and `rowCount`; a write answers
   * `rowsAffected`, the number of records it inserted, updated or deleted. Both include a `traceId`.
   * A write changes the folder's real records. The parameters an operation takes are in the
   * `inputSchema` of `ontologies.getOperation()`. Tell the two answers apart by their fields, as
   * the examples show.
   *
   * In an app deployed with a solution, the ontology name is redirected to the ontology the
   * solution's resource overrides point to, and an override that names a folder path runs the
   * operation in that folder instead of the one given; a write then changes that folder's records.
   *
   * @param ontologyName - Name of the ontology
   * @param operationName - Name of the operation
   * @param params - The operation's parameters, by name; omit for an operation that takes none
   * @param options - Optional folder to run in (`folderKey` or `folderPath`; a key wins); defaults to the configured folder
   * @returns Promise resolving to the {@link OntologyInvokeOperationResponse}: an {@link OntologyInvokeReadOperationResponse} for a read, an {@link OntologyInvokeReadOneOperationResponse} for a read that returns one row, an {@link OntologyInvokeWriteOperationResponse} for a write
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const answer = await ontologies.invokeOperation('<ontologyName>', '<operationName>');
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const answer = await ontologies.invokeOperation(
   *   'SourceToPay',
   *   'unpaidInvoices',
   *   { supplierId: 'SUP-014' },
   *   { folderPath: 'Shared/Finance' }
   * );
   * if ('rows' in answer) {
   *   for (const row of answer.rows) {
   *     console.log(row.invoiceId, row.amount);
   *   }
   * }
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * // An operation that returns one row answers it as `row`; no match is a 404, several a 422.
   * const answer = await ontologies.invokeOperation('SourceToPay', 'invoiceById', { invoiceId: 'INV-30001' });
   * if ('row' in answer) {
   *   console.log(answer.row.status);
   * }
   * ```
   *
   * @example
   * ```typescript
   * const ontologies = new Ontologies(sdk);
   * const answer = await ontologies.invokeOperation(
   *   'SourceToPay',
   *   'escalateStaleExceptions',
   *   { exceptionId: 'TEX-0011', asOf: '2026-12-01' },
   *   { folderKey: '<folderKey>' }
   * );
   * if ('rowsAffected' in answer) {
   *   console.log(answer.rowsAffected);
   * }
   * ```
   */
  invokeOperation<TParams extends object = Record<string, unknown>>(
    ontologyName: string,
    operationName: string,
    params?: TParams,
    options?: OntologyInvokeOperationOptions
  ): Promise<OntologyInvokeOperationResponse>;
}
