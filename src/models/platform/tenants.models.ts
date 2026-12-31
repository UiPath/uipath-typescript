/**
 * Platform tenant service model.
 */

import type { PlatformTenantGetResponse } from './tenants.types';

/**
 * Public surface of the Tenants service.
 *
 * @internal
 */
export interface PlatformTenantServiceModel {
  /**
   * Lists the organization's tenants the caller has access to, with the services each one runs.
   *
   * Services the caller holds no role for are left out, and so are tenants left with none.
   * Organization administrators see every tenant and service. Very large organizations may get the
   * full list for any caller, so do not read a tenant's presence as proof of access.
   *
   * @internal
   *
   * @returns The tenants, as {@link PlatformTenantGetResponse} items
   * @example
   * ```typescript
   * import { Tenants } from '@uipath/uipath-typescript/tenants';
   *
   * const tenants = new Tenants(sdk);
   * const allTenants = await tenants.getAll();
   *
   * // Tenants that can be opened and run Maestro
   * const maestroTenants = allTenants.filter(tenant =>
   *   tenant.status === 'Enabled'
   *   && tenant.services.some(service => service.serviceType === 'maestro' && service.status === 'Enabled')
   * );
   * ```
   */
  getAll(): Promise<PlatformTenantGetResponse[]>;
}
