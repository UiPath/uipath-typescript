import { track } from '@/core/telemetry';
import type { IUiPath } from '@/core/types';
import { SDKInternalsRegistry } from '@/core/internals';
import type { OrganizationIdResolver } from '@/core/organization/organization-id-resolver';
import { BaseService } from '@/services/base';
import type { PlatformTenantGetResponse } from '@/models/platform/tenants.types';
import type { RawPlatformTenant } from '@/models/platform/tenants.internal-types';
import type { PlatformTenantServiceModel } from '@/models/platform/tenants.models';
import { PLATFORM_TENANT_ENDPOINTS } from '@/utils/constants/endpoints';

/**
 * Service for listing an organization's tenants.
 *
 * @internal
 */
export class PlatformTenantService extends BaseService implements PlatformTenantServiceModel {
  readonly #organizationIdResolver: OrganizationIdResolver;

  /**
   * Creates an instance of the Tenants service.
   *
   * @param instance - UiPath SDK instance providing authentication and configuration
   */
  constructor(instance: IUiPath) {
    super(instance);
    this.#organizationIdResolver = SDKInternalsRegistry.getOrganizationIdResolver(instance);
  }

  @track('PlatformTenants.GetAll')
  async getAll(): Promise<PlatformTenantGetResponse[]> {
    const organizationId = await this.#organizationIdResolver.resolve();
    // Asking for services also trims the list to the services and tenants the caller holds a role for
    const response = await this.get<RawPlatformTenant[]>(PLATFORM_TENANT_ENDPOINTS.GET_ALL(organizationId), {
      params: { includeTenantServices: true },
    });
    return (response.data ?? []).map(tenant => this.toTenant(tenant));
  }

  /** Picks the described fields, so the ones the API carries for its own use are not exposed. */
  private toTenant({ id, name, status, region, tenantServiceInstances }: RawPlatformTenant): PlatformTenantGetResponse {
    return {
      id,
      name,
      status,
      region,
      services: (tenantServiceInstances ?? []).map(service => ({
        id: service.id,
        serviceType: service.serviceType,
        status: service.status,
        region: service.region,
      })),
    };
  }
}
