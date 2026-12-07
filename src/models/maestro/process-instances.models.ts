import type {
  RawProcessInstanceGetResponse,
  ProcessInstanceGetAllWithPaginationOptions,
  ProcessInstanceOperationOptions,
  ProcessInstanceOperationResponse,
  ProcessInstanceExecutionHistoryResponse,
  BpmnXmlString,
  ProcessInstanceGetVariablesResponse,
  ProcessInstanceGetVariablesOptions,
  ProcessInstanceGetResponseResponse
} from './process-instances.types';
import type { ProcessIncidentGetResponse } from './process-incidents.types';
import { OperationResponse } from '../common/types';
import { PaginatedResponse, NonPaginatedResponse, HasPaginationOptions } from '../../utils/pagination';

/**
 * Service for managing UiPath Maestro Process instances
 *
 * Maestro process instances are the running instances of Maestro processes. [UiPath Maestro Process Instances Guide](https://docs.uipath.com/maestro/automation-cloud/latest/user-guide/all-instances-view)
 *
 * ### Usage
 *
 * Prerequisites: Initialize the SDK first - see [Getting Started](/uipath-typescript/getting-started/#import-initialize)
 *
 * ```typescript
 * import { ProcessInstances } from '@uipath/uipath-typescript/maestro-processes';
 *
 * const processInstances = new ProcessInstances(sdk);
 * const allInstances = await processInstances.getAll();
 * ```
 */
export interface ProcessInstancesServiceModel {
  /**
   * Get all process instances with optional filtering and pagination
   * 
   * The method returns either:
   * - A NonPaginatedResponse with items array (when no pagination parameters are provided)
   * - A PaginatedResponse with navigation cursors (when any pagination parameter is provided)
   * 
   * @param options Query parameters for filtering instances and pagination
   * @returns Promise resolving to either an array of process instances NonPaginatedResponse<ProcessInstanceGetResponse> or a PaginatedResponse<ProcessInstanceGetResponse> when pagination options are used.
   * {@link ProcessInstanceGetResponse}
   * @example
   * ```typescript
   * // Get all instances (non-paginated)
   * const instances = await processInstances.getAll();
   *
   * // Cancel faulted instances using methods directly on instances
   * for (const instance of instances.items) {
   *   if (instance.latestRunStatus === 'Faulted') {
   *     await instance.cancel({ comment: 'Cancelling faulted instance' });
   *   }
   * }
   *
   * // With filtering
   * const filteredInstances = await processInstances.getAll({
   *   processKey: 'MyProcess'
   * });
   *
   * // First page with pagination
   * const page1 = await processInstances.getAll({ pageSize: 10 });
   *
   * // Navigate using cursor
   * if (page1.hasNextPage) {
   *   const page2 = await processInstances.getAll({ cursor: page1.nextCursor });
   * }
   * ```
   */
  getAll<T extends ProcessInstanceGetAllWithPaginationOptions = ProcessInstanceGetAllWithPaginationOptions>(
    options?: T
  ): Promise<
    T extends HasPaginationOptions<T>
      ? PaginatedResponse<ProcessInstanceGetResponse>
      : NonPaginatedResponse<ProcessInstanceGetResponse>
  >;

  /**
   * Get a process instance by ID with operation methods (cancel, pause, resume, retry)
   * @param id The ID of the instance to retrieve
   * @param folderKey The folder key for authorization
   * @returns Promise resolving to a process instance
   * {@link ProcessInstanceGetResponse}
   * @example
   * ```typescript
   * // Get a specific process instance
   * const instance = await processInstances.getById(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Access instance properties
   * console.log(`Status: ${instance.latestRunStatus}`);
   * ```
   */
  getById(id: string, folderKey: string): Promise<ProcessInstanceGetResponse>;

  /**
   * Get execution history (spans) for a process instance
   * @param instanceId The ID of the instance to get history for
   * @param folderKey The folder key for authorization
   * @returns Promise resolving to execution history
   * {@link ProcessInstanceExecutionHistoryResponse}
   * @example
   * ```typescript
   * // Get execution history for a process instance
   * const history = await processInstances.getExecutionHistory(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Analyze execution timeline
   * history.forEach(span => {
   *   console.log(`Activity: ${span.name}`);
   *   console.log(`Start: ${span.startedTime}`);
   *   console.log(`End: ${span.endTime}`);
   * });
   * ```
   */
  getExecutionHistory(instanceId: string, folderKey: string): Promise<ProcessInstanceExecutionHistoryResponse[]>;

  /**
   * Get BPMN XML file for a process instance
   * @param instanceId The ID of the instance to get BPMN for
   * @param folderKey The folder key for authorization
   * @returns Promise resolving to BPMN XML file
   * {@link BpmnXmlString}
   * @example
   * ```typescript
   * // Get BPMN XML for a process instance
   * const bpmnXml = await processInstances.getBpmn(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Render BPMN diagram in frontend using bpmn-js
   * import BpmnViewer from 'bpmn-js/lib/Viewer';
   *
   * const viewer = new BpmnViewer({
   *   container: '#bpmn-diagram'
   * });
   *
   * await viewer.importXML(bpmnXml);
   *
   * // Zoom to fit the diagram
   * viewer.get('canvas').zoom('fit-viewport');
   * ```
   */
  getBpmn(instanceId: string, folderKey: string): Promise<BpmnXmlString>;

