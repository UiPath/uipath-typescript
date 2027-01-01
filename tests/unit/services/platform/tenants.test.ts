// ===== IMPORTS =====
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Tenants } from '@/services/platform/tenants';
import { ApiClient } from '@/core/http/api-client';
import { PLATFORM_TENANT_ENDPOINTS } from '@/utils/constants/endpoints';
import { createBasicRawPlatformTenant, createMockError } from '@tests/utils/mocks';
import { PLATFORM_TENANT_TEST_CONSTANTS as TENANT, PLATFORM_TEST_CONSTANTS } from '@tests/utils/constants/platform';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';

// ===== MOCKING =====
vi.mock('@/core/http/api-client');

// ===== TEST SUITE =====
describe('Tenants Service Unit Tests', () => {
  let tenantService: Tenants;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  const organizationId = PLATFORM_TEST_CONSTANTS.ORGANIZATION_ID;

  beforeEach(() => {
    const { instance } = createServiceTestDependencies({ organizationId });
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient as unknown as ApiClient; });
    tenantService = new Tenants(instance);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAll', () => {
    it('should list the tenants with their services', async () => {
      mockApiClient.get.mockResolvedValue([{ ...createBasicRawPlatformTenant(), createdBy: 'someone' }]);

      const tenants = await tenantService.getAll();

      expect(mockApiClient.get).toHaveBeenCalledWith(
        PLATFORM_TENANT_ENDPOINTS.GET_ALL(organizationId),
        { params: { includeTenantServices: true } }
      );
      expect(tenants).toEqual([{
        id: TENANT.TENANT_ID,
        name: TENANT.TENANT_NAME,
        status: TENANT.STATUS_ENABLED,
        region: TENANT.REGION,
        services: [{
          id: TENANT.SERVICE_ID,
          serviceType: TENANT.SERVICE_TYPE,
          status: TENANT.STATUS_ENABLED,
          region: TENANT.REGION,
        }],
      }]);
    });

    it.each([null, undefined])('should give a tenant whose services are %s an empty list', async (tenantServiceInstances) => {
      mockApiClient.get.mockResolvedValue([createBasicRawPlatformTenant({ tenantServiceInstances })]);

      const [tenant] = await tenantService.getAll();

      expect(tenant.services).toEqual([]);
    });

    it('should propagate API errors', async () => {
      mockApiClient.get.mockRejectedValue(createMockError(TENANT.ERROR_TENANTS_FORBIDDEN));

      await expect(tenantService.getAll()).rejects.toThrow(TENANT.ERROR_TENANTS_FORBIDDEN);
    });
  });
});
