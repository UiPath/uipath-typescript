/**
 * Platform tenant types — the tenants of an organization and the services they run.
 */

/**
 * A service provisioned on a tenant.
 *
 * @internal
 */
export interface PlatformTenantServiceInstance {
  /** GUID of the service instance. */
  id: string;
  /** The kind of service (e.g. `orchestrator`, `maestro`). */
  serviceType: string;
  /** Provisioning state; `Enabled` when the service is running. */
  status: string;
  /** Region the service runs in; `null` when none is recorded. */
  region: string | null;
}

/**
 * A tenant of the organization.
 *
 * @internal
 */
export interface PlatformTenantGetResponse {
  /** GUID of the tenant. */
  id: string;
  /** Tenant name, as it appears in platform URLs. */
  name: string;
  /** Lifecycle state; `Enabled` when the tenant can be used. Others include `Disabled`, `Updating` and `Maintenance`. */
  status: string;
  /** Region the tenant is hosted in; `null` when none is recorded. */
  region: string | null;
  /** Services provisioned on the tenant that the caller has access to. */
  services: PlatformTenantServiceInstance[];
}
