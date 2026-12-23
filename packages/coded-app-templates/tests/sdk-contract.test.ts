import { describe, it, expect } from 'vitest';
import { ENV_GLOBAL } from '../src/host';
import { startTemplateOnHost } from '../src/start-template';
import { UiPathMetaTags } from '@/utils/runtime/constants';
import { UIPATH_ENV_GLOBAL } from '@/core/env/env';
import { createMockHost, MANIFEST, ROOT_URL } from './helpers';

// The package does not depend on the SDK, so this guards the names they share.
describe('contract with the UiPath SDK', () => {
  it('reads and writes only meta tags the SDK reads', async () => {
    const host = createMockHost(`${ROOT_URL}?tenant=Default`);
    await startTemplateOnHost(MANIFEST, host);

    const sdkTags = new Set<string>(Object.values(UiPathMetaTags));
    expect([...host.tags.keys()].filter((name) => !sdkTags.has(name))).toEqual([]);
    expect([...host.tags.keys()].sort()).toEqual(
      [UiPathMetaTags.TEMPLATE_ID, UiPathMetaTags.ORG_NAME, UiPathMetaTags.REDIRECT_URI, UiPathMetaTags.TENANT_NAME].sort(),
    );
  });

  it('publishes inputs on the global the SDK env reads', () => {
    expect(ENV_GLOBAL).toBe(UIPATH_ENV_GLOBAL);
  });
});
