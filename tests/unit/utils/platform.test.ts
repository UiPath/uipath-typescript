import { describe, it, expect, vi, afterEach } from 'vitest';
import { RUNTIME_TEST_CONSTANTS } from '@tests/utils/constants';

/** Shape of the `window` fields platform.ts reads at module load. */
interface FakeWindow {
  document: object;
  self: object;
  top: object;
  location: { href: string; search: string };
}

/**
 * platform.ts computes its flags once at import time, so each case stubs
 * `window` and re-imports the module.
 */
function stubWindow(search: string, { framed }: { framed: boolean }): void {
  const top = {};
  const fakeWindow: FakeWindow = {
    document: {},
    self: {},
    top,
    location: { href: `${RUNTIME_TEST_CONSTANTS.APP_URL}${search}`, search },
  };
  fakeWindow.self = framed ? {} : top;
  vi.stubGlobal('window', fakeWindow);
}

async function loadPlatform(): Promise<typeof import('@/utils/platform')> {
  vi.resetModules();
  return import('@/utils/platform');
}

describe('platform detection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should report no browser and no embedding outside a browser', async () => {
    const platform = await loadPlatform();

    expect(platform.isBrowser).toBe(false);
    expect(platform.isInActionCenter).toBe(false);
    expect(platform.isHostEmbedded).toBe(false);
    expect(platform.embeddingOrigin).toBeNull();
  });

  it('should report a browser that is not embedded when the page is the top frame', async () => {
    stubWindow(`?host=embed&basedomain=${RUNTIME_TEST_CONSTANTS.EMBEDDING_BASEDOMAIN}`, { framed: false });

    const platform = await loadPlatform();

    expect(platform.isBrowser).toBe(true);
    expect(platform.isHostEmbedded).toBe(false);
    expect(platform.embeddingOrigin).toBeNull();
  });

  it('should detect Action Center when framed with the Action Center source param', async () => {
    stubWindow(`?${RUNTIME_TEST_CONSTANTS.ACTION_CENTER_SOURCE}`, { framed: true });

    const platform = await loadPlatform();

    expect(platform.isInActionCenter).toBe(true);
    expect(platform.isHostEmbedded).toBe(false);
  });

  it('should not treat a framed page without host=embed as host-embedded', async () => {
    stubWindow(`?basedomain=${RUNTIME_TEST_CONSTANTS.EMBEDDING_BASEDOMAIN}`, { framed: true });

    const platform = await loadPlatform();

    expect(platform.isHostEmbedded).toBe(false);
    expect(platform.embeddingOrigin).toBeNull();
  });

  it('should resolve the embedding origin from basedomain when framed with host=embed', async () => {
    stubWindow(`?host=embed&basedomain=${RUNTIME_TEST_CONSTANTS.EMBEDDING_BASEDOMAIN}`, { framed: true });

    const platform = await loadPlatform();

    expect(platform.isHostEmbedded).toBe(true);
    expect(platform.embeddingOrigin).toBe(RUNTIME_TEST_CONSTANTS.EMBEDDING_ORIGIN);
  });

  it('should leave the embedding origin null when host=embed has no basedomain', async () => {
    stubWindow('?host=embed', { framed: true });

    const platform = await loadPlatform();

    expect(platform.isHostEmbedded).toBe(true);
    expect(platform.embeddingOrigin).toBeNull();
  });

  it('should warn and leave the embedding origin null when basedomain is not a valid URL', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubWindow(`?host=embed&basedomain=${encodeURIComponent(RUNTIME_TEST_CONSTANTS.INVALID_BASEDOMAIN)}`, { framed: true });

    const platform = await loadPlatform();

    expect(platform.embeddingOrigin).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('basedomain query param is not a valid URL'),
      RUNTIME_TEST_CONSTANTS.INVALID_BASEDOMAIN,
    );
  });
});
