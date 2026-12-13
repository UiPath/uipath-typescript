import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Must mock platform before importing runtime
vi.mock('@/utils/platform', () => ({ isBrowser: true }));

const { mockLoadFromTemplateLocation } = vi.hoisted(() => ({ mockLoadFromTemplateLocation: vi.fn() }));
vi.mock('@/core/config/template-config', () => ({ loadFromTemplateLocation: mockLoadFromTemplateLocation }));

import { loadFromMetaTags, loadFromPage } from '@/core/config/runtime';
import { UiPathMetaTags } from '@/utils/runtime/constants';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';
import { ValidationError } from '@/core/errors';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const mockQuerySelector = vi.fn();

function setMetaTags(tags: Partial<Record<UiPathMetaTags, string>>): void {
  mockQuerySelector.mockImplementation((selector: string) => {
    for (const [name, content] of Object.entries(tags)) {
      if (selector === `meta[name="${name}"]`) {
        return { content } as HTMLMetaElement;
      }
    }
    return null;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  global.document = { querySelector: mockQuerySelector } as unknown as Document;
});

afterEach(() => {
  delete (global as unknown as Record<string, unknown>).document;
});

// ---------------------------------------------------------------------------
// loadFromMetaTags
// ---------------------------------------------------------------------------
describe('loadFromMetaTags', () => {
  it('returns null when no meta tags are present', () => {
    mockQuerySelector.mockReturnValue(null);
    expect(loadFromMetaTags()).toBeNull();
  });

  it('reads orgName from meta tag', () => {
    setMetaTags({ [UiPathMetaTags.ORG_NAME]: 'myorg' });
    expect(loadFromMetaTags()?.orgName).toBe('myorg');
  });

  it('reads organizationId from the org-id meta tag, separately from orgName', () => {
    setMetaTags({
      [UiPathMetaTags.ORG_NAME]: 'myorg',
      [UiPathMetaTags.ORG_ID]: '11111111-2222-3333-4444-555555555555',
    });
    const config = loadFromMetaTags();
    expect(config?.orgName).toBe('myorg');
    expect(config?.organizationId).toBe('11111111-2222-3333-4444-555555555555');
  });

  it('reads clientId from meta tag', () => {
    setMetaTags({ [UiPathMetaTags.ORG_NAME]: 'myorg', [UiPathMetaTags.CLIENT_ID]: 'client-123' });
    expect(loadFromMetaTags()?.clientId).toBe('client-123');
  });

  it('reads appKey from meta tag', () => {
    setMetaTags({ [UiPathMetaTags.ORG_NAME]: 'myorg', [UiPathMetaTags.APP_KEY]: 'uapp_key' });
    expect(loadFromMetaTags()?.appKey).toBe('uapp_key');
  });

  it('reads folderKey from meta tag', () => {
    setMetaTags({ [UiPathMetaTags.ORG_NAME]: 'myorg', [UiPathMetaTags.FOLDER_KEY]: 'folder-abc' });
    expect(loadFromMetaTags()?.folderKey).toBe('folder-abc');
  });

  it('reads debugSource from the debug-source meta tag', () => {
    setMetaTags({ [UiPathMetaTags.DEBUG_SOURCE]: 'studioweb' });
    expect(loadFromMetaTags()?.debugSource).toBe('studioweb');
  });
});

// ---------------------------------------------------------------------------
// loadFromPage
// ---------------------------------------------------------------------------
describe('loadFromPage', () => {
  const templateConfig = {
    orgName: TEMPLATE_TEST_CONSTANTS.ORG_NAME,
    redirectUri: `https://${TEMPLATE_TEST_CONSTANTS.PROD_HOST}/templates/${TEMPLATE_TEST_CONSTANTS.TEMPLATE_ID}/`,
    tenantName: TEMPLATE_TEST_CONSTANTS.TENANT_NAME,
  };

  beforeEach(() => {
    mockLoadFromTemplateLocation.mockReturnValue(null);
  });

  it('returns the meta tag config unchanged off a template page', () => {
    setMetaTags({ [UiPathMetaTags.ORG_NAME]: 'myorg', [UiPathMetaTags.CLIENT_ID]: 'client-123' });
    expect(loadFromPage()).toEqual(loadFromMetaTags());
  });

  it('returns null off a template page with no meta tags', () => {
    mockQuerySelector.mockReturnValue(null);
    expect(loadFromPage()).toBeNull();
  });

  it('takes base URL, client id and scope from tags and the rest from the address on a template page', () => {
    mockLoadFromTemplateLocation.mockReturnValue(templateConfig);
    setMetaTags({
      [UiPathMetaTags.BASE_URL]: TEMPLATE_TEST_CONSTANTS.BASE_URL,
      [UiPathMetaTags.CLIENT_ID]: TEMPLATE_TEST_CONSTANTS.CLIENT_ID,
      [UiPathMetaTags.SCOPE]: TEMPLATE_TEST_CONSTANTS.SCOPE,
    });

    expect(loadFromPage()).toMatchObject({
      ...templateConfig,
      baseUrl: TEMPLATE_TEST_CONSTANTS.BASE_URL,
      clientId: TEMPLATE_TEST_CONSTANTS.CLIENT_ID,
      scope: TEMPLATE_TEST_CONSTANTS.SCOPE,
    });
  });

  it('lets the address override stray org, redirect URI and tenant tags', () => {
    mockLoadFromTemplateLocation.mockReturnValue(templateConfig);
    setMetaTags({
      [UiPathMetaTags.ORG_NAME]: TEMPLATE_TEST_CONSTANTS.STRAY_ORG_NAME,
      [UiPathMetaTags.REDIRECT_URI]: TEMPLATE_TEST_CONSTANTS.STRAY_REDIRECT_URI,
      [UiPathMetaTags.TENANT_NAME]: TEMPLATE_TEST_CONSTANTS.TENANT_GUID,
    });

    expect(loadFromPage()).toMatchObject(templateConfig);
  });

  it('returns the address config on a template page with no meta tags', () => {
    mockLoadFromTemplateLocation.mockReturnValue(templateConfig);
    mockQuerySelector.mockReturnValue(null);
    expect(loadFromPage()).toEqual(templateConfig);
  });

  it('propagates a ValidationError from a malformed template address', () => {
    const error = new ValidationError({ message: 'bad tenant' });
    mockLoadFromTemplateLocation.mockImplementation(() => { throw error; });
    expect(() => loadFromPage()).toThrow(error);
  });
});
