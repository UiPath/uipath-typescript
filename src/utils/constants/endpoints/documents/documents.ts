/**
 * Documents Service Endpoints
 */

import { DOCUMENTS_BASE } from '@/utils/constants/endpoints/base';

const runPath = (runId: string) => `${DOCUMENTS_BASE}/runs/${encodeURIComponent(runId)}`;

const runContentPath = (runId: string, format: string, pageNumber?: number) =>
  pageNumber === undefined ? `${runPath(runId)}/${format}` : `${runPath(runId)}/pages/${pageNumber}/${format}`;

export const DOCUMENTS_ENDPOINTS = {
  CAPABILITIES: `${DOCUMENTS_BASE}/capabilities`,
  DIGITIZATION_ENGINES: `${DOCUMENTS_BASE}/digitization-engines`,
  UPLOAD: `${DOCUMENTS_BASE}/upload`,
  DIGITIZE: `${DOCUMENTS_BASE}/digitize`,
  EXTRACT: `${DOCUMENTS_BASE}/extract`,
  RUN: {
    GET_BY_ID: runPath,
    TEXT: (runId: string, pageNumber?: number) => runContentPath(runId, 'text', pageNumber),
    MARKDOWN: (runId: string, pageNumber?: number) => runContentPath(runId, 'markdown', pageNumber),
    DOM: (runId: string, pageNumber?: number) => runContentPath(runId, 'dom', pageNumber),
  },
} as const;
