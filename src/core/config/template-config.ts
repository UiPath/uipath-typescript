import { PartialUiPathConfig } from './sdk-config';
import { parseTemplateLocation } from './template-location';
import { ValidationError } from '@/core/errors';
import { AuthService } from '@/core/auth/service';
import { TEMPLATE } from '@/utils/runtime/constants';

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
  const templateLocation = parseTemplateLocation();
  if (!templateLocation) return null;

  const { host, rootPath } = templateLocation;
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

