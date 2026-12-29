/**
 * Internal types for Maestro Cases
 * These types are used internally by the cases service
 */

/**
 * Process type enum for filtering
 */
export enum ProcessType {
  CaseManagement = 'CaseManagement'
}

/** Variable definitions response as the API sends it */
export interface RawCaseGetVariableDefinitionsResponse {
  processes?: {
    processKey: string;
    packageVersion: string;
    eventTimeUtc: string;
    variables: Record<string, { variableType: string; elementId: string }> | null;
  }[] | null;
}
