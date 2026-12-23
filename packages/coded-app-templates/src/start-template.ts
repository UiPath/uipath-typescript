import { createBrowserHost } from './host';
import { fromEnvVariables, fromQueryParams, toEnvVariables, toQueryParams, validateInputs } from './inputs';
import { detectTemplatePage } from './location';
import {
  TemplateMode,
  type TemplateLinkOptions,
  type TemplateManifest,
  type TemplateContext,
} from './types';
import { ReservedQueryParam, SdkMetaTag, type ResolvedTemplate, type TemplateHost } from './types.internal';

/** A tenant name or GUID: characters that are safe in a request path, no longer than a GUID. */
const TENANT_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,35}$/;
const VERSION_REGEX = /^\d+\.\d+\.\d+$/;
const QUERY_STORAGE_KEY_PREFIX = 'uipath_template_query-';

/** True on the page Identity redirects back to after sign-in. */
function isSignInCallback(params: URLSearchParams): boolean {
  const { STATE, CODE, ERROR } = ReservedQueryParam;
  return params.has(STATE) && (params.has(CODE) || params.has(ERROR));
}

/** The tenant, version and declared inputs of a query. Every other parameter is left out. */
function getTemplateParams(manifest: TemplateManifest, params: URLSearchParams): URLSearchParams {
  const names = new Set<string>([ReservedQueryParam.TENANT, ReservedQueryParam.VERSION, ...Object.keys(manifest.inputs?.properties ?? {})]);
  const templateParams = new URLSearchParams();
  params.forEach((value, name) => {
    if (names.has(name)) templateParams.append(name, value);
  });
  return templateParams;
}

/** The tenant, version and inputs the template was opened with, kept across the sign-in redirect. */
function getLinkParams(host: TemplateHost, manifest: TemplateManifest): URLSearchParams {
  const currentParams = new URLSearchParams(host.location.search);
  const storageKey = `${QUERY_STORAGE_KEY_PREFIX}${manifest.id}`;
  try {
    if (!isSignInCallback(currentParams)) {
      const linkParams = getTemplateParams(manifest, currentParams);
      host.sessionStorage?.setItem(storageKey, linkParams.toString());
      return linkParams;
    }
    return getTemplateParams(manifest, new URLSearchParams(host.sessionStorage?.getItem(storageKey) ?? ''));
  } catch (error) {
    console.warn('[UiPath templates] Could not keep the link through sign-in:', error);
    return getTemplateParams(manifest, currentParams);
  }
}

/** The tenant when the template uses one and the value is well formed, else null. */
function getValidTenant(manifest: TemplateManifest, tenant: string | null | undefined): string | null {
  return manifest.requiresTenant !== false && tenant && TENANT_REGEX.test(tenant) ? tenant : null;
}

/** The tenant named in the link, or null when it names none. Throws on a malformed one. */
function getLinkTenant(manifest: TemplateManifest, linkParams: URLSearchParams): string | null {
  const linkTenant = linkParams.get(ReservedQueryParam.TENANT);
  if (linkTenant === null || manifest.requiresTenant === false) return null;
  const tenant = getValidTenant(manifest, linkTenant);
  if (!tenant) {
    throw new Error(`The ?${ReservedQueryParam.TENANT}= value in this link is not a valid tenant.`);
  }
  return tenant;
}

/**
 * Puts the link query back in the address of the sign-in callback, next to the callback's own parameters.
 * The SDK only restores the address when sign-in started on the template root.
 */
function restoreLinkParams(host: TemplateHost, linkParams: URLSearchParams): void {
  const url = new URL(host.location.href);
  if (!isSignInCallback(url.searchParams)) return;
  const missingKeys = new Set([...linkParams.keys()].filter((key) => !url.searchParams.has(key)));
  if (missingKeys.size === 0) return;
  linkParams.forEach((value, key) => {
    if (missingKeys.has(key)) url.searchParams.append(key, value);
  });
  host.setAddress(url.toString());
}

