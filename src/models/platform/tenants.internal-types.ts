/**
 * Internal platform tenant types — raw API wire shapes before transformation.
 */

/** The fields of a tenant's service instance the SDK reads; the API returns more. */
export interface RawPlatformTenantServiceInstance {
  id: string;
  serviceType: string;
  status: string;
  region: string;
}

/** The fields of a tenant the SDK reads; the API returns more. */
export interface RawPlatformTenant {
  id: string;
  name: string;
  status: string;
  region: string;
  tenantServiceInstances?: RawPlatformTenantServiceInstance[] | null;
}
