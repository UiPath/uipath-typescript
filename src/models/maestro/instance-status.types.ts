/**
 * Instance Status Types
 * Shared by Maestro process instances and case instances
 */

/**
 * Instance status values for case instances and process instances
 */
export enum InstanceStatus {
  /** Instance status not yet populated by the backend */
  UNKNOWN = '',
  CANCELLED = 'Cancelled',
  CANCELING = 'Canceling',
  COMPLETED = 'Completed',
  FAULTED = 'Faulted',
  PAUSED = 'Paused',
  PAUSING = 'Pausing',
  PENDING = 'Pending',
  RESUMING = 'Resuming',
  RETRYING = 'Retrying',
  RUNNING = 'Running',
  UPGRADING = 'Upgrading'
}
