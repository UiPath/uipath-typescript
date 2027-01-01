/**
 * Internal types for the Case App (v3) routes — wire shapes before transformation, and request bodies.
 */

import type { RawInstanceGetVariablesResponse } from './instance-variables.internal-types';

/** Stages response as the API sends it */
export interface RawCaseAppGetStagesResponse {
  caseInstanceId: string;
  stages: {
    elementId: string;
    name: string | null;
    latestStatus: string;
    startedTimeUtc: string | null;
    completedTimeUtc: string | null;
    slaDueTime: string | null;
    slaStatus: string | null;
    slaName: string | null;
    escalationRuleIndex: number | null;
    escalationRuleType: string | null;
    escalationRuleName: string | null;
  }[];
}

/** SLA summary as the API sends it */
export interface RawCaseAppGetSlaSummaryResponse {
  caseInstanceId: string;
  folderKey: string | null;
  name: string | null;
  externalId: string | null;
  caseSummary: string | null;
  processKey: string | null;
  slaDueTime: string | null;
  slaStatus: string | null;
  slaName: string | null;
  escalationRuleIndex: number | null;
  escalationRuleType: string | null;
  escalationRuleName: string | null;
  instanceStatus: string;
  state: string;
  lastModifiedTime: string | null;
}

/** Ad-hoc tasks response as the API sends it */
export interface RawCaseAppAdhocTasksResponse {
  stages: {
    stageId: string | null;
    stageLabel: string;
    tasks: { taskName: string; taskId: string | null }[];
  }[];
}

/** Case status as the API sends it; `lastUpdated` is in epoch milliseconds */
export interface RawCaseAppGetStatusResponse {
  stages?: { name: string; status: string; lastUpdated?: number }[];
  tasks?: {
    identifier: string;
    name: string;
    status: string;
    lastUpdated?: number;
    reason?: string;
    error?: { code?: string; category?: string; status?: number };
  }[];
  milestones?: { name: string; type: string; stage?: string; lastUpdated?: number }[];
}

/** Case variables as the API sends them; `globalDefinitions` is keyed by variable id, like `globals` */
export interface RawCaseAppGetVariablesResponse extends RawInstanceGetVariablesResponse {
  globalDefinitions?: Record<string, { name?: string | null; type: string }> | null;
}
