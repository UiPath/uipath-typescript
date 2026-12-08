import { describe, it, expect, afterEach, vi } from 'vitest';

// The browser branch: an incomplete configuration injected by the coded-apps plugin is reported by
// the field it lacks, and that reason must reach a service constructed from the instance.
vi.mock('@/utils/platform', () => ({
  isBrowser: true,
  isInActionCenter: false,
  isHostEmbedded: false,
  embeddingOrigin: null,
}));

vi.mock('@/core/http/api-client');

vi.mock('@/core/config/runtime', () => ({ loadFromPage: vi.fn(() => null) }));

import { UiPath } from '@/core/uipath';
import { loadFromPage } from '@/core/config/runtime';
import { EntityService } from '@/services/data-fabric/entities';
import { TEST_CONSTANTS } from '../../../utils/constants/common';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

describe('SDKInternalsRegistry error reporting in the browser', () => {
  afterEach(() => {
    vi.mocked(loadFromPage).mockReturnValue(null);
  });

  it('names the empty clientId when the injected configuration is incomplete', () => {
    vi.mocked(loadFromPage).mockReturnValue({
      baseUrl: TEST_CONSTANTS.BASE_URL,
      orgName: TEST_CONSTANTS.ORGANIZATION_ID,
      tenantName: TEST_CONSTANTS.TENANT_ID,
      redirectUri: TEST_CONSTANTS.REDIRECT_URI,
    });
    const sdk = new UiPath();

    expect(() => new EntityService(sdk)).toThrow(/was never configured/);
    expect(() => new EntityService(sdk)).toThrow(/clientId is empty/);
  });

  it('refuses a template page served without an injected base URL', () => {
    vi.mocked(loadFromPage).mockReturnValue({
      orgName: TEMPLATE_TEST_CONSTANTS.ORG_NAME,
      tenantName: TEMPLATE_TEST_CONSTANTS.TENANT_NAME,
      redirectUri: `https://${TEMPLATE_TEST_CONSTANTS.PROD_HOST}/templates/${TEMPLATE_TEST_CONSTANTS.TEMPLATE_ID}/`,
      clientId: TEMPLATE_TEST_CONSTANTS.CLIENT_ID,
      scope: TEMPLATE_TEST_CONSTANTS.SCOPE,
    });
    const sdk = new UiPath();

    expect(() => new EntityService(sdk)).toThrow(/was never configured/);
  });

  it('keeps the coded-apps plugin guidance when no configuration was injected at all', () => {
    const sdk = new UiPath();

    expect(() => new EntityService(sdk)).toThrow(/coded-apps plugin/);
  });
});
