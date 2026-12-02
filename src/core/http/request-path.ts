import { ValidationError } from '@/core/errors/validation';

/** Marks an organization-level path: `{org}/{tenant}/../identity_` resolves to `{org}/identity_`. */
const ORG_LEVEL_PATH_PREFIX = '../';

const NO_TENANT_MESSAGE =
  'This request needs a tenant, but the UiPath instance has none. ' +
  'Create the UiPath instance with a tenantName, or set UIPATH_TENANT_NAME, to call tenant-scoped services.';

const noTenantError = (): ValidationError => new ValidationError({ message: NO_TENANT_MESSAGE });

/**
 * Throws a `ValidationError` when the SDK has no tenant.
 */
export function assertTenant<T extends { tenantName?: string }>(
  scope: T
): asserts scope is T & { tenantName: string } {
  if (!scope.tenantName) throw noTenantError();
}

/**
 * `{org}/{tenant}/{path}`, or `{org}/{path}` for an organization-level path without a tenant.
 * Throws a `ValidationError` for a tenant-scoped path without a tenant.
 */
export function buildRequestPath(scope: { orgName: string; tenantName?: string }, path: string): string {
  if (scope.tenantName) return `${scope.orgName}/${scope.tenantName}/${path}`;
  if (path.startsWith(ORG_LEVEL_PATH_PREFIX)) {
    return `${scope.orgName}/${path.slice(ORG_LEVEL_PATH_PREFIX.length)}`;
  }
  throw noTenantError();
}
