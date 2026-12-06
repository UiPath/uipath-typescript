import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const platform = vi.hoisted(() => ({ isTemplatePage: true }));
vi.mock('@/utils/platform', () => platform);

import { getStorageKeyForPage } from '@/core/auth/storage-keys';
import { AUTH_STORAGE_KEYS } from '@/core/auth/constants';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

const { PROD_HOST, TEMPLATE_ID, OTHER_TEMPLATE_ID, GALLERY_ID } = TEMPLATE_TEST_CONSTANTS;
const KEY = AUTH_STORAGE_KEYS.OAUTH_CONTEXT;

/** Same-tab navigation within the template host. */
function navigateTo(pathname: string): void {
  vi.stubGlobal('window', { location: { host: PROD_HOST, pathname } });
}

beforeEach(() => {
  platform.isTemplatePage = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('getStorageKeyForPage', () => {
  it('should return the key unchanged off a template page', () => {
    platform.isTemplatePage = false;
    expect(getStorageKeyForPage(KEY)).toBe(KEY);
  });

  it('should add the template id on a template page', () => {
    navigateTo(`/templates/${TEMPLATE_ID}/`);
    expect(getStorageKeyForPage(KEY)).toBe(`${KEY}-${TEMPLATE_ID}`);
  });

  it('should add the gallery id at the org root', () => {
    navigateTo('/');
    expect(getStorageKeyForPage(KEY)).toBe(`${KEY}-${GALLERY_ID}`);
  });

  it('should give two templates different keys', () => {
    navigateTo(`/templates/${TEMPLATE_ID}/`);
    const first = getStorageKeyForPage(KEY);
    navigateTo(`/templates/${OTHER_TEMPLATE_ID}/`);

    expect(getStorageKeyForPage(KEY)).not.toBe(first);
  });

  it('should keep the same key on every route inside one template', () => {
    navigateTo(`/templates/${TEMPLATE_ID}/`);
    const root = getStorageKeyForPage(KEY);
    navigateTo(`/templates/${TEMPLATE_ID}/settings/edit`);

    expect(getStorageKeyForPage(KEY)).toBe(root);
  });
});
