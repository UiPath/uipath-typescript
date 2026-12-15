/**
 * Maestro service test constants
 * Maestro-specific constants only
 */

import { EscalationTriggerType } from '../../../src/models/maestro/case-instances.types';
import { InstanceFinalStatus } from '../../../src/models/maestro/insights.types';

export const MAESTRO_TEST_CONSTANTS = {
  // Maestro-specific identifiers
  PROCESS_KEY: 'TestProcess',
  PACKAGE_ID: 'TestPackage',
  PACKAGE_KEY: 'package-1',
  FOLDER_KEY: 'test-folder-key',
  INSTANCE_ID: 'instance-123',
  RUN_ID: 'run-1',
  PACKAGE_VERSION: '1.0.0',
  MANUAL_SOURCE: 'Manual',
  ATTRIBUTES: '{"key": "value"}',
  
  // Maestro-specific test data
  INSTANCE_DISPLAY_NAME: 'Test Instance',
  STARTED_BY_USER: 'user1',
  CREATOR_USER_KEY: 'user1',
  
  SPAN_ID: 'span-1',
  TRACE_ID: 'trace-1',
  ACTIVITY_NAME: 'Activity1',
  

  PARENT_ELEMENT_ID: 'parent-1',

  ERROR_CODE: 'TestError',

  CANCEL_COMMENT: 'Cancelling instance',

  // Response an instance returns to the user who started it
  INSTANCE_RESPONSE: { OrderId: 42, Nested: { CustomerName: 'Test' } },
  ERROR_INSTANCE_NOT_FOUND: 'Instance was not found',

  START_TIME: '2023-01-01T10:00:00Z',
  END_TIME: '2023-01-01T10:05:00Z',

  PROCESS_KEY_2: 'process-2',
  PACKAGE_ID_2: 'package-2',
  CUSTOM_PROCESS_KEY: 'custom-process',
  CUSTOM_PACKAGE_ID: 'custom-package',
  OTHER_PROPERTY: 'value',

  // Variable types
  VARIABLE_TYPE: 'string',

  // BPMN element constants
  START_EVENT_ID: 'start1',
  START_EVENT_NAME: 'Start',
  VARIABLE_ID: 'var1',
  VARIABLE_NAME: 'Input Variable',
  VARIABLE_VALUE: 'test value',

  // Case-specific constants
  CASE_PROCESS_KEY: 'CaseManagement.TestCase',
  CASE_PACKAGE_ID: 'CaseManagement.TestCase',
  CASE_NAME: 'Test Case',
  CASE_INSTANCE_ID: 'case-instance-123',
  CASE_TYPE: 'Test Case Type',
  CASE_TITLE: 'Test Case Title',
  CASE_SUMMARY: 'Test case summary',
  CASE_STAGE_ID: 'stage-1',
  CASE_STAGE_NAME: 'Test Stage',
  CASE_TASK_ID: 'task-1',
  CASE_TASK_NAME: 'Test Task',
  CASE_ELEMENT_ID: 'element-1',
  CASE_MESSAGE_STAGE_NAME: 'Review',
  CASE_MESSAGE_REFERENCE: 'case-case-instance-123-CaseWaitForUser_StageSelection_stage-1',
  ERROR_SEND_MESSAGE_FAILED: 'Failed to send message',
  
  // Task-related constants
  TASK_TYPE_RPA: 'rpa',
  TASK_STATUS_COMPLETED: 'Completed',
  TASK_STATUS_PENDING: 'Pending',
  TASK_STATUS_PAUSED: 'Paused',
  TASK_TITLE_1: 'Task 1',
  TASK_TITLE_2: 'Task 2',
  
  // SLA constants
  SLA_LENGTH_24_HOURS: 24,
  SLA_DURATION_HOURS: 'h',
  SLA_DURATION_DAYS: 'd',
  SLA_COUNT_14_DAYS: 14,
  SLA_COUNT_30_MINUTES: 30,
  SLA_DURATION_MINUTES: 'min',
  SLA_RULE_DEFAULT_ID: 'slag1BY1Rio',
  SLA_RULE_DEFAULT_NAME: 'Default SLA',
  SLA_RULE_DEFAULT_EXPRESSION: '=js:true',
  SLA_RULE_CONDITIONAL_ID: 'slaCond1',
  SLA_RULE_CONDITIONAL_NAME: 'Conditional SLA 1',
  SLA_RULE_CONDITIONAL_EXPRESSION: '=js:vars.priority == "High"',
  
  // Binding constants
  BINDING_ID: 'binding-1',
  BINDING_DEFAULT_RESOLVED: 'Resolved Task Name',
  
  // Node type constants
  NODE_TYPE_STAGE: 'Stage',
  
  // SLA Escalation constants
  SLA_TRIGGER_TYPE_BREACHED: 'sla-breached',
  SLA_ACTION_TYPE_NOTIFICATION: 'notification',
  SLA_RECIPIENT_SCOPE_USER: 'User',
  SLA_RECIPIENT_TARGET: '6917d827-6035-4e81-9d29-3ac9372c8a24',
  
  // Case App constants
  CASE_APP_SECTION_ID_1: 'section-1',
  CASE_APP_SECTION_ID_2: 'section-2',
  CASE_APP_OVERVIEW_TITLE: 'Overview 1',
  CASE_APP_OVERVIEW_DETAILS: 'Details 1',
  CASE_APP_OVERVIEW_TITLE_2: 'Overview 2',
  CASE_APP_OVERVIEW_DETAILS_2: 'Details 2',
  
  // Test operation constants
  TEST_COMMENT: 'Test comment',
  
  // Package name constants for testing name extraction
  PACKAGE_NAME_WITH_PREFIX: 'CaseManagement.Test-Case-Process',
  PACKAGE_NAME_WITHOUT_PREFIX: 'RegularPackageName',
  
  // Expected extracted names
  EXTRACTED_NAME_WITH_PREFIX: 'Test Case Process',
  EXTRACTED_NAME_WITHOUT_PREFIX: 'RegularPackageName',
  EXTRACTED_NAME_DEFAULT: 'TestCase',

  // Top run count constants
  RUN_COUNT_PROCESS_1: 5,
  RUN_COUNT_PROCESS_2: 3,
  RUN_COUNT_CASE: 10,

  // Top faulted count constants
  FAULTED_COUNT_PROCESS_1: 2626,
  FAULTED_COUNT_PROCESS_2: 508,
  FAULTED_COUNT_CASE: 87,

  // Top element failure count constants
  ELEMENT_NAME_1: 'Get Email',
  ELEMENT_TYPE_1: 'ReceiveTask',
  ELEMENT_FAILED_COUNT_1: 5,
  ELEMENT_NAME_2: 'RPA Workflow',
  ELEMENT_TYPE_2: 'ServiceTask',
  ELEMENT_FAILED_COUNT_2: 3,

  // Top duration constants (milliseconds)
  DURATION_PROCESS_1: 1058190698729,
  DURATION_PROCESS_2: 749919406366,
  DURATION_CASE: 628845382152,

  // Element stats mock responses
  MOCK_ELEMENT_STATS: [
    {
      elementId: 'Event_start',
      successCount: 2,
      failCount: 0,
      terminatedCount: 0,
      pausedCount: 0,
      inProgressCount: 0,
      minDurationMs: 763,
      maxDurationMs: 946,
      avgDurationMs: 855,
      p50DurationMs: 855,
      p95DurationMs: 937,
      p99DurationMs: 944
    },
    {
      elementId: 'Activity_kHklPW',
      successCount: 2,
      failCount: 1,
      terminatedCount: 0,
      pausedCount: 0,
      inProgressCount: 0,
      minDurationMs: 683,
      maxDurationMs: 1129,
      avgDurationMs: 906,
      p50DurationMs: 906,
      p95DurationMs: 1107,
      p99DurationMs: 1125
    }
  ],

  // Instance stats mock response
  MOCK_INSTANCE_STATS: {
    countOfAllInstances: 276,
    countOfRunning: 0,
    countOfTransitioning: 1,
    countOfPaused: 0,
    countOfFaulted: 0,
    countOfCompleted: 275,
    countOfCancelled: 0,
    countOfDeleted: 0,
    avgDurationMs: 3992314,
    minDurationMs: 763,
    maxDurationMs: 8702314,
    p50DurationMs: 3500000,
    p95DurationMs: 6500000,
    p99DurationMs: 8000000
  },

  // SLA Summary constants
  SLA_CASE_INSTANCE_ID: '1238b9c9-37b6-4a69-bb67-042548d05c77',
  SLA_CASE_INSTANCE_ID_2: '15a1332a-5261-4b58-bbca-f847fa6c49de',
  SLA_EXTERNAL_ID: 'CASE-48322321',
  SLA_CASE_NAME: 'Agentic Case',
  SLA_DUE_TIME: '5/8/2026 11:20:17 AM',
  SLA_ESCALATION_RULE_INDEX: '0',
  SLA_ESCALATION_RULE_TYPE: EscalationTriggerType.NONE,
  SLA_LAST_MODIFIED_TIME: '4/28/2026 11:20:17 AM',
  ERROR_SLA_SUMMARY_FAILED: 'Failed to fetch SLA summary',

  // Stages SLA Summary constants
  STAGE_SLA_ELEMENT_ID: 'stage_1',
  STAGE_SLA_STAGE_NAME: 'Stage 1',
  STAGE_SLA_LATEST_STATUS: 'InProgress',
  STAGE_SLA_LATEST_STATUS_COMPLETED: 'Completed',
  ERROR_STAGES_SLA_SUMMARY_FAILED: 'Failed to fetch stages SLA summary',

  // Insights InstanceStatusTimeline constants
  INSIGHTS_STATUS_COMPLETED: InstanceFinalStatus.Completed,
  INSIGHTS_STATUS_FAULTED: InstanceFinalStatus.Faulted,
  INSIGHTS_DATE_1: '5/8/2026 12:00:00 AM',
  INSIGHTS_DATE_2: '5/9/2026 12:00:00 AM',
  INSIGHTS_COUNT_2: 2,
  INSIGHTS_COUNT_1: 1,
  ERROR_INSIGHTS_FAILED: 'Failed to fetch instance status by date',

  // Insights IncidentsTimeline constants
  INSIGHTS_INCIDENT_BUCKET_START_1: '2026-05-04T00:00:00',
  INSIGHTS_INCIDENT_BUCKET_END_1: '2026-05-11T00:00:00',
  INSIGHTS_INCIDENT_BUCKET_START_2: '2026-05-11T00:00:00',
  INSIGHTS_INCIDENT_BUCKET_END_2: '2026-05-18T00:00:00',
  INSIGHTS_INCIDENT_COUNT_1: 2,
  INSIGHTS_INCIDENT_COUNT_2: 6,
  ERROR_INCIDENTS_TIMELINE_FAILED: 'Failed to fetch incidents timeline',

  // Execution History constants
  ELEMENT_RUN_ID: 'run-1',
  EXTERNAL_LINK: 'https://test.uipath.com/task/123',
  CASE_JSON_RESPONSE: {
    root: {
      name: 'Test Case Type',
      description: 'Test Case Description',
      caseAppEnabled: true,
      caseAppConfig: {
        caseAppUrl: 'https://test.com',
        caseAppId: 'test-app-id'
      },
      data: {
        uipath: {
          bindings: [
            { id: 'binding-1', name: 'Binding 1', default: 'Default Value 1' },
            { id: 'binding-2', name: 'Binding 2', default: 'Default Value 2' }
          ]
        }
      },
      nodes: [
        {
          id: 'stage-1',
          type: 'stage',
          data: {
            label: 'Test Stage',
            sla: {
              length: 24,
              duration: 'h',
              escalationRule: []
            },
            tasks: [
              [
                {
                  id: 'task-1',
                  elementId: 'element-1',
                  displayName: 'Test Task',
                  type: 'external-agent',
                  data: { name: '=bindings.binding-1' }
                }
              ]
            ]
          }
        }
      ]
    }
  }
} as const;
/** Process incident summary values (`processIncidents.getAll`). */
export const PROCESS_INCIDENT_TEST_CONSTANTS = {
  COUNT: 3,
  ERROR_MESSAGE: 'Activity failed with an unhandled exception',
  FIRST_TIME_UTC: '2000-01-01T00:00:00.000Z',
  ERROR_INCIDENTS_FAILED: 'Failed to fetch incident summary',
} as const;

