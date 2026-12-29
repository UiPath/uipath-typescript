import { describe, it, expect } from 'vitest';
import { pageKey, templatePage, templateRoute } from '@/core/tracing/route-template';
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
    ['a business key', 'datafabric_/api/v3/entities/Order/updateByKey/CASE-001', 'datafabric_/api/v3/entities/Order/updateByKey/{id}'],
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

describe('templatePage', () => {
  const C = SESSION_TRACER_TEST_CONSTANTS;

  it('names the page by its path, with ids masked and the query dropped', () => {
    const page = { pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`, hash: '#top' };

    expect(templatePage(page)).toBe(C.PAGE_ROUTE);
  });

  it('adds the route an app keeps in the hash', () => {
    expect(templatePage({ pathname: '/', hash: C.HASH_PATH })).toBe(`/${C.HASH_ROUTE}`);
  });

  it('keeps a listed query parameter whose value is a plain word', () => {
    const page = { pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}` };

    expect(templatePage(page, [C.KEPT_QUERY_PARAM])).toBe(`${C.PAGE_ROUTE}?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`);
  });

  it('never keeps a query parameter that is not listed', () => {
    const page = {
      pathname: C.PAGE_PATH,
      search: `?${C.UNLISTED_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}&${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`,
    };

    expect(templatePage(page, [C.KEPT_QUERY_PARAM])).toBe(`${C.PAGE_ROUTE}?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`);
  });

  it('matches a listed name exactly', () => {
    const page = { pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM.toUpperCase()}=${C.KEPT_QUERY_VALUE}` };

    expect(templatePage(page, [C.KEPT_QUERY_PARAM])).toBe(C.PAGE_ROUTE);
  });

  it.each([
    ['what a user may have typed', encodeURIComponent(C.PRIVATE_QUERY_VALUE)],
    ['a number', C.NUMERIC_QUERY_VALUE],
    ['a GUID', C.FOLDER_KEY],
    ['a value of several words', 'jane%20doe'],
    ['a very long word', 'a'.repeat(65)],
  ])('records a listed parameter as {id} when its value is %s', (_label, value) => {
    const page = { pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM}=${value}` };

    expect(templatePage(page, [C.KEPT_QUERY_PARAM])).toBe(`${C.PAGE_ROUTE}?${C.KEPT_QUERY_PARAM}={id}`);
  });
});

describe('pageKey', () => {
  const C = SESSION_TRACER_TEST_CONSTANTS;

  it('is the same for two addresses that differ only in the query or a plain hash', () => {
    const page = pageKey({ pathname: C.PAGE_PATH });

    expect(pageKey({ pathname: C.PAGE_PATH, search: `?${C.KEPT_QUERY_PARAM}=${C.KEPT_QUERY_VALUE}`, hash: '#top' })).toBe(page);
  });

  it('tells apart two paths, and two routes kept in the hash', () => {
    expect(pageKey({ pathname: C.OTHER_PAGE_PATH })).not.toBe(pageKey({ pathname: C.PAGE_PATH }));
    expect(pageKey({ pathname: '/', hash: C.OTHER_HASH_PATH })).not.toBe(pageKey({ pathname: '/', hash: C.HASH_PATH }));
  });
});
