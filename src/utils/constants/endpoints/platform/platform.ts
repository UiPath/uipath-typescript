/**
 * Platform Endpoints
 */

import { IDENTITY_API_BASE, ORGANIZATION_BASE } from '@/utils/constants/endpoints/base';

/**
 * Platform Setting Endpoints
 *
 * Settings are served by the `identity_` service, but URLs route at the **organization**
 * level (no tenant segment); see {@link IDENTITY_API_BASE}.
 */
export const PLATFORM_SETTING_ENDPOINTS = {
  // Bulk read (GET) and bulk create/update (PUT) share this URL; the HTTP method
  // differentiates the operation at the call site.
  SETTINGS: `${IDENTITY_API_BASE}/api/Setting`,
} as const;

/**
 * Platform Tenant Endpoints
 *
 * Served by organization management, routed at the **organization** level; see {@link ORGANIZATION_BASE}.
 */
export const PLATFORM_TENANT_ENDPOINTS = {
  /** Tenant listing for an organization */
  GET_ALL: (organizationId: string) => `${ORGANIZATION_BASE}/api/organization/${organizationId}/tenants`,
} as const;
