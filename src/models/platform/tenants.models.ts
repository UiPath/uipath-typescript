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
   * Lists the organization's tenants the caller holds a role in, with the services each one runs.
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