/** BPMN incident-enrichment values (`BpmnHelpers`). */
export const BPMN_INCIDENT_TEST_CONSTANTS = {
  INSTANCE_ID: 'instance-a',
  OTHER_INSTANCE_ID: 'instance-b',
  FOLDER_KEY: 'folder-key-1',
  TASK_ELEMENT_ID: 'Task_1',
  TASK_ELEMENT_NAME: 'Send invoice',
  TASK_ELEMENT_TYPE: 'Service Task',
  GATEWAY_ELEMENT_ID: 'Gateway_1',
  GATEWAY_ELEMENT_TYPE: 'Exclusive Gateway',
  MISSING_ELEMENT_ID: 'Missing_1',
  ERROR_TIME_UTC: '2000-01-01T00:00:00.000Z',
  ERROR_MESSAGE: 'BPMN fetch failed',
  /** One named task, one gateway with no name, and one tag without an id (skipped). */
  BPMN_XML: '<bpmn:definitions id="Definitions_1"><bpmn:process id="Process_1"><bpmn:serviceTask id="Task_1" name="Send invoice" /><bpmn:exclusiveGateway id="Gateway_1"></bpmn:exclusiveGateway><bpmn:sequenceFlow sourceRef="Task_1" /></bpmn:process></bpmn:definitions>',
} as const;

/** Extra case stage and SLA values for branches the shared fixtures do not reach. */
export const CASE_COVERAGE_TEST_CONSTANTS = {
  /** A task name that is not a `=bindings.` expression, so it is used as written. */
  PLAIN_TASK_NAME: 'Plain task name',
  /** A malformed task group: the API sends a task where a list of tasks belongs. */
  MALFORMED_TASK_GROUP: 'not-a-task-group',
  /** A case app overview that is not a list, which the enrichment cannot map over. */
  MALFORMED_OVERVIEW: 'not-a-list',
  /** The ISO form of `MAESTRO_TEST_CONSTANTS.SLA_DUE_TIME` and `SLA_LAST_MODIFIED_TIME`. */
  SLA_DUE_TIME_ISO: '2026-05-08T11:20:17.000Z',
  SLA_LAST_MODIFIED_TIME_ISO: '2026-04-28T11:20:17.000Z',
  SLA_WINDOW_START: new Date('2026-04-01T00:00:00Z'),
  SLA_WINDOW_END: new Date('2026-05-01T00:00:00Z'),
} as const;
