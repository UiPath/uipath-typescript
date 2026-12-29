/**
 * Maestro Service Endpoints
 */

import { PIMS_BASE, LLMOPS_BASE, INSIGHTS_RTM_BASE } from '../base';

/**
 * Maestro Process Service Endpoints
 */
export const MAESTRO_ENDPOINTS = {
  PROCESSES: {
    GET_ALL: `${PIMS_BASE}/api/v1/processes/summary`,
    GET_SETTINGS: (processKey: string) => `${PIMS_BASE}/api/v1/processes/${processKey}/settings`,
  },
  INSTANCES: {
    GET_ALL: `${PIMS_BASE}/api/v1/instances`,
    GET_BY_ID: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}`,
    GET_ELEMENT_EXECUTIONS: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/element-executions`,
    GET_BPMN: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/bpmn`,
    GET_VARIABLES: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/variables`,
    GET_RESPONSE: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/response`,
    CANCEL: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/cancel`,
    PAUSE: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/pause`,
    RESUME: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/resume`,
    RETRY: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/retry`,
    SEND_MESSAGE: `${PIMS_BASE}/api/v1/instances/messages/send`,
    UPDATE_PRIORITY: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${encodeURIComponent(instanceId)}/priority`,
  },
  INCIDENTS: {
    GET_ALL: `${PIMS_BASE}/api/v1/incidents/summary`,
    GET_BY_PROCESS: (processKey: string) => `${PIMS_BASE}/api/v1/incidents/process/${processKey}`,
    GET_BY_INSTANCE: (instanceId: string) => `${PIMS_BASE}/api/v1/instances/${instanceId}/incidents`,
  },
  TRACES: {
    GET_SPANS: (traceId: string) => `${LLMOPS_BASE}/api/Traces/spans?traceId=${traceId}`,
  },
  BUSINESS_APPS: {
    /** Collection route — POST creates, GET lists. */
    COLLECTION: `${PIMS_BASE}/api/v1/business-apps`,
    /** Single-app route — GET reads, PUT replaces, DELETE removes. */
    BY_ID: (businessAppId: string) => `${PIMS_BASE}/api/v1/business-apps/${businessAppId}`,
  },
  CASES: {
    GET_CASE_JSON: (instanceId: string) => `${PIMS_BASE}/api/v1/cases/${instanceId}/case-json`,
    GET_ELEMENT_EXECUTIONS: (instanceId: string) => `${PIMS_BASE}/api/v1/element-executions/case-instances/${instanceId}`,
    REOPEN: (instanceId: string) => `${PIMS_BASE}/api/v1/cases/${instanceId}/reopen`,
  },
  /** Case App routes, authorized by Case persona grants rather than folder permissions unless noted. */
  CASE_APP: {
    GET_ALL: `${PIMS_BASE}/api/v3/caseapp/instances`,
    GET_BY_ID: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${encodeURIComponent(instanceId)}`,
    SEND_MESSAGE: `${PIMS_BASE}/api/v3/caseapp/instances/messages/send`,
    GET_STAGES: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/stages`,
    GET_SLA_SUMMARY: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/sla-summary`,
    GET_CASE_JSON: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/case-json`,
    GET_ELEMENT_EXECUTIONS: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/element-executions`,
    GET_INCIDENTS: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/incidents`,
    GET_ADHOC_TASKS: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/tasks/adhoc`,
    TRIGGER_TASK: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/tasks/trigger`,
    SELECT_STAGE: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/stages/select`,
    CLOSE: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/close`,
    REOPEN: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${instanceId}/reopen`,
    UPDATE_PRIORITY: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${encodeURIComponent(instanceId)}/priority`,
    GET_CASE_STATUS: (instanceId: string) => `${PIMS_BASE}/api/v3/caseapp/instances/${encodeURIComponent(instanceId)}/case-status`,
    /** Exists on v1 only, authorized by the folder's app permissions */
    GET_VARIABLES: (instanceId: string) => `${PIMS_BASE}/api/v1/caseapp/instances/${encodeURIComponent(instanceId)}/variables`,
  },
  INSIGHTS: {
    /** SLA summary for case instances */
    SLA_SUMMARY: `${INSIGHTS_RTM_BASE}/caseManagement/slaSummary`,
    /** Stages summary for case instances */
    STAGES_SUMMARY: `${INSIGHTS_RTM_BASE}/caseManagement/stages`,
    /** Top processes ranked by run count */
    TOP_PROCESSES_BY_RUN_COUNT: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/TopProcessesByRunCount`,
    /** Top processes ranked by failure count */
    TOP_PROCESSES_WITH_FAILURE: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/TopProcesseswithFailure`,
    /** Top elements ranked by failure count */
    TOP_ELEMENTS_WITH_FAILURE: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/TopElementswithFailure`,
    /** Instance status aggregated by date for time-series charts */
    INSTANCE_STATUS_BY_DATE: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/InstanceStatusByDate`,
    /** Top processes ranked by total duration */
    TOP_PROCESSES_BY_DURATION: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/TopProcessesByDuration`,
    /** Instance stats (counts by status + duration percentiles) */
    INSTANCE_COUNT_BY_STATUS: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/InstanceCountByStatus`,
    /** Element count by status for agentic instances (process and case) */
    ELEMENT_COUNT_BY_STATUS: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/ElementCountByStatus`,
    /** Incident counts aggregated by time bucket for time-series charts */
    INCIDENTS_BY_TIME_WINDOW: `${INSIGHTS_RTM_BASE}/agenticInstanceStatus/IncidentsByTimeWindow`,
    /** Case management explore query over case and element runs */
    CASE_EXPLORE: `${INSIGHTS_RTM_BASE}/api/v1/standalone-query/CaseManagementExplore`,
    /** Variables tracked for a process, per published version */
    CUSTOM_VARIABLE_LIST: `${INSIGHTS_RTM_BASE}/agenticCustomVariables/AgenticCustomVariableList`,
  },
} as const;
