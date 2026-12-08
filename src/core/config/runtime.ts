import { PartialUiPathConfig } from './sdk-config';
import { UiPathMetaTags } from '../../utils/runtime/constants';
import { isBrowser } from '../../utils/platform';
import { loadFromTemplateLocation } from './template-config';

/**
 * Meta-tag-derived config. Extends {@link PartialUiPathConfig} with the
 * tag-only fields: `folderKey`, sourced from `<meta name="uipath:folder-key">`
 * (the configuration object has no such field; a coded function's context is
 * the other source), and `debugSource`, from `<meta name="uipath:debug-source">`.
 */
export type MetaTagConfig = PartialUiPathConfig & { folderKey?: string; debugSource?: string };

/**
 * Get the content of a meta tag by name.
 * Returns undefined if not in browser environment or meta tag is not found.
 */
export function getMetaTagContent(name: string): string | undefined {
  if (!isBrowser) return undefined;
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
}

/**
 * Load configuration from HTML meta tags injected at runtime.
 * These meta tags are injected by @uipath/coded-apps during build
 * or by the Apps service during deployment.
 *
 * Returns partial config with values found, or null if no meta tags present.
 */
export function loadFromMetaTags(): MetaTagConfig | null {
  if (!isBrowser) return null;

  const config: MetaTagConfig = {
    clientId: getMetaTagContent(UiPathMetaTags.CLIENT_ID),
    scope: getMetaTagContent(UiPathMetaTags.SCOPE),
    orgName: getMetaTagContent(UiPathMetaTags.ORG_NAME),
    organizationId: getMetaTagContent(UiPathMetaTags.ORG_ID),
    tenantName: getMetaTagContent(UiPathMetaTags.TENANT_NAME),
    baseUrl: getMetaTagContent(UiPathMetaTags.BASE_URL),
    redirectUri: getMetaTagContent(UiPathMetaTags.REDIRECT_URI),
    folderKey: getMetaTagContent(UiPathMetaTags.FOLDER_KEY),
    debugSource: getMetaTagContent(UiPathMetaTags.DEBUG_SOURCE),
    appKey: getMetaTagContent(UiPathMetaTags.APP_KEY),
  };

  const hasAnyValue = Object.values(config).some(Boolean);
  return hasAnyValue ? config : null;
}

/**
 * Loads the page's config by reading its meta tags and, on a template page, its address, then merging
 * them with the address winning for org, redirect URI and tenant. Returns null if neither has config.
 *
 * @internal
 */
export function loadFromPage(): MetaTagConfig | null {
  const metaConfig = loadFromMetaTags();
  const templateConfig = loadFromTemplateLocation();
  if (!templateConfig) return metaConfig;
  return { ...metaConfig, ...templateConfig };
}
