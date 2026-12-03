import { parseTemplateLocation } from '@/core/config/template-location';

/**
 * The session storage key to use on the current page.
 * On a template page it is `{key}-{templateId}`, since template pages share one origin and client id.
 * On any other page the key is returned unchanged.
 *
 * @internal
 */
export function getStorageKeyForPage(key: string): string {
  const templateLocation = parseTemplateLocation();
  return templateLocation ? `${key}-${templateLocation.templateId}` : key;
}
