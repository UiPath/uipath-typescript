import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const platform = vi.hoisted(() => ({ isTemplatePage: true }));
vi.mock('@/utils/platform', () => platform);

import { parseTemplateLocation } from '@/core/config/template-location';
import { ValidationError } from '@/core/errors';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

const { TEMPLATE_ID, GALLERY_ID, PROD_HOST } = TEMPLATE_TEST_CONSTANTS;

/** Stub the page address and parse it. */
function parseAt(pathname: string) {
  vi.stubGlobal('window', { location: { host: PROD_HOST, pathname } });
  return parseTemplateLocation();
}

beforeEach(() => {
  platform.isTemplatePage = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('parseTemplateLocation', () => {
  it('reads the host, root path and template id from a template page', () => {
    expect(parseAt(`/templates/${TEMPLATE_ID}/`)).toEqual({
      host: PROD_HOST,
      rootPath: `/templates/${TEMPLATE_ID}/`,
      templateId: TEMPLATE_ID,
    });
  });

  it('reads the template id from a deeper path inside the template', () => {
    expect(parseAt(`/templates/${TEMPLATE_ID}/settings/edit`)?.templateId).toBe(TEMPLATE_ID);
  });

  it('names the gallery at the org root', () => {
    expect(parseAt('/')).toEqual({ host: PROD_HOST, rootPath: '/', templateId: GALLERY_ID });
  });

  it('returns null off a template page', () => {
    platform.isTemplatePage = false;
    expect(parseAt(`/templates/${TEMPLATE_ID}/`)).toBeNull();
  });

  it('returns null once the app has moved off the template path', () => {
    expect(parseAt(`/${TEMPLATE_ID}/`)).toBeNull();
  });

  it('throws on a path that names no valid template', () => {
    expect(() => parseAt('/templates/Test-Template/')).toThrow(ValidationError);
  });
});
