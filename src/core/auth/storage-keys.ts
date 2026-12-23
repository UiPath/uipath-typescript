import { getMetaTagContent } from '@/core/config/runtime';
import { UiPathMetaTags } from '@/utils/runtime/constants';

/**
 * Returns `{key}-{templateId}` when the page has a `uipath:template-id` meta tag, else the key.
 *
 * @internal
 */
export function getStorageKeyForPage(key: string): string {
  const templateId = typeof document === 'undefined' ? undefined : getMetaTagContent(UiPathMetaTags.TEMPLATE_ID);
  return templateId ? `${key}-${templateId}` : key;
}
