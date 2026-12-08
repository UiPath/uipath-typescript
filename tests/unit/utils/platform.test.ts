import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATE_TEST_CONSTANTS } from '@tests/utils/constants';

const { ORG_NAME, PROD_HOST, ALPHA_HOST, TEMPLATE_ID } = TEMPLATE_TEST_CONSTANTS;
const TEMPLATE_PATH = `/templates/${TEMPLATE_ID}/`;

// isTemplatePage is evaluated at import time from the page address, so each scenario re-imports the module.
async function loadIsTemplatePage(host: string, pathname: string): Promise<boolean> {
  vi.resetModules();
  vi.stubGlobal('window', { document: {}, location: { host, pathname, href: `https://${host}${pathname}`, search: '' } });
  const mod = await import('@/utils/platform');
  return mod.isTemplatePage;
}

describe('isTemplatePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it.each([PROD_HOST, ALPHA_HOST, PROD_HOST.toUpperCase()])('is true on host %s', async (host) => {
    expect(await loadIsTemplatePage(host, TEMPLATE_PATH)).toBe(true);
  });

  it.each(['localhost:5173', 'uipath.host', `${ORG_NAME}.uipath.host.example.com`, `${ORG_NAME}.notuipath.host`])(
    'is false on host %s',
    async (host) => {
      expect(await loadIsTemplatePage(host, TEMPLATE_PATH)).toBe(false);
    },
  );

  it.each(['/', TEMPLATE_PATH, `${TEMPLATE_PATH}settings/edit`])('is true at path %s', async (pathname) => {
    expect(await loadIsTemplatePage(PROD_HOST, pathname)).toBe(true);
  });

  it.each([`/${TEMPLATE_ID}/`, `/templatesx/${TEMPLATE_ID}/`, '/templates'])(
    'is false at path %s, as deployed coded apps share the host',
    async (pathname) => {
      expect(await loadIsTemplatePage(PROD_HOST, pathname)).toBe(false);
    },
  );

  it('is false outside a browser', async () => {
    vi.resetModules();
    const mod = await import('@/utils/platform');
    expect(mod.isTemplatePage).toBe(false);
  });
});
