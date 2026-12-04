import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const platform = vi.hoisted(() => ({ isBrowser: true }));
vi.mock('@/utils/platform', () => platform);

import { getStorageKeyForPage } from '@/core/auth/storage-keys';
import { AUTH_STORAGE_KEYS } from '@/core/auth/constants';
import { TEMPLATE_TEST_CONSTANTS, TEST_CONSTANTS } from '@tests/utils/constants';

const { PROD_HOST, TEMPLATE_ID, OTHER_TEMPLATE_ID, GALLERY_ID } = TEMPLATE_TEST_CONSTANTS;
const KEY = AUTH_STORAGE_KEYS.OAUTH_CONTEXT;

function navigateTo(host: string, pathname: string): void {
  vi.stubGlobal('window', { location: { host, pathname } });
}

beforeEach(() => {
  platform.isBrowser = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('getStorageKeyForPage', () => {
  it('should return the key unchanged outside a template page', () => {
    navigateTo(TEST_CONSTANTS.PAGE_HOST, TEST_CONSTANTS.PAGE_PATH);
    expect(getStorageKeyForPage(KEY)).toBe(KEY);
  });

  it('should return the key unchanged for a deployed copy on uipath.host', () => {
    navigateTo(PROD_HOST, `/${TEMPLATE_ID}/`);
    expect(getStorageKeyForPage(KEY)).toBe(KEY);
  });

  it('should return the key unchanged outside a browser', () => {
    platform.isBrowser = false;
    expect(getStorageKeyForPage(KEY)).toBe(KEY);
  });

  it('should add the template id on a template page', () => {
    navigateTo(PROD_HOST, `/templates/${TEMPLATE_ID}/`);
    expect(getStorageKeyForPage(KEY)).toBe(`${KEY}-${TEMPLATE_ID}`);
  });

  it('should add the gallery id at the org root', () => {
    navigateTo(PROD_HOST, '/');
    expect(getStorageKeyForPage(KEY)).toBe(`${KEY}-${GALLERY_ID}`);
  });

  it('should give two templates different keys', () => {
    navigateTo(PROD_HOST, `/templates/${TEMPLATE_ID}/`);
    const first = getStorageKeyForPage(KEY);
    navigateTo(PROD_HOST, `/templates/${OTHER_TEMPLATE_ID}/`);

    expect(getStorageKeyForPage(KEY)).not.toBe(first);
  });

  it('should keep the same key on every route inside one template', () => {
    navigateTo(PROD_HOST, `/templates/${TEMPLATE_ID}/`);
    const root = getStorageKeyForPage(KEY);
    navigateTo(PROD_HOST, `/templates/${TEMPLATE_ID}/settings/edit`);

    expect(getStorageKeyForPage(KEY)).toBe(root);
  });
});
