import { describe, it, expect } from 'vitest';
import { assertTenant, buildRequestPath } from '@/core/http/request-path';
import { ValidationError } from '@/core/errors';
import { IDENTITY_API_BASE, IDENTITY_BASE, ORCHESTRATOR_BASE } from '@/utils/constants/endpoints';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';

const ORG = TEST_CONSTANTS.ORGANIZATION_ID;
const TENANT = TEST_CONSTANTS.TENANT_ID;
const TENANT_PATH = `${ORCHESTRATOR_BASE}/odata/Jobs`;
const ORG_PATH = `${IDENTITY_API_BASE}/api/Setting`;
const ORG_PATH_WITHOUT_TENANT = `${ORG}/${IDENTITY_BASE}/api/Setting`;

describe('buildRequestPath', () => {
  it('prefixes a tenant-scoped path with the organization and tenant', () => {
    expect(buildRequestPath({ orgName: ORG, tenantName: TENANT }, TENANT_PATH)).toBe(`${ORG}/${TENANT}/${TENANT_PATH}`);
  });

  it('keeps the tenant segment before an organization-level path when a tenant is set', () => {
    // URL resolution collapses `{tenant}/../`, as it always has.
    expect(buildRequestPath({ orgName: ORG, tenantName: TENANT }, ORG_PATH)).toBe(`${ORG}/${TENANT}/${ORG_PATH}`);
  });

  it('builds an organization-level path without a tenant', () => {
    expect(buildRequestPath({ orgName: ORG }, ORG_PATH)).toBe(ORG_PATH_WITHOUT_TENANT);
  });

  it('treats an empty tenant as no tenant', () => {
    expect(buildRequestPath({ orgName: ORG, tenantName: '' }, ORG_PATH)).toBe(ORG_PATH_WITHOUT_TENANT);
  });

  it('throws a ValidationError for a tenant-scoped path without a tenant', () => {
    expect(() => buildRequestPath({ orgName: ORG }, TENANT_PATH)).toThrow(ValidationError);
  });

  it('names the tenant setting in the error', () => {
    expect(() => buildRequestPath({ orgName: ORG }, TENANT_PATH)).toThrow(/tenantName/);
  });
});

describe('assertTenant', () => {
  it('passes when a tenant is set', () => {
    expect(() => assertTenant({ tenantName: TENANT })).not.toThrow();
  });

  it('throws a ValidationError without a tenant', () => {
    expect(() => assertTenant({})).toThrow(ValidationError);
  });

  it('throws a ValidationError for an empty tenant', () => {
    expect(() => assertTenant({ tenantName: '' })).toThrow(ValidationError);
  });
});
