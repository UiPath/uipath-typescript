import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const platform = vi.hoisted(() => ({ isBrowser: true }));
vi.mock('@/utils/platform', () => platform);

import { parseTemplateLocation } from '@/core/config/template-location';
import { ValidationError } from '@/core/errors';
import { TEMPLATE_TEST_CONSTANTS, TEST_CONSTANTS } from '@tests/utils/constants';

const { TEMPLATE_ID, GALLERY_ID, PROD_HOST } = TEMPLATE_TEST_CONSTANTS;

/** Stub the page address and parse it. */
function parseAt(host: string, pathname: string) {
  vi.stubGlobal('window', { location: { host, pathname } });
  return parseTemplateLocation();
}

beforeEach(() => {
  platform.isBrowser = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('parseTemplateLocation', () => {
  it('reads the host, root path and template id from a template page', () => {
    expect(parseAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`)).toEqual({
      host: PROD_HOST,
      rootPath: `/templates/${TEMPLATE_ID}/`,
      templateId: TEMPLATE_ID,
    });
  });

  it('reads the template id from a deeper path inside the template', () => {
    expect(parseAt(PROD_HOST, `/templates/${TEMPLATE_ID}/settings/edit`)?.templateId).toBe(TEMPLATE_ID);
  });

  it('names the gallery at the org root', () => {
    expect(parseAt(PROD_HOST, '/')).toEqual({ host: PROD_HOST, rootPath: '/', templateId: GALLERY_ID });
  });

  it('returns null for a deployed copy on uipath.host', () => {
    expect(parseAt(PROD_HOST, `/${TEMPLATE_ID}/`)).toBeNull();
  });

  it('returns null off a uipath.host domain', () => {
    expect(parseAt(TEST_CONSTANTS.PAGE_HOST, `/templates/${TEMPLATE_ID}/`)).toBeNull();
  });

  it('returns null outside a browser', () => {
    platform.isBrowser = false;
    expect(parseTemplateLocation()).toBeNull();
  });

  it('throws on a path that names no valid template', () => {
    expect(() => parseAt(PROD_HOST, '/templates/Test-Template/')).toThrow(ValidationError);
  });
});
