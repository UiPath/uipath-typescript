import { describe, it, expect } from 'vitest';
import { templateRoute } from '@/core/tracing/route-template';
import { SESSION_TRACER_TEST_CONSTANTS } from '@tests/utils/constants/tracing';

describe('templateRoute', () => {
  it.each([
    ['an OData numeric key', SESSION_TRACER_TEST_CONSTANTS.REQUEST_PATH, SESSION_TRACER_TEST_CONSTANTS.REQUEST_ROUTE],
    ['an OData string key', "orchestrator_/odata/Buckets('invoices')/Files", 'orchestrator_/odata/Buckets({id})/Files'],
    [
      'a GUID segment',
      `datafabric_/api/EntityService/entity/${SESSION_TRACER_TEST_CONSTANTS.FOLDER_KEY}/read`,
      'datafabric_/api/EntityService/entity/{id}/read',
    ],
    ['a numeric segment', 'tasks_/api/tasks/9917/assign', 'tasks_/api/tasks/{id}/assign'],
    ['a long mixed segment', 'pims_/api/v1/instances/a1b2c3d4e5f6a7b8c9d0/cancel', 'pims_/api/v1/instances/{id}/cancel'],
    ['a query string', 'orchestrator_/odata/Jobs?$filter=Id eq 7', 'orchestrator_/odata/Jobs'],
  ])('masks %s', (_label, path, route) => {
    expect(templateRoute(path)).toBe(route);
  });

  it('keeps a path that names no resource', () => {
    expect(templateRoute('orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs')).toBe(
      'orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs'
    );
  });
});
