import type { TemplateLocation, TemplatePage } from './types.internal';

const HOST_SUFFIX = '.uipath.host';
/** Second label of a templates host: `{org}.templates[.{env}].uipath.host`. */
const TEMPLATES_LABEL = 'templates';
/** The gallery is served at the host root. */
const GALLERY_ID = 'gallery';

/** Organization names may contain underscores. */
const ORG_NAME_REGEX = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const TEMPLATE_ID_REGEX = /^[a-z][a-z0-9-]{0,62}$/;

/**
 * Returns the template's address on a templates host, or null on any other host.
 * Throws when the path does not belong to this template.
 */
export function detectTemplatePage(location: TemplateLocation, templateId: string): TemplatePage | null {
  const hostname = location.hostname.toLowerCase();
  if (!hostname.endsWith(HOST_SUFFIX)) return null;

  const [orgName, secondLabel, ...otherLabels] = hostname.split('.');
  if (secondLabel !== TEMPLATES_LABEL || otherLabels.includes(TEMPLATES_LABEL)) return null;
  if (!ORG_NAME_REGEX.test(orgName) || orgName === TEMPLATES_LABEL) {
    throw new Error(`Templates host "${hostname}" does not name an organization.`);
  }
  if (!TEMPLATE_ID_REGEX.test(templateId)) {
    throw new Error(`Template id "${templateId}" is not valid.`);
  }

  const rootPath = templateId === GALLERY_ID ? '/' : `/${templateId}/`;
  const { pathname } = location;
  if (pathname !== rootPath.slice(0, -1) && !pathname.startsWith(rootPath)) {
    throw new Error(`Template "${templateId}" is not served at "${pathname}".`);
  }

  return { orgName, rootPath, redirectUri: `${location.origin}${rootPath}` };
}
