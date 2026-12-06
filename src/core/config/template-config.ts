import { PartialUiPathConfig } from './sdk-config';
import { ValidationError } from '@/core/errors';
import { AuthService } from '@/core/auth/service';
import { isTemplatePage } from '@/utils/platform';
import { TEMPLATE } from '@/utils/runtime/constants';

/** Template id, per the manifest schema. */
const TEMPLATE_ID_REGEX = /^[a-z][a-z0-9-]*$/;

/**
 * Config a hosted template page derives from its address: org, redirect URI and `?tenant=`.
 * Active only on `{org}[.{env}].uipath.host` at `/` or `/templates/{id}/`. Base URL, client id and
 * scope come from the page's meta tags. On a sign-in callback, `?tenant=` comes from the pre-sign-in address.
 *
 * Returns null when the page is not a template page (wrong host or path) or outside a browser.
 * Throws `ValidationError` on an empty org or tenant, or a malformed template id.
 *
 * @internal
 */
export function loadFromTemplateLocation(): PartialUiPathConfig | null {
  if (!isTemplatePage) return null;

  const host = window.location.host.toLowerCase();
  const rootPath = templateRootPath(window.location.pathname);

  const orgName = host.slice(0, -TEMPLATE.HOST_SUFFIX.length).split('.')[0];
  if (!orgName) {
    throw new ValidationError({ message: `Template page host "${host}" does not name an organization.` });
  }

  const config: PartialUiPathConfig = {
    orgName,
    redirectUri: `${window.location.origin}${rootPath}`,
  };

  const { search } = AuthService.getCallbackReturnUrl() ?? window.location;
  const tenant = new URLSearchParams(search).get(TEMPLATE.TENANT_QUERY_PARAM);
  if (tenant !== null) {
    if (!tenant) {
      throw new ValidationError({ message: `The ?${TEMPLATE.TENANT_QUERY_PARAM}= value on this template link is empty.` });
    }
    config.tenantName = tenant;
  }

  return config;
}

/** Template root (`/` or `/templates/{id}/`) of a template page path. */
function templateRootPath(pathname: string): string {
  if (pathname === '/') return '/';

  const templatesPrefix = `/${TEMPLATE.PATH_SEGMENT}/`;

  const templateId = pathname.slice(templatesPrefix.length).split('/')[0];
  if (!TEMPLATE_ID_REGEX.test(templateId)) {
    throw new ValidationError({ message: `Template page path "${pathname}" does not name a valid template.` });
  }
  return `${templatesPrefix}${templateId}/`;
}