  /**
   * Cancel a process instance
   * @param instanceId The ID of the instance to cancel
   * @param folderKey The folder key for authorization
   * @param options Optional cancellation options with comment
   * @returns Promise resolving to operation result with instance data
   * @example
   * ```typescript
   * // Cancel a process instance
   * const result = await processInstances.cancel(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Or using instance method
   * const instance = await processInstances.getById(
   *   <instanceId>,
   *   <folderKey>
   * );
   * const result = await instance.cancel();
   *
   * console.log(`Cancelled: ${result.success}`);
   *
   * // Cancel with a comment
   * const resultWithComment = await instance.cancel({
   *   comment: 'Cancelling due to invalid input data'
   * });
   *
   * if (resultWithComment.success) {
   *   console.log(`Instance ${resultWithComment.data.instanceId} status: ${resultWithComment.data.status}`);
   * }
   * ```
   */
  cancel(instanceId: string, folderKey: string, options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Pause a process instance
   * @param instanceId The ID of the instance to pause
   * @param folderKey The folder key for authorization
   * @param options Optional pause options with comment
   * @returns Promise resolving to operation result with instance data
   */
  pause(instanceId: string, folderKey: string, options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>

  /**
   * Resume a process instance
   * @param instanceId The ID of the instance to resume
   * @param folderKey The folder key for authorization
   * @param options Optional resume options with comment
   * @returns Promise resolving to operation result with instance data
   */
  resume(instanceId: string, folderKey: string, options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Retry a faulted process instance
   *
   * Re-runs the failed elements of the instance (and the elements that follow) within the
   * same instance, spawning new jobs. Use to recover from transient/flaky failures.
   * @param instanceId The ID of the instance to retry
   * @param folderKey The folder key for authorization
   * @param options Optional retry options with comment
   * @returns Promise resolving to operation result with instance data
   * @example
   * ```typescript
   * // Retry a faulted process instance
   * const result = await processInstances.retry(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Or using instance method
   * const instance = await processInstances.getById(
   *   <instanceId>,
   *   <folderKey>
   * );
   * if (instance.latestRunStatus === 'Faulted') {
   *   const result = await instance.retry({ comment: 'Retrying flaky failure' });
   *   console.log(`Retried: ${result.success}`);
   * }
   * ```
   */
  retry(instanceId: string, folderKey: string, options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Get global variables for a process instance
   * 
   * @param instanceId The ID of the instance to get variables for
   * @param folderKey The folder key for authorization
   * @param options Optional options including parentElementId to filter by parent element
   * @returns Promise resolving to variables response with elements and globals
   * {@link ProcessInstanceGetVariablesResponse}
   * @example
   * ```typescript
   * // Get all variables for a process instance
   * const variables = await processInstances.getVariables(
   *   <instanceId>,
   *   <folderKey>
   * );
   *
   * // Access global variables
   * console.log('Global variables:', variables.globalVariables);
   *
   * // Iterate through global variables with metadata
   * variables.globalVariables?.forEach(variable => {
   *   console.log(`Variable: ${variable.name} (${variable.id})`);
   *   console.log(`  Type: ${variable.type}`);
   *   console.log(`  Element: ${variable.elementId}`);
   *   console.log(`  Value: ${variable.value}`);
   * });
   *
   * // Get variables for a specific parent element
   * const elementVariables = await processInstances.getVariables(
   *   <instanceId>,
   *   <folderKey>,
   *   { parentElementId: <parentElementId> }
   * );
   * ```
   */
  getVariables(instanceId: string, folderKey: string, options?: ProcessInstanceGetVariablesOptions): Promise<ProcessInstanceGetVariablesResponse>;

  /**
   * Get incidents for a process instance
   * 
   * @param instanceId The ID of the instance to get incidents for
   * @param folderKey The folder key for authorization
   * @returns Promise resolving to array of incidents for the processinstance
   * {@link ProcessIncidentGetResponse}
   * @example
   * ```typescript
   * // Get incidents for a specific instance
   * const incidents = await processInstances.getIncidents('<instanceId>', '<folderKey>');
   *
   * // Access process incident details
   * for (const incident of incidents) {
   *   console.log(`Element: ${incident.incidentElementActivityName} (${incident.incidentElementActivityType})`);
   *   console.log(`Severity: ${incident.incidentSeverity}`);
   *   console.log(`Error: ${incident.errorMessage}`);
   * }
   * ```
   */
  getIncidents(instanceId: string, folderKey: string): Promise<ProcessIncidentGetResponse[]>;

  /**
   * Get the response a process instance returns to the user who started it
   *
   * Returns the instance status and the response the process author chose to return. Only the user
   * who started the instance can read it, and no folder key is needed. For any other user the call
   * fails with a not found error, the same as for an unknown instance. A not found error right
   * after the instance starts can be temporary, so retry it for a short time.
   *
   * The call needs the access token of a signed-in user. Personal access tokens and
   * client-credentials tokens are rejected.
   *
   * The response is null until the instance produces one, and can stay null for good: when the
   * process defines no response, or the response is not a JSON object or is too large. Poll a few
   * seconds apart with your own timeout, since each waiting call reads all of the instance's
   * element executions. The first response never changes, so stop polling once you have it: a
   * later call can return null again.
   *
   * @internal The endpoint is being rolled out and is not available in every environment yet.
   *
   * @param instanceId The ID of the instance to get the response for
   * @returns Promise resolving to a {@link ProcessInstanceGetResponseResponse} with the instance status and its response
   * @example
   * ```typescript
   * // Get the response of an instance the signed-in user started
   * const result = await processInstances.getResponse('<instanceId>');
   *
   * if (result.response) {
   *   console.log(result.response);
   * } else {
   *   // May stay null: poll again a few seconds later, with a timeout of your own
   *   console.log(`No response, instance is ${result.instanceStatus}`);
   * }
   * ```
   */
  getResponse(instanceId: string): Promise<ProcessInstanceGetResponseResponse>;
}

// Method interface that will be added to process instance objects
export interface ProcessInstanceMethods {
  /**
   * Cancels this process instance
   * 
   * @param options - Optional cancellation options with comment
   * @returns Promise resolving to operation result
   */
  cancel(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Pauses this process instance
   * 
   * @param options - Optional pause options with comment
   * @returns Promise resolving to operation result
   */
  pause(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Resumes this process instance
   * 
   * @param options - Optional resume options with comment
   * @returns Promise resolving to operation result
   */
  resume(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Retries this faulted process instance
   *
   * @param options - Optional retry options with comment
   * @returns Promise resolving to operation result
   */
  retry(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>>;

  /**
   * Gets incidents for this process instance
   * 
   * @returns Promise resolving to array of incidents for this instance
   */
  getIncidents(): Promise<ProcessIncidentGetResponse[]>;
   
  /**
   * Gets execution history (spans) for this process instance
   *
   * @returns Promise resolving to execution history
   */
  getExecutionHistory(): Promise<ProcessInstanceExecutionHistoryResponse[]>;

  /**
   * Gets BPMN XML file for this process instance
   *
   * @returns Promise resolving to BPMN XML file
   */
  getBpmn(): Promise<BpmnXmlString>;

  /**
   * Gets global variables for this process instance
   *
   * @param options - Optional options including parentElementId to filter by parent element
   * @returns Promise resolving to variables response with elements and globals
   */
  getVariables(options?: ProcessInstanceGetVariablesOptions): Promise<ProcessInstanceGetVariablesResponse>;
}

// Combined type for process instance data with methods
export type ProcessInstanceGetResponse = RawProcessInstanceGetResponse & ProcessInstanceMethods;

/**
 * Creates methods for a process instance
 * 
 * @param instanceData - The process instance data (response from API)
 * @param service - The process instance service instance
 * @returns Object containing process instance methods
 */
function createProcessInstanceMethods(instanceData: RawProcessInstanceGetResponse, service: ProcessInstancesServiceModel): ProcessInstanceMethods {
  return {
    async cancel(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.cancel(instanceData.instanceId, instanceData.folderKey, options);
    },
    
    async pause(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.pause(instanceData.instanceId, instanceData.folderKey, options);
    },

    async resume(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');
      
      return service.resume(instanceData.instanceId, instanceData.folderKey, options);
    },

    async retry(options?: ProcessInstanceOperationOptions): Promise<OperationResponse<ProcessInstanceOperationResponse>> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.retry(instanceData.instanceId, instanceData.folderKey, options);
    },

    async getIncidents(): Promise<ProcessIncidentGetResponse[]> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');
      
      return service.getIncidents(instanceData.instanceId, instanceData.folderKey);
    },

    async getExecutionHistory(): Promise<ProcessInstanceExecutionHistoryResponse[]> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.getExecutionHistory(instanceData.instanceId, instanceData.folderKey);
    },

    async getBpmn(): Promise<BpmnXmlString> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.getBpmn(instanceData.instanceId, instanceData.folderKey);
    },

    async getVariables(options?: ProcessInstanceGetVariablesOptions): Promise<ProcessInstanceGetVariablesResponse> {
      if (!instanceData.instanceId) throw new Error('Process instance ID is undefined');
      if (!instanceData.folderKey) throw new Error('Process instance folder key is undefined');

      return service.getVariables(instanceData.instanceId, instanceData.folderKey, options);
    }
  };
}

/**
 * Creates an actionable process instance by combining API process instance data with operational methods.
 * 
 * @param instanceData - The process instance data from API
 * @param service - The process instance service instance
 * @returns A process instance object with added methods
 */
export function createProcessInstanceWithMethods(
  instanceData: RawProcessInstanceGetResponse, 
  service: ProcessInstancesServiceModel
): ProcessInstanceGetResponse {
  const methods = createProcessInstanceMethods(instanceData, service);
  return Object.assign({}, instanceData, methods) as ProcessInstanceGetResponse;
}