/** The pinned version to reload when the sign-in callback landed on another build. */
function getPinnedVersionToLoad(manifest: TemplateManifest, linkParams: URLSearchParams, currentParams: URLSearchParams): string | null {
  const pinnedVersion = linkParams.get(ReservedQueryParam.VERSION);
  if (!pinnedVersion || !VERSION_REGEX.test(pinnedVersion) || pinnedVersion === manifest.version) return null;
  return isSignInCallback(currentParams) && !currentParams.has(ReservedQueryParam.VERSION) ? pinnedVersion : null;
}

/**
 * Starts a template. Await it once before creating the UiPath SDK or rendering.
 *
 * On a templates host it sets the meta tags the SDK reads (organization, redirect URI, tenant)
 * and resolves the tenant and inputs from the link. An input the link does not carry takes its default.
 * On a deployed copy it changes nothing.
 *
 * @example
 * ```typescript
 * const context = await startTemplate(manifest);
 * const sdk = new UiPath();
 * await sdk.initialize();
 * ```
 */
export function startTemplate(manifest: TemplateManifest): Promise<TemplateContext> {
  return startTemplateOnHost(manifest, createBrowserHost());
}

/**
 * Starts a template on the given page. Tests pass their own.
 *
 * @internal
 */
export async function startTemplateOnHost(manifest: TemplateManifest, host: TemplateHost): Promise<TemplateContext> {
  // A template needs both a templates host address, which gives the org, and the template-id tag checked below
  const page = detectTemplatePage(host.location, manifest.id);

  if (!page) {
    const validated = validateInputs(manifest, fromEnvVariables(manifest, host.getEnv()));
    const tenant = host.getMetaTag(SdkMetaTag.TENANT_NAME) ?? null;
    return createContext({ manifest, host, page, tenant, validated });
  }

  // Without it every template of the org would share one sign-in
  if (host.getMetaTag(SdkMetaTag.TEMPLATE_ID) !== manifest.id) {
    throw new Error(`The page must carry <meta name="${SdkMetaTag.TEMPLATE_ID}" content="${manifest.id}">.`);
  }

  const linkParams = getLinkParams(host, manifest);
  const pinnedVersion = getPinnedVersionToLoad(manifest, linkParams, new URLSearchParams(host.location.search));
  if (pinnedVersion) {
    const url = new URL(host.location.href);
    url.searchParams.set(ReservedQueryParam.VERSION, pinnedVersion);
    host.replace(url.toString());
    // Never resolves, so the app does not start while the page reloads
    return new Promise<never>(() => {});
  }
  restoreLinkParams(host, linkParams);

  const tenant = getLinkTenant(manifest, linkParams);
  const validated = validateInputs(manifest, fromQueryParams(manifest, linkParams));

  host.setMetaTag(SdkMetaTag.ORG_NAME, page.orgName);
  host.setMetaTag(SdkMetaTag.REDIRECT_URI, page.redirectUri);
  if (tenant) host.setMetaTag(SdkMetaTag.TENANT_NAME, tenant);
  host.setEnv(toEnvVariables(validated.values));

  return createContext({ manifest, host, page, tenant, validated });
}

function createContext(resolved: ResolvedTemplate): TemplateContext {
  const { manifest, host, page, tenant, validated } = resolved;
  return {
    mode: page ? TemplateMode.Template : TemplateMode.Deployed,
    tenant,
    inputs: validated.values,
    missing: validated.missing,
    rejected: validated.rejected,

    getLink(options: TemplateLinkOptions = {}): string {
      const url = new URL(host.location.href);
      url.search = '';
      url.hash = '';
      // A deployed copy takes its tenant and inputs from the deployment, not from the link
      if (!page) return url.toString();
      url.pathname = page.rootPath;
      const linkTenant = getValidTenant(manifest, options.tenant === undefined ? tenant : options.tenant);
      if (linkTenant) url.searchParams.set(ReservedQueryParam.TENANT, linkTenant);
      if (options.version && VERSION_REGEX.test(options.version)) url.searchParams.set(ReservedQueryParam.VERSION, options.version);
      toQueryParams(manifest, validateInputs(manifest, options.inputs ?? validated.values).values, url.searchParams);
      return url.toString();
    },
  };
}
