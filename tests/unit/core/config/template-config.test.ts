import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const platform = vi.hoisted(() => ({ isTemplatePage: true }));
vi.mock('@/utils/platform', () => platform);
const auth = vi.hoisted(() => ({ getCallbackReturnUrl: vi.fn<() => URL | undefined>() }));
vi.mock('@/core/auth/service', () => ({ AuthService: auth }));

import { loadFromTemplateLocation } from '@/core/config/template-config';
import { ValidationError } from '@/core/errors';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

const { ORG_NAME, TEMPLATE_ID, TENANT_NAME, TENANT_GUID, PROD_HOST } = TEMPLATE_TEST_CONSTANTS;

/** Stub the page address and load config from it. */
function loadAt(host: string, pathname: string, search = '') {
  vi.stubGlobal('window', { location: { host, origin: `https://${host}`, pathname, search } });
  return loadFromTemplateLocation();
}

beforeEach(() => {
  platform.isTemplatePage = true;
  auth.getCallbackReturnUrl.mockReturnValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('loadFromTemplateLocation', () => {
  describe('activation', () => {
    it('derives only org and redirect URI on a template page, leaving base URL to meta tags', () => {
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`)).toEqual({
        orgName: ORG_NAME,
        redirectUri: `https://${PROD_HOST}/templates/${TEMPLATE_ID}/`,
      });
    });

    it('activates at the org root, with the root as redirect URI', () => {
      const config = loadAt(PROD_HOST, '/');

      expect(config?.orgName).toBe(ORG_NAME);
      expect(config?.redirectUri).toBe(`https://${PROD_HOST}/`);
    });

    it.each([TEMPLATE_TEST_CONSTANTS.ALPHA_HOST, TEMPLATE_TEST_CONSTANTS.STAGING_HOST, PROD_HOST, `${ORG_NAME}.dev.uipath.host`])(
      'reads the org from the first label of %s',
      (host) => {
        expect(loadAt(host, `/templates/${TEMPLATE_ID}/`)?.orgName).toBe(ORG_NAME);
      },
    );

    it('lowercases the host before reading the org', () => {
      expect(loadAt(PROD_HOST.toUpperCase(), '/')?.orgName).toBe(ORG_NAME);
    });

    it('uses the template root as redirect URI from a deeper path', () => {
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/settings/edit`)?.redirectUri)
        .toBe(`https://${PROD_HOST}/templates/${TEMPLATE_ID}/`);
    });

    it('adds the trailing slash to a template path without one', () => {
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}`)?.redirectUri)
        .toBe(`https://${PROD_HOST}/templates/${TEMPLATE_ID}/`);
    });

    it('stays off when the page is not a template page', () => {
      platform.isTemplatePage = false;
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`)).toBeNull();
    });
  });

  describe('tenant', () => {
    it('reads the tenant name from ?tenant=', () => {
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`, `?tenant=${TENANT_NAME}`)?.tenantName).toBe(TENANT_NAME);
    });

    it('accepts a tenant GUID', () => {
      expect(loadAt(PROD_HOST, '/', `?tenant=${TENANT_GUID}`)?.tenantName).toBe(TENANT_GUID);
    });

    it('leaves the tenant unset when ?tenant= is absent', () => {
      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`)).not.toHaveProperty('tenantName');
    });

    it('throws on an empty ?tenant=, as the config schema requires a non-empty tenant', () => {
      expect(() => loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`, '?tenant=')).toThrow(ValidationError);
    });

    it('reads the tenant from the address the sign-in left from on its callback', () => {
      auth.getCallbackReturnUrl.mockReturnValue(new URL(`https://${PROD_HOST}/templates/${TEMPLATE_ID}/?tenant=${TENANT_NAME}`));

      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`, '?code=auth-code')?.tenantName).toBe(TENANT_NAME);
    });

    it('leaves the tenant unset on a callback whose sign-in left from a link without ?tenant=', () => {
      auth.getCallbackReturnUrl.mockReturnValue(new URL(`https://${PROD_HOST}/templates/${TEMPLATE_ID}/`));

      expect(loadAt(PROD_HOST, `/templates/${TEMPLATE_ID}/`, '?code=auth-code')).not.toHaveProperty('tenantName');
    });

    it('applies no tenant name format beyond non-empty, as other config sources do', () => {
      const tenant = 'x'.repeat(40);
      expect(loadAt(PROD_HOST, '/', `?tenant=${tenant}`)?.tenantName).toBe(tenant);
    });
  });

  describe('validation', () => {
    it('throws on a host with no org before the domain', () => {
      expect(() => loadAt(TEMPLATE_TEST_CONSTANTS.EMPTY_ORG_HOST, '/')).toThrow(ValidationError);
    });

    it.each(['/templates/', '/templates//', '/templates/Test-Template/', '/templates/1template/', '/templates/test_template/'])(
      'throws on path %s, which names no valid template',
      (pathname) => {
        expect(() => loadAt(PROD_HOST, pathname)).toThrow(ValidationError);
      },
    );
  });
});
