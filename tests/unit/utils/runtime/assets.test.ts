import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockGetMetaTagContent } = vi.hoisted(() => ({ mockGetMetaTagContent: vi.fn() }));
vi.mock('@/core/config/runtime', () => ({ getMetaTagContent: mockGetMetaTagContent }));

import { getAsset, getAppBase } from '@/utils/runtime/assets';
import { UiPathMetaTags } from '@/utils/runtime/constants';
import { RUNTIME_TEST_CONSTANTS } from '@tests/utils/constants';

describe('runtime assets', () => {
  beforeEach(() => {
    mockGetMetaTagContent.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAsset', () => {
    it.each([RUNTIME_TEST_CONSTANTS.ASSET_HTTP_URL, RUNTIME_TEST_CONSTANTS.ASSET_HTTPS_URL])(
      'should return the absolute URL %s unchanged without reading the CDN meta tag',
      (url) => {
        expect(getAsset(url)).toBe(url);
        expect(mockGetMetaTagContent).not.toHaveBeenCalled();
      },
    );

    it('should return the path unchanged when no CDN base meta tag is present', () => {
      mockGetMetaTagContent.mockReturnValue(undefined);

      const result = getAsset(RUNTIME_TEST_CONSTANTS.ASSET_PATH_DOT_RELATIVE);

      expect(result).toBe(RUNTIME_TEST_CONSTANTS.ASSET_PATH_DOT_RELATIVE);
      expect(mockGetMetaTagContent).toHaveBeenCalledWith(UiPathMetaTags.CDN_BASE);
    });

    it.each([
      ['dot-relative', RUNTIME_TEST_CONSTANTS.ASSET_PATH_DOT_RELATIVE],
      ['root-relative', RUNTIME_TEST_CONSTANTS.ASSET_PATH_ROOT_RELATIVE],
      ['bare', RUNTIME_TEST_CONSTANTS.ASSET_PATH_BARE],
    ])('should prefix a %s path with the CDN base', (_form, path) => {
      mockGetMetaTagContent.mockReturnValue(RUNTIME_TEST_CONSTANTS.CDN_BASE);

      expect(getAsset(path)).toBe(`${RUNTIME_TEST_CONSTANTS.CDN_BASE}${RUNTIME_TEST_CONSTANTS.ASSET_PATH_ROOT_RELATIVE}`);
    });

    it('should drop the trailing slash of the CDN base before joining the path', () => {
      mockGetMetaTagContent.mockReturnValue(RUNTIME_TEST_CONSTANTS.CDN_BASE_TRAILING_SLASH);

      expect(getAsset(RUNTIME_TEST_CONSTANTS.ASSET_PATH_ROOT_RELATIVE)).toBe(
        `${RUNTIME_TEST_CONSTANTS.CDN_BASE}${RUNTIME_TEST_CONSTANTS.ASSET_PATH_ROOT_RELATIVE}`,
      );
    });
  });

  describe('getAppBase', () => {
    it('should return the app base from the meta tag when present', () => {
      mockGetMetaTagContent.mockReturnValue(RUNTIME_TEST_CONSTANTS.APP_BASE);

      expect(getAppBase()).toBe(RUNTIME_TEST_CONSTANTS.APP_BASE);
      expect(mockGetMetaTagContent).toHaveBeenCalledWith(UiPathMetaTags.APP_BASE);
    });

    it('should fall back to the root path when the meta tag is missing', () => {
      mockGetMetaTagContent.mockReturnValue(undefined);

      expect(getAppBase()).toBe(RUNTIME_TEST_CONSTANTS.DEFAULT_APP_BASE);
    });
  });
});